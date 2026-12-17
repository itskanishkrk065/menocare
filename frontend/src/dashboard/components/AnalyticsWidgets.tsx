import React, { useState } from 'react';
import type { DashboardRuntimeContext, DashboardLayoutItem, DashboardComponentView } from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';
import {
  getTrendMetrics,
  getDistributionMetrics,
  getSleepMetrics,
  getHotFlashMetrics,
  getMoodEnergyMetrics,
  getCycleMetrics,
} from '../dashboardMetrics';
import { OverviewBurdenChart } from '../../components/patient/OverviewBurdenChart';
import { SymptomTrendsChart } from '../../components/patient/SymptomTrendsChart';
import { SymptomDistributionDonut } from '../../components/patient/SymptomDistributionDonut';
import { RankedSymptomBreakdown } from '../../components/patient/RankedSymptomBreakdown';
import { DirectionChip } from './OverviewWidgets';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';
import { computeRowCapacity, useAdaptiveDimensions } from '../contentAdaptation';

export function renderSymptomTrends(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  const code = item.config.symptom_code;
  const period = item.config.period || ctx.selectedDays;
  const m = getTrendMetrics(ctx, item.config);

  if (view === 'chart') {
    if (code && ctx.overview.time_series[code]) {
      return (
        <SymptomTrendsChart
          overview={ctx.overview}
          selectedSymptomCode={code}
          windowDays={period}
        />
      );
    }
    return (
      <OverviewBurdenChart
        overview={ctx.overview}
        selectedDays={period}
        onOpenDetailedTrends={() => ctx.onOpenTab('analytics')}
      />
    );
  }

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          {m.label} ({period}d)
        </h3>
        <DirectionChip delta={m.delta} />
      </div>
      <div className="flex flex-wrap items-baseline gap-4">
        <div>
          <span className="text-xs text-[var(--text-secondary)] block">Latest</span>
          <span className="font-serif text-[28px] font-bold text-[var(--text-primary)] tabular-nums">
            {m.latestValue !== null ? `${m.latestValue} / ${m.maxScale}` : '—'}
          </span>
        </div>
        <div>
          <span className="text-xs text-[var(--text-secondary)] block">Period average</span>
          <span className="font-serif text-xl font-semibold text-[var(--text-primary)] tabular-nums">
            {m.average !== null ? `${m.average} / ${m.maxScale}` : '—'}
          </span>
        </div>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">
        Missing days are left blank, never counted as zero.
      </p>
    </div>
  );
}

export function renderSymptomDistribution(
  ctx: DashboardRuntimeContext,
  _item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  if (view === 'chart') {
    return (
      <SymptomDistributionDonut
        distribution={ctx.overview.distribution}
        days={ctx.overview.period.days}
      />
    );
  }

  const m = getDistributionMetrics(ctx);
  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        Share of logged symptom points
      </h3>
      {m.totalPoints === 0 ? (
        <p className="text-base text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.symptom_distribution.emptyState}
        </p>
      ) : (
        <>
          <ul className="space-y-1.5 text-sm text-[var(--text-primary)]">
            {m.items.map((it) => (
              <li key={it.group} className="flex justify-between gap-2">
                <span>{it.group}</span>
                <span className="tabular-nums font-semibold">
                  {it.points} pts ({it.sharePct}%)
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[var(--text-secondary)]">
            Based on {m.totalPoints} total logged symptom points.
          </p>
        </>
      )}
    </div>
  );
}

const SymptomComparisonCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  if (view === 'chart') {
    const cap = computeRowCapacity({
      heightPx: dims.heightPx,
      headerReservePx: 110,
      rowHeightPx: 46,
      minRows: 3,
      maxRows: Math.max(5, ctx.overview.symptom_ranking.length),
    });
    return (
      <RankedSymptomBreakdown
        ranking={ctx.overview.symptom_ranking}
        days={ctx.overview.period.days}
        initialVisibleCount={cap}
        onSelectSymptom={(code) => ctx.onDrillDownTrend(code)}
      />
    );
  }
  return <SymptomComparisonSummary ctx={ctx} item={item} />;
};

const SymptomComparisonSummary: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
}> = ({ ctx, item }) => {
  const dims = useAdaptiveDimensions(item);
  const eligible = [...ctx.overview.symptom_ranking]
    .filter((s) => s.current_obs_count >= 3 && s.previous_obs_count >= 3)
    .sort((a, b) => Math.abs(b.delta_avg_intensity) - Math.abs(a.delta_avg_intensity));
  const cap = computeRowCapacity({
    heightPx: dims.heightPx,
    headerReservePx: 92,
    rowHeightPx: 40,
    minRows: 2,
    maxRows: Math.max(3, eligible.length),
  });
  const top = eligible.slice(0, cap);

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        {DASHBOARD_STRINGS.components.symptom_comparison.title}
      </h3>
      {top.length === 0 ? (
        <p className="text-base text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.symptom_comparison.emptyState}
        </p>
      ) : (
        <ul className="space-y-2">
          {top.map((s) => (
            <li key={s.code} className="flex items-center justify-between gap-2 text-base">
              <span className="text-[var(--text-primary)]">{s.name}</span>
              {item.config.show_comparison !== false && (
                <DirectionChip delta={s.delta_avg_intensity} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export function renderSymptomComparison(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <SymptomComparisonCard ctx={ctx} item={item} view={view} />;
}

export const SymptomCalendarWidget: React.FC<{
  ctx: DashboardRuntimeContext;
  view: DashboardComponentView;
}> = ({ ctx, view }) => {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const series = ctx.overview.burden_series.slice(-30);
  const logged = series.filter((p) => p.status === 'complete' || p.status === 'incomplete').length;
  const notLogged = series.length - logged;
  const selectedPt = series.find((p) => p.date === selectedDate) || null;

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          {DASHBOARD_STRINGS.components.symptom_calendar.title}
        </h3>
        <span className="text-sm text-[var(--text-secondary)] tabular-nums">
          {logged} logged · {notLogged} not logged
        </span>
      </div>

      {view === 'summary' ? (
        <p className="text-base text-[var(--text-primary)]">
          {logged} days logged · {notLogged} days not logged in the last {series.length} days.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label="30-day symptom calendar">
            {series.map((pt) => {
              const isComplete = pt.status === 'complete' && pt.burden !== null;
              const isSelected = pt.date === selectedDate;
              const bg = !isComplete
                ? 'transparent'
                : pt.burden! <= 8
                ? 'var(--sage-fill)'
                : pt.burden! <= 16
                ? 'var(--butter-fill)'
                : 'var(--blush-fill)';
              return (
                <button
                  key={pt.date}
                  type="button"
                  onClick={() => setSelectedDate(pt.date)}
                  aria-label={`${pt.date}: ${isComplete ? `Score ${pt.burden} of 24` : 'Not logged'}`}
                  className={`h-8 rounded-lg border text-xs font-medium tabular-nums ${
                    isSelected ? 'ring-2 ring-[var(--primary)]' : ''
                  }`}
                  style={{
                    backgroundColor: bg,
                    borderColor: 'var(--card-border)',
                    borderStyle: isComplete ? 'solid' : 'dashed',
                  }}
                >
                  {pt.date.slice(8)}
                </button>
              );
            })}
          </div>
          {selectedPt && (
            <p className="text-sm text-[var(--text-secondary)]">
              {selectedPt.date}:{' '}
              {selectedPt.burden !== null
                ? `Symptom score ${selectedPt.burden} / 24`
                : 'No complete check-in on this day'}
            </p>
          )}
        </>
      )}
    </div>
  );
};

const SleepRecoveryCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  const m = getSleepMetrics(ctx);
  const restfulDays = Math.max(0, m.assessedDays - m.reportedDays);

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-2.5">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            {DASHBOARD_STRINGS.components.sleep_recovery.title}
          </h3>
          {m.assessedDays >= 3 && <DirectionChip delta={m.delta} />}
        </div>
        {m.assessedDays === 0 ? (
          <p className="text-base text-[var(--text-secondary)]">
            {DASHBOARD_STRINGS.components.sleep_recovery.emptyState}
          </p>
        ) : (
          <>
            <div className="font-serif text-[28px] leading-tight font-bold text-[var(--text-primary)] tabular-nums">
              {m.reportedDays} of {m.assessedDays} nights
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Disrupted {m.reportedDays} of {m.assessedDays} nights ({m.severityLabel.toLowerCase()})
            </p>
            {view === 'chart' && m.points.length > 0 && (
              <div
                className={`grid gap-1.5 pt-1 ${dims.isWide ? 'grid-cols-15' : 'grid-cols-10'}`}
                aria-hidden="true"
              >
                {m.points.map((pt) => {
                  const missing = pt.intensity === null;
                  const affected = !missing && (pt.intensity ?? 0) > 0;
                  return (
                    <span
                      key={pt.date}
                      title={`${pt.date}: ${missing ? 'No check-in' : affected ? 'Disrupted' : 'Restful'}`}
                      className="w-2.5 h-2.5 rounded-full"
                      style={
                        missing
                          ? { backgroundColor: 'var(--card-border)', opacity: 0.45 }
                          : affected
                          ? { backgroundColor: OVERVIEW_COLORS.lavenderStrong }
                          : { border: `1px solid ${OVERVIEW_COLORS.lavenderStrong}` }
                      }
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {(dims.isTall || dims.isWide) && m.assessedDays > 0 && (
        <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>{restfulDays} restful nights</span>
          {m.avgSeverity !== null && (
            <span className="tabular-nums font-medium text-[var(--text-primary)]">
              Avg severity: {m.avgSeverity.toFixed(1)} / 4
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export function renderSleepRecovery(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <SleepRecoveryCard ctx={ctx} item={item} view={view} />;
}

export function renderHotFlashes(
  ctx: DashboardRuntimeContext,
  _item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  const m = getHotFlashMetrics(ctx);
  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          {DASHBOARD_STRINGS.components.hot_flashes_night_sweats.title}
        </h3>
        {m.assessedDays >= 3 && <DirectionChip delta={m.delta} />}
      </div>

      {!m.hasEventRecords && m.assessedDays === 0 ? (
        <p className="text-base text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.hot_flashes_night_sweats.emptyState}
        </p>
      ) : m.totalEvents === 0 && m.completeDays > 0 && m.reportedDays === 0 ? (
        <p className="text-base text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.hot_flashes_night_sweats.zeroLoggedState}
        </p>
      ) : (
        <>
          <div className="font-serif text-[28px] leading-tight font-bold text-[var(--text-primary)] tabular-nums">
            {m.hasEventRecords ? `${m.totalEvents} logged` : `${m.reportedDays} of ${m.assessedDays} days`}
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            How strong: {m.severityLabel} ({m.reportedDays} of {m.assessedDays} days)
          </p>
          {view === 'chart' && m.points.length > 0 && (
            <div className="flex items-end gap-1 h-10 pt-1" aria-hidden="true">
              {m.points.slice(-14).map((pt) => (
                <span
                  key={pt.date}
                  className="flex-1 rounded-t-sm"
                  style={{
                    height: pt.intensity === null ? '15%' : `${Math.max(20, (pt.intensity / 4) * 100)}%`,
                    backgroundColor:
                      pt.intensity === null ? 'var(--card-border)' : OVERVIEW_COLORS.blushStrong,
                    opacity: pt.intensity === null ? 0.4 : 0.85,
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function renderMoodEnergy(
  ctx: DashboardRuntimeContext,
  _item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  const rows = getMoodEnergyMetrics(ctx);
  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        {DASHBOARD_STRINGS.components.mood_energy.title}
      </h3>
      <div className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.code} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-base font-medium text-[var(--text-primary)] block">
                {r.label}
              </span>
              <span className="text-sm text-[var(--text-secondary)] tabular-nums">
                {r.avg !== null ? `${r.avg} / 4 avg` : 'Not enough data'}
              </span>
            </div>
            {view === 'chart' && r.points.length > 0 && (
              <div className="flex items-end gap-0.5 h-6 w-24" aria-hidden="true">
                {r.points.map((pt) => (
                  <span
                    key={pt.date}
                    className="flex-1 rounded-t-xs"
                    style={{
                      height: pt.intensity === null ? '15%' : `${Math.max(20, (pt.intensity / 4) * 100)}%`,
                      backgroundColor:
                        pt.intensity === null ? 'var(--card-border)' : OVERVIEW_COLORS.butterStrong,
                    }}
                  />
                ))}
              </div>
            )}
            <DirectionChip delta={r.delta} />
          </div>
        ))}
      </div>
    </div>
  );
}

const CyclePeriodCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  const m = getCycleMetrics(ctx);
  const historyLimit = dims.isWide || dims.isTall ? 16 : 10;

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-2.5">
      <div className="space-y-2.5">
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          {DASHBOARD_STRINGS.components.cycle_period.title}
        </h3>
        {!m.latestDate ? (
          <p className="text-base text-[var(--text-secondary)]">
            {DASHBOARD_STRINGS.components.cycle_period.emptyState}
          </p>
        ) : (
          <>
            <div className="font-serif text-[28px] leading-tight font-bold text-[var(--text-primary)]">
              {m.daysAgo} {m.daysAgo === 1 ? 'day' : 'days'} ago
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Recorded: {m.latestDate}
              {m.estimatedNext ? ` · Estimated next: ${m.estimatedNext}` : ''}
            </p>
            {view === 'chart' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1" aria-hidden="true">
                {m.bleedingDays.slice(0, historyLimit).map((d) => (
                  <span
                    key={d.date}
                    title={`Recorded: ${d.date} (${d.status})`}
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: OVERVIEW_COLORS.blushStrong }}
                  />
                ))}
                {m.estimatedNext && (
                  <span
                    title={`Estimated: ${m.estimatedNext}`}
                    className="w-3 h-3 rounded-full border-2 border-dashed"
                    style={{ borderColor: OVERVIEW_COLORS.peachAccent }}
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>

      {dims.isTall && m.bleedingDays.length > 0 && (
        <div className="pt-2 border-t border-[var(--card-border)] text-xs text-[var(--text-secondary)] flex items-center justify-between">
          <span>Solid: recorded · Dashed: estimated</span>
          <span className="tabular-nums font-medium text-[var(--text-primary)]">
            {m.bleedingDays.length} recorded days
          </span>
        </div>
      )}
    </div>
  );
};

export function renderCyclePeriod(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <CyclePeriodCard ctx={ctx} item={item} view={view} />;
}
