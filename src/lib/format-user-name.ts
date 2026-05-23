type UserLike = {
  id: string;
  display_name: string | null;
  email: string | null;
};

/**
 * Build id→display-name map, appending "(email)" when two users
 * share the same display name so they're visually distinguishable.
 */
export function buildUserDisplayNames(users: UserLike[]): Map<string, string> {
  const entries = users.map((u) => {
    const name = u.display_name?.trim() || null;
    const email = u.email?.trim() || null;
    return {
      id: u.id,
      label: name || email || u.id.slice(0, 8),
      email,
      hasName: Boolean(name),
    };
  });

  const counts = new Map<string, number>();
  for (const e of entries) {
    counts.set(e.label, (counts.get(e.label) ?? 0) + 1);
  }

  const result = new Map<string, string>();
  for (const e of entries) {
    const collision = (counts.get(e.label) ?? 0) > 1;
    if (collision && e.hasName && e.email) {
      result.set(e.id, `${e.label} (${e.email})`);
    } else {
      result.set(e.id, e.label);
    }
  }

  return result;
}
