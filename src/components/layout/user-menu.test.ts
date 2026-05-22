import { describe, it, expect } from "vitest";
import {
  getInitials,
  resolveDisplayName,
  noopSubscribe,
  clientSnapshot,
  serverSnapshot,
} from "@/components/layout/user-menu";

describe("useSyncExternalStore helpers", () => {
  it("noopSubscribe returns a no-op unsubscribe", () => {
    const unsub = noopSubscribe();
    expect(typeof unsub).toBe("function");
    unsub();
  });

  it("clientSnapshot returns true (mounted)", () => {
    expect(clientSnapshot()).toBe(true);
  });

  it("serverSnapshot returns false (SSR)", () => {
    expect(serverSnapshot()).toBe(false);
  });
});

describe("resolveDisplayName", () => {
  it("returns the trimmed name when present", () => {
    expect(resolveDisplayName("Jane Doe")).toBe("Jane Doe");
  });

  it("falls back to 'User' for null", () => {
    expect(resolveDisplayName(null)).toBe("User");
  });

  it("falls back to 'User' for empty string", () => {
    expect(resolveDisplayName("")).toBe("User");
  });

  it("falls back to 'User' for whitespace-only", () => {
    expect(resolveDisplayName("   ")).toBe("User");
  });
});

describe("getInitials", () => {
  it("extracts up to two initials from a full name", () => {
    expect(getInitials("Jane Doe")).toBe("JD");
  });

  it("uses a single initial for a mononym", () => {
    expect(getInitials("Alice")).toBe("A");
  });

  it("ignores extra name parts beyond two", () => {
    expect(getInitials("Mary Jane Watson")).toBe("MJ");
  });

  it("handles extra internal whitespace", () => {
    expect(getInitials("Bob   Smith")).toBe("BS");
  });

  it("uppercases lowercase input", () => {
    expect(getInitials("charlie brown")).toBe("CB");
  });
});
