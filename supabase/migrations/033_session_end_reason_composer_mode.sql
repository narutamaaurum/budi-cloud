-- Per-session metadata: end_reason and composer_mode (#361).
--
-- The daemon's `sessions` table tracks how each session ended
-- (`end_reason`: user_stop, context_exhausted, error, crash, …) and
-- whether the session ran in normal chat vs agent mode (`composer_mode`:
-- normal, agent, …). Surfacing these in the cloud enables "how do
-- sessions end" and "agent vs chat cost" dashboard analytics.
--
-- Both columns are NULLABLE because older daemons (pre budi#885) don't
-- emit them and the dashboard degrades gracefully (renders a dash).
-- Per ADR-0083 §1 these are opaque metadata labels, not prompts or
-- file paths.

ALTER TABLE session_summaries ADD COLUMN end_reason TEXT;
ALTER TABLE session_summaries ADD COLUMN composer_mode TEXT;

ALTER TABLE session_summaries
  ADD CONSTRAINT session_summaries_end_reason_length
    CHECK (end_reason IS NULL OR length(end_reason) <= 64);

ALTER TABLE session_summaries
  ADD CONSTRAINT session_summaries_composer_mode_length
    CHECK (composer_mode IS NULL OR length(composer_mode) <= 32);
