-- Remove `role` from daily_rollups PK (#354).
--
-- The role column (assistant / user / system) is part of the 8-column
-- composite PK but no RPC, DAL query, or dashboard page ever groups or
-- filters by it — every function SUMs across all roles implicitly.
-- Dropping it halves-to-thirds the row count with zero user-facing impact.
--
-- Strategy: aggregate existing rows into a temp table summing across roles,
-- truncate the original, drop role, rebuild the PK on the empty table, then
-- backfill from temp. Ordering matters: the new PK must be added *after*
-- TRUNCATE, otherwise the post-DROP-role rows in the original table are
-- duplicates by the new key (incident: 2026-05-22, where the truncate ran
-- after the PK rebuild and the rebuild died on a real prod collision).

BEGIN;

-- 1. Aggregate existing rows into a temp table, summing across roles.
CREATE TEMP TABLE _dr_agg AS
SELECT
    device_id,
    bucket_day,
    provider,
    model,
    repo_id,
    git_branch,
    surface,
    ticket,
    ticket_source,
    SUM(message_count)::integer           AS message_count,
    SUM(input_tokens)::bigint             AS input_tokens,
    SUM(output_tokens)::bigint            AS output_tokens,
    SUM(cache_creation_tokens)::bigint    AS cache_creation_tokens,
    SUM(cache_read_tokens)::bigint        AS cache_read_tokens,
    SUM(cost_cents_ingested)::numeric(12,4)  AS cost_cents_ingested,
    SUM(cost_cents_effective)::numeric(12,4) AS cost_cents_effective,
    MAX(synced_at)                         AS synced_at
FROM daily_rollups
GROUP BY device_id, bucket_day, provider, model, repo_id, git_branch, surface, ticket, ticket_source;

-- 2. Drop the old PK (which includes role).
ALTER TABLE daily_rollups DROP CONSTRAINT daily_rollups_pkey;

-- 3. Empty the table *before* rebuilding the PK. Without this, rows that
--    differ only by `role` collide on the new key and PK creation aborts.
TRUNCATE daily_rollups;

-- 4. Drop the role column and its CHECK constraint.
ALTER TABLE daily_rollups
    DROP CONSTRAINT IF EXISTS daily_rollups_role_length,
    DROP COLUMN role;

-- 5. Rebuild PK without role (table is empty — creation is instant and
--    cannot fail on duplicates).
ALTER TABLE daily_rollups
    ADD CONSTRAINT daily_rollups_pkey PRIMARY KEY (
        device_id, bucket_day, provider, model, repo_id, git_branch, surface
    );

-- 6. Backfill from the aggregated temp table.
INSERT INTO daily_rollups (
    device_id, bucket_day, provider, model, repo_id, git_branch, surface,
    ticket, ticket_source,
    message_count, input_tokens, output_tokens,
    cache_creation_tokens, cache_read_tokens,
    cost_cents_ingested, cost_cents_effective,
    synced_at
)
SELECT
    device_id, bucket_day, provider, model, repo_id, git_branch, surface,
    ticket, ticket_source,
    message_count, input_tokens, output_tokens,
    cache_creation_tokens, cache_read_tokens,
    cost_cents_ingested, cost_cents_effective,
    synced_at
FROM _dr_agg;

DROP TABLE _dr_agg;

COMMIT;
