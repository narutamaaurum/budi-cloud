import { describe, it, expect } from "vitest";
import { buildUserDisplayNames } from "./format-user-name";

describe("buildUserDisplayNames", () => {
  it("returns display_name when unique", () => {
    const map = buildUserDisplayNames([
      { id: "a", display_name: "Alice", email: "alice@x.com" },
      { id: "b", display_name: "Bob", email: "bob@x.com" },
    ]);
    expect(map.get("a")).toBe("Alice");
    expect(map.get("b")).toBe("Bob");
  });

  it("appends email when display names collide", () => {
    const map = buildUserDisplayNames([
      { id: "a", display_name: "Ivan Seredkin", email: "ivan@github.com" },
      { id: "b", display_name: "Ivan Seredkin", email: "ivan@google.com" },
    ]);
    expect(map.get("a")).toBe("Ivan Seredkin (ivan@github.com)");
    expect(map.get("b")).toBe("Ivan Seredkin (ivan@google.com)");
  });

  it("falls back to email when display_name is null", () => {
    const map = buildUserDisplayNames([
      { id: "a", display_name: null, email: "alice@x.com" },
    ]);
    expect(map.get("a")).toBe("alice@x.com");
  });

  it("falls back to truncated id when both are null", () => {
    const map = buildUserDisplayNames([
      { id: "abcdef1234567890", display_name: null, email: null },
    ]);
    expect(map.get("abcdef1234567890")).toBe("abcdef12");
  });

  it("does not append email if name collision but email is null", () => {
    const map = buildUserDisplayNames([
      { id: "a", display_name: "Same", email: null },
      { id: "b", display_name: "Same", email: "same@x.com" },
    ]);
    expect(map.get("a")).toBe("Same");
    expect(map.get("b")).toBe("Same (same@x.com)");
  });

  it("does not disambiguate email-only fallback collisions", () => {
    const map = buildUserDisplayNames([
      { id: "a", display_name: null, email: "shared@x.com" },
      { id: "b", display_name: null, email: "shared@x.com" },
    ]);
    expect(map.get("a")).toBe("shared@x.com");
    expect(map.get("b")).toBe("shared@x.com");
  });

  it("trims whitespace from names and emails", () => {
    const map = buildUserDisplayNames([
      { id: "a", display_name: "  Ivan  ", email: "ivan@x.com" },
    ]);
    expect(map.get("a")).toBe("Ivan");
  });
});
