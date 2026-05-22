import { Suspense } from "react";
import {
  getCurrentUser,
  getTagKeys,
  getTagBreakdown,
  getTagTrend,
  getEarliestActivity,
  getWorkspaceMembers,
  getKnownSurfaces,
} from "@/lib/dal";
import { dateRangeFromDays } from "@/lib/date-range";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { ALL_PERIOD_VALUE } from "@/lib/periods";
import { parseUnit } from "@/lib/units";
import { fmtCost, fmtNum } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { PeriodSelector } from "@/components/filters/period-selector";
import { UnitsSelector } from "@/components/filters/units-selector";
import { UserFilter } from "@/components/filters/user-filter";
import { SurfaceFilter } from "@/components/filters/surface-filter";
import { parseSurfaceParam } from "@/lib/surface";
import { CostBarChart } from "@/components/charts/cost-bar-chart";
import { TagTrendChart } from "./_components/tag-trend-chart";
import { TagKeySelector } from "./_components/tag-key-selector";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { StatCard } from "@/components/stat-card";

export default async function TagsPage({
  searchParams,
}: {
  searchParams: Promise<{
    days?: string;
    user?: string;
    units?: string;
    surface?: string;
    key?: string;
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

  const [tagKeys, members, knownSurfaces] = await Promise.all([
    getTagKeys(user, range, scope),
    user.role === "manager"
      ? getWorkspaceMembers(user.workspace_id)
      : Promise.resolve([]),
    getKnownSurfaces(user, { scopedUserId: scope.scopedUserId }),
  ]);

  if (tagKeys.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Tags">
          <Suspense>
            <div className="flex flex-wrap items-center gap-3">
              <UserFilter members={members} role={user.role} />
              <SurfaceFilter surfaces={knownSurfaces} />
              <PeriodSelector />
            </div>
          </Suspense>
        </PageHeader>
        <Card>
          <CardContent>
            <div className="flex h-24 items-center justify-center text-sm text-muted">
              No tag data for this period. Update your local Budi daemon to
              start syncing tag rollups.
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const selectedKey = params.key ?? tagKeys[0].tag_key;
  const [breakdown, trend] = await Promise.all([
    getTagBreakdown(user, range, selectedKey, scope),
    getTagTrend(user, range, selectedKey, scope),
  ]);

  const isTokens = unit === "tokens";
  const valueWord = isTokens ? "Messages" : "Cost";

  const chartRows = breakdown.map((r) => ({
    label: r.tag_value,
    cost_cents: r.cost_cents,
    tokens: r.message_count,
  }));

  const totalMessages = breakdown.reduce((s, r) => s + r.message_count, 0);
  const totalCost = breakdown.reduce((s, r) => s + r.cost_cents, 0);
  const distinctValues = breakdown.length;

  return (
    <div className="space-y-6">
      <PageHeader title="Tags">
        <Suspense>
          <div className="flex flex-wrap items-center gap-3">
            <UserFilter members={members} role={user.role} />
            <SurfaceFilter surfaces={knownSurfaces} />
            <UnitsSelector />
            <PeriodSelector />
          </div>
        </Suspense>
      </PageHeader>

      <div className="flex items-center gap-3">
        <span className="text-sm text-label">Tag key:</span>
        <Suspense>
          <TagKeySelector tagKeys={tagKeys} selected={selectedKey} />
        </Suspense>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Distinct values" value={fmtNum(distinctValues)} />
        <StatCard title="Total messages" value={fmtNum(totalMessages)} />
        <StatCard title="Total cost" value={fmtCost(totalCost)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{`${valueWord} by ${selectedKey}`}</CardTitle>
        </CardHeader>
        <CardContent>
          {chartRows.length === 0 ? (
            <CostBarChart
              data={[]}
              emptyLabel={`No ${valueWord.toLowerCase()} data for tag "${selectedKey}"`}
              unit={unit}
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <CostBarChart
                data={chartRows}
                emptyLabel={`No ${valueWord.toLowerCase()} data`}
                unit={unit}
              />
              <div>
                <table className="hidden w-full text-sm sm:table">
                  <thead>
                    <tr className="border-b border-border text-left text-label">
                      <th className="pb-2 font-medium">Value</th>
                      <th className="pb-2 text-right font-medium">Messages</th>
                      <th className="pb-2 text-right font-medium">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.map((r) => (
                      <tr
                        key={r.tag_value}
                        className="border-b border-border-dim"
                      >
                        <td className="py-2 text-label">{r.tag_value}</td>
                        <td className="py-2 text-right tabular-nums text-label">
                          {fmtNum(r.message_count)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-label">
                          {fmtCost(r.cost_cents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="divide-y divide-white/5 text-sm sm:hidden">
                  {breakdown.map((r) => (
                    <li key={r.tag_value} className="flex flex-col gap-1 py-2">
                      <div className="flex items-center justify-between">
                        <span className="text-label">{r.tag_value}</span>
                        <span className="tabular-nums text-label">
                          {isTokens
                            ? fmtNum(r.message_count)
                            : fmtCost(r.cost_cents)}
                        </span>
                      </div>
                      <div className="text-xs tabular-nums text-muted">
                        {fmtNum(r.message_count)} msgs · {fmtCost(r.cost_cents)}
                      </div>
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
          <CardTitle>{`${selectedKey} trend over time`}</CardTitle>
        </CardHeader>
        <CardContent>
          <TagTrendChart
            data={trend}
            unit={isTokens ? "messages" : "dollars"}
          />
        </CardContent>
      </Card>
    </div>
  );
}
