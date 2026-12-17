import React from 'react';
import { Pill, Calendar, Check, Bookmark, MessageCircleQuestion } from 'lucide-react';
import type { DashboardRuntimeContext, DashboardLayoutItem, DashboardComponentView } from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';
import { computeRowCapacity, useAdaptiveDimensions } from '../contentAdaptation';

const MedicationCarePlanCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  const meds = (ctx.medications || []).filter((m) => m.is_active !== false);
  const medStats = ctx.overview.daily_life.medications;
  const remainingToday = Math.max(0, medStats.active_count - medStats.taken_today_count);

  const visibleLimit = computeRowCapacity({
    heightPx: dims.heightPx,
    headerReservePx: 136,
    rowHeightPx: 42,
    minRows: 2,
    maxRows: Math.max(2, meds.length),
  });
  const visibleMeds = meds.slice(0, visibleLimit);
  const hiddenCount = Math.max(0, meds.length - visibleMeds.length);

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-2.5">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <Pill className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>{DASHBOARD_STRINGS.components.medication_care_plan.title}</span>
          </h3>
          <button
            type="button"
            onClick={() => ctx.onOpenTab('medications')}
            className="text-sm font-semibold text-[var(--primary)] hover:underline"
          >
            Open
          </button>
        </div>

        {medStats.active_count === 0 ? (
          <p className="text-base text-[var(--text-secondary)]">
            {DASHBOARD_STRINGS.components.medication_care_plan.emptyState}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-serif text-[28px] leading-tight font-bold text-[var(--text-primary)] tabular-nums">
                {remainingToday === 0 ? 'All done today' : `${remainingToday} left today`}
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                {medStats.taken_doses} taken in {ctx.overview.period.days}d · {medStats.active_count} active
              </p>
            </div>
            {view === 'chart' && visibleMeds.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {visibleMeds.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-2 text-sm px-2.5 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-[var(--text-primary)] truncate block">
                        {m.name} ({m.dosage})
                      </span>
                      {dims.isWide && (m.frequency || m.notes) && (
                        <span className="text-xs text-[var(--text-secondary)] truncate block">
                          {[m.frequency, m.notes].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-[var(--text-secondary)] shrink-0">
                      {m.taken_today ? (
                        <span className="inline-flex items-center gap-1 text-[var(--sage-text)] font-semibold">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" /> Taken
                        </span>
                      ) : (
                        'Due today'
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {view === 'chart' && hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => ctx.onOpenTab('medications')}
          className="text-left text-xs font-semibold text-[var(--primary)] hover:underline pt-1"
        >
          +{hiddenCount} more {hiddenCount === 1 ? 'medication' : 'medications'} in Medications
        </button>
      )}
    </div>
  );
};

export function renderMedicationCarePlan(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <MedicationCarePlanCard ctx={ctx} item={item} view={view} />;
}

const AppointmentsInsightsCard: React.FC<{
  ctx: DashboardRuntimeContext;
  item: DashboardLayoutItem;
  view: DashboardComponentView;
}> = ({ ctx, item, view }) => {
  const dims = useAdaptiveDimensions(item);
  const showAppts = item.config.show_appointments !== false;
  const showInsights = item.config.show_insights !== false;
  const showQuestions = item.config.show_questions !== false;

  const upcomingAppts = (ctx.appointments || []).filter(
    (a) => a && a.status !== 'completed' && a.status !== 'cancelled'
  );
  const nextAppt = upcomingAppts[0];
  const rawStatus = String(nextAppt?.status || '').toLowerCase();
  const isConfirmed = rawStatus === 'confirmed' || rawStatus === 'scheduled';
  const statusLabel = isConfirmed ? 'Confirmed' : 'Requested';

  const qCount = ctx.careCompanion?.unanswered_questions_count ?? 0;
  const extraApptLimit = dims.isTall
    ? computeRowCapacity({
        heightPx: dims.heightPx,
        headerReservePx: 190,
        rowHeightPx: 42,
        minRows: 0,
        maxRows: Math.max(0, upcomingAppts.length - 1),
      })
    : 0;

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <span>{DASHBOARD_STRINGS.components.appointments_insights.title}</span>
        </h3>
        <button
          type="button"
          onClick={() => ctx.onOpenTab('care_companion')}
          className="text-sm font-semibold text-[var(--primary)] hover:underline"
        >
          Prepare
        </button>
      </div>

      {view === 'summary' ? (
        <div className="space-y-1.5 text-base text-[var(--text-primary)]">
          {showAppts && (
            <p>
              Visit:{' '}
              {nextAppt
                ? `${statusLabel}${nextAppt.requested_date ? ` (${nextAppt.requested_date})` : ''}`
                : 'No upcoming visit'}
            </p>
          )}
          {showQuestions && <p>Doctor questions: {qCount} unanswered</p>}
          {showInsights && <p>Saved insights: {ctx.savedInsightsCount}</p>}
        </div>
      ) : (
        <>
          <div className={`grid gap-2.5 ${dims.isNarrow ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
            {showAppts && (
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-xs text-[var(--text-secondary)] block">Next visit</span>
                <span className="text-sm font-semibold text-[var(--text-primary)] mt-0.5 block">
                  {nextAppt ? `${statusLabel}${nextAppt.requested_date ? ` · ${nextAppt.requested_date}` : ''}` : 'None requested'}
                </span>
              </div>
            )}
            {showQuestions && (
              <button
                type="button"
                onClick={() => ctx.onOpenTab('care_companion')}
                className="text-left p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:bg-[var(--surface-hover)]"
              >
                <span className="text-xs text-[var(--text-secondary)] inline-flex items-center gap-1">
                  <MessageCircleQuestion className="w-3.5 h-3.5" aria-hidden="true" />
                  Doctor questions
                </span>
                <span className="text-sm font-semibold text-[var(--text-primary)] mt-0.5 block tabular-nums">
                  {qCount} unanswered
                </span>
              </button>
            )}
            {showInsights && (
              <button
                type="button"
                onClick={() => ctx.onOpenTab('journey')}
                className="text-left p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:bg-[var(--surface-hover)]"
              >
                <span className="text-xs text-[var(--text-secondary)] inline-flex items-center gap-1">
                  <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                  Saved insights
                </span>
                <span className="text-sm font-semibold text-[var(--text-primary)] mt-0.5 block tabular-nums">
                  {ctx.savedInsightsCount} saved
                </span>
              </button>
            )}
          </div>

          {showAppts && extraApptLimit > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                Additional upcoming visits ({upcomingAppts.length - 1})
              </div>
              {upcomingAppts.slice(1, 1 + extraApptLimit).map((appt, idx) => (
                <div
                  key={appt.id || idx}
                  className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]"
                >
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {appt.reason || appt.appointment_type || 'Follow-up consultation'}
                  </span>
                  <span className="text-[var(--text-secondary)] shrink-0 ml-2">
                    {appt.requested_date || appt.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export function renderAppointmentsInsights(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  return <AppointmentsInsightsCard ctx={ctx} item={item} view={view} />;
}
