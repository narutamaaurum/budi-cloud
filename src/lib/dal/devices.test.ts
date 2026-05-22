import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;

class FakeSupabase {
  tables = new Map<string, Row[]>();

  from(name: string) {
    if (!this.tables.has(name)) this.tables.set(name, []);
    return new FakeQuery(this.tables, name);
  }

  seed(name: string, rows: Row[]) {
    this.tables.set(name, [...rows]);
  }

  rows(name: string): Row[] {
    return this.tables.get(name) ?? [];
  }
}

class FakeQuery {
  private filters: Array<(r: Row) => boolean> = [];

  constructor(
    private readonly tables: Map<string, Row[]>,
    private readonly table: string
  ) {}

  private get rows(): Row[] {
    return this.tables.get(this.table) ?? [];
  }

  select(_cols?: string) {
    return this;
  }

  eq(col: string, value: unknown) {
    this.filters.push((r) => r[col] === value);
    return this;
  }

  in(col: string, values: unknown[]) {
    const set = new Set(values);
    this.filters.push((r) => set.has(r[col]));
    return this;
  }

  is(col: string, value: unknown) {
    this.filters.push((r) => r[col] === value);
    return this;
  }

  order(_col: string, _opts?: { ascending?: boolean }) {
    return this;
  }

  async single() {
    const matched = this.rows.filter((r) => this.filters.every((f) => f(r)));
    if (matched.length === 1) return { data: matched[0], error: null };
    return {
      data: null,
      error: { message: `expected 1 row, got ${matched.length}` },
    };
  }

  then<T>(onFulfilled: (r: { data: Row[]; error: null }) => T) {
    const matched = this.rows.filter((r) => this.filters.every((f) => f(r)));
    return Promise.resolve(onFulfilled({ data: matched, error: null }));
  }
}

const fake = new FakeSupabase();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => fake,
}));

// getVisibleDeviceIds is in types.ts — mock it so getCostByDevice tests don't
// need the full user→device resolution chain.
vi.mock("./types", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    getVisibleDeviceIds: vi.fn(async () => []),
  };
});

beforeEach(() => {
  for (const t of ["users", "devices"]) {
    fake.seed(t, []);
  }
});

const MANAGER = {
  id: "usr_ivan",
  workspace_id: "org_acme",
  role: "manager",
  api_key: "budi_i",
  display_name: "Ivan",
  email: "ivan@example.com",
};

const MEMBER = {
  id: "usr_pat",
  workspace_id: "org_acme",
  role: "member",
  api_key: "budi_p",
  display_name: "Pat",
  email: "pat@example.com",
};

function seedDevices() {
  fake.seed("users", [
    {
      id: "usr_ivan",
      workspace_id: "org_acme",
      role: "manager",
      display_name: "Ivan",
      email: "ivan@example.com",
    },
    {
      id: "usr_pat",
      workspace_id: "org_acme",
      role: "member",
      display_name: "Pat",
      email: "pat@example.com",
    },
  ]);

  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  fake.seed("devices", [
    {
      id: "dev_active",
      user_id: "usr_ivan",
      label: "Active Laptop",
      first_seen: thirtyDaysAgo.toISOString(),
      last_seen: twoDaysAgo.toISOString(),
      migrated_to: null,
    },
    {
      id: "dev_stale",
      user_id: "usr_ivan",
      label: "Old Desktop",
      first_seen: new Date(
        now.getTime() - 60 * 24 * 60 * 60 * 1000
      ).toISOString(),
      last_seen: thirtyDaysAgo.toISOString(),
      migrated_to: null,
    },
    {
      id: "dev_pat",
      user_id: "usr_pat",
      label: null,
      first_seen: twoDaysAgo.toISOString(),
      last_seen: twoDaysAgo.toISOString(),
      migrated_to: null,
    },
    {
      id: "dev_migrated",
      user_id: "usr_ivan",
      label: "Migrated",
      first_seen: thirtyDaysAgo.toISOString(),
      last_seen: thirtyDaysAgo.toISOString(),
      migrated_to: "dev_active",
    },
  ]);
}

describe("getWorkspaceDevices", () => {
  it("manager sees all non-migrated workspace devices with owner names", async () => {
    seedDevices();
    const { getWorkspaceDevices } = await import("./devices");
    const result = await getWorkspaceDevices(MANAGER);

    expect(result).toHaveLength(3);
    const ids = result.map((d) => d.id);
    expect(ids).toContain("dev_active");
    expect(ids).toContain("dev_stale");
    expect(ids).toContain("dev_pat");
    expect(ids).not.toContain("dev_migrated");

    const active = result.find((d) => d.id === "dev_active")!;
    expect(active.owner_name).toBe("Ivan");
    expect(active.status).toBe("active");

    const stale = result.find((d) => d.id === "dev_stale")!;
    expect(stale.status).toBe("stale");
  });

  it("member sees only their own devices", async () => {
    seedDevices();
    const { getWorkspaceDevices } = await import("./devices");
    const result = await getWorkspaceDevices(MEMBER);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("dev_pat");
    expect(result[0].owner_name).toBeNull();
  });

  it("returns empty array for user with no devices", async () => {
    fake.seed("users", [
      {
        id: "usr_nobody",
        workspace_id: "org_acme",
        role: "member",
      },
    ]);
    fake.seed("devices", []);

    const { getWorkspaceDevices } = await import("./devices");
    const result = await getWorkspaceDevices({
      ...MEMBER,
      id: "usr_nobody",
    });

    expect(result).toEqual([]);
  });

  it("returns empty array when manager's workspace has no users", async () => {
    fake.seed("users", []);
    fake.seed("devices", []);

    const { getWorkspaceDevices } = await import("./devices");
    const result = await getWorkspaceDevices(MANAGER);

    expect(result).toEqual([]);
  });

  it("computes never_synced status correctly", async () => {
    const recentTs = new Date().toISOString();
    fake.seed("users", [
      {
        id: "usr_pat",
        workspace_id: "org_acme",
        role: "member",
      },
    ]);
    fake.seed("devices", [
      {
        id: "dev_new",
        user_id: "usr_pat",
        label: null,
        first_seen: recentTs,
        last_seen: recentTs,
        migrated_to: null,
      },
    ]);

    const { getWorkspaceDevices } = await import("./devices");
    const result = await getWorkspaceDevices(MEMBER);

    // first_seen === last_seen but age < 60s, so it's "active" not "never_synced"
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe("active");
  });
});
