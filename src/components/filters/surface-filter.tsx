"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { formatSurface, parseSurfaceParam } from "@/lib/surface";

const ALL_SURFACE_VALUE = "";
const ALL_SURFACE_LABEL = "All surfaces";

export function SurfaceFilter({ surfaces }: { surfaces: string[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  if (surfaces.length === 0) return null;
  if (surfaces.length === 1 && surfaces[0] === "unknown") return null;

  const raw = searchParams.get("surface");
  const parsed = parseSurfaceParam(raw);
  const current =
    parsed.length === 1 && surfaces.includes(parsed[0])
      ? parsed[0]
      : ALL_SURFACE_VALUE;

  function selectSurface(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === ALL_SURFACE_VALUE) {
      params.delete("surface");
    } else {
      params.set("surface", value);
    }
    const qs = params.toString();
    router.push(qs ? `?${qs}` : "?");
  }

  return (
    <label
      className="flex items-center gap-2 text-sm"
      data-testid="surface-filter"
    >
      <span className="sr-only">Filter by surface</span>
      <select
        value={current}
        onChange={(e) => selectSurface(e.target.value)}
        className="rounded-lg border border-border bg-surface px-3 py-2.5 text-sm font-medium text-label transition-colors hover:bg-surface-hover focus:outline-none focus:ring-1 focus:ring-border"
      >
        <option value={ALL_SURFACE_VALUE}>{ALL_SURFACE_LABEL}</option>
        {surfaces.map((s) => (
          <option key={s} value={s}>
            {formatSurface(s)}
          </option>
        ))}
      </select>
    </label>
  );
}
