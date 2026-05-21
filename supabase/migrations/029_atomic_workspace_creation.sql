-- #371: Make workspace creation atomic.
--
-- createWorkspace() and createDefaultWorkspace() ran two separate
-- Supabase calls (INSERT workspace, UPDATE user). If step 1 succeeded
-- but step 2 failed, an orphaned workspace was left with no owner.
-- This RPC wraps both in a single transaction so they roll back together.

CREATE OR REPLACE FUNCTION public.create_workspace_atomic(
    p_workspace_id TEXT,
    p_name         TEXT,
    p_user_id      TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_workspace_id IS NULL OR p_name IS NULL OR p_user_id IS NULL THEN
        RAISE EXCEPTION 'create_workspace_atomic: all parameters are required';
    END IF;

    INSERT INTO workspaces (id, name) VALUES (p_workspace_id, p_name);

    UPDATE users
       SET workspace_id = p_workspace_id,
           role         = 'manager'
     WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION create_workspace_atomic(TEXT, TEXT, TEXT) FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE 'GRANT EXECUTE ON FUNCTION create_workspace_atomic(TEXT, TEXT, TEXT) TO service_role';
    END IF;
END
$$;
