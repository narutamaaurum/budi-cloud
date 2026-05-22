-- #357: surface cache_creation_tokens and cache_read_tokens on the dashboard.
--
-- The columns exist on `daily_rollups` since migration 001 and are correctly
-- ingested, but `dashboard_overview_stats` never returned them. This migration
-- extends the RPC return type with the two cache-token totals so the dashboard
-- can compute and render a cache hit rate.
--
-- Same DROP/CREATE dance as migration 020 — changing a RETURNS TABLE column
-- list is incompatible with CREATE OR REPLACE FUNCTION.

DROP FUNCTION IF EXISTS public.dashboard_overview_stats(TEXT[], DATE, DATE, TEXT[]);

CREATE FUNCTION public.dashboard_overview_stats(
    p_device_ids   TEXT[],
    p_bucket_from  DATE,
    p_bucket_to    DATE,
    p_surfaces     TEXT[] DEFAULT NULL
)
RETURNS TABLE (
    total_cost_cents              NUMERIC,
    total_cost_cents_ingested     NUMERIC,
    total_input_tokens            BIGINT,
    total_output_tokens           BIGINT,
    total_messages                BIGINT,
    total_sessions                BIGINT,
    total_cache_creation_tokens   BIGINT,
    total_cache_read_tokens       BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH r AS (
        SELECT
            COALESCE(SUM(cost_cents_effective), 0)     AS total_cost_cents,
            COALESCE(SUM(cost_cents_ingested), 0)      AS total_cost_cents_ingested,
            COALESCE(SUM(input_tokens), 0)::BIGINT     AS total_input_tokens,
            COALESCE(SUM(output_tokens), 0)::BIGINT    AS total_output_tokens,
            COALESCE(SUM(message_count), 0)::BIGINT    AS total_messages,
            COALESCE(SUM(cache_creation_tokens), 0)::BIGINT AS total_cache_creation_tokens,
            COALESCE(SUM(cache_read_tokens), 0)::BIGINT     AS total_cache_read_tokens
        FROM daily_rollups
        WHERE device_id = ANY(p_device_ids)
          AND bucket_day BETWEEN p_bucket_from AND p_bucket_to
          AND (p_surfaces IS NULL OR cardinality(p_surfaces) = 0
               OR surface = ANY(p_surfaces))
    ),
    s AS (
        SELECT COUNT(*)::BIGINT AS total_sessions
        FROM session_summaries
        WHERE device_id = ANY(p_device_ids)
          AND COALESCE(started_at, ended_at, synced_at)::date
              BETWEEN p_bucket_from AND p_bucket_to
          AND (p_surfaces IS NULL OR cardinality(p_surfaces) = 0
               OR surface = ANY(p_surfaces))
    )
    SELECT r.total_cost_cents, r.total_cost_cents_ingested,
           r.total_input_tokens, r.total_output_tokens,
           r.total_messages, s.total_sessions,
           r.total_cache_creation_tokens, r.total_cache_read_tokens
    FROM r, s;
$$;
