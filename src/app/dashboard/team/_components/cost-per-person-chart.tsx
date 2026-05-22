"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtCost, fmtDate, fmtFullDate, fmtNum } from "@/lib/format";
import type { Unit } from "@/lib/units";

interface CostPerPersonDatum {
  bucket_day: string;
  cost_cents: number;
  input_tokens: number;
  output_tokens: number;
  active_members: number;
}

export function CostPerPersonChart({
  data,
  unit = "dollars",
}: {
  data: CostPerPersonDatum[];
  unit?: Unit;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">
        No team cost data for this period
      </div>
    );
  }

  const isTokens = unit === "tokens";
  const fmt = isTokens ? fmtNum : fmtCost;
  const seriesLabel = isTokens ? "Tokens / person" : "Cost / person";

  // Days with no active members render as gaps rather than NaN/Infinity bars
  // so the chart visually matches the empty-state semantics elsewhere on the
  // page (#127 acceptance: "render a gap rather than dividing by zero").
  const series = data.map((d) => {
    if (d.active_members <= 0) {
      return { bucket_day: d.bucket_day, value: null as number | null };
    }
    const numerator = isTokens
      ? d.input_tokens + d.output_tokens
      : d.cost_cents;
    return { bucket_day: d.bucket_day, value: numerator / d.active_members };
  });

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart
        data={series}
        margin={{ left: 16, right: 8, top: 8, bottom: 8 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--border-dim)"
          vertical={false}
        />
        <XAxis
          dataKey="bucket_day"
          tickFormatter={fmtDate}
          tick={{ fill: "var(--muted)", fontSize: 12 }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tickFormatter={(v) => fmt(Number(v))}
          tick={{ fill: "var(--muted)", fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={72}
          label={{
            value: seriesLabel,
            angle: -90,
            position: "insideLeft",
            offset: 0,
            dx: -8,
            style: { fill: "var(--muted)", fontSize: 12, textAnchor: "middle" },
          }}
        />
        <Tooltip
          cursor={{ fill: "var(--overlay)" }}
          contentStyle={{
            background: "var(--background)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            fontSize: "13px",
          }}
          labelFormatter={(label) => fmtFullDate(String(label))}
          formatter={(value) => [fmt(Number(value)), seriesLabel]}
        />
        <Bar
          dataKey="value"
          fill="#f59e0b"
          maxBarSize={28}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
