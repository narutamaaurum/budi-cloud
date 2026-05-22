-- Ticket provenance marker (#355).
--
-- The daemon ships `ticket_source` on both DailyRollupRecord and
-- SessionSummaryRecord — a provenance tag ("branch" or "branch_numeric")
-- indicating how the ticket ID was extracted from the git branch name.
-- Without this column the field was silently discarded at ingest.
--
-- NULLABLE because older daemons don't emit it. Capped at 32 chars —
-- real values are short enum-like strings well under this limit.

ALTER TABLE daily_rollups ADD COLUMN ticket_source TEXT;

ALTER TABLE daily_rollups
  ADD CONSTRAINT daily_rollups_ticket_source_length
    CHECK (ticket_source IS NULL OR length(ticket_source) <= 32);

ALTER TABLE session_summaries ADD COLUMN ticket_source TEXT;

ALTER TABLE session_summaries
  ADD CONSTRAINT session_summaries_ticket_source_length
    CHECK (ticket_source IS NULL OR length(ticket_source) <= 32);
