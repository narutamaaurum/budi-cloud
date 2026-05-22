-- #360: Seed model_aliases with common Claude models.
--
-- The `model_aliases` table was created in 019 but never seeded. The
-- pricing engine already uses it to match price-list rows against
-- daily_rollups; this seed also lets `formatModelName()` resolve wire
-- IDs to human-readable display names — unifying the two normalization
-- paths described in issue #360.
--
-- `ON CONFLICT … DO UPDATE` makes the migration idempotent: if an
-- operator or future migration already inserted a row, we overwrite
-- `patterns` with the canonical set rather than failing.

INSERT INTO model_aliases (display_name, patterns) VALUES
    ('Claude Sonnet 4',   ARRAY['claude-sonnet-4']),
    ('Claude Sonnet 4.5', ARRAY['claude-sonnet-4-5']),
    ('Claude Opus 4',     ARRAY['claude-opus-4']),
    ('Claude Opus 4.5',   ARRAY['claude-opus-4-5']),
    ('Claude Opus 4.6',   ARRAY['claude-opus-4-6']),
    ('Claude Opus 4.7',   ARRAY['claude-opus-4-7']),
    ('Claude Haiku 3.5',  ARRAY['claude-haiku-3-5']),
    ('Claude Haiku 4.5',  ARRAY['claude-haiku-4-5'])
ON CONFLICT (display_name) DO UPDATE
    SET patterns   = EXCLUDED.patterns,
        updated_at = now();
