import { describe, it, expect, vi, beforeEach } from "vitest";

let nextRpcResult: { data: unknown; error: unknown } = {
  data: 5,
  error: null,
};
let lastRpcName: string | null = null;

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: (name: string) => {
      lastRpcName = name;
      return Promise.resolve(nextRpcResult);
    },
  }),
}));

const CRON_SECRET = "test-cron-secret";

beforeEach(() => {
  lastRpcName = null;
  nextRpcResult = { data: 5, error: null };
  vi.stubEnv("CRON_SECRET", CRON_SECRET);
});

describe("GET /api/cron/rate-limits-cleanup", () => {
  it("returns 401 when no authorization header is sent", async () => {
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/cron/rate-limits-cleanup")
    );
    expect(res.status).toBe(401);
  });

  it("returns 401 when the secret does not match", async () => {
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/cron/rate-limits-cleanup", {
        headers: { authorization: "Bearer wrong-secret" },
      })
    );
    expect(res.status).toBe(401);
  });

  it("calls rate_limits_cleanup and returns deleted count", async () => {
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/cron/rate-limits-cleanup", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, deleted: 5 });
    expect(lastRpcName).toBe("rate_limits_cleanup");
  });

  it("returns 500 when the RPC fails", async () => {
    nextRpcResult = { data: null, error: { message: "connection refused" } };
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/cron/rate-limits-cleanup", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      })
    );
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Cleanup failed");
  });

  it("returns deleted: 0 when the RPC returns non-number data", async () => {
    nextRpcResult = { data: null, error: null };
    const { GET } = await import("./route");
    const res = await GET(
      new Request("http://localhost/api/cron/rate-limits-cleanup", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, deleted: 0 });
  });
});
