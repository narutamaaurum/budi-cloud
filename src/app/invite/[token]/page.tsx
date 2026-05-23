import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { randomBytes } from "crypto";
import { CrossWorkspaceSwitch } from "./cross-workspace-switch";

export const dynamic = "force-dynamic";

const RATE_LIMIT = { limit: 10, windowSeconds: 60 } as const;

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  // IP-based rate limit — 10 req/min is generous for a human clicking a
  // link but blocks automated token scanning.
  const headersList = await headers();
  const ipLimit = await rateLimit(
    `invite:ip:${clientIp(headersList)}`,
    RATE_LIMIT
  );
  if (!ipLimit.success) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-xl font-bold text-heading">Too Many Requests</h1>
          <p className="mt-2 text-label">
            Please wait a moment before trying again.
          </p>
        </div>
      </main>
    );
  }

  const admin = createAdminClient();

  // Validate the invite token
  const { data: invite } = await admin
    .from("invite_tokens")
    .select("id, workspace_id, role, created_by, expires_at")
    .eq("id", token)
    .single();

  if (!invite) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-xl font-bold text-heading">Invalid Invite</h1>
          <p className="mt-2 text-label">This invite link is invalid.</p>
        </div>
      </main>
    );
  }

  if (new Date(invite.expires_at) < new Date()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <h1 className="text-xl font-bold text-heading">Expired</h1>
          <p className="mt-2 text-label">
            This invite link has expired. Ask your manager for a new one.
          </p>
        </div>
      </main>
    );
  }

  // Check if user is authenticated
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) {
    // Redirect to login with return URL
    redirect(`/login?next=/invite/${token}`);
  }

  // Check if user already exists
  const { data: existingUser } = await admin
    .from("users")
    .select("id, workspace_id, role")
    .eq("id", authUser.id)
    .single();

  if (existingUser?.workspace_id) {
    // User already in a workspace
    if (existingUser.workspace_id === invite.workspace_id) {
      // Re-click by an already-joined member is idempotent.
      await admin
        .from("invite_redemptions")
        .upsert(
          { token_id: token, user_id: authUser.id },
          { onConflict: "token_id,user_id", ignoreDuplicates: true }
        );
      const { data: ws } = await admin
        .from("workspaces")
        .select("name")
        .eq("id", invite.workspace_id)
        .single();
      const wsName = ws?.name ?? "this workspace";
      redirect(
        `/dashboard?joined=${encodeURIComponent(wsName)}&role=${encodeURIComponent(existingUser.role)}`
      );
    }

    // Cross-workspace click: surface an explicit switch path. A manager
    // switching out would orphan their current workspace, so they get a
    // refusal instead of a switch button.
    const [{ data: currentWorkspace }, { data: targetWorkspace }] =
      await Promise.all([
        admin
          .from("workspaces")
          .select("id, name")
          .eq("id", existingUser.workspace_id)
          .single(),
        admin
          .from("workspaces")
          .select("id, name")
          .eq("id", invite.workspace_id)
          .single(),
      ]);

    const currentWorkspaceName =
      currentWorkspace?.name ?? existingUser.workspace_id;
    const targetWorkspaceName = targetWorkspace?.name ?? invite.workspace_id;

    if (existingUser.role === "manager") {
      return (
        <main className="flex min-h-screen items-center justify-center bg-background p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-background p-6 text-center shadow-xl">
            <h1 className="text-xl font-bold text-heading">
              Already in a Workspace
            </h1>
            <p className="mt-3 text-sm text-label">
              You manage <strong>{currentWorkspaceName}</strong>, so you
              can&rsquo;t switch into <strong>{targetWorkspaceName}</strong>{" "}
              directly. Delete <strong>{currentWorkspaceName}</strong> first (or
              hand off ownership), then re-click this invite.
            </p>
            <a
              href="/dashboard"
              className="mt-5 inline-block rounded-lg border border-border bg-overlay px-4 py-2 text-sm font-medium text-label hover:bg-overlay-hover"
            >
              Back to dashboard
            </a>
          </div>
        </main>
      );
    }

    return (
      <CrossWorkspaceSwitch
        token={token}
        currentWorkspaceName={currentWorkspaceName}
        targetWorkspaceId={invite.workspace_id}
        targetWorkspaceName={targetWorkspaceName}
      />
    );
  }

  // Join the workspace
  if (existingUser) {
    // User exists but has no workspace
    await admin
      .from("users")
      .update({ workspace_id: invite.workspace_id, role: invite.role })
      .eq("id", authUser.id);
  } else {
    // New user
    const apiKey = `budi_${randomBytes(24).toString("base64url")}`;
    const displayName =
      authUser.user_metadata?.full_name ||
      authUser.user_metadata?.name ||
      authUser.email?.split("@")[0] ||
      "User";

    await admin.from("users").insert({
      id: authUser.id,
      workspace_id: invite.workspace_id,
      role: invite.role,
      api_key: apiKey,
      display_name: displayName,
      email: authUser.email,
    });
  }

  // Record the redemption. `invite_redemptions` is now the source of truth
  // for "who joined via this token" — the token itself stays valid for other
  // teammates until it expires. Idempotent on (token, user) so a re-click by
  // the same user is a no-op.
  const [, { data: ws }, { data: inviter }] = await Promise.all([
    admin
      .from("invite_redemptions")
      .upsert(
        { token_id: token, user_id: authUser.id },
        { onConflict: "token_id,user_id", ignoreDuplicates: true }
      ),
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

  const qs = new URLSearchParams({
    joined: ws?.name ?? "this workspace",
    role: invite.role,
  });
  if (inviter?.display_name) {
    qs.set("inviter", inviter.display_name);
  }
  redirect(`/dashboard?${qs.toString()}`);
}
