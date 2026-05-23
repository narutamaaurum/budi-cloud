import { Suspense } from "react";
import {
  getCurrentUser,
  getCostByDevice,
  getDeviceActivityByDay,
  getEarliestActivity,
  getWorkspaceMembers,
  getKnownSurfaces,
} from "@/lib/dal";
import { dateRangeFromDays } from "@/lib/date-range";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { ALL_PERIOD_VALUE } from "@/lib/periods";
import { parseUnit } from "@/lib/units";
import { deviceLabel, fmtCost, fmtNum } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { PeriodSelector } from "@/components/filters/period-selector";
import { UnitsSelector } from "@/components/filters/units-selector";
import { UserFilter } from "@/components/filters/user-filter";
import { SurfaceFilter } from "@/components/filters/surface-filter";
import { parseSurfaceParam } from "@/lib/surface";
import { MemberVisibilityNotice } from "@/app/dashboard/_components/member-visibility-notice";
import { CostBarChart } from "@/components/charts/cost-bar-chart";
import { DeviceCountChart } from "@/app/dashboard/devices/_components/device-count-chart";
import { CostPerDeviceChart } from "@/app/dashboard/devices/_components/cost-per-device-chart";
import { StatCard } from "@/components/stat-card";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

export default async function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<{
    days?: string;
    user?: string;
    units?: string;
    surface?: string;
  }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user?.workspace_id) return null;

  const unit = parseUnit(params.units);
  const surfaces = parseSurfaceParam(params.surface);
  const scope = { scopedUserId: params.user || null, surfaces };
  const earliestActivity =
    params.days === ALL_PERIOD_VALUE
      ? await getEarliestActivity(user, scope)
      : null;
  const tz = await getViewerTimeZone();
  const range = dateRangeFromDays(params.days, earliestActivity, tz);
  const [devices, deviceActivity, members, knownSurfaces] = await Promise.all([
    getCostByDevice(user, range, scope),
    getDeviceActivityByDay(user, range, scope),
    user.role === "manager"
      ? getWorkspaceMembers(user.workspace_id)
      : Promise.resolve([]),
    getKnownSurfaces(user, { scopedUserId: scope.scopedUserId }),
  ]);

  const showOwnerColumn = user.role === "manager";
  const isTokens = unit === "tokens";
  const valueWord = isTokens ? "Tokens" : "Cost";
  const perDeviceTitle = isTokens ? "Tokens per Device" : "Cost per Device";
  const fmtValue = (cost_cents: number, tokens: number) =>
    isTokens ? fmtNum(tokens) : fmtCost(cost_cents);

  // Mirrors the Team-page identifier label so the manager view distinguishes
  // two laptops both labelled `"laptop"` sitting under different owners.
  const labelFor = (d: (typeof devices)[number]) =>
    showOwnerColumn && d.owner_name
      ? `${deviceLabel(d.id, d.label)} — ${d.owner_name}`
      : deviceLabel(d.id, d.label);

  // Multiple device_id records can resolve to the same display label (e.g.
  // same hostname after re-running `cloud init`). Merge by label so chart and
  // table show one row per visual bucket — mirrors the Repos page pattern.
  const deviceBuckets = new Map<
    string,
    { cost_cents: number; input_tokens: number; output_tokens: number }
  >();
  for (const d of devices) {
    const label = labelFor(d);
    const existing = deviceBuckets.get(label);
    if (existing) {
      existing.cost_cents += d.cost_cents;
      existing.input_tokens += d.input_tokens;
      existing.output_tokens += d.output_tokens;
    } else {
      deviceBuckets.set(label, {
        cost_cents: d.cost_cents,
        input_tokens: d.input_tokens,
        output_tokens: d.output_tokens,
      });
    }
  }

  const deviceRows = Array.from(deviceBuckets, ([label, totals]) => ({
    label,
    cost_cents: totals.cost_cents,
    tokens: totals.input_tokens + totals.output_tokens,
  }));

  const chartRows = deviceRows.filter((d) => d.cost_cents > 0 || d.tokens > 0);

  const distinctActiveDevices = chartRows.length;
  const totalCostCents = chartRows.reduce((s, d) => s + d.cost_cents, 0);
  const totalTokens = chartRows.reduce((s, d) => s + d.tokens, 0);
  const perDeviceNumerator = isTokens ? totalTokens : totalCostCents;
  const avgPerDevice =
    distinctActiveDevices > 0
      ? perDeviceNumerator / distinctActiveDevices
      : null;

  const activeDevicesLabel =
    distinctActiveDevices > 0 ? fmtNum(distinctActiveDevices) : "—";
  const avgPerDeviceLabel =
    avgPerDevice === null
      ? "—"
      : isTokens
        ? fmtNum(Math.round(avgPerDevice))
        : fmtCost(avgPerDevice);

  return (
    <div className="space-y-6">
      <PageHeader title="Devices">
        <Suspense>
          <div className="flex flex-wrap items-center gap-3">
            <UserFilter members={members} role={user.role} />
            <SurfaceFilter surfaces={knownSurfaces} />
            <UnitsSelector />
            <PeriodSelector />
          </div>
        </Suspense>
      </PageHeader>

      {user.role === "member" && <MemberVisibilityNotice />}

      <Card>
        <CardHeader>
          <CardTitle>{`${valueWord} by Device`}</CardTitle>
        </CardHeader>
        <CardContent>
          {chartRows.length === 0 ? (
            <CostBarChart
              data={[]}
              emptyLabel={`No device ${valueWord.toLowerCase()} data for this period`}
              unit={unit}
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <CostBarChart
                data={chartRows}
                emptyLabel={`No device ${valueWord.toLowerCase()} data for this period`}
                unit={unit}
              />
              <div>
                <table className="hidden w-full text-sm sm:table">
                  <thead>
                    <tr className="border-b border-border text-left text-label">
                      <th className="pb-2 font-medium">Device</th>
                      <th className="pb-2 text-right font-medium">
                        {valueWord}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {chartRows.map((d) => (
                      <tr key={d.label} className="border-b border-border-dim">
                        <td className="py-2 text-label">{d.label}</td>
                        <td className="py-2 text-right tabular-nums text-label">
                          {fmtValue(d.cost_cents, d.tokens)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="divide-y divide-white/5 text-sm sm:hidden">
                  {chartRows.map((d) => (
                    <li
                      key={d.label}
                      className="flex items-center justify-between py-2"
                    >
                      <span className="text-label">{d.label}</span>
                      <span className="tabular-nums text-label">
                        {fmtValue(d.cost_cents, d.tokens)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Device Count</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 sm:grid-cols-[auto,1fr] sm:items-center">
            <StatCard title="Active devices" value={activeDevicesLabel} />
            <DeviceCountChart data={deviceActivity} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{perDeviceTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 sm:grid-cols-[auto,1fr] sm:items-center">
            <StatCard
              title={isTokens ? "Avg tokens per device" : "Avg cost per device"}
              value={avgPerDeviceLabel}
            />
            <CostPerDeviceChart data={deviceActivity} unit={unit} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
