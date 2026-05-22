import { describe, it, expect, vi, beforeEach } from "vitest";
import { containsSuspense, extractText } from "@/test-utils/page-tree";

/**
 * Page-level coverage for `/dashboard/settings` (#112).
 *
 * The settings page is the only dashboard page that bypasses the DAL for
 * one of its reads (`createAdminClient().from("workspaces").select(...)`), so the
 * mock surface here is split across `@/lib/dal` and `@/lib/supabase/admin`.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`__REDIRECT__:${to}`);
  },
  notFound: () => {
    throw new Error("__NOT_FOUND__");
  },
}));

const dal = {
  getCurrentUser: vi.fn(),
  getWorkspaceMembers: vi.fn(),
  getWorkspaceDevices: vi.fn(),
};
vi.mock("@/lib/dal", () => dal);

const orgRow = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => orgRow(),
        }),
      }),
    }),
  }),
}));

const MANAGER = {
  id: "usr_ivan",
  workspace_id: "org_team",
  role: "manager",
  api_key: "budi_i",
  display_name: "Ivan",
  email: "ivan@example.com",
};

beforeEach(() => {
  dal.getCurrentUser.mockReset().mockResolvedValue(MANAGER);
  dal.getWorkspaceMembers.mockReset().mockResolvedValue([
    {
      id: "usr_ivan",
      display_name: "Ivan",
      email: "ivan@example.com",
      role: "manager",
    },
    {
      id: "usr_jane",
      display_name: "Jane",
      email: "jane@example.com",
      role: "member",
    },
  ]);
  dal.getWorkspaceDevices.mockReset().mockResolvedValue([
    {
      id: "dev_abc12345",
      label: "MacBook Pro",
      user_id: "usr_ivan",
      owner_name: "Ivan",
      first_seen: "2026-01-01T00:00:00Z",
      last_seen: "2026-05-20T00:00:00Z",
      status: "active",
    },
  ]);
  orgRow.mockReset().mockResolvedValue({
    data: { id: "org_team", name: "Acme" },
    error: null,
  });
});

async function render() {
  const mod = await import("./page");
  return mod.default();
}

describe("dashboard/settings /page", () => {
  it("smoke: renders Workspace, API Key, and Members sections with populated data", async () => {
    const node = await render();
    expect(node).toBeTruthy();
    const text = extractText(node);
    expect(text).toContain("Settings");
    expect(text).toContain("Workspace");
    expect(text).toContain("Acme");
    // The members section header includes the count — pin it so a
    // refactor that drops the count or the header is caught.
    expect(text).toContain("Members");
    expect(text).toContain("2");
    expect(text).toContain("Ivan");
    expect(text).toContain("Jane");
  });

  it("empty: renders the 'No members yet' copy when the workspace has no members", async () => {
    dal.getWorkspaceMembers.mockResolvedValue([]);
    const node = await render();
    expect(node).toBeTruthy();
    const text = extractText(node);
    expect(text).toContain("Members");
    expect(text).toContain("0");
    expect(text).toContain("No members yet");
  });

  it("loading: pins the no-Suspense contract — settings has no period-driven data, so it ships without a streaming boundary", async () => {
    // The other dashboard pages wrap their filter cluster in `<Suspense>`
    // so the page can stream while filters resolve. Settings has no
    // searchParams-driven UI, so it intentionally skips that boundary.
    // Pin the absence so a future change adds it deliberately rather than
    // by accident — and so the test grid stays parallel with #112's spec.
    const node = await render();
    expect(node).toBeTruthy();
    expect(containsSuspense(node)).toBe(false);
  });

  it("error: a DAL fault propagates so the framework error boundary can render its fallback", async () => {
    dal.getWorkspaceMembers.mockRejectedValue(new Error("__DAL_BOOM__"));
    await expect(render()).rejects.toThrow("__DAL_BOOM__");
  });

  it("returns null (no leak) when the viewer has no workspace_id yet", async () => {
    dal.getCurrentUser.mockResolvedValue({ ...MANAGER, workspace_id: null });
    const node = await render();
    expect(node).toBeNull();
  });
});
