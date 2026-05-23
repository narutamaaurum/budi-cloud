import { describe, it, expect } from "vitest";
import {
  buildCostCellTooltip,
  deviceLabel,
  fmtDelta,
  formatComposerMode,
  formatDuration,
  formatEffort,
  formatEndReason,
  formatModelName,
  formatProvider,
  repoName,
} from "./format";

describe("formatDuration", () => {
  it("uses duration_ms when provided", () => {
    expect(formatDuration(60_000)).toBe("1m");
    expect(formatDuration(30 * 60_000)).toBe("30m");
    expect(formatDuration(2 * 60 * 60_000 + 15 * 60_000)).toBe("2h 15m");
  });

  it("falls back to ended_at - started_at when duration_ms is null", () => {
    const startedAt = "2026-04-29T10:00:00Z";
    const endedAt = "2026-04-29T10:45:00Z";
    expect(formatDuration(null, startedAt, endedAt)).toBe("45m");
  });

  it("returns '<1m' for sub-minute durations", () => {
    const startedAt = "2026-04-29T10:00:00Z";
    const endedAt = "2026-04-29T10:00:30Z";
    expect(formatDuration(null, startedAt, endedAt)).toBe("<1m");
    expect(formatDuration(30_000)).toBe("<1m");
  });

  it("returns '-' when both duration_ms and timestamps are missing", () => {
    expect(formatDuration(null)).toBe("-");
    expect(formatDuration(null, null, null)).toBe("-");
    expect(formatDuration(undefined, undefined, undefined)).toBe("-");
  });

  it("returns '-' when only one timestamp is present", () => {
    expect(formatDuration(null, "2026-04-29T10:00:00Z", null)).toBe("-");
    expect(formatDuration(null, null, "2026-04-29T10:00:00Z")).toBe("-");
  });

  it("returns '-' for negative deltas (clock skew)", () => {
    expect(
      formatDuration(null, "2026-04-29T11:00:00Z", "2026-04-29T10:00:00Z")
    ).toBe("-");
  });

  it("returns '-' for unparseable timestamps", () => {
    expect(formatDuration(null, "not-a-date", "also-bad")).toBe("-");
  });

  it("prefers duration_ms over the timestamp fallback when both are usable", () => {
    expect(
      formatDuration(60_000, "2026-04-29T10:00:00Z", "2026-04-29T11:00:00Z")
    ).toBe("1m");
  });

  it("returns '-' for absurd duration_ms values (>7 days)", () => {
    const eightDaysMs = 8 * 24 * 60 * 60_000;
    expect(formatDuration(eightDaysMs)).toBe("-");
  });

  it("returns '-' when timestamp fallback produces an absurd duration", () => {
    expect(
      formatDuration(null, "2025-01-01T00:00:00Z", "2026-04-29T10:00:00Z")
    ).toBe("-");
  });

  it("accepts durations just under the 7-day cap", () => {
    const sixDaysMs = 6 * 24 * 60 * 60_000;
    expect(formatDuration(sixDaysMs)).toBe("144h 0m");
  });
});

describe("fmtDelta", () => {
  it("returns a signed percentage for non-zero baselines", () => {
    expect(fmtDelta(110, 100)).toEqual({ label: "+10.0%", direction: "up" });
    expect(fmtDelta(95, 100)).toEqual({ label: "-5.0%", direction: "down" });
    expect(fmtDelta(123_456, 100_000)).toEqual({
      label: "+23.5%",
      direction: "up",
    });
  });

  it("collapses to '—' when the previous window is zero — neither +Inf% nor 0% would be honest", () => {
    expect(fmtDelta(50, 0)).toEqual({ label: "—", direction: "flat" });
    expect(fmtDelta(0, 0)).toEqual({ label: "—", direction: "flat" });
  });

  it("rounds sub-promille changes to 0.0% so a stable baseline reads neutrally", () => {
    expect(fmtDelta(100.0001, 100)).toEqual({
      label: "0.0%",
      direction: "flat",
    });
  });
});

describe("repoName", () => {
  it("returns sentinel display strings for empty / untagged ids", () => {
    expect(repoName(null)).toBe("(unknown)");
    expect(repoName("Unassigned")).toBe("(no repo)");
    expect(repoName("(untagged)")).toBe("(no repo)");
  });

  it("strips the host so `owner/repo` survives chart label truncation", () => {
    expect(repoName("github.com/siropkin/budi-cloud")).toBe(
      "siropkin/budi-cloud"
    );
    expect(repoName("gitlab.com/team/project")).toBe("team/project");
  });

  it("keeps short non-URL ids as-is and shortens long opaque ids", () => {
    expect(repoName("local")).toBe("local");
    expect(repoName("a-fairly-long-opaque-id-string")).toBe("a-fairly-lon...");
  });

  it("shortens hashed sha256 ids", () => {
    expect(repoName("sha256:abcdef0123456789xyz")).toBe("abcdef01...");
  });
});

describe("formatProvider", () => {
  it("maps the canonical providers to title-cased display labels", () => {
    expect(formatProvider("claude_code")).toBe("Claude Code");
    expect(formatProvider("cursor")).toBe("Cursor");
    expect(formatProvider("codex")).toBe("Codex");
    expect(formatProvider("copilot_cli")).toBe("Copilot CLI");
    expect(formatProvider("copilot_chat")).toBe("Copilot Chat");
    expect(formatProvider("openai")).toBe("OpenAI");
  });

  it("falls back to the raw key for unknown providers so a future daemon-emitted value still renders", () => {
    expect(formatProvider("anthropic_api")).toBe("anthropic_api");
  });

  it("renders an em-dash sentinel for null / empty values", () => {
    expect(formatProvider(null)).toBe("-");
    expect(formatProvider(undefined)).toBe("-");
    expect(formatProvider("")).toBe("-");
  });
});

describe("formatModelName", () => {
  it("strips date suffixes when no display map is provided", () => {
    expect(formatModelName("claude-sonnet-4-5-20250514")).toBe(
      "claude-sonnet-4-5"
    );
    expect(formatModelName("claude-opus-4-6-20260101")).toBe("claude-opus-4-6");
  });

  it("returns the raw model unchanged when it has no date suffix", () => {
    expect(formatModelName("claude-sonnet-4-5")).toBe("claude-sonnet-4-5");
    expect(formatModelName("gpt-4o")).toBe("gpt-4o");
  });

  it("resolves to a display name via the alias map", () => {
    const map = new Map([
      ["claude-sonnet-4-5", "Claude Sonnet 4.5"],
      ["claude-opus-4-6", "Claude Opus 4.6"],
    ]);
    expect(formatModelName("claude-sonnet-4-5", map)).toBe("Claude Sonnet 4.5");
    expect(formatModelName("claude-opus-4-6", map)).toBe("Claude Opus 4.6");
  });

  it("strips date suffix then resolves through the alias map", () => {
    const map = new Map([["claude-sonnet-4-5", "Claude Sonnet 4.5"]]);
    expect(formatModelName("claude-sonnet-4-5-20250514", map)).toBe(
      "Claude Sonnet 4.5"
    );
  });

  it("falls back to the stripped wire ID when the alias map has no match", () => {
    const map = new Map([["claude-sonnet-4-5", "Claude Sonnet 4.5"]]);
    expect(formatModelName("mystery-model-20250101", map)).toBe(
      "mystery-model"
    );
    expect(formatModelName("gpt-4o", map)).toBe("gpt-4o");
  });
});

describe("formatEndReason", () => {
  it("maps known end reasons to title-cased labels", () => {
    expect(formatEndReason("user_stop")).toBe("User Stop");
    expect(formatEndReason("context_exhausted")).toBe("Context Exhausted");
    expect(formatEndReason("error")).toBe("Error");
  });

  it("title-cases unknown end reasons", () => {
    expect(formatEndReason("custom_reason")).toBe("Custom Reason");
  });

  it("returns dash for null/undefined", () => {
    expect(formatEndReason(null)).toBe("-");
    expect(formatEndReason(undefined)).toBe("-");
  });
});

describe("formatComposerMode", () => {
  it("maps known modes to display labels", () => {
    expect(formatComposerMode("normal")).toBe("Chat");
    expect(formatComposerMode("agent")).toBe("Agent");
  });

  it("title-cases unknown modes", () => {
    expect(formatComposerMode("custom")).toBe("Custom");
  });

  it("returns dash for null/undefined", () => {
    expect(formatComposerMode(null)).toBe("-");
    expect(formatComposerMode(undefined)).toBe("-");
  });
});

describe("formatEffort", () => {
  it("maps known effort levels", () => {
    expect(formatEffort("low")).toBe("Low");
    expect(formatEffort("high")).toBe("High");
  });

  it("returns dash for null/undefined", () => {
    expect(formatEffort(null)).toBe("-");
  });
});

describe("deviceLabel", () => {
  it("returns the label when present", () => {
    expect(deviceLabel("dev_abc123", "My Laptop")).toBe("My Laptop");
  });

  it("falls back to a short id suffix when label is missing", () => {
    expect(deviceLabel("dev_abc12345", null)).toBe("device abc12345");
    expect(deviceLabel("dev_abc12345", "")).toBe("device abc12345");
  });
});

describe("buildCostCellTooltip", () => {
  it("returns undefined when ingested equals effective", () => {
    expect(buildCostCellTooltip(1000, 1000)).toBeUndefined();
    expect(buildCostCellTooltip(0, 0)).toBeUndefined();
  });

  it("returns 'List / Effective' when team pricing changed the cost", () => {
    expect(buildCostCellTooltip(500_00, 350_00)).toBe(
      "List: $500.00 / Effective: $350.00"
    );
  });

  it("treats sub-cent rounding drift as equal so a $0.001 gap doesn't render a misleading tooltip", () => {
    expect(buildCostCellTooltip(1000.5, 1000.0)).toBeUndefined();
  });

  it("returns undefined for non-finite inputs rather than rendering NaN", () => {
    expect(buildCostCellTooltip(Number.NaN, 100)).toBeUndefined();
    expect(buildCostCellTooltip(100, Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});
