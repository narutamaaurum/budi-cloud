"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { clsx } from "clsx";
import { DEFAULT_UNIT, UNITS, UNITS_STORAGE_KEY, parseUnit } from "@/lib/units";

export function UnitsSelector() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlValue = searchParams.get("units");
  const current = parseUnit(urlValue);

  useEffect(() => {
    if (urlValue) return;
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(UNITS_STORAGE_KEY);
    const persisted = parseUnit(stored);
    if (persisted === DEFAULT_UNIT) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("units", persisted);
    router.replace(`?${params.toString()}`);
  }, [urlValue, router, searchParams]);

  function selectUnit(value: string) {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(UNITS_STORAGE_KEY, value);
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("units", value);
    router.push(`?${params.toString()}`);
  }

  return (
    <div
      role="radiogroup"
      aria-label="Display units"
      className="flex gap-1 rounded-lg border border-border bg-surface p-1"
    >
      {UNITS.map((u) => (
        <button
          key={u.value}
          role="radio"
          aria-checked={current === u.value}
          onClick={() => selectUnit(u.value)}
          className={clsx(
            "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            current === u.value
              ? "bg-overlay-hover text-heading"
              : "text-label hover:text-heading"
          )}
        >
          {u.label}
        </button>
      ))}
    </div>
  );
}
