-- #346: add effort level tracking to daily_rollups and session_summaries.
--
-- The daemon tracks the thinking effort level (high/medium/low/none) per
-- message. This migration adds:
--   1. `effort` TEXT column on daily_rollups as a new grouping dimension
--   2. `primary_effort` TEXT column on session_summaries
--   3. New `dashboard_cost_by_effort` RPC for the effort distribution chart
--
-- Effort values: 'none', 'low', 'medium', 'high', 'unknown' (for old daemons
-- that don't emit it). The column defaults to 'unknown' so existing rows and
-- old daemon envelopes land in the catch-all bucket.
--
-- Because `effort` is a grouping dimension on daily_rollups, it must be part
-- of the upsert conflict key. The existing unique constraint is replaced with
-- one that includes `effort`.

-- 1. Add effort column to daily_rollups
ALTER TABLE daily_rollups
  ADD COLUMN effort TEXT NOT NULL DEFAULT 'unknown';

ALTER TABLE daily_rollups
  ADD CONSTRAINT daily_rollups_effort_valid
    CHECK (effort IN ('none', 'low', 'medium', 'high', 'unknown'));

-- 2. Replace the unique constraint to include effort as a grouping dimension.
--    The existing constraint name follows the Supabase auto-generated pattern
--    from migration 014 (surface addition). Drop it, then recreate with effort.
ALTER TABLE daily_rollups
  DROP CONSTRAINT IF EXISTS daily_rollups_pkey;
ALTER TABLE daily_rollups
  DROP CONSTRAINT IF EXISTS daily_rollups_device_id_bucket_day_provider_model_repo_id_g_key;

ALTER TABLE daily_rollups
  ADD CONSTRAINT daily_rollups_pkey
    PRIMARY KEY (device_id, bucket_day, provider, model, repo_id, git_branch, surface, effort);

-- 3. Add primary_effort to session_summaries
ALTER TABLE session_summaries
  ADD COLUMN primary_effort TEXT DEFAULT NULL;

ALTER TABLE session_summaries
  ADD CONSTRAINT session_summaries_primary_effort_valid
    CHECK (primary_effort IS NULL OR primary_effort IN ('none', 'low', 'medium', 'high', 'unknown'));

-- 4. New RPC: dashboard_cost_by_effort
CREATE FUNCTION public.dashboard_cost_by_effort(
    p_device_ids  TEXT[],
    p_bucket_from DATE,
    p_bucket_to   DATE,
    p_surfaces    TEXT[] DEFAULT NULL
)
RETURNS TABLE (
    effort                TEXT,
    cost_cents            NUMERIC,
    cost_cents_ingested   NUMERIC,
    input_tokens          BIGINT,
    output_tokens         BIGINT,
    reasoning_tokens      BIGINT,
    message_count         BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        effort,
        SUM(cost_cents_effective)        AS cost_cents,
        SUM(cost_cents_ingested)         AS cost_cents_ingested,
        SUM(input_tokens)::BIGINT        AS input_tokens,
        SUM(output_tokens)::BIGINT       AS output_tokens,
        SUM(reasoning_tokens)::BIGINT    AS reasoning_tokens,
        SUM(message_count)::BIGINT       AS message_count
    FROM daily_rollups
    WHERE device_id = ANY(p_device_ids)
      AND bucket_day BETWEEN p_bucket_from AND p_bucket_to
      AND (p_surfaces IS NULL OR cardinality(p_surfaces) = 0
           OR surface = ANY(p_surfaces))
    GROUP BY effort;
$$;
