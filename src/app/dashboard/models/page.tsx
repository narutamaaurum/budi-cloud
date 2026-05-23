import { Suspense } from "react";
import {
  getCurrentUser,
  getCostByModel,
  getCostByEffort,
  getCostBySurface,
  getModelActivityByDay,
  getEarliestActivity,
  getWorkspaceMembers,
  getKnownSurfaces,
  getModelDisplayMap,
} from "@/lib/dal";
import { dateRangeFromDays } from "@/lib/date-range";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { ALL_PERIOD_VALUE } from "@/lib/periods";
import { parseUnit } from "@/lib/units";
import {
  buildCostCellTooltip,
  fmtCost,
  fmtNum,
  formatEffort,
  formatModelName,
  formatProvider,
} from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { PeriodSelector } from "@/components/filters/period-selector";
import { UnitsSelector } from "@/components/filters/units-selector";
import { UserFilter } from "@/components/filters/user-filter";
import { SurfaceFilter } from "@/components/filters/surface-filter";
import {
  formatSurface,
  isAllUnknownSurface,
  parseSurfaceParam,
} from "@/lib/surface";
import { MemberVisibilityNotice } from "@/app/dashboard/_components/member-visibility-notice";
import { CostBarChart } from "@/components/charts/cost-bar-chart";
import { ModelCountChart } from "@/app/dashboard/models/_components/model-count-chart";
import { CostPerModelChart } from "@/app/dashboard/models/_components/cost-per-model-chart";
import { StatCard } from "@/components/stat-card";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

export default async function ModelsPage({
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
  const [
    models,
    modelActivity,
    members,
    knownSurfaces,
    surfaceShare,
    modelDisplayMap,
    effortShare,
  ] = await Promise.all([
    getCostByModel(user, range, scope),
    getModelActivityByDay(user, range, scope),
    user.role === "manager"
      ? getWorkspaceMembers(user.workspace_id)
      : Promise.resolve([]),
    getKnownSurfaces(user, { scopedUserId: scope.scopedUserId }),
    getCostBySurface(user, range, scope),
    getModelDisplayMap(),
    getCostByEffort(user, range, scope),
  ]);

  const isTokens = unit === "tokens";
  const valueWord = isTokens ? "Tokens" : "Cost";
  const perModelTitle = isTokens ? "Tokens per Model" : "Cost per Model";
  const fmtValue = (cost_cents: number, tokens: number) =>
    isTokens ? fmtNum(tokens) : fmtCost(cost_cents);

  // Multiple raw model strings can collapse to the same display label after
  // stripping date suffixes (e.g. `claude-sonnet-4-20250514` and
  // `claude-sonnet-4-20250520` both become `claude-sonnet-4`). Merge by
  // `(provider, displayName)` so the chart and table show one row per
  // distinct model the user actually sees — same pattern as repos/page.tsx.
  const modelBuckets = new Map<
    string,
    {
      provider: string;
      displayName: string;
      cost_cents: number;
      cost_cents_ingested: number;
      input_tokens: number;
      output_tokens: number;
    }
  >();
  for (const m of models) {
    const displayName = formatModelName(m.model, modelDisplayMap);
    const key = `${m.provider}\0${displayName}`;
    const existing = modelBuckets.get(key);
    if (existing) {
      existing.cost_cents += m.cost_cents;
      existing.cost_cents_ingested += m.cost_cents_ingested;
      existing.input_tokens += m.input_tokens;
      existing.output_tokens += m.output_tokens;
    } else {
      modelBuckets.set(key, {
        provider: m.provider,
        displayName,
        cost_cents: m.cost_cents,
        cost_cents_ingested: m.cost_cents_ingested,
        input_tokens: m.input_tokens,
        output_tokens: m.output_tokens,
      });
    }
  }
  const mergedModels = Array.from(modelBuckets.values()).sort(
    (a, b) => b.cost_cents - a.cost_cents
  );

  const chartRows = mergedModels.map((m) => ({
    label: m.displayName,
    cost_cents: m.cost_cents,
    tokens: m.input_tokens + m.output_tokens,
  }));

  const distinctActiveModels = mergedModels.length;
  const totalCostCents = mergedModels.reduce((s, m) => s + m.cost_cents, 0);
  const totalTokens = mergedModels.reduce(
    (s, m) => s + m.input_tokens + m.output_tokens,
    0
  );
  const perModelNumerator = isTokens ? totalTokens : totalCostCents;
  const avgPerModel =
    distinctActiveModels > 0 ? perModelNumerator / distinctActiveModels : null;

  const activeModelsLabel =
    distinctActiveModels > 0 ? fmtNum(distinctActiveModels) : "—";
  const avgPerModelLabel =
    avgPerModel === null
      ? "—"
      : isTokens
        ? fmtNum(Math.round(avgPerModel))
        : fmtCost(avgPerModel);

  return (
    <div className="space-y-6">
      <PageHeader title="Models">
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
          <CardTitle>{`${valueWord} by Model`}</CardTitle>
        </CardHeader>
        <CardContent>
          {chartRows.length === 0 ? (
            <CostBarChart
              data={[]}
              emptyLabel={`No model ${valueWord.toLowerCase()} data for this period`}
              unit={unit}
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <CostBarChart
                data={chartRows}
                emptyLabel={`No model ${valueWord.toLowerCase()} data for this period`}
                unit={unit}
              />
              <div>
                <table className="hidden w-full text-sm sm:table">
                  <thead>
                    <tr className="border-b border-border text-left text-label">
                      <th className="pb-2 font-medium">Provider</th>
                      <th className="pb-2 font-medium">Model</th>
                      <th className="pb-2 text-right font-medium">In</th>
                      <th className="pb-2 text-right font-medium">Out</th>
                      <th className="pb-2 text-right font-medium">
                        {valueWord}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {mergedModels.map((m, i) => (
                      <tr
                        key={`${m.provider}/${m.displayName}/${i}`}
                        className="border-b border-border-dim"
                      >
                        <td className="py-2 text-label">
                          {formatProvider(m.provider)}
                        </td>
                        <td className="py-2 text-label">{m.displayName}</td>
                        <td className="py-2 text-right tabular-nums text-label">
                          {fmtNum(m.input_tokens)}
                        </td>
                        <td className="py-2 text-right tabular-nums text-label">
                          {fmtNum(m.output_tokens)}
                        </td>
                        <td
                          className="py-2 text-right tabular-nums text-label"
                          title={
                            isTokens
                              ? undefined
                              : buildCostCellTooltip(
                                  m.cost_cents_ingested,
                                  m.cost_cents
                                )
                          }
                        >
                          {fmtValue(
                            m.cost_cents,
                            m.input_tokens + m.output_tokens
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="divide-y divide-white/5 text-sm sm:hidden">
                  {mergedModels.map((m, i) => (
                    <li
                      key={`${m.provider}/${m.displayName}/${i}`}
                      className="flex flex-col gap-1 py-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-label">{m.displayName}</span>
                        <span
                          className="tabular-nums text-label"
                          title={
                            isTokens
                              ? undefined
                              : buildCostCellTooltip(
                                  m.cost_cents_ingested,
                                  m.cost_cents
                                )
                          }
                        >
                          {fmtValue(
                            m.cost_cents,
                            m.input_tokens + m.output_tokens
                          )}
                        </span>
                      </div>
                      <div className="text-xs tabular-nums text-muted">
                        {formatProvider(m.provider)} · in{" "}
                        {fmtNum(m.input_tokens)} · out {fmtNum(m.output_tokens)}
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
          <CardTitle>{`${valueWord} by Surface`}</CardTitle>
        </CardHeader>
        <CardContent>
          <CostBarChart
            data={
              isAllUnknownSurface(surfaceShare)
                ? []
                : surfaceShare.map((s) => ({
                    label: formatSurface(s.surface),
                    cost_cents: s.cost_cents,
                    tokens: s.input_tokens + s.output_tokens,
                  }))
            }
            emptyLabel={
              isAllUnknownSurface(surfaceShare)
                ? "Per-surface breakdown not available — every row in this window is tagged Unknown. Update local Budi to v8.4.2+ to start emitting surface tags."
                : knownSurfaces.length <= 1
                  ? "Single-surface workspace — break out per-surface spend after a second IDE / CLI starts syncing."
                  : `No surface ${valueWord.toLowerCase()} data for this period`
            }
            unit={unit}
          />
        </CardContent>
      </Card>

      {effortShare.length > 0 &&
        !effortShare.every((e) => e.effort === "unknown") && (
          <Card>
            <CardHeader>
              <CardTitle>{`${valueWord} by Effort Level`}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6 sm:grid-cols-2">
                <CostBarChart
                  data={effortShare.map((e) => ({
                    label: formatEffort(e.effort),
                    cost_cents: e.cost_cents,
                    tokens: e.input_tokens + e.output_tokens,
                  }))}
                  emptyLabel={`No effort ${valueWord.toLowerCase()} data for this period`}
                  unit={unit}
                />
                <div>
                  <table className="hidden w-full text-sm sm:table">
                    <thead>
                      <tr className="border-b border-border text-left text-label">
                        <th className="pb-2 font-medium">Effort</th>
                        <th className="pb-2 text-right font-medium">
                          Messages
                        </th>
                        <th className="pb-2 text-right font-medium">
                          Reasoning
                        </th>
                        <th className="pb-2 text-right font-medium">
                          {valueWord}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {effortShare.map((e, i) => (
                        <tr
                          key={`${e.effort}/${i}`}
                          className="border-b border-border-dim"
                        >
                          <td className="py-2 text-label">
                            {formatEffort(e.effort)}
                          </td>
                          <td className="py-2 text-right tabular-nums text-label">
                            {fmtNum(e.message_count)}
                          </td>
                          <td className="py-2 text-right tabular-nums text-label">
                            {fmtNum(e.reasoning_tokens)}
                          </td>
                          <td className="py-2 text-right tabular-nums text-label">
                            {isTokens
                              ? fmtNum(e.input_tokens + e.output_tokens)
                              : fmtCost(e.cost_cents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ul className="divide-y divide-white/5 text-sm sm:hidden">
                    {effortShare.map((e, i) => (
                      <li
                        key={`${e.effort}/${i}`}
                        className="flex flex-col gap-1 py-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-label">
                            {formatEffort(e.effort)}
                          </span>
                          <span className="tabular-nums text-label">
                            {isTokens
                              ? fmtNum(e.input_tokens + e.output_tokens)
                              : fmtCost(e.cost_cents)}
                          </span>
                        </div>
                        <div className="text-xs tabular-nums text-muted">
                          {fmtNum(e.message_count)} msg ·{" "}
                          {fmtNum(e.reasoning_tokens)} reasoning
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

      <Card>
        <CardHeader>
          <CardTitle>Model Count</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 sm:grid-cols-[auto,1fr] sm:items-center">
            <StatCard title="Active models" value={activeModelsLabel} />
            <ModelCountChart data={modelActivity} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{perModelTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 sm:grid-cols-[auto,1fr] sm:items-center">
            <StatCard
              title={isTokens ? "Avg tokens per model" : "Avg cost per model"}
              value={avgPerModelLabel}
            />
            <CostPerModelChart data={modelActivity} unit={unit} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
