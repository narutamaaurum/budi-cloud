-- #359: Periodic cleanup for the rate_limits table. Old fixed-window buckets
-- accumulate forever (see migration 017 header comment); this function
-- deletes rows whose window has long expired so the table stays trim.
--
-- Called daily by the Vercel cron at /api/cron/rate-limits-cleanup.

CREATE OR REPLACE FUNCTION rate_limits_cleanup()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_deleted INTEGER;
BEGIN
    DELETE FROM rate_limits
    WHERE window_start < now() - interval '24 hours';

    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION rate_limits_cleanup() FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE 'GRANT EXECUTE ON FUNCTION rate_limits_cleanup() TO service_role';
    END IF;
END
$$;
