import React from 'react';
import {
  PlusCircle,
  Flame,
  CheckCircle2,
  Target,
  TrendingDown,
  TrendingUp,
  Minus,
} from 'lucide-react';
import type { DashboardRuntimeContext, DashboardLayoutItem, DashboardComponentView } from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';
import {
  getStatusMetrics,
  getCheckInMetrics,
} from '../dashboardMetrics';
import { translateStage } from '../../utils/terminology';
import { PatientOverviewHeader } from '../../components/patient/PatientOverviewHeader';
import { AnomalyBanner } from '../../components/patient/AnomalyBanner';
import { PatientNextActionsCard } from '../../components/patient/PatientNextActionsCard';
import { OVERVIEW_COLORS, SYMPTOM_GROUP_COLORS } from '../../theme/overviewTokens';
import { computeRowCapacity, useAdaptiveDimensions } from '../contentAdaptation';
import { NumberOdometer, TextDecode } from '../../components/shared';

export function renderGreetingToday(ctx: DashboardRuntimeContext) {
  return (
    <div
      className="rounded-2xl p-3.5 sm:p-4 border border-[var(--card-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      style={{
        background: 'var(--greeting-bg)',
        boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
      }}
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-serif text-xl sm:text-2xl text-[var(--text-primary)] font-normal">
            <TextDecode text={ctx.greetingHeadline} />
          </h1>
          <span className="text-sm text-[var(--text-secondary)]">
            {translateStage(ctx.profile?.straw_stage || 'early_perimenopause', 'patient')}
          </span>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">{ctx.returnContextLine}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border ${
              ctx.todayStatus === 'completed'
                ? 'bg-[#E4EFE6] text-[#264A30] border-[#C7DFCD]'
                : ctx.todayStatus === 'incomplete'
                ? 'bg-[#F8DDD6] text-[#6E3528] border-[#EBC2B7]'
                : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--card-border)]'
            }`}
          >
            Today:{' '}
            {ctx.todayStatus === 'completed'
              ? 'Done'
              : ctx.todayStatus === 'incomplete'
              ? 'Partly done'
              : 'Not logged yet'}
          </span>
          <span>
            {ctx.cycleSnapshot
              ? `Last period: ${ctx.cycleSnapshot.lastDate} (${ctx.cycleSnapshot.daysSince}d ago)`
              : 'No period dates logged'}
          </span>
          {ctx.hotFlashesToday > 0 && (
            <span>
              Hot flashes today:{' '}
              <strong className="text-[var(--text-primary)]">{ctx.hotFlashesToday}</strong>
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={ctx.onOpenCheckIn}
          className="min-h-[44px] px-4 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-sm font-semibold shadow-sm inline-flex items-center gap-1.5 transition-opacity"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          <span>{ctx.hasCompletedCheckInToday ? 'Update Check-In' : 'Check In'}</span>
        </button>
        <button
          type="button"
          onClick={ctx.onQuickHotFlash}
          className="min-h-[44px] px-3.5 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[#EBC2B7] text-sm font-medium inline-flex items-center gap-1.5"
        >
          <Flame className="w-4 h-4" aria-hidden="true" />
          <span>Log a Hot Flash</span>
        </button>
      </div>
    </div>
  );
}

export function renderCurrentHealthStatus(
  ctx: DashboardRuntimeContext,
  _item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  if (view === 'chart') {
    return (
      <PatientOverviewHeader
        overview={ctx.overview}
        selectedDays={ctx.selectedDays}
        onSelectDays={ctx.onSelectDays}
        isLoading={ctx.isOverviewLoading}
      />
    );
  }

  const m = getStatusMetrics(ctx);
  const deltaChip =
    m.delta !== null && m.delta !== 0
      ? `${m.delta < 0 ? '↓' : '↑'} ${Math.abs(m.delta)} · ${m.chipLabel}`
      : m.chipLabel;

  return (
    <div
      className="rounded-2xl p-5 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      style={{ background: 'var(--status-improving-bg)' }}
    >
      <div className="space-y-1">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.current_health_status.title}
        </span>
        <div className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
          {m.headline}
        </div>
        <p className="text-base text-[var(--text-secondary)]">
          Based on {m.completeDays} of {m.totalDays} days
        </p>
      </div>
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="font-serif text-[32px] leading-none font-bold text-[var(--text-primary)] tabular-nums">
          {m.score !== null ? (
            <>
              <NumberOdometer value={m.score} /> / 24
            </>
          ) : (
            '— / 24'
          )}
        </span>
        {m.score !== null && (
          <span className="px-2.5 py-1 rounded-full text-sm font-semibold bg-[var(--card-bg)] border border-[var(--card-border)]">
            {m.severityLabel}
          </span>
        )}
        <span className="px-2.5 py-1 rounded-full text-sm font-semibold bg-[var(--sage-fill)] text-[var(--sage-text)]">
          {deltaChip}
        </span>
      </div>
    </div>
  );
}

const ImportantObservationsCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  if (view === 'chart' && ctx.alerts && ctx.alerts.length > 0) {
    return (
      <AnomalyBanner
        alerts={ctx.alerts}
        history={ctx.history}
        onAppointmentBooked={ctx.onAppointmentBooked}
        collapsed={ctx.patternCollapsed}
        onToggleCollapse={ctx.onTogglePatternCollapse}
        isNew={ctx.isNewPattern}
      />
    );
  }

  const allSymptoms = ctx.overview.symptom_ranking.filter((s) => s.reported_days > 0);
  const rowCap = computeRowCapacity({
    heightPx: dims.heightPx,
    headerReservePx: 92,
    rowHeightPx: 44,
    minRows: 2,
    maxRows: Math.max(2, allSymptoms.length),
  });
  const topSymptoms = allSymptoms.slice(0, rowCap);
  const hiddenCount = Math.max(0, allSymptoms.length - topSymptoms.length);

  if (view === 'chart') {
    return (
      <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          {DASHBOARD_STRINGS.components.important_observations.title}
        </h3>
        {topSymptoms.length === 0 ? (
          <p className="text-base text-[var(--text-secondary)]">
            {DASHBOARD_STRINGS.components.important_observations.emptyState}
          </p>
        ) : (
          <div className="space-y-2">
            {topSymptoms.map((s) => {
              const grp =
                SYMPTOM_GROUP_COLORS[s.group] || SYMPTOM_GROUP_COLORS['Physical & Other'];
              const pct = Math.min(100, Math.round((s.avg_intensity_across_assessed / 4) * 100));
              return (
                <div key={s.code} className="space-y-1">
                  <div className="flex justify-between text-sm text-[var(--text-primary)]">
                    <span className="font-medium">{s.name}</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {dims.isWide ? `${s.reported_days}/${s.assessed_days}d · ` : ''}
                      {s.avg_intensity_across_assessed.toFixed(1)} / 4
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--sand-fill)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: grp.strong }}
                    />
                  </div>
                </div>
              );
            })}
            {hiddenCount > 0 && (
              <p className="text-xs font-medium text-[var(--text-secondary)] pt-0.5">
                +{hiddenCount} more recorded {hiddenCount === 1 ? 'symptom' : 'symptoms'}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        {DASHBOARD_STRINGS.components.important_observations.title}
      </h3>
      {ctx.alerts.length > 0 && (
        <p className="text-sm font-semibold text-[var(--blush-text)] bg-[var(--blush-fill)] px-3 py-2 rounded-xl">
          {DASHBOARD_STRINGS.common.urgentPatternLine}
        </p>
      )}
      {topSymptoms.length === 0 && ctx.alerts.length === 0 ? (
        <p className="text-base text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.important_observations.emptyState}
        </p>
      ) : (
        <ul className="space-y-1.5 text-base text-[var(--text-primary)]">
          {topSymptoms.map((s) => (
            <li key={s.code}>
              {s.name}: {s.reported_days} of {s.assessed_days} days logged (
              {s.severity_label.toLowerCase()})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export function renderImportantObservations(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <ImportantObservationsCard ctx={ctx} item={item} view={view} />;
}

const NextStepsCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  if (view === 'chart') {
    return (
      <PatientNextActionsCard
        actions={ctx.overview.next_actions}
        hasActiveObservation={Boolean(ctx.alerts && ctx.alerts.length > 0)}
        appointments={ctx.appointments}
        onTriggerAction={ctx.onNextActionTrigger}
        collapsed={ctx.nextStepsCollapsed}
        onToggleCollapse={ctx.onToggleNextStepsCollapse}
      />
    );
  }

  const allActions = ctx.overview.next_actions || [];
  const rowCap = computeRowCapacity({
    heightPx: dims.heightPx,
    headerReservePx: 92,
    rowHeightPx: 44,
    minRows: 2,
    maxRows: Math.max(2, allActions.length),
  });
  const actions = allActions.slice(0, rowCap);
  const hiddenCount = Math.max(0, allActions.length - actions.length);

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        {DASHBOARD_STRINGS.components.next_steps.title}
      </h3>
      {actions.length === 0 ? (
        <p className="text-base text-[var(--text-secondary)]">
          {DASHBOARD_STRINGS.components.next_steps.emptyState}
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            {actions.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 text-base">
                <span className="text-[var(--text-primary)]">{a.title}</span>
                <button
                  type="button"
                  onClick={() => ctx.onNextActionTrigger(a.target)}
                  className="min-h-[36px] px-3 rounded-xl bg-[var(--sage-fill)] text-[var(--sage-text)] text-sm font-semibold shrink-0"
                >
                  {a.action_label}
                </button>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              +{hiddenCount} more {hiddenCount === 1 ? 'action' : 'actions'}
            </p>
          )}
        </>
      )}
    </div>
  );
};

export function renderNextSteps(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <NextStepsCard ctx={ctx} item={item} view={view} />;
}

const TodaysCheckInCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  const m = getCheckInMetrics(ctx);
  const pct = Math.round((m.answered / m.total) * 100);
  const radius = 26;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ - (pct / 100) * circ;
  const consistencyPct =
    m.totalDays > 0 ? Math.round((m.loggedDays / m.totalDays) * 100) : 0;

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            {DASHBOARD_STRINGS.components.todays_checkin.title}
          </h3>
          <div className="font-serif text-[28px] leading-tight font-bold text-[var(--text-primary)]">
            {m.doneToday ? 'Done today' : `${m.remaining} of ${m.total} left`}
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {m.latestDate ? `Last check-in: ${m.latestDate}` : `${m.loggedDays} of ${m.totalDays} days logged`}
          </p>
          <button
            type="button"
            onClick={ctx.onOpenCheckIn}
            className="mt-1 min-h-[40px] px-3.5 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>{m.doneToday ? 'Review Check-In' : 'Start Check-In'}</span>
          </button>
        </div>

        {view === 'chart' && (
          <svg
            width="72"
            height="72"
            viewBox="0 0 72 72"
            aria-label={`Today's check-in progress: ${m.answered} of ${m.total}`}
            className="shrink-0"
          >
            <circle
              cx="36"
              cy="36"
              r={radius}
              fill="none"
              stroke={OVERVIEW_COLORS.sandFill}
              strokeWidth="7"
            />
            <circle
              cx="36"
              cy="36"
              r={radius}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 36 36)"
            />
            <text
              x="36"
              y="41"
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill="var(--text-primary)"
            >
              {m.answered}/{m.total}
            </text>
          </svg>
        )}
      </div>

      {/* Progressive disclosure when resized taller or wider */}
      {(dims.isTall || dims.isWide) && (
        <div className="pt-3 border-t border-[var(--card-border)] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">
              {m.totalDays}-day logging consistency
            </span>
            <span className="font-semibold text-[var(--text-primary)] tabular-nums">
              {m.loggedDays} of {m.totalDays} days ({consistencyPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--primary)] transition-all"
              style={{ width: `${Math.min(100, consistencyPct)}%` }}
            />
          </div>
          {dims.heightPx >= 340 && (
            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-[var(--text-secondary)] block">Questions today</span>
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {m.answered} of {m.total} answered
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-[var(--text-secondary)] block">Hot flashes today</span>
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {ctx.hotFlashesToday} logged
                </strong>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export function renderTodaysCheckIn(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <TodaysCheckInCard ctx={ctx} item={item} view={view} />;
}

const PersonalHealthGoalsCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  const activeGoals = (ctx.goals || []).filter((g) => g.status === 'active');
  const cap = computeRowCapacity({
    heightPx: dims.heightPx,
    headerReservePx: 92,
    rowHeightPx: dims.isTall ? 46 : 36,
    minRows: 2,
    maxRows: Math.max(2, activeGoals.length),
  });
  const visibleGoals = activeGoals.slice(0, cap);
  const hiddenCount = Math.max(0, activeGoals.length - visibleGoals.length);

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-3">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>{DASHBOARD_STRINGS.components.personal_health_goals.title}</span>
          </h3>
          <button
            type="button"
            onClick={() => ctx.onOpenTab('my_menocare')}
            className="text-sm font-semibold text-[var(--primary)] hover:underline"
          >
            Manage
          </button>
        </div>

        {activeGoals.length === 0 ? (
          <p className="text-base text-[var(--text-secondary)]">
            {DASHBOARD_STRINGS.components.personal_health_goals.emptyState}
          </p>
        ) : view === 'chart' && !dims.isTall ? (
          <div className="flex flex-wrap gap-2">
            {visibleGoals.map((g) => (
              <span
                key={g.id}
                className="px-3 py-1.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-sm font-medium"
              >
                {g.title}
              </span>
            ))}
          </div>
        ) : (
          <ul className="space-y-1.5 text-sm text-[var(--text-primary)]">
            {visibleGoals.map((g) => (
              <li
                key={g.id}
                className="px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]"
              >
                <div className="font-semibold">{g.title}</div>
                {(dims.isWide || dims.isTall) && (g.description || g.review_date) && (
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {[g.description, g.review_date ? `Review ${g.review_date}` : null].filter(Boolean).join(' · ')}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => ctx.onOpenTab('my_menocare')}
          className="text-left text-xs font-semibold text-[var(--primary)] hover:underline"
        >
          +{hiddenCount} more active {hiddenCount === 1 ? 'goal' : 'goals'}
        </button>
      )}
    </div>
  );
};

export function renderPersonalHealthGoals(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <PersonalHealthGoalsCard ctx={ctx} item={item} view={view} />;
}

export function DirectionChip({ delta }: { delta: number | null }) {
  if (delta === null || Math.abs(delta) < 0.3) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--sand-fill)] text-[var(--text-primary)]">
        <Minus className="w-3 h-3" aria-hidden="true" />
        <span>Steady</span>
      </span>
    );
  }
  const improving = delta < 0;
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold"
      style={{
        backgroundColor: improving ? 'var(--sage-fill)' : 'var(--blush-fill)',
        color: improving ? 'var(--sage-text)' : 'var(--blush-text)',
      }}
    >
      {improving ? (
        <TrendingDown className="w-3 h-3" aria-hidden="true" />
      ) : (
        <TrendingUp className="w-3 h-3" aria-hidden="true" />
      )}
      <span>
        {improving ? '↓' : '↑'} {Math.abs(delta).toFixed(1)}
      </span>
    </span>
  );
}
