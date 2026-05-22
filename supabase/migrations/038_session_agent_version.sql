-- Per-session agent version (#356).
--
-- The daemon derives `agent_version` for each session (latest assistant
-- message's agent version, added in budi#854) and sends it on
-- SessionSummaryRecord. This column stores that value so the dashboard
-- can show version distribution charts and upgrade timelines.
--
-- NULLABLE because older daemons (pre budi#854) don't emit it and the
-- dashboard degrades gracefully (renders a dash). Capped at 32 chars —
-- semver strings like "1.0.31" are well under this limit, with room for
-- pre-release tags.

ALTER TABLE session_summaries ADD COLUMN agent_version TEXT;

ALTER TABLE session_summaries
  ADD CONSTRAINT session_summaries_agent_version_length
    CHECK (agent_version IS NULL OR length(agent_version) <= 32);
