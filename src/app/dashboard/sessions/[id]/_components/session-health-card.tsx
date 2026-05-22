import type { VitalState } from "@/lib/dal";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface SessionHealthCardProps {
  contextDragState: VitalState | null;
  contextDragMetric: number | null;
  cacheEfficiencyState: VitalState | null;
  cacheEfficiencyMetric: number | null;
  thrashingState: VitalState | null;
  thrashingMetric: number | null;
  costAccelerationState: VitalState | null;
  costAccelerationMetric: number | null;
  overallState: VitalState | null;
}

const VITAL_LABELS: {
  key: keyof Pick<
    SessionHealthCardProps,
    | "contextDragState"
    | "cacheEfficiencyState"
    | "thrashingState"
    | "costAccelerationState"
  >;
  metricKey: keyof Pick<
    SessionHealthCardProps,
    | "contextDragMetric"
    | "cacheEfficiencyMetric"
    | "thrashingMetric"
    | "costAccelerationMetric"
  >;
  label: string;
  formatMetric: (v: number) => string;
}[] = [
  {
    key: "contextDragState",
    metricKey: "contextDragMetric",
    label: "Prompt Growth",
    formatMetric: (v) => `${v.toFixed(2)}x`,
  },
  {
    key: "cacheEfficiencyState",
    metricKey: "cacheEfficiencyMetric",
    label: "Cache Reuse",
    formatMetric: (v) => `${(v * 100).toFixed(0)}%`,
  },
  {
    key: "thrashingState",
    metricKey: "thrashingMetric",
    label: "Retry Loops",
    formatMetric: (v) => String(Math.round(v)),
  },
  {
    key: "costAccelerationState",
    metricKey: "costAccelerationMetric",
    label: "Cost Acceleration",
    formatMetric: (v) => `${v.toFixed(2)}x`,
  },
];

export function SessionHealthCard(props: SessionHealthCardProps) {
  const allNull = VITAL_LABELS.every((v) => props[v.key] == null);
  if (allNull) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>Session Health</CardTitle>
          <VitalDot state={props.overallState} />
        </div>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          {VITAL_LABELS.map(({ key, metricKey, label, formatMetric }) => {
            const state = props[key];
            const metric = props[metricKey];
            return (
              <div key={key} className="flex items-center gap-2 min-w-0">
                <VitalDot state={state} />
                <div className="min-w-0">
                  <dt className="text-xs uppercase tracking-wide text-zinc-500">
                    {label}
                  </dt>
                  <dd className="mt-0.5 truncate whitespace-nowrap text-zinc-200">
                    {state == null
                      ? "N/A"
                      : metric != null
                        ? formatMetric(Number(metric))
                        : state}
                  </dd>
                </div>
              </div>
            );
          })}
        </dl>
      </CardContent>
    </Card>
  );
}

const DOT_COLORS: Record<string, string> = {
  green: "bg-emerald-400",
  yellow: "bg-amber-400",
  red: "bg-rose-400",
};

export function VitalDot({ state }: { state: VitalState | null }) {
  const color = state ? (DOT_COLORS[state] ?? "bg-zinc-500") : "bg-zinc-500";
  const label = state ?? "N/A";
  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${color}`}
      title={label}
      aria-label={label}
    />
  );
}
