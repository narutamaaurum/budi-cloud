import Link from "next/link";
import {
  getCurrentUser,
  getWorkspaceMembers,
  getWorkspaceDevices,
} from "@/lib/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/responsive-table";
import { ApiKeySection } from "./api-key-section";
import { CopyButton } from "./copy-button";
import { InviteSection } from "./invite-section";
import { DangerZone } from "./danger-zone";
import { RoleCell } from "./role-cell";
import { RemoveMemberCell } from "./remove-member-cell";
import { DeviceManagement } from "./device-management";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user?.workspace_id) return null;

  const admin = createAdminClient();
  const { data: workspace } = await admin
    .from("workspaces")
    .select("id, name")
    .eq("id", user.workspace_id)
    .single();

  const [members, devices] = await Promise.all([
    getWorkspaceMembers(user.workspace_id),
    getWorkspaceDevices(user),
  ]);
  const canEditRoles = user.role === "manager";
  type Member = (typeof members)[number];
  const memberColumns: ResponsiveColumn<Member>[] = [
    {
      key: "name",
      header: "Name",
      cellClassName: "text-label",
      render: (m) => m.display_name || "-",
    },
    {
      key: "email",
      header: "Email",
      cellClassName: "text-label",
      render: (m) => m.email || "-",
    },
    {
      key: "role",
      header: "Role",
      render: (m) => (
        <RoleCell userId={m.id} initialRole={m.role} canEdit={canEditRoles} />
      ),
    },
    ...(canEditRoles
      ? [
          {
            key: "actions" as const,
            header: "",
            cellClassName: "text-right",
            render: (m: Member) => (
              <RemoveMemberCell
                userId={m.id}
                displayName={m.display_name}
                email={m.email}
                isSelf={m.id === user.id}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Workspace</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-label">Name</dt>
              <dd className="text-label">{workspace?.name ?? "-"}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-label">Workspace ID</dt>
              <dd className="flex items-center gap-1 font-mono text-xs text-label">
                <span>{user.workspace_id}</span>
                <CopyButton
                  value={user.workspace_id}
                  label="Copy Workspace ID"
                />
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <ApiKeySection apiKey={user.api_key} />

      <Card>
        <CardHeader>
          <CardTitle>Members ({members.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-sm text-muted">No members yet</p>
          ) : (
            <ResponsiveTable
              columns={memberColumns}
              rows={members}
              rowKey={(m) => m.id}
              mobileItemClassName="space-y-1 py-3"
              mobileCard={(m) => (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-label">
                      {m.display_name || "-"}
                    </span>
                    <div className="flex items-center gap-2">
                      <RoleCell
                        userId={m.id}
                        initialRole={m.role}
                        canEdit={canEditRoles}
                      />
                      {canEditRoles && (
                        <RemoveMemberCell
                          userId={m.id}
                          displayName={m.display_name}
                          email={m.email}
                          isSelf={m.id === user.id}
                        />
                      )}
                    </div>
                  </div>
                  {m.email && (
                    <p className="truncate text-xs text-muted">{m.email}</p>
                  )}
                </>
              )}
            />
          )}
          <p className="mt-3 text-xs text-muted">
            <span className="font-medium text-label">Manager</span> &mdash; sees
            all workspace data, manages billing, settings, and invites.{" "}
            <span className="font-medium text-label">Member</span> &mdash; sees
            only their own devices and sessions.
          </p>
        </CardContent>
      </Card>

      {user.role === "manager" && <InviteSection />}

      {user.role === "manager" && (
        <Card>
          <CardHeader>
            <CardTitle>Pricing</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-label">
              Upload and manage your negotiated price lists. The active list
              overrides the daemon&apos;s ingested costs.
            </p>
            <Link
              href="/dashboard/settings/pricing"
              className="inline-block rounded-lg bg-overlay-hover px-4 py-2 text-sm font-medium text-label transition-colors hover:bg-overlay-hover"
            >
              Manage pricing
            </Link>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Devices ({devices.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <DeviceManagement devices={devices} userRole={user.role} />
        </CardContent>
      </Card>

      <DangerZone userRole={user.role} workspaceName={workspace?.name ?? ""} />
    </div>
  );
}
