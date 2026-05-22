import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpcResponses: Record<string, unknown> = {
  dashboard_cost_by_surface: [
    {
      surface: "vscode",
      cost_cents: "800",
      input_tokens: "30000",
      output_tokens: "10000",
    },
    {
      surface: "cursor",
      cost_cents: "200",
      input_tokens: "5000",
      output_tokens: "2000",
    },
  ],
  dashboard_known_surfaces: [{ surface: "vscode" }, { surface: "cursor" }],
};

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string) => ({
      data: rpcResponses[name] ?? [],
      error: null,
    }),
  }),
}));

vi.mock("./types", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    getVisibleDeviceIds: vi.fn(async () => ["dev_a"]),
  };
});

const USER = {
  id: "usr_test",
  workspace_id: "org_test",
  role: "manager",
  api_key: "budi_t",
  display_name: "Test",
  email: null,
};

const RANGE = {
  from: "2026-05-01",
  to: "2026-05-31",
  bucketFrom: "2026-04-30",
  bucketTo: "2026-06-01",
  startedAtFrom: "2026-05-01T00:00:00Z",
  startedAtTo: "2026-06-01T00:00:00Z",
};

describe("getCostBySurface", () => {
  it("returns parsed and sorted surface costs", async () => {
    const { getCostBySurface } = await import("./surfaces");
    const result = await getCostBySurface(USER, RANGE);

    expect(result).toHaveLength(2);
    expect(result[0].surface).toBe("vscode");
    expect(result[0].cost_cents).toBe(800);
    expect(result[1].surface).toBe("cursor");
  });
});

describe("getKnownSurfaces", () => {
  it("returns distinct surface strings", async () => {
    const { getKnownSurfaces } = await import("./surfaces");
    const result = await getKnownSurfaces(USER);

    expect(result).toEqual(["vscode", "cursor"]);
  });
});
