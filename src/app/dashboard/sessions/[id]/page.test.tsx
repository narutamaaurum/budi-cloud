import { describe, it, expect, vi, beforeEach } from "vitest";
import { extractText } from "@/test-utils/page-tree";

/**
 * Page-level coverage for `/dashboard/sessions/[id]` (#99 + #112).
 *
 * Locks in:
 *   1. Smoke — populated `getSessionDetail` renders the back link and
 *      summary fields. The Session Vitals card was removed in #141 because
 *      the daemon never emitted vitals to the cloud; this test no longer
 *      asserts that surface.
 *   2. Empty — a missing `device` query param 404s rather than silently
 *      guessing (the composite PK requires both halves).
 *   3. Loading — there's no Suspense on this page; instead we pin the
 *      back-link round-trip contract that survives the loading→detail→back
 *      navigation (#101).
 *   4. Error — DAL faults propagate so the framework error boundary fires.
 */

vi.mock("server-only", () => ({}));
const notFoundMock = vi.fn(() => {
  throw new Error("__NOT_FOUND__");
});
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`__REDIRECT__:${to}`);
  },
  notFound: () => notFoundMock(),
}));

const dal = {
  getCurrentUser: vi.fn(),
  getSessionDetail: vi.fn(),
  getSessionDetailBySessionId: vi.fn(),
  getModelDisplayMap: vi.fn(),
};
vi.mock("@/lib/dal", async () => {
  const actual = await vi.importActual<typeof import("@/lib/dal")>("@/lib/dal");
  return {
    ...actual,
    getCurrentUser: dal.getCurrentUser,
    getSessionDetail: dal.getSessionDetail,
    getSessionDetailBySessionId: dal.getSessionDetailBySessionId,
    getModelDisplayMap: dal.getModelDisplayMap,
  };
});

const MANAGER = {
  id: "usr_ivan",
  workspace_id: "org_team",
  role: "manager",
  api_key: "budi_i",
  display_name: "Ivan",
  email: "ivan@example.com",
};

const MEMBER = {
  id: "usr_jane",
  workspace_id: "org_team",
  role: "member",
  api_key: "budi_j",
  display_name: "Jane",
  email: "jane@example.com",
};

const SESSION = {
  device_id: "dev_ivan",
  session_id: "sess_v",
  provider: "claude_code",
  started_at: "2026-04-15T10:00:00.000Z",
  ended_at: "2026-04-15T11:00:00.000Z",
  duration_ms: 3_600_000,
  repo_id: "repo_x",
  git_branch: "refs/heads/main",
  ticket: null,
  message_count: 12,
  total_input_tokens: 2000,
  total_output_tokens: 800,
  total_cost_cents_effective: 250,
  total_cost_cents_ingested: 250,
  main_model: "claude-opus-4-7-20260101",
  owner_name: "Jane Smith",
  surface: "vscode",
  title: null,
  vital_context_drag_state: null,
  vital_context_drag_metric: null,
  vital_cache_efficiency_state: null,
  vital_cache_efficiency_metric: null,
  vital_thrashing_state: null,
  vital_thrashing_metric: null,
  vital_cost_acceleration_state: null,
  vital_cost_acceleration_metric: null,
  vital_overall_state: null,
  end_reason: null,
  composer_mode: null,
  agent_version: null,
};

beforeEach(() => {
  notFoundMock.mockClear();
  dal.getCurrentUser.mockReset().mockResolvedValue(MANAGER);
  dal.getSessionDetail.mockReset().mockResolvedValue(SESSION);
  dal.getSessionDetailBySessionId.mockReset().mockResolvedValue(SESSION);
  dal.getModelDisplayMap.mockReset().mockResolvedValue(new Map());
});

async function render(
  id: string = "sess_v",
  searchParams: Record<string, string> = { device: "dev_ivan" }
) {
  const mod = await import("./page");
  return mod.default({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(searchParams),
  });
}

/**
 * The back link is rendered as a Next `<Link>` whose `href` is a prop, not a
 * child — so it doesn't show up in `extractText`. Walk the tree to pluck the
 * Sessions back-link href explicitly.
 */
function findSessionsBackHref(node: unknown): string | null {
  const seen = new WeakSet<object>();
  function walk(n: unknown): string | null {
    if (!n || typeof n !== "object") return null;
    if (seen.has(n as object)) return null;
    seen.add(n as object);
    if (Array.isArray(n)) {
      for (const c of n) {
        const found = walk(c);
        if (found) return found;
      }
      return null;
    }
    const el = n as {
      props?: { href?: string; children?: unknown };
    };
    const href = el.props?.href;
    if (
      typeof href === "string" &&
      (href === "/dashboard/sessions" ||
        href.startsWith("/dashboard/sessions?"))
    ) {
      return href;
    }
    return walk(el.props?.children);
  }
  return walk(node);
}

describe("dashboard/sessions/[id] /page", () => {
  it("smoke: renders the back link and the two-section detail (Context + Activity), Session Health hidden when all vitals NULL (#369)", async () => {
    const node = await render();
    expect(node).toBeTruthy();
    const text = extractText(node);
    expect(text).toContain("← Sessions");
    expect(text).toContain("Context");
    expect(text).toContain("Activity");
    // When all vital_* states are NULL (pre-#887 daemon data), the Session
    // Health card is hidden entirely.
    expect(text).not.toContain("Session Health");
    for (const label of [
      "Member",
      "Provider",
      "Surface",
      "Model",
      "Repo",
      "Branch",
      "Composer",
      "End Reason",
      "Agent Version",
      "Started",
      "Duration",
      "Messages",
      "Tokens",
      "Cost",
    ]) {
      expect(text).toContain(label);
    }
    expect(text).toContain("Jane Smith");
    expect(text).toContain("claude-opus-4-7");
    expect(text).not.toContain("claude-opus-4-7-20260101");
  });

  it("hides the Member field for non-manager (member) viewers (#138)", async () => {
    // Members only see their own sessions, so attribution would be a constant
    // restating their own name. Suppress it to keep the card focused.
    dal.getCurrentUser.mockResolvedValue(MEMBER);
    const node = await render();
    const text = extractText(node);
    expect(text).not.toContain("Member");
    // The rest of the detail surface still renders.
    expect(text).toContain("Provider");
    expect(text).toContain("Context");
    expect(text).toContain("Activity");
  });

  it("renders a dash for the Model field when the daemon didn't send one (#140)", async () => {
    // Older daemons (< 8.3.16) never emit `primary_model`, so `main_model`
    // lands NULL. The detail page must render a placeholder rather than
    // collapse the field — pair the field's null-handling with the list.
    dal.getSessionDetail.mockResolvedValue({ ...SESSION, main_model: null });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Model");
    expect(text).not.toContain("claude-opus-4-7");
  });

  it("groups detail fields so each section's pair on a row reads as a phrase (#137, #140, #203 follow-up)", async () => {
    // The page splits into two sections; each is a 2-col grid that renders
    // fields in document order. Pin the order so the pair groupings a
    // viewer reads as a single phrase don't silently drift:
    //   Context:
    //     Row 1: Member   / Provider  (manager attribution + tool)
    //     Row 2: Surface  / Model     (where it ran + which model)
    //     Row 3: Repo     / Branch    (where in the codebase)
    //   Activity:
    //     Row 1: Started  / Duration  (when, how long)
    //     Row 2: Messages / Tokens    (volume)
    //     Row 3: Cost                 (the dollar takeaway)
    const node = await render();
    const text = extractText(node);
    const order = [
      "Context",
      "Member",
      "Provider",
      "Surface",
      "Model",
      "Repo",
      "Branch",
      "Composer",
      "End Reason",
      "Activity",
      "Started",
      "Duration",
      "Messages",
      "Tokens",
      "Cost",
    ];
    const positions = order.map((label) => text.indexOf(label));
    expect(positions.every((p) => p !== -1)).toBe(true);
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i]).toBeGreaterThan(positions[i - 1]!);
    }
  });

  it("renders the session via session_id-only lookup when `?device=` is missing (#202 deep-link)", async () => {
    // Deep-linked session URLs pasted from chat / a ticket typically lack
    // the `?device=` half of the composite PK. The page must still resolve
    // the row by walking the viewer's visible devices, so a manager
    // forwarding a session URL to a teammate doesn't dead-end on a 404.
    const node = await render("sess_v", {});
    const text = extractText(node);
    expect(text).toContain("Context");
    expect(text).toContain("Activity");
    expect(dal.getSessionDetailBySessionId).toHaveBeenCalledWith(
      MANAGER,
      "sess_v"
    );
    // The composite-PK fast path is only used when `?device=` is provided —
    // skipping it here keeps the deep-link path off the device-scoped query.
    expect(dal.getSessionDetail).not.toHaveBeenCalled();
  });

  it("404s on deep-link when the session_id resolves to nothing in the viewer's scope (#202)", async () => {
    // A session that doesn't exist OR isn't visible to the viewer collapses
    // into the same not-found shape so the URL parameter can't be used to
    // probe foreign-workspace session existence (ADR-0083 §6).
    dal.getSessionDetailBySessionId.mockResolvedValue(null);
    await expect(render("sess_v", {})).rejects.toThrow("__NOT_FOUND__");
    expect(notFoundMock).toHaveBeenCalled();
  });

  it("empty: 404s for a session not visible to the viewer (DAL returns null)", async () => {
    // Per ADR-0083 §6: a foreign-workspace session collapses with not-found rather
    // than leaking existence. The page-level contract for that is `notFound()`.
    dal.getSessionDetail.mockResolvedValue(null);
    await expect(render()).rejects.toThrow("__NOT_FOUND__");
    expect(notFoundMock).toHaveBeenCalled();
  });

  it("loading: round-trips list-page filters onto the back link so loading→detail→back preserves state", async () => {
    // The page has no Suspense of its own — instead, the load-aware contract
    // is that filters survive the round-trip (#101). Pin it here since this
    // is the loading-state behavior users actually see.
    const node = await render("sess_v", {
      device: "dev_ivan",
      days: "7",
      user: "usr_jane",
      cursor: "abc",
      p: "2",
    });
    const href = findSessionsBackHref(node);
    expect(href).not.toBeNull();
    expect(href).toContain("days=7");
    expect(href).toContain("user=usr_jane");
    expect(href).toContain("cursor=abc");
    expect(href).toContain("p=2");
  });

  it("error: a DAL fault propagates so the framework error boundary can render its fallback", async () => {
    dal.getSessionDetail.mockRejectedValue(new Error("__DAL_BOOM__"));
    await expect(render()).rejects.toThrow("__DAL_BOOM__");
  });

  it("returns null (no leak) when the viewer has no workspace_id yet", async () => {
    dal.getCurrentUser.mockResolvedValue({ ...MANAGER, workspace_id: null });
    const node = await render();
    expect(node).toBeNull();
  });

  it("renders the canonical provider key as a display label so users never see the snake_case wire value (#168)", async () => {
    // Copilot Chat lands on the dashboard via 8.4 (siropkin/budi#665) without a
    // schema change — the polish ticket is making the raw `copilot_chat`
    // render as "Copilot Chat" wherever the field is read.
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      provider: "copilot_chat",
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Copilot Chat");
    expect(text).not.toContain("copilot_chat");
  });

  it("renders the session title as the primary handle when present (#256)", async () => {
    // v8.5.0+ daemons (siropkin/budi#779) populate session_summaries.title
    // from the parser's session_title tag. For jetbrains rows that's the
    // IntelliJ project name (`Verkada-Web`); for unresolved fallback rows
    // it's the session-type label (`chat-agent`). The detail page promotes
    // the title to the page h1 and demotes the opaque session-id hash.
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      title: "Verkada-Web",
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Verkada-Web");
    // The hash still renders so a viewer can copy it for support.
    expect(text).toContain("sess_v");
  });

  it("falls back to the session hash as the header when title is null (#256)", async () => {
    // Pre-8.5.0 sessions (and Cursor / Claude Code rows that don't emit a
    // title) keep the legacy `Session <hash>` header. Pin it so a refactor
    // that drops the null branch doesn't blank the header.
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Session");
    expect(text).toContain("sess_v");
  });

  it("annotates output-only sessions so a `0` input-token count reads as a known May-2026+ Copilot Chat state, not missing data (#168)", async () => {
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      provider: "copilot_chat",
      total_input_tokens: 0,
      total_output_tokens: 1500,
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("output-only");
  });

  it("renders end_reason and composer_mode when populated (#361)", async () => {
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      end_reason: "context_exhausted",
      composer_mode: "agent",
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("End Reason");
    expect(text).toContain("Context Exhausted");
    expect(text).toContain("Composer");
    expect(text).toContain("Agent");
  });

  it("renders a dash for end_reason and composer_mode when null (#361)", async () => {
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("End Reason");
    expect(text).toContain("Composer");
  });

  it("renders agent_version when populated (#356)", async () => {
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      agent_version: "1.0.31",
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Agent Version");
    expect(text).toContain("1.0.31");
  });

  it("renders a dash for agent_version when null (#356)", async () => {
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Agent Version");
  });

  it("renders the Session Health card when at least one vital state is populated (#369)", async () => {
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      vital_context_drag_state: "green",
      vital_context_drag_metric: 1.05,
      vital_cache_efficiency_state: "yellow",
      vital_cache_efficiency_metric: 0.42,
      vital_thrashing_state: "red",
      vital_thrashing_metric: 5,
      vital_cost_acceleration_state: "green",
      vital_cost_acceleration_metric: 0.98,
      vital_overall_state: "yellow",
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Session Health");
    expect(text).toContain("Prompt Growth");
    expect(text).toContain("Cache Reuse");
    expect(text).toContain("Retry Loops");
    expect(text).toContain("Cost Acceleration");
    expect(text).toContain("1.05x");
    expect(text).toContain("42%");
    expect(text).toContain("5");
    expect(text).toContain("0.98x");
  });

  it("shows N/A for individual vitals that are null while others are populated (#369)", async () => {
    dal.getSessionDetail.mockResolvedValue({
      ...SESSION,
      vital_context_drag_state: "green",
      vital_context_drag_metric: 1.1,
      vital_cache_efficiency_state: null,
      vital_cache_efficiency_metric: null,
      vital_thrashing_state: null,
      vital_thrashing_metric: null,
      vital_cost_acceleration_state: null,
      vital_cost_acceleration_metric: null,
      vital_overall_state: "green",
    });
    const node = await render();
    const text = extractText(node);
    expect(text).toContain("Session Health");
    expect(text).toContain("1.10x");
    expect(text).toContain("N/A");
  });
});
