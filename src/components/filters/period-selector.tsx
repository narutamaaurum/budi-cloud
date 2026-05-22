"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { clsx } from "clsx";
import { DEFAULT_PERIOD_DAYS, PERIODS } from "@/lib/periods";

export function PeriodSelector() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const current = searchParams.get("days") ?? String(DEFAULT_PERIOD_DAYS);

  function selectPeriod(days: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("days", days);
    router.push(`?${params.toString()}`);
  }

  return (
    <div className="flex gap-1 rounded-lg border border-border bg-surface p-1">
      {PERIODS.map((p) => (
        <button
          key={p.value}
          onClick={() => selectPeriod(p.value)}
          className={clsx(
            "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            current === p.value
              ? "bg-overlay-hover text-heading"
              : "text-label hover:text-heading"
          )}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
