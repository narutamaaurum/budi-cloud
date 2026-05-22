import { Card } from "@/components/ui/card";

interface Delta {
  label: string;
  direction: "up" | "down" | "flat";
}

export function StatCard({
  title,
  value,
  subtitle,
  delta,
  deltaCaption,
}: {
  title: string;
  value: string;
  subtitle?: string;
  delta?: Delta;
  deltaCaption?: string;
}) {
  const deltaColor =
    delta?.direction === "up"
      ? "text-emerald-400"
      : delta?.direction === "down"
        ? "text-rose-400"
        : "text-muted";
  return (
    <Card>
      <p className="text-sm font-medium text-label">{title}</p>
      <p className="mt-2 text-3xl font-semibold text-heading">{value}</p>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      {delta && deltaCaption && (
        <p className="mt-1 text-xs text-muted">
          <span className={`font-medium ${deltaColor}`}>{delta.label}</span>{" "}
          {deltaCaption}
        </p>
      )}
    </Card>
  );
}
