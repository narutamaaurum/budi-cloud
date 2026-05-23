"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { buildUserDisplayNames } from "@/lib/format-user-name";

const ALL_TEAM_VALUE = "";
const ALL_TEAM_LABEL = "All team";

export interface UserFilterMember {
  id: string;
  display_name: string | null;
  email: string | null;
}

export function UserFilter({
  members,
  role,
}: {
  members: UserFilterMember[];
  role: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const labels = useMemo(() => buildUserDisplayNames(members), [members]);

  if (role !== "manager") return null;

  const current = searchParams.get("user") ?? ALL_TEAM_VALUE;

  function selectUser(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === ALL_TEAM_VALUE) {
      params.delete("user");
    } else {
      params.set("user", value);
    }
    const qs = params.toString();
    router.push(qs ? `?${qs}` : "?");
  }

  return (
    <label
      className="flex items-center gap-2 text-sm"
      data-testid="user-filter"
    >
      <span className="sr-only">Filter by teammate</span>
      <select
        value={current}
        onChange={(e) => selectUser(e.target.value)}
        className="rounded-lg border border-border bg-surface px-3 py-2.5 text-sm font-medium text-label transition-colors hover:bg-surface-hover focus:outline-none focus:ring-1 focus:ring-border"
      >
        <option value={ALL_TEAM_VALUE}>{ALL_TEAM_LABEL}</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {labels.get(m.id)}
          </option>
        ))}
      </select>
    </label>
  );
}
