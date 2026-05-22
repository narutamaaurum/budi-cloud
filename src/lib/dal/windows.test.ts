import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpcResponses: Record<string, unknown> = {
  dashboard_window_timeline: [
    {
      bucket_day: "2026-05-01",
      window_count: 5,
      message_count: 100,
      input_tokens: 50000,
      output_tokens: 20000,
      cost_cents: "1200",
      avg_burn_rate: 2.5,
    },
  ],
  dashboard_throttle_events: [
    {
      started_at: "2026-05-01T10:00:00Z",
      ended_at: "2026-05-01T15:00:00Z",
      duration_minutes: 300,
      message_count: 50,
      input_tokens: 10000,
      output_tokens: 5000,
      cost_cents: "500",
      burn_rate: 1.67,
      device_id: "dev_a",
      provider: "claude_code",
      surface: "vscode",
    },
  ],
  dashboard_burn_rate_trend: [
    {
      started_at: "2026-05-01T10:00:00Z",
      burn_rate: 1.5,
      cost_cents: "300",
      device_id: "dev_a",
    },
  ],
  dashboard_team_rate_limit_stats: [
    {
      bucket_day: "2026-05-01",
      users_hitting_limit: 1,
      total_throttle_windows: 2,
      total_windows: 10,
    },
  ],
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

describe("getWindowTimeline", () => {
  it("returns timeline rows from the RPC", async () => {
    const { getWindowTimeline } = await import("./windows");
    const result = await getWindowTimeline(USER, RANGE);

    expect(result).toHaveLength(1);
    expect(result[0].bucket_day).toBe("2026-05-01");
    expect(result[0].window_count).toBe(5);
  });
});

describe("getThrottleEvents", () => {
  it("returns throttle events from the RPC", async () => {
    const { getThrottleEvents } = await import("./windows");
    const result = await getThrottleEvents(USER, RANGE);

    expect(result).toHaveLength(1);
    expect(result[0].provider).toBe("claude_code");
  });
});

describe("getBurnRateTrend", () => {
  it("returns burn rate points from the RPC", async () => {
    const { getBurnRateTrend } = await import("./windows");
    const result = await getBurnRateTrend(USER, RANGE);

    expect(result).toHaveLength(1);
    expect(result[0].burn_rate).toBe(1.5);
  });
});

describe("getTeamRateLimitStats", () => {
  it("returns team rate limit stats from the RPC", async () => {
    const { getTeamRateLimitStats } = await import("./windows");
    const result = await getTeamRateLimitStats(USER, RANGE);

    expect(result).toHaveLength(1);
    expect(result[0].users_hitting_limit).toBe(1);
  });
});
