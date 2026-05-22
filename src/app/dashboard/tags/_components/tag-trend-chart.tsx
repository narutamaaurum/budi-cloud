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

interface TagTrendData {
  bucket_day: string;
  tag_value: string;
  message_count: number;
  cost_cents: number;
}

const COLORS = [
  "#3b82f6",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
];

export function TagTrendChart({
  data,
  unit = "messages",
}: {
  data: TagTrendData[];
  unit?: Unit | "messages";
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">
        No tag trend data for this period
      </div>
    );
  }

  const isMessages = unit === "messages" || unit === "tokens";
  const fmt = isMessages ? fmtNum : fmtCost;
  const yAxisLabel = isMessages ? "Messages" : "Cost";

  const tagValues = [...new Set(data.map((d) => d.tag_value))];

  const byDay = new Map<string, Record<string, number>>();
  for (const row of data) {
    const existing = byDay.get(row.bucket_day) ?? {};
    existing[row.tag_value] = isMessages ? row.message_count : row.cost_cents;
    byDay.set(row.bucket_day, existing);
  }

  const series = [...byDay.entries()]
    .map(([bucket_day, values]) => ({ bucket_day, ...values }))
    .sort((a, b) => a.bucket_day.localeCompare(b.bucket_day));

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
            value: yAxisLabel,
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
          formatter={(value, name) => [fmt(Number(value)), String(name)]}
        />
        {tagValues.slice(0, COLORS.length).map((tv, i) => (
          <Bar
            key={tv}
            dataKey={tv}
            stackId="tags"
            fill={COLORS[i % COLORS.length]}
            maxBarSize={28}
            radius={
              i === Math.min(tagValues.length, COLORS.length) - 1
                ? [4, 4, 0, 0]
                : [0, 0, 0, 0]
            }
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
