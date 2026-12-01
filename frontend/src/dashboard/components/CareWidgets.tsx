import React from 'react';
import { Pill, Calendar, Check, Bookmark, MessageCircleQuestion } from 'lucide-react';
import type { DashboardRuntimeContext, DashboardLayoutItem, DashboardComponentView } from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';

export function renderMedicationCarePlan(
  ctx: DashboardRuntimeContext,
  _item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  const meds = (ctx.medications || []).filter((m) => m.is_active !== false);
  const medStats = ctx.overview.daily_life.medications;
  const remainingToday = Math.max(0, medStats.active_count - medStats.taken_today_count);

  return (
    <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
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
          <div className="font-serif text-[28px] leading-tight font-bold text-[var(--text-primary)] tabular-nums">
            {remainingToday === 0 ? 'All done today' : `${remainingToday} left today`}
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {medStats.taken_doses} taken in {ctx.overview.period.days}d · {medStats.active_count} active
          </p>
          {view === 'chart' && meds.length > 0 && (
            <ul className="space-y-1.5 pt-1">
              {meds.slice(0, 3).map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between text-sm px-2.5 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]"
                >
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {m.name} ({m.dosage})
                  </span>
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
  );
}

export function renderAppointmentsInsights(
  ctx: DashboardRuntimeContext,
  item: DashboardLayoutItem,
  view: DashboardComponentView
) {
  const showAppts = item.config.show_appointments !== false;
  const showInsights = item.config.show_insights !== false;
  const showQuestions = item.config.show_questions !== false;

  const nextAppt = (ctx.appointments || []).find(
    (a) => a && a.status !== 'completed' && a.status !== 'cancelled'
  );
  const rawStatus = String(nextAppt?.status || '').toLowerCase();
  const isConfirmed = rawStatus === 'confirmed' || rawStatus === 'scheduled';
  const statusLabel = isConfirmed ? 'Confirmed' : 'Requested';

  const qCount = ctx.careCompanion?.unanswered_questions_count ?? 0;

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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
      )}
    </div>
  );
}
