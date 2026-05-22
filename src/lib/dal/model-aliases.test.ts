import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () =>
        Promise.resolve({
          data: [
            {
              display_name: "Claude Sonnet 4",
              patterns: ["claude-sonnet-4", "claude-sonnet-4-20250514"],
            },
            { display_name: "GPT-4o", patterns: ["gpt-4o"] },
            { display_name: "Empty", patterns: null },
          ],
          error: null,
        }),
    }),
  }),
}));

describe("getModelDisplayMap", () => {
  it("builds a reverse lookup from patterns to display names", async () => {
    const { getModelDisplayMap } = await import("./model-aliases");
    const map = await getModelDisplayMap();

    expect(map.get("claude-sonnet-4")).toBe("Claude Sonnet 4");
    expect(map.get("claude-sonnet-4-20250514")).toBe("Claude Sonnet 4");
    expect(map.get("gpt-4o")).toBe("GPT-4o");
    expect(map.get("nonexistent")).toBeUndefined();
    expect(map.size).toBe(3);
  });
});
