import { createAdminClient } from "@/lib/supabase/admin";
import { isInvitePath } from "@/lib/auth-redirect";
import LoginForm, { type InvitePreview } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : null;

  let invite: InvitePreview | null = null;

  if (isInvitePath(next)) {
    const token = next.replace("/invite/", "");
    if (token) {
      invite = await fetchInvitePreview(token);
    }
  }

  return <LoginForm invite={invite} />;
}

async function fetchInvitePreview(
  token: string
): Promise<InvitePreview | null> {
  try {
    const admin = createAdminClient();

    const { data: invite } = await admin
      .from("invite_tokens")
      .select("workspace_id, role, created_by, expires_at")
      .eq("id", token)
      .single();

    if (!invite) return null;
    if (new Date(invite.expires_at) < new Date()) return null;

    const [{ data: workspace }, { data: inviter }] = await Promise.all([
      admin
        .from("workspaces")
        .select("name")
        .eq("id", invite.workspace_id)
        .single(),
      admin
        .from("users")
        .select("display_name")
        .eq("id", invite.created_by)
        .single(),
    ]);

    return {
      workspaceName: workspace?.name ?? "a workspace",
      inviterName: inviter?.display_name ?? "A teammate",
      role: invite.role,
    };
  } catch {
    return null;
  }
}
