-- Remove `role` from daily_rollups PK (#354).
--
-- The role column (assistant / user / system) is part of the 8-column
-- composite PK but no RPC, DAL query, or dashboard page ever groups or
-- filters by it — every function SUMs across all roles implicitly.
-- Dropping it halves-to-thirds the row count with zero user-facing impact.
--
-- Strategy: create a temp table with the aggregated shape, truncate the
-- original, rebuild the PK without role, backfill from temp, then drop
-- the role column and its CHECK constraint.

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

-- 3. Drop the role column and its CHECK constraint.
ALTER TABLE daily_rollups
    DROP CONSTRAINT IF EXISTS daily_rollups_role_length,
    DROP COLUMN role;

-- 4. Rebuild PK without role.
ALTER TABLE daily_rollups
    ADD CONSTRAINT daily_rollups_pkey PRIMARY KEY (
        device_id, bucket_day, provider, model, repo_id, git_branch, surface
    );

-- 5. Truncate and backfill from the aggregated temp table.
TRUNCATE daily_rollups;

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
