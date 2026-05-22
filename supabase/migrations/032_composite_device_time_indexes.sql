-- #362: Add composite (device_id, time) indexes to all data tables
--
-- Every dashboard RPC filters on device_id = ANY(p_device_ids) AND
-- bucket_day/started_at BETWEEN ..., but only single-column time indexes
-- exist. These composite indexes let Postgres satisfy both predicates in
-- a single index scan instead of filtering after a full-table scan.

CREATE INDEX idx_daily_rollups_device_bucket
  ON daily_rollups (device_id, bucket_day);

CREATE INDEX idx_session_summaries_device_started
  ON session_summaries (device_id, started_at);

CREATE INDEX idx_window_summaries_device_started
  ON window_summaries (device_id, started_at);

-- Partial index for throttle queries that filter hit_rate_limit = TRUE
CREATE INDEX idx_window_summaries_device_hit_started
  ON window_summaries (device_id, started_at)
  WHERE hit_rate_limit = TRUE;
