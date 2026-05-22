-- #370: Tag rollups — ingest, storage, and dashboard RPCs
--
-- The budi daemon (post budi#888) syncs per-day tag rollups from local
-- message-level tags. This migration adds the cloud-side table to receive
-- those rollups via the sync envelope, plus the RPCs the dashboard needs
-- for tag breakdown, tag key discovery, and tag trend charts.

CREATE TABLE public.tag_rollups (
  device_id            TEXT           NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  bucket_day           DATE           NOT NULL,
  tag_key              TEXT           NOT NULL,
  tag_value            TEXT           NOT NULL,
  message_count        BIGINT         NOT NULL DEFAULT 0,
  cost_cents_effective NUMERIC(12,4)  NOT NULL DEFAULT 0,
  synced_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),

  PRIMARY KEY (device_id, bucket_day, tag_key, tag_value)
);

-- Non-negative metrics (matches pattern from 016_metric_range_checks.sql)
ALTER TABLE tag_rollups
  ADD CONSTRAINT chk_tag_rollups_message_count CHECK (message_count >= 0),
  ADD CONSTRAINT chk_tag_rollups_cost CHECK (cost_cents_effective >= 0);

-- String length caps (matches pattern from 018_string_length_checks.sql)
ALTER TABLE tag_rollups
  ADD CONSTRAINT chk_tag_rollups_tag_key_len CHECK (length(tag_key) <= 64),
  ADD CONSTRAINT chk_tag_rollups_tag_value_len CHECK (length(tag_value) <= 256);

CREATE INDEX idx_tag_rollups_device_bucket
  ON tag_rollups (device_id, bucket_day);

-- Stub roles idempotently for CI (same pattern as 027_window_summaries.sql)
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END $$;

GRANT SELECT ON public.tag_rollups TO anon;
GRANT SELECT ON public.tag_rollups TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tag_rollups TO service_role;

ALTER TABLE public.tag_rollups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role has full access to tag_rollups"
  ON public.tag_rollups
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Users can read workspace tag_rollups"
  ON public.tag_rollups FOR SELECT
  TO authenticated
  USING (
    device_id IN (
      SELECT d.id FROM devices d
      JOIN users u ON d.user_id = u.id
      WHERE u.workspace_id = (
        SELECT workspace_id FROM users WHERE id = auth.uid()::text
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Dashboard RPCs
-- ---------------------------------------------------------------------------

-- Tag keys available for filtering in a time range.
CREATE OR REPLACE FUNCTION dashboard_tag_keys(
  p_device_ids TEXT[],
  p_bucket_from DATE,
  p_bucket_to   DATE,
  p_surfaces    TEXT[] DEFAULT NULL
)
RETURNS TABLE (
  tag_key         TEXT,
  distinct_values BIGINT
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t.tag_key,
    COUNT(DISTINCT t.tag_value) AS distinct_values
  FROM tag_rollups t
  WHERE t.device_id = ANY(p_device_ids)
    AND t.bucket_day BETWEEN p_bucket_from AND p_bucket_to
  GROUP BY t.tag_key
  ORDER BY distinct_values DESC;
$$;

-- Tag value breakdown for a given key (e.g. tool usage distribution).
CREATE OR REPLACE FUNCTION dashboard_tag_breakdown(
  p_device_ids TEXT[],
  p_bucket_from DATE,
  p_bucket_to   DATE,
  p_tag_key     TEXT,
  p_surfaces    TEXT[] DEFAULT NULL
)
RETURNS TABLE (
  tag_value     TEXT,
  message_count BIGINT,
  cost_cents    NUMERIC
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t.tag_value,
    SUM(t.message_count)::BIGINT        AS message_count,
    SUM(t.cost_cents_effective)          AS cost_cents
  FROM tag_rollups t
  WHERE t.device_id = ANY(p_device_ids)
    AND t.bucket_day BETWEEN p_bucket_from AND p_bucket_to
    AND t.tag_key = p_tag_key
  GROUP BY t.tag_value
  ORDER BY message_count DESC;
$$;

-- Tag value trend over time for a given key.
CREATE OR REPLACE FUNCTION dashboard_tag_trend(
  p_device_ids TEXT[],
  p_bucket_from DATE,
  p_bucket_to   DATE,
  p_tag_key     TEXT,
  p_surfaces    TEXT[] DEFAULT NULL
)
RETURNS TABLE (
  bucket_day    DATE,
  tag_value     TEXT,
  message_count BIGINT,
  cost_cents    NUMERIC
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t.bucket_day,
    t.tag_value,
    SUM(t.message_count)::BIGINT        AS message_count,
    SUM(t.cost_cents_effective)          AS cost_cents
  FROM tag_rollups t
  WHERE t.device_id = ANY(p_device_ids)
    AND t.bucket_day BETWEEN p_bucket_from AND p_bucket_to
    AND t.tag_key = p_tag_key
  GROUP BY t.bucket_day, t.tag_value
  ORDER BY t.bucket_day, message_count DESC;
$$;
