-- #358: Unify FK cascade policy on device-child tables
--
-- `window_summaries` already uses ON DELETE CASCADE for its device_id FK,
-- but `daily_rollups` and `session_summaries` do not. This means a bare
-- `DELETE FROM devices WHERE id = 'dev_xxx'` would cascade into
-- `window_summaries` but FK-violate on the other two.
--
-- Fix: drop and recreate the FK constraints with ON DELETE CASCADE so all
-- three device-child tables behave identically.
--
-- The `delete_workspace_cascade` function is also simplified: it no longer
-- needs to manually delete `session_summaries` and `daily_rollups` rows
-- before deleting `devices`, because the database now cascades them
-- automatically.

-- ============================================================
-- 1. Add ON DELETE CASCADE to daily_rollups and session_summaries
-- ============================================================

ALTER TABLE daily_rollups
  DROP CONSTRAINT daily_rollups_device_id_fkey,
  ADD  CONSTRAINT daily_rollups_device_id_fkey
       FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE;

ALTER TABLE session_summaries
  DROP CONSTRAINT session_summaries_device_id_fkey,
  ADD  CONSTRAINT session_summaries_device_id_fkey
       FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE;

-- ============================================================
-- 2. Simplify delete_workspace_cascade — remove manual child deletes
-- ============================================================

CREATE OR REPLACE FUNCTION public.delete_workspace_cascade(p_workspace_id TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_ids      TEXT[];
    v_users_deleted BIGINT;
BEGIN
    IF p_workspace_id IS NULL THEN
        RAISE EXCEPTION 'delete_workspace_cascade: p_workspace_id is required';
    END IF;

    SELECT COALESCE(array_agg(id), ARRAY[]::TEXT[])
      INTO v_user_ids
      FROM users
     WHERE workspace_id = p_workspace_id;

    -- device-child tables (daily_rollups, session_summaries,
    -- window_summaries) cascade automatically via ON DELETE CASCADE.
    DELETE FROM devices WHERE user_id = ANY(v_user_ids);

    DELETE FROM workspace_price_list_rows
     WHERE list_id IN (
         SELECT id FROM workspace_price_lists WHERE workspace_id = p_workspace_id
     );
    DELETE FROM workspace_price_lists       WHERE workspace_id = p_workspace_id;
    DELETE FROM workspace_pricing_defaults  WHERE workspace_id = p_workspace_id;
    DELETE FROM recalculation_runs          WHERE workspace_id = p_workspace_id;

    DELETE FROM invite_tokens WHERE workspace_id = p_workspace_id;

    DELETE FROM users WHERE workspace_id = p_workspace_id;
    GET DIAGNOSTICS v_users_deleted = ROW_COUNT;

    DELETE FROM workspaces WHERE id = p_workspace_id;

    RETURN v_users_deleted;
END;
$$;
