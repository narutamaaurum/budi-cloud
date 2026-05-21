-- Migration 028: Track unmatched rows in recalculation audit trail (#372)
--
-- When recalculate_effective_cost() can't match a row to a price list entry,
-- it silently falls back to cost_cents_ingested. This migration adds
-- rows_unmatched and unmatched_models to the recalculation_runs table and
-- recalc_summary composite so managers can see how many rows kept their
-- original (ingested) cost and which models caused the mismatch.

-- ============================================================
-- 1. Add columns to recalculation_runs
-- ============================================================

ALTER TABLE recalculation_runs
    ADD COLUMN IF NOT EXISTS rows_unmatched   BIGINT,
    ADD COLUMN IF NOT EXISTS unmatched_models TEXT[];

-- ============================================================
-- 2. Extend recalc_summary composite type
-- ============================================================

DROP TYPE IF EXISTS recalc_summary CASCADE;

CREATE TYPE recalc_summary AS (
    run_id              BIGINT,
    rows_processed      BIGINT,
    rows_changed        BIGINT,
    before_total_cents  NUMERIC,
    after_total_cents   NUMERIC,
    rows_unmatched      BIGINT,
    unmatched_models    TEXT[]
);

-- ============================================================
-- 3. Rewrite recalculate_effective_cost to track fallbacks
-- ============================================================

CREATE OR REPLACE FUNCTION public.recalculate_effective_cost(
    p_workspace_id  TEXT,
    p_from_date     DATE,
    p_to_date       DATE,
    p_triggered_by  TEXT DEFAULT NULL
)
RETURNS recalc_summary
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_run_id              BIGINT;
    v_before_rollups      NUMERIC;
    v_before_sessions     NUMERIC;
    v_after_rollups       NUMERIC;
    v_after_sessions      NUMERIC;
    v_rows_processed      BIGINT := 0;
    v_rows_changed        BIGINT := 0;
    v_rows_unmatched      BIGINT := 0;
    v_unmatched_models    TEXT[] := ARRAY[]::TEXT[];
    v_active_list_ids     BIGINT[];
    v_result              recalc_summary;
BEGIN
    IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date > p_to_date THEN
        RAISE EXCEPTION 'recalculate_effective_cost: invalid date window [% .. %]',
            p_from_date, p_to_date;
    END IF;

    SELECT COALESCE(array_agg(id ORDER BY id), ARRAY[]::BIGINT[])
      INTO v_active_list_ids
      FROM workspace_price_lists
     WHERE workspace_id = p_workspace_id
       AND status = 'active'
       AND effective_from <= p_to_date
       AND (effective_to IS NULL OR effective_to >= p_from_date);

    SELECT COALESCE(SUM(r.cost_cents_effective), 0)
      INTO v_before_rollups
      FROM daily_rollups r
      JOIN devices d ON d.id = r.device_id
      JOIN users   u ON u.id = d.user_id
     WHERE u.workspace_id = p_workspace_id
       AND r.bucket_day BETWEEN p_from_date AND p_to_date;

    SELECT COALESCE(SUM(s.total_cost_cents_effective), 0)
      INTO v_before_sessions
      FROM session_summaries s
      JOIN devices d ON d.id = s.device_id
      JOIN users   u ON u.id = d.user_id
     WHERE u.workspace_id = p_workspace_id
       AND COALESCE(s.started_at, s.ended_at, s.synced_at)::date
             BETWEEN p_from_date AND p_to_date;

    INSERT INTO recalculation_runs (
        workspace_id, status, scope_from_date, scope_to_date,
        price_list_ids, before_total_cents, triggered_by
    ) VALUES (
        p_workspace_id, 'running', p_from_date, p_to_date,
        v_active_list_ids, v_before_rollups + v_before_sessions, p_triggered_by
    )
    RETURNING id INTO v_run_id;

    -- ── Daily rollups ────────────────────────────────────────
    WITH defaults AS (
        SELECT default_platform, default_region
          FROM workspace_pricing_defaults
         WHERE workspace_id = p_workspace_id
    ),
    scope AS (
        SELECT r.*
          FROM daily_rollups r
          JOIN devices d ON d.id = r.device_id
          JOIN users   u ON u.id = d.user_id
         WHERE u.workspace_id = p_workspace_id
           AND r.bucket_day BETWEEN p_from_date AND p_to_date
    ),
    matches AS (
        SELECT
            s.device_id, s.bucket_day, s.role, s.provider, s.model,
            s.repo_id, s.git_branch, s.surface,
            plr.token_type,
            plr.sale_usd_per_mtok,
            plr.region,
            plr.model_pattern,
            plr.id AS price_row_id,
            (plr.model_pattern = s.model) AS exact_model
          FROM scope s
          JOIN workspace_price_lists al
            ON al.workspace_id = p_workspace_id
           AND al.status = 'active'
           AND s.bucket_day
               BETWEEN al.effective_from
                   AND COALESCE(al.effective_to, 'infinity'::date)
          JOIN workspace_price_list_rows plr ON plr.list_id = al.id
          LEFT JOIN model_aliases ma ON ma.display_name = plr.model_pattern
          LEFT JOIN defaults def ON TRUE
         WHERE plr.platform = s.provider
           AND (plr.region IS NULL
                OR def.default_region IS NULL
                OR plr.region = def.default_region)
           AND (plr.model_pattern = s.model
                OR (ma.display_name IS NOT NULL AND s.model = ANY(ma.patterns)))
    ),
    ranked AS (
        SELECT *,
            ROW_NUMBER() OVER (
                PARTITION BY device_id, bucket_day, role, provider, model,
                             repo_id, git_branch, surface, token_type
                ORDER BY
                    (region IS NOT NULL) DESC,
                    exact_model DESC,
                    price_row_id
            ) AS rn
          FROM matches
    ),
    best AS (
        SELECT device_id, bucket_day, role, provider, model,
               repo_id, git_branch, surface,
               token_type, sale_usd_per_mtok
          FROM ranked
         WHERE rn = 1
    ),
    pivoted AS (
        SELECT
            device_id, bucket_day, role, provider, model,
            repo_id, git_branch, surface,
            MAX(CASE WHEN token_type = 'input'       THEN sale_usd_per_mtok END) AS r_input,
            MAX(CASE WHEN token_type = 'output'      THEN sale_usd_per_mtok END) AS r_output,
            MAX(CASE WHEN token_type = 'cache_write' THEN sale_usd_per_mtok END) AS r_cwrite,
            MAX(CASE WHEN token_type = 'cache_read'  THEN sale_usd_per_mtok END) AS r_cread
          FROM best
         GROUP BY device_id, bucket_day, role, provider, model,
                  repo_id, git_branch, surface
    ),
    new_costs AS (
        SELECT
            s.device_id, s.bucket_day, s.role, s.provider, s.model,
            s.repo_id, s.git_branch, s.surface,
            s.cost_cents_effective AS old_cost,
            CASE
                WHEN p.device_id IS NULL THEN s.cost_cents_ingested
                ELSE (
                    s.input_tokens          * COALESCE(p.r_input,  0)
                  + s.output_tokens         * COALESCE(p.r_output, 0)
                  + s.cache_creation_tokens * COALESCE(p.r_cwrite, 0)
                  + s.cache_read_tokens     * COALESCE(p.r_cread,  0)
                ) / 10000.0
            END AS new_cost,
            (p.device_id IS NULL) AS is_unmatched
          FROM scope s
          LEFT JOIN pivoted p USING (
              device_id, bucket_day, role, provider, model,
              repo_id, git_branch, surface
          )
    ),
    upd AS (
        UPDATE daily_rollups dr
           SET cost_cents_effective = nc.new_cost
          FROM new_costs nc
         WHERE dr.device_id  = nc.device_id
           AND dr.bucket_day = nc.bucket_day
           AND dr.role       = nc.role
           AND dr.provider   = nc.provider
           AND dr.model      = nc.model
           AND dr.repo_id    = nc.repo_id
           AND dr.git_branch = nc.git_branch
           AND dr.surface    = nc.surface
           AND dr.cost_cents_effective IS DISTINCT FROM nc.new_cost
         RETURNING 1
    ),
    stats AS (
        SELECT
            COUNT(*)                          AS total,
            COUNT(*) FILTER (WHERE is_unmatched) AS unmatched
          FROM new_costs
    ),
    unmatched_list AS (
        SELECT DISTINCT provider || '/' || model AS pm
          FROM new_costs
         WHERE is_unmatched
    )
    SELECT
        stats.total,
        (SELECT COUNT(*) FROM upd),
        stats.unmatched,
        COALESCE(array_agg(ul.pm) FILTER (WHERE ul.pm IS NOT NULL), ARRAY[]::TEXT[])
      INTO v_rows_processed, v_rows_changed, v_rows_unmatched, v_unmatched_models
      FROM stats
      LEFT JOIN unmatched_list ul ON TRUE;

    -- ── Session summaries ────────────────────────────────────
    WITH defaults AS (
        SELECT default_platform, default_region
          FROM workspace_pricing_defaults
         WHERE workspace_id = p_workspace_id
    ),
    scope AS (
        SELECT s.*,
               COALESCE(s.started_at, s.ended_at, s.synced_at)::date AS bucket_day
          FROM session_summaries s
          JOIN devices d ON d.id = s.device_id
          JOIN users   u ON u.id = d.user_id
         WHERE u.workspace_id = p_workspace_id
           AND COALESCE(s.started_at, s.ended_at, s.synced_at)::date
                 BETWEEN p_from_date AND p_to_date
    ),
    matches AS (
        SELECT
            s.device_id, s.session_id,
            plr.token_type, plr.sale_usd_per_mtok,
            plr.region, plr.model_pattern, plr.id AS price_row_id,
            (plr.model_pattern = s.main_model) AS exact_model
          FROM scope s
          JOIN workspace_price_lists al
            ON al.workspace_id = p_workspace_id
           AND al.status = 'active'
           AND s.bucket_day
               BETWEEN al.effective_from
                   AND COALESCE(al.effective_to, 'infinity'::date)
          JOIN workspace_price_list_rows plr ON plr.list_id = al.id
          LEFT JOIN model_aliases ma ON ma.display_name = plr.model_pattern
          LEFT JOIN defaults def ON TRUE
         WHERE s.main_model IS NOT NULL
           AND plr.platform = s.provider
           AND plr.token_type IN ('input', 'output')
           AND (plr.region IS NULL
                OR def.default_region IS NULL
                OR plr.region = def.default_region)
           AND (plr.model_pattern = s.main_model
                OR (ma.display_name IS NOT NULL
                    AND s.main_model = ANY(ma.patterns)))
    ),
    ranked AS (
        SELECT *,
            ROW_NUMBER() OVER (
                PARTITION BY device_id, session_id, token_type
                ORDER BY
                    (region IS NOT NULL) DESC,
                    exact_model DESC,
                    price_row_id
            ) AS rn
          FROM matches
    ),
    best AS (
        SELECT device_id, session_id, token_type, sale_usd_per_mtok
          FROM ranked WHERE rn = 1
    ),
    pivoted AS (
        SELECT
            device_id, session_id,
            MAX(CASE WHEN token_type = 'input'  THEN sale_usd_per_mtok END) AS r_input,
            MAX(CASE WHEN token_type = 'output' THEN sale_usd_per_mtok END) AS r_output
          FROM best
         GROUP BY device_id, session_id
    ),
    new_costs AS (
        SELECT
            s.device_id, s.session_id,
            s.provider, s.main_model,
            CASE
                WHEN p.device_id IS NULL THEN s.total_cost_cents_ingested
                ELSE (
                    s.total_input_tokens  * COALESCE(p.r_input,  0)
                  + s.total_output_tokens * COALESCE(p.r_output, 0)
                ) / 10000.0
            END AS new_cost,
            (p.device_id IS NULL) AS is_unmatched
          FROM scope s
          LEFT JOIN pivoted p USING (device_id, session_id)
    ),
    upd AS (
        UPDATE session_summaries ss
           SET total_cost_cents_effective = nc.new_cost
          FROM new_costs nc
         WHERE ss.device_id  = nc.device_id
           AND ss.session_id = nc.session_id
           AND ss.total_cost_cents_effective IS DISTINCT FROM nc.new_cost
         RETURNING 1
    ),
    stats AS (
        SELECT
            COUNT(*)                          AS total,
            COUNT(*) FILTER (WHERE is_unmatched) AS unmatched
          FROM new_costs
    ),
    unmatched_list AS (
        SELECT DISTINCT COALESCE(provider, '?') || '/' || COALESCE(main_model, '?') AS pm
          FROM new_costs
         WHERE is_unmatched
    )
    SELECT
        v_rows_processed  + stats.total,
        v_rows_changed    + (SELECT COUNT(*) FROM upd),
        v_rows_unmatched  + stats.unmatched,
        (SELECT array_agg(DISTINCT u) FROM (
            SELECT unnest(v_unmatched_models) AS u
            UNION
            SELECT pm FROM unmatched_list
        ) sub)
      INTO v_rows_processed, v_rows_changed, v_rows_unmatched, v_unmatched_models
      FROM stats;

    -- Normalize null array
    v_unmatched_models := COALESCE(v_unmatched_models, ARRAY[]::TEXT[]);

    SELECT COALESCE(SUM(r.cost_cents_effective), 0)
      INTO v_after_rollups
      FROM daily_rollups r
      JOIN devices d ON d.id = r.device_id
      JOIN users   u ON u.id = d.user_id
     WHERE u.workspace_id = p_workspace_id
       AND r.bucket_day BETWEEN p_from_date AND p_to_date;

    SELECT COALESCE(SUM(s.total_cost_cents_effective), 0)
      INTO v_after_sessions
      FROM session_summaries s
      JOIN devices d ON d.id = s.device_id
      JOIN users   u ON u.id = d.user_id
     WHERE u.workspace_id = p_workspace_id
       AND COALESCE(s.started_at, s.ended_at, s.synced_at)::date
             BETWEEN p_from_date AND p_to_date;

    UPDATE recalculation_runs
       SET status             = 'succeeded',
           finished_at        = now(),
           rows_processed     = v_rows_processed,
           rows_changed       = v_rows_changed,
           rows_unmatched     = v_rows_unmatched,
           unmatched_models   = v_unmatched_models,
           after_total_cents  = v_after_rollups + v_after_sessions
     WHERE id = v_run_id;

    v_result.run_id             := v_run_id;
    v_result.rows_processed     := v_rows_processed;
    v_result.rows_changed       := v_rows_changed;
    v_result.before_total_cents := v_before_rollups + v_before_sessions;
    v_result.after_total_cents  := v_after_rollups  + v_after_sessions;
    v_result.rows_unmatched     := v_rows_unmatched;
    v_result.unmatched_models   := v_unmatched_models;
    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION recalculate_effective_cost(TEXT, DATE, DATE, TEXT) FROM PUBLIC;
