import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

const authUserId = { value: null as string | null };
const fakeUsers: Row[] = [];

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: authUserId.value ? { id: authUserId.value } : null },
      }),
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      void table;
      return {
        select: () => ({
          eq: (_col: string, _val: unknown) => ({
            single: async () => {
              const match = fakeUsers.find((u) => u.id === authUserId.value);
              return match
                ? { data: match, error: null }
                : { data: null, error: { message: "not found" } };
            },
            order: () =>
              Promise.resolve({
                data: fakeUsers,
                error: null,
              }),
          }),
        }),
      };
    },
  }),
}));

beforeEach(() => {
  authUserId.value = null;
  fakeUsers.length = 0;
});

describe("getCurrentUser", () => {
  it("returns the budi user for an authenticated session", async () => {
    authUserId.value = "usr_ivan";
    fakeUsers.push({
      id: "usr_ivan",
      workspace_id: "org_acme",
      role: "manager",
      api_key: "budi_i",
      display_name: "Ivan",
      email: "ivan@example.com",
    });

    const { getCurrentUser } = await import("./user");
    const user = await getCurrentUser();

    expect(user).toBeTruthy();
    expect(user?.id).toBe("usr_ivan");
    expect(user?.role).toBe("manager");
  });

  it("returns null for an unauthenticated session", async () => {
    authUserId.value = null;

    const { getCurrentUser } = await import("./user");
    const user = await getCurrentUser();

    expect(user).toBeNull();
  });
});

describe("getWorkspaceMembers", () => {
  it("returns members for a workspace", async () => {
    fakeUsers.push(
      {
        id: "usr_ivan",
        workspace_id: "org_acme",
        display_name: "Ivan",
        email: "ivan@example.com",
        role: "manager",
        created_at: "2026-01-01",
      },
      {
        id: "usr_pat",
        workspace_id: "org_acme",
        display_name: "Pat",
        email: "pat@example.com",
        role: "member",
        created_at: "2026-02-01",
      }
    );

    const { getWorkspaceMembers } = await import("./user");
    const members = await getWorkspaceMembers("org_acme");

    expect(members).toHaveLength(2);
  });
});
