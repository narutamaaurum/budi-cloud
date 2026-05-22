import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => ({
      data: [
        {
          bucket_day: "2026-05-01",
          active_members: 3,
          cost_cents: "1200",
          input_tokens: "50000",
          output_tokens: "20000",
        },
      ],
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

describe("getTeamActivityByDay", () => {
  it("returns parsed rows from the RPC", async () => {
    const { getTeamActivityByDay } = await import("./team");
    const result = await getTeamActivityByDay(USER, RANGE);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      bucket_day: "2026-05-01",
      active_members: 3,
      cost_cents: 1200,
      input_tokens: 50000,
      output_tokens: 20000,
    });
  });
});
