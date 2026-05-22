-- #349: Prevent duplicate sessions across devices for the same user.
--
-- session_summaries currently has PK (device_id, session_id). Since session
-- UUIDs are globally unique (daemon-generated v4/v7), the composite PK
-- allows the same session to be inserted under multiple device_ids when the
-- daemon re-initializes — inflating every dashboard aggregate.
--
-- This migration:
--   1. Deduplicates existing session rows (keeps latest synced_at per session_id)
--   2. Rebuilds the PK on session_id alone
--   3. Cleans up orphaned data from migrated devices (#351)
--
-- PK rebuild follows the incident-2026-05-22 pattern: aggregate into temp,
-- TRUNCATE, rebuild PK on the empty table, backfill.

-- ============================================================
-- 1. Session dedup + PK rebuild
-- ============================================================

-- Column list for session_summaries, excluding the generated column
-- `last_active_at` (migration 026) which PostgreSQL recomputes on insert.
-- Ordered: 001 base → 006 vitals → 009 main_model → 014 surface →
-- 019 dual cost → 023 title → 033 end_reason/composer_mode →
-- 038 agent_version → 039 ticket_source → 043 primary_effort.
--
-- If a future migration adds a column before this one ships, add it here.

CREATE TEMP TABLE _sessions_dedup AS
SELECT DISTINCT ON (session_id)
    device_id, session_id, provider, started_at, ended_at, duration_ms,
    repo_id, git_branch, ticket, message_count,
    total_input_tokens, total_output_tokens, synced_at,
    -- 006
    vital_context_drag_state, vital_context_drag_metric,
    vital_cache_efficiency_state, vital_cache_efficiency_metric,
    vital_thrashing_state, vital_thrashing_metric,
    vital_cost_acceleration_state, vital_cost_acceleration_metric,
    vital_overall_state,
    -- 009
    main_model,
    -- 014
    surface,
    -- 019 (total_cost_cents renamed → total_cost_cents_effective)
    total_cost_cents_effective, total_cost_cents_ingested,
    -- 023
    title,
    -- 033
    end_reason, composer_mode,
    -- 038
    agent_version,
    -- 039
    ticket_source,
    -- 043
    primary_effort
FROM session_summaries
ORDER BY session_id, synced_at DESC;

-- Drop old composite PK.
ALTER TABLE session_summaries DROP CONSTRAINT session_summaries_pkey;

-- Clear the table so the new PK can be added without conflict.
-- Must come BEFORE the new PK constraint (incident 2026-05-22).
TRUNCATE session_summaries;

-- New PK: session_id alone — globally unique by construction.
ALTER TABLE session_summaries ADD PRIMARY KEY (session_id);

-- Backfill from deduplicated snapshot.
INSERT INTO session_summaries (
    device_id, session_id, provider, started_at, ended_at, duration_ms,
    repo_id, git_branch, ticket, message_count,
    total_input_tokens, total_output_tokens, synced_at,
    vital_context_drag_state, vital_context_drag_metric,
    vital_cache_efficiency_state, vital_cache_efficiency_metric,
    vital_thrashing_state, vital_thrashing_metric,
    vital_cost_acceleration_state, vital_cost_acceleration_metric,
    vital_overall_state,
    main_model, surface,
    total_cost_cents_effective, total_cost_cents_ingested,
    title, end_reason, composer_mode,
    agent_version, ticket_source, primary_effort
) SELECT * FROM _sessions_dedup;

DROP TABLE _sessions_dedup;

-- ============================================================
-- 2. Clean up orphaned rows from migrated devices
-- ============================================================
-- Before #351, daemon re-inits created new device_ids without reassigning
-- historical rows. Post-#351, migration reassigns child rows and sets
-- migrated_to on the old device — any rows still pointing at a migrated
-- device are ghosts from partial migrations or pre-#351 leftovers.

DELETE FROM daily_rollups
WHERE device_id IN (SELECT id FROM devices WHERE migrated_to IS NOT NULL);

DELETE FROM window_summaries
WHERE device_id IN (SELECT id FROM devices WHERE migrated_to IS NOT NULL);

DELETE FROM tag_rollups
WHERE device_id IN (SELECT id FROM devices WHERE migrated_to IS NOT NULL);
