import { describe, it, expect, vi, beforeEach } from "vitest";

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
  private _op: "select" | "delete" | "update" = "select";
  private _patch: Row | null = null;

  constructor(
    private readonly tables: Map<string, Row[]>,
    private readonly table: string
  ) {}

  private get rows(): Row[] {
    return this.tables.get(this.table) ?? [];
  }

  select(_cols?: string) {
    this._op = "select";
    return this;
  }

  delete() {
    this._op = "delete";
    return this;
  }

  update(patch: Row) {
    this._op = "update";
    this._patch = patch;
    return this;
  }

  eq(col: string, value: unknown) {
    this.filters.push((r) => r[col] === value);
    return this.maybeFlushMutating();
  }

  in(col: string, values: unknown[]) {
    const set = new Set(values);
    this.filters.push((r) => set.has(r[col]));
    return this.maybeFlushMutating();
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

  private maybeFlushMutating(): this {
    if (this._op === "delete") this.applyDelete();
    else if (this._op === "update") this.applyUpdate();
    return this;
  }

  private applyDelete() {
    const kept = this.rows.filter((r) => !this.filters.every((f) => f(r)));
    this.tables.set(this.table, kept);
  }

  private applyUpdate() {
    if (!this._patch) return;
    const patch = this._patch;
    const next = this.rows.map((r) =>
      this.filters.every((f) => f(r)) ? { ...r, ...patch } : r
    );
    this.tables.set(this.table, next);
  }
}

const fake = new FakeSupabase();
let authUserId: string | null = null;

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => fake,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: authUserId ? { id: authUserId } : null },
      }),
    },
  }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

function seedWorkspace() {
  fake.seed("workspaces", [{ id: "org_acme", name: "Acme Co" }]);
  fake.seed("users", [
    {
      id: "usr_ivan",
      workspace_id: "org_acme",
      role: "manager",
      api_key: "k1",
    },
    {
      id: "usr_pat",
      workspace_id: "org_acme",
      role: "member",
      api_key: "k2",
    },
  ]);
  fake.seed("devices", [
    {
      id: "dev_laptop",
      user_id: "usr_ivan",
      label: "MacBook",
      migrated_to: null,
    },
    {
      id: "dev_desktop",
      user_id: "usr_ivan",
      label: "iMac",
      migrated_to: null,
    },
    {
      id: "dev_pat",
      user_id: "usr_pat",
      label: "Linux Box",
      migrated_to: null,
    },
  ]);
  fake.seed("daily_rollups", [
    { device_id: "dev_laptop", bucket_day: "2026-04-20", cost_cents: 100 },
    { device_id: "dev_desktop", bucket_day: "2026-04-20", cost_cents: 50 },
    { device_id: "dev_pat", bucket_day: "2026-04-20", cost_cents: 25 },
  ]);
  fake.seed("session_summaries", [
    { device_id: "dev_laptop", session_id: "s1" },
    { device_id: "dev_desktop", session_id: "s2" },
    { device_id: "dev_pat", session_id: "s3" },
  ]);
  fake.seed("window_summaries", [
    { device_id: "dev_laptop", started_at: "2026-04-20T00:00:00Z" },
    { device_id: "dev_desktop", started_at: "2026-04-20T00:00:00Z" },
    { device_id: "dev_pat", started_at: "2026-04-20T00:00:00Z" },
  ]);
}

beforeEach(() => {
  for (const t of [
    "workspaces",
    "users",
    "devices",
    "daily_rollups",
    "session_summaries",
    "window_summaries",
  ]) {
    fake.seed(t, []);
  }
  authUserId = null;
});

async function loadActions() {
  return await import("@/app/actions/devices");
}

describe("deleteDevice", () => {
  it("deletes a device and all its associated data", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { deleteDevice } = await loadActions();
    const result = await deleteDevice("dev_laptop");

    expect(result).toEqual({});
    expect(
      fake.rows("devices").find((d) => d.id === "dev_laptop")
    ).toBeUndefined();
    expect(
      fake.rows("daily_rollups").filter((r) => r.device_id === "dev_laptop")
    ).toHaveLength(0);
    expect(
      fake.rows("session_summaries").filter((r) => r.device_id === "dev_laptop")
    ).toHaveLength(0);
    expect(
      fake.rows("window_summaries").filter((r) => r.device_id === "dev_laptop")
    ).toHaveLength(0);
    // Other devices are untouched
    expect(fake.rows("devices")).toHaveLength(2);
  });

  it("allows a manager to delete another user's device", async () => {
    seedWorkspace();
    authUserId = "usr_ivan"; // manager

    const { deleteDevice } = await loadActions();
    const result = await deleteDevice("dev_pat");

    expect(result).toEqual({});
    expect(
      fake.rows("devices").find((d) => d.id === "dev_pat")
    ).toBeUndefined();
  });

  it("refuses a member deleting another user's device", async () => {
    seedWorkspace();
    authUserId = "usr_pat"; // member

    const { deleteDevice } = await loadActions();
    const result = await deleteDevice("dev_laptop");

    expect(result).toEqual({ error: "You can only delete your own devices" });
    expect(
      fake.rows("devices").find((d) => d.id === "dev_laptop")
    ).toBeTruthy();
  });

  it("rejects unauthenticated callers", async () => {
    seedWorkspace();
    authUserId = null;

    const { deleteDevice } = await loadActions();
    const result = await deleteDevice("dev_laptop");

    expect(result).toEqual({ error: "Not authenticated" });
  });

  it("returns error for non-existent device", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { deleteDevice } = await loadActions();
    const result = await deleteDevice("dev_nonexistent");

    expect(result).toEqual({ error: "Device not found" });
  });
});

describe("renameDevice", () => {
  it("renames a device the caller owns", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { renameDevice } = await loadActions();
    const result = await renameDevice("dev_laptop", "Work Laptop");

    expect(result).toEqual({});
    const device = fake.rows("devices").find((d) => d.id === "dev_laptop");
    expect(device?.label).toBe("Work Laptop");
  });

  it("allows a manager to rename another user's device", async () => {
    seedWorkspace();
    authUserId = "usr_ivan"; // manager

    const { renameDevice } = await loadActions();
    const result = await renameDevice("dev_pat", "Pat's Linux Box");

    expect(result).toEqual({});
    const device = fake.rows("devices").find((d) => d.id === "dev_pat");
    expect(device?.label).toBe("Pat's Linux Box");
  });

  it("refuses a member renaming another user's device", async () => {
    seedWorkspace();
    authUserId = "usr_pat"; // member

    const { renameDevice } = await loadActions();
    const result = await renameDevice("dev_laptop", "Stolen Name");

    expect(result).toEqual({ error: "You can only rename your own devices" });
    const device = fake.rows("devices").find((d) => d.id === "dev_laptop");
    expect(device?.label).toBe("MacBook");
  });

  it("rejects empty labels", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { renameDevice } = await loadActions();
    const result = await renameDevice("dev_laptop", "   ");

    expect(result).toEqual({ error: "Label cannot be empty" });
  });

  it("rejects labels that are too long", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { renameDevice } = await loadActions();
    const result = await renameDevice("dev_laptop", "x".repeat(101));

    expect(result).toEqual({ error: "Label is too long (max 100 chars)" });
  });

  it("rejects unauthenticated callers", async () => {
    seedWorkspace();

    const { renameDevice } = await loadActions();
    const result = await renameDevice("dev_laptop", "New Name");

    expect(result).toEqual({ error: "Not authenticated" });
  });
});

describe("mergeDevices", () => {
  it("merges source devices into the target, reassigning all data", async () => {
    seedWorkspace();
    authUserId = "usr_ivan"; // manager, can merge across users

    const { mergeDevices } = await loadActions();
    const result = await mergeDevices(["dev_desktop"], "dev_laptop");

    expect(result).toEqual({});
    // Source device deleted
    expect(
      fake.rows("devices").find((d) => d.id === "dev_desktop")
    ).toBeUndefined();
    // Target still exists
    expect(
      fake.rows("devices").find((d) => d.id === "dev_laptop")
    ).toBeTruthy();
    // Rollups reassigned
    const laptopRollups = fake
      .rows("daily_rollups")
      .filter((r) => r.device_id === "dev_laptop");
    expect(laptopRollups).toHaveLength(2);
    // Sessions reassigned
    const laptopSessions = fake
      .rows("session_summaries")
      .filter((r) => r.device_id === "dev_laptop");
    expect(laptopSessions).toHaveLength(2);
  });

  it("refuses when source includes the target", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { mergeDevices } = await loadActions();
    const result = await mergeDevices(
      ["dev_laptop", "dev_desktop"],
      "dev_laptop"
    );

    expect(result).toEqual({ error: "Target device cannot also be a source" });
  });

  it("refuses empty source list", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { mergeDevices } = await loadActions();
    const result = await mergeDevices([], "dev_laptop");

    expect(result).toEqual({
      error: "Select at least one source device to merge",
    });
  });

  it("refuses a member merging another user's devices", async () => {
    seedWorkspace();
    authUserId = "usr_pat"; // member

    const { mergeDevices } = await loadActions();
    const result = await mergeDevices(["dev_laptop"], "dev_pat");

    expect(result).toEqual({ error: "You can only merge your own devices" });
  });

  it("rejects unauthenticated callers", async () => {
    seedWorkspace();

    const { mergeDevices } = await loadActions();
    const result = await mergeDevices(["dev_desktop"], "dev_laptop");

    expect(result).toEqual({ error: "Not authenticated" });
  });

  it("rejects when a device is not found", async () => {
    seedWorkspace();
    authUserId = "usr_ivan";

    const { mergeDevices } = await loadActions();
    const result = await mergeDevices(["dev_nonexistent"], "dev_laptop");

    expect(result).toEqual({ error: "One or more devices not found" });
  });
});
