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
import { fmtDate, fmtFullDate, fmtNum } from "@/lib/format";

interface TeamThrottleDatum {
  bucket_day: string;
  users_hitting_limit: number;
  total_throttle_windows: number;
  total_windows: number;
}

export function TeamThrottleChart({ data }: { data: TeamThrottleDatum[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted">
        No team rate limit data for this period
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ left: 16, right: 8, top: 8, bottom: 8 }}>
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
          allowDecimals={false}
          tickFormatter={fmtNum}
          tick={{ fill: "var(--muted)", fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={48}
          label={{
            value: "Users throttled",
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
          labelFormatter={(l) => fmtFullDate(String(l))}
          formatter={(value, name) => {
            if (name === "users_hitting_limit")
              return [fmtNum(Number(value)), "Users throttled"];
            return [fmtNum(Number(value)), String(name)];
          }}
        />
        <Bar
          dataKey="users_hitting_limit"
          fill="#ef4444"
          maxBarSize={28}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
