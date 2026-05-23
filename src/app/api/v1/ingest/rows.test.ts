import { describe, it, expect } from "vitest";
import {
  buildRollupRows,
  buildSessionRows,
  buildWindowRows,
  buildTagRollupRows,
  validateIngestMetrics,
  type IngestDailyRollup,
  type IngestSessionSummary,
  type IngestWindowSummary,
  type IngestTagRollup,
} from "./rows";

const baseWindow: IngestWindowSummary = {
  started_at: "2026-05-14T10:00:00Z",
  ended_at: "2026-05-14T15:00:00Z",
  duration_minutes: 300,
  is_active: false,
  message_count: 42,
  input_tokens: 5000,
  output_tokens: 2000,
  cache_creation_tokens: 100,
  cache_read_tokens: 300,
  cost_cents: 150,
  burn_rate_cents_per_minute: 0.5,
  hit_rate_limit: true,
  provider: "claude_code",
  surface: "terminal",
};

describe("buildWindowRows", () => {
  it("maps all fields to the database row shape", () => {
    const rows = buildWindowRows("dev_1", "2026-05-15T00:00:00Z", [baseWindow]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      device_id: "dev_1",
      started_at: "2026-05-14T10:00:00Z",
      ended_at: "2026-05-14T15:00:00Z",
      duration_minutes: 300,
      is_active: false,
      message_count: 42,
      input_tokens: 5000,
      output_tokens: 2000,
      cache_creation_tokens: 100,
      cache_read_tokens: 300,
      cost_cents: 150,
      burn_rate_cents_per_minute: 0.5,
      hit_rate_limit: true,
      provider: "claude_code",
      surface: "terminal",
      synced_at: "2026-05-15T00:00:00Z",
    });
  });

  it("defaults optional booleans to false when missing", () => {
    const { is_active, hit_rate_limit, ...rest } = baseWindow;
    void is_active;
    void hit_rate_limit;
    const rows = buildWindowRows("dev_1", "2026-05-15T00:00:00Z", [
      rest as IngestWindowSummary,
    ]);

    expect(rows[0].is_active).toBe(false);
    expect(rows[0].hit_rate_limit).toBe(false);
  });

  it("normalizes missing surface and provider to 'unknown'", () => {
    const rows = buildWindowRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseWindow, provider: null, surface: null },
    ]);

    expect(rows[0].provider).toBe("unknown");
    expect(rows[0].surface).toBe("unknown");
  });

  it("caps provider at STRING_CAPS.provider length", () => {
    const rows = buildWindowRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseWindow, provider: "x".repeat(100) },
    ]);

    expect(rows[0].provider).toHaveLength(64);
  });

  it("clamps negative metrics to zero", () => {
    const rows = buildWindowRows("dev_1", "2026-05-15T00:00:00Z", [
      {
        ...baseWindow,
        cost_cents: -10,
        input_tokens: -5,
      } as IngestWindowSummary,
    ]);

    expect(rows[0].cost_cents).toBe(0);
    expect(rows[0].input_tokens).toBe(0);
  });

  it("caps metrics at their configured max", () => {
    const rows = buildWindowRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseWindow, cost_cents: 1e12, duration_minutes: 9999 },
    ]);

    expect(rows[0].cost_cents).toBe(1e8);
    expect(rows[0].duration_minutes).toBe(600);
  });
});

describe("validateIngestMetrics — window_summaries", () => {
  it("returns null for valid window summaries", () => {
    const result = validateIngestMetrics([], [], [baseWindow]);
    expect(result).toBeNull();
  });

  it("rejects NaN in message_count", () => {
    const result = validateIngestMetrics(
      [],
      [],
      [{ ...baseWindow, message_count: NaN }]
    );
    expect(result).toMatch(/window_summaries\[0\].message_count/);
  });

  it("rejects negative cost_cents", () => {
    const result = validateIngestMetrics(
      [],
      [],
      [{ ...baseWindow, cost_cents: -1 }]
    );
    expect(result).toMatch(/window_summaries\[0\].cost_cents/);
  });

  it("rejects Infinity in duration_minutes", () => {
    const result = validateIngestMetrics(
      [],
      [],
      [{ ...baseWindow, duration_minutes: Infinity }]
    );
    expect(result).toMatch(/window_summaries\[0\].duration_minutes/);
  });

  it("rejects negative burn_rate_cents_per_minute", () => {
    const result = validateIngestMetrics(
      [],
      [],
      [{ ...baseWindow, burn_rate_cents_per_minute: -0.5 }]
    );
    expect(result).toMatch(/window_summaries\[0\].burn_rate_cents_per_minute/);
  });

  it("skips validation when windows array is undefined", () => {
    const result = validateIngestMetrics([], [], undefined);
    expect(result).toBeNull();
  });
});

const baseRollup: IngestDailyRollup = {
  bucket_day: "2026-05-14",
  provider: "claude_code",
  model: "claude-sonnet-4-5",
  repo_id: "repo_x",
  git_branch: "refs/heads/main",
  ticket: null,
  message_count: 1,
  input_tokens: 100,
  output_tokens: 50,
  cache_creation_tokens: 0,
  cache_read_tokens: 0,
  cost_cents_ingested: 12,
  cost_cents_effective: 12,
};

const baseSession: IngestSessionSummary = {
  session_id: "sess_1",
  provider: "claude_code",
  started_at: "2026-05-14T10:00:00Z",
  ended_at: "2026-05-14T15:00:00Z",
  duration_ms: 18000000,
  message_count: 10,
  total_input_tokens: 5000,
  total_output_tokens: 2000,
  total_cost_cents: 50,
};

describe("buildSessionRows — vital metric capping", () => {
  it("passes through vital metrics within cap", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, vital_context_drag_metric: 0.85 },
    ]);
    expect(rows[0].vital_context_drag_metric).toBe(0.85);
  });

  it("clamps vital metrics exceeding the positive cap", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, vital_context_drag_metric: 1e15 },
    ]);
    expect(rows[0].vital_context_drag_metric).toBe(1e7);
  });

  it("clamps vital metrics exceeding the negative cap", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, vital_thrashing_metric: -1e15 },
    ]);
    expect(rows[0].vital_thrashing_metric).toBe(-1e7);
  });

  it("returns null for non-finite vital metrics", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      {
        ...baseSession,
        vital_cache_efficiency_metric: Infinity,
        vital_cost_acceleration_metric: NaN,
      },
    ]);
    expect(rows[0].vital_cache_efficiency_metric).toBeNull();
    expect(rows[0].vital_cost_acceleration_metric).toBeNull();
  });

  it("returns null for non-number vital metrics", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      {
        ...baseSession,
        vital_context_drag_metric: "high" as unknown as number,
      },
    ]);
    expect(rows[0].vital_context_drag_metric).toBeNull();
  });
});

const baseTagRollup: IngestTagRollup = {
  bucket_day: "2026-05-14",
  tag_key: "tool",
  tag_value: "Read",
  message_count: 10,
  cost_cents_effective: 5.5,
};

describe("buildSessionRows — duration_ms capping", () => {
  it("passes through duration_ms within the 7-day cap", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, duration_ms: 18_000_000 },
    ]);
    expect(rows[0].duration_ms).toBe(18_000_000);
  });

  it("nulls out duration_ms that exceeds the 7-day cap", () => {
    const eightDaysMs = 8 * 24 * 60 * 60_000;
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, duration_ms: eightDaysMs },
    ]);
    expect(rows[0].duration_ms).toBeNull();
  });

  it("nulls out non-finite duration_ms", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, duration_ms: Infinity },
    ]);
    expect(rows[0].duration_ms).toBeNull();
  });

  it("nulls out negative duration_ms", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, duration_ms: -100 },
    ]);
    expect(rows[0].duration_ms).toBeNull();
  });

  it("nulls out missing duration_ms", () => {
    const { duration_ms, ...rest } = baseSession;
    void duration_ms;
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      rest as IngestSessionSummary,
    ]);
    expect(rows[0].duration_ms).toBeNull();
  });
});

describe("buildSessionRows — end_reason and composer_mode", () => {
  it("passes through end_reason and composer_mode when present", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, end_reason: "user_stop", composer_mode: "agent" },
    ]);
    expect(rows[0].end_reason).toBe("user_stop");
    expect(rows[0].composer_mode).toBe("agent");
  });

  it("defaults to null when fields are missing", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      baseSession,
    ]);
    expect(rows[0].end_reason).toBeNull();
    expect(rows[0].composer_mode).toBeNull();
  });

  it("caps end_reason at 64 chars and composer_mode at 32 chars", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      {
        ...baseSession,
        end_reason: "x".repeat(100),
        composer_mode: "y".repeat(50),
      },
    ]);
    expect(rows[0].end_reason).toHaveLength(64);
    expect(rows[0].composer_mode).toHaveLength(32);
  });
});

describe("buildSessionRows — agent_version", () => {
  it("passes through agent_version when present", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, agent_version: "1.0.31" },
    ]);
    expect(rows[0].agent_version).toBe("1.0.31");
  });

  it("defaults to null when agent_version is missing", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      baseSession,
    ]);
    expect(rows[0].agent_version).toBeNull();
  });

  it("caps agent_version at 32 chars", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, agent_version: "v".repeat(50) },
    ]);
    expect(rows[0].agent_version).toHaveLength(32);
  });
});

describe("buildRollupRows — ticket_source", () => {
  it("passes through ticket_source when present", () => {
    const rows = buildRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseRollup, ticket_source: "branch" },
    ]);
    expect(rows[0].ticket_source).toBe("branch");
  });

  it("defaults to null when ticket_source is missing", () => {
    const rows = buildRollupRows("dev_1", "2026-05-15T00:00:00Z", [baseRollup]);
    expect(rows[0].ticket_source).toBeNull();
  });

  it("caps ticket_source at 32 chars", () => {
    const rows = buildRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseRollup, ticket_source: "x".repeat(50) },
    ]);
    expect(rows[0].ticket_source).toHaveLength(32);
  });
});

describe("buildSessionRows — ticket_source", () => {
  it("passes through ticket_source when present", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, ticket_source: "branch_numeric" },
    ]);
    expect(rows[0].ticket_source).toBe("branch_numeric");
  });

  it("defaults to null when ticket_source is missing", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      baseSession,
    ]);
    expect(rows[0].ticket_source).toBeNull();
  });

  it("caps ticket_source at 32 chars", () => {
    const rows = buildSessionRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseSession, ticket_source: "y".repeat(50) },
    ]);
    expect(rows[0].ticket_source).toHaveLength(32);
  });
});

describe("buildTagRollupRows", () => {
  it("maps all fields to the database row shape", () => {
    const rows = buildTagRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      baseTagRollup,
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      device_id: "dev_1",
      bucket_day: "2026-05-14",
      tag_key: "tool",
      tag_value: "Read",
      message_count: 10,
      cost_cents_effective: 5.5,
      synced_at: "2026-05-15T00:00:00Z",
    });
  });

  it("defaults cost_cents_effective to 0 when missing", () => {
    const { cost_cents_effective, ...rest } = baseTagRollup;
    void cost_cents_effective;
    const rows = buildTagRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      rest as IngestTagRollup,
    ]);

    expect(rows[0].cost_cents_effective).toBe(0);
  });

  it("caps tag_key at 64 chars", () => {
    const rows = buildTagRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseTagRollup, tag_key: "x".repeat(100) },
    ]);

    expect(rows[0].tag_key).toHaveLength(64);
  });

  it("caps tag_value at 256 chars", () => {
    const rows = buildTagRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseTagRollup, tag_value: "v".repeat(300) },
    ]);

    expect(rows[0].tag_value).toHaveLength(256);
  });

  it("clamps negative metrics to zero", () => {
    const rows = buildTagRollupRows("dev_1", "2026-05-15T00:00:00Z", [
      { ...baseTagRollup, message_count: -5 } as unknown as IngestTagRollup,
    ]);

    expect(rows[0].message_count).toBe(0);
  });
});

describe("validateIngestMetrics — tag_rollups", () => {
  it("returns null for valid tag rollups", () => {
    const result = validateIngestMetrics([], [], undefined, [baseTagRollup]);
    expect(result).toBeNull();
  });

  it("rejects NaN in message_count", () => {
    const result = validateIngestMetrics([], [], undefined, [
      { ...baseTagRollup, message_count: NaN },
    ]);
    expect(result).toMatch(/tag_rollups\[0\].message_count/);
  });

  it("rejects negative cost_cents_effective", () => {
    const result = validateIngestMetrics([], [], undefined, [
      { ...baseTagRollup, cost_cents_effective: -1 },
    ]);
    expect(result).toMatch(/tag_rollups\[0\].cost_cents_effective/);
  });

  it("skips validation when tag_rollups is undefined", () => {
    const result = validateIngestMetrics([], [], undefined, undefined);
    expect(result).toBeNull();
  });
});
