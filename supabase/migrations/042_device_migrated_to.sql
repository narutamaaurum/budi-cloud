-- #351: Track device migrations so same-label re-registrations reassign
-- historical data instead of creating duplicates.
ALTER TABLE devices ADD COLUMN migrated_to TEXT;
