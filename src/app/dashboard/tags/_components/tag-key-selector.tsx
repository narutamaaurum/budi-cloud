"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function TagKeySelector({
  tagKeys,
  selected,
}: {
  tagKeys: { tag_key: string; distinct_values: number }[];
  selected: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function onSelect(key: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("key", key);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <select
      value={selected ?? ""}
      onChange={(e) => onSelect(e.target.value)}
      className="rounded-lg border border-border bg-surface px-3 py-2.5 text-sm font-medium text-label transition-colors hover:bg-surface-hover focus:outline-none focus:ring-1 focus:ring-border"
    >
      {tagKeys.map((tk) => (
        <option key={tk.tag_key} value={tk.tag_key}>
          {tk.tag_key} ({tk.distinct_values} values)
        </option>
      ))}
    </select>
  );
}
