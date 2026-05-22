-- #366: Tighten window_summaries GRANT and add RLS scoping for authenticated
--
-- The authenticated role was granted INSERT/UPDATE/DELETE on window_summaries
-- but only the ingest API (service_role) writes to this table. RLS currently
-- blocks those operations (no matching policy), but the overly broad GRANT
-- is a latent risk if someone adds an authenticated policy later.
--
-- This migration:
--   1. Revokes INSERT/UPDATE/DELETE from authenticated (SELECT stays).
--   2. Adds a workspace-scoped RLS SELECT policy for authenticated, matching
--      the pattern used by daily_rollups and session_summaries.

-- Stub roles idempotently for CI / shadow-apply (same pattern as 027, 030).
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END $$;

-- 1. Revoke write privileges from authenticated.
REVOKE INSERT, UPDATE, DELETE ON public.window_summaries FROM authenticated;

-- 2. Add workspace-scoped SELECT policy for authenticated users.
CREATE POLICY "Users can read workspace window_summaries"
  ON public.window_summaries
  FOR SELECT
  TO authenticated
  USING (
    device_id IN (
      SELECT d.id FROM devices d
      JOIN users u ON d.user_id = u.id
      WHERE u.workspace_id IN (
        SELECT workspace_id FROM users
        WHERE id = auth.uid()::text
      )
    )
  );
