import React, { useState } from 'react';
import {
  TrendingDown,
  TrendingUp,
  Minus,
  Info,
  Flame,
  CalendarCheck,
  Pill,
  Calendar,
} from 'lucide-react';
import type {
  PatientOverviewResponse,
  ReportingPeriodDays,
} from '../../types/patientOverview';
import { OVERVIEW_COLORS, scoreToSeverity } from '../../theme/overviewTokens';

interface PatientOverviewHeaderProps {
  overview: PatientOverviewResponse;
  selectedDays: ReportingPeriodDays;
  onSelectDays: (days: ReportingPeriodDays) => void;
  isLoading?: boolean;
}

const PERIOD_OPTIONS: { days: ReportingPeriodDays; label: string }[] = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 60, label: '60 days' },
  { days: 90, label: '90 days' },
];

export const PatientOverviewHeader: React.FC<PatientOverviewHeaderProps> = ({
  overview,
  selectedDays,
  onSelectDays,
  isLoading = false,
}) => {
  const [showLearnMore, setShowLearnMore] = useState(false);

  const { overall_summary, period } = overview;
  const dir = overall_summary.direction;
  const isImproving = dir === 'improving';

  const badge =
    dir === 'improving'
      ? { icon: TrendingDown, label: 'Easing', bg: OVERVIEW_COLORS.sageFill, fg: OVERVIEW_COLORS.sageText, border: '#C7DFCD' }
      : dir === 'worsening'
      ? { icon: TrendingUp, label: 'More severe', bg: OVERVIEW_COLORS.blushFill, fg: OVERVIEW_COLORS.blushText, border: '#EBC2B7' }
      : dir === 'stable'
      ? { icon: Minus, label: 'About the same', bg: OVERVIEW_COLORS.sandFill, fg: OVERVIEW_COLORS.textPrimary, border: OVERVIEW_COLORS.cardBorder }
      : { icon: Info, label: 'Not enough information yet', bg: OVERVIEW_COLORS.sandFill, fg: OVERVIEW_COLORS.textSecondary, border: OVERVIEW_COLORS.cardBorder };

  const DirIcon = badge.icon;

  const statusHeading =
    dir === 'improving'
      ? 'You’re doing better'
      : dir === 'worsening'
      ? 'Your symptoms have been stronger'
      : dir === 'stable'
      ? 'Your symptoms are steady'
      : 'Not enough information yet';

  const statusExplanation =
    dir === 'improving'
      ? `Your overall symptom burden is lower than in your previous ${selectedDays}-day period.`
      : dir === 'worsening'
      ? `Your overall symptom burden is higher than in your previous ${selectedDays}-day period.`
      : dir === 'stable'
      ? `Your overall symptom burden is similar to your previous ${selectedDays}-day period.`
      : period.logged_days === 0
      ? `No check-ins have been recorded in the last ${selectedDays} days.`
      : period.complete_days < 3
      ? `You have ${period.complete_days} complete check-in ${period.complete_days === 1 ? 'day' : 'days'} in this period. At least 3 complete days in both periods are needed for a reliable comparison.`
      : `Recent complete check-ins are needed in both periods to show a reliable comparison.`;

  const score = overall_summary.avg_daily_burden;
  const severity = scoreToSeverity(score, 24);
  const markerPct = score !== null ? Math.max(2, Math.min(98, (score / 24) * 100)) : null;

  return (
    <section className="space-y-4" aria-label="Current Health Status">
      {/* Single Global Time-Range Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
            Current Health Status
          </h2>
          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
            {period.start_date} – {period.end_date}
          </span>
        </div>

        <div
          className="inline-flex items-center bg-[var(--card-bg)] p-0.5 rounded-xl border border-[var(--card-border)] self-start sm:self-auto"
          role="group"
          aria-label="Reporting period selector"
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = selectedDays === opt.days;
            return (
              <button
                key={opt.days}
                type="button"
                disabled={isLoading}
                onClick={() => onSelectDays(opt.days)}
                aria-pressed={active}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dominant Visual Highlight Card */}
      <div
        className="rounded-2xl p-6 border border-[var(--card-border)]"
        style={{
          background: isImproving
            ? 'linear-gradient(135deg, #E4EFE6 0%, #F4F8F2 100%)'
            : OVERVIEW_COLORS.cardBg,
          boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
        }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
                {statusHeading}
              </h3>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0"
                style={{ backgroundColor: badge.bg, color: badge.fg, borderColor: badge.border }}
              >
                <DirIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{badge.label}</span>
              </span>
            </div>

            <p className="text-sm text-[var(--text-primary)] leading-relaxed">
              {statusExplanation}
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] pt-0.5">
              {period.logged_days > 0 && (
                <span>
                  You’ve recorded symptoms on <strong className="text-[var(--text-primary)]">{period.logged_days}</strong> {period.logged_days === 1 ? 'day' : 'days'} this period. Every entry helps build a clearer picture of your health.
                </span>
              )}
              <button
                type="button"
                aria-expanded={showLearnMore}
                onClick={() => setShowLearnMore((v) => !v)}
                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline font-medium shrink-0"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                <span>How your score is calculated</span>
              </button>
            </div>

            {showLearnMore && (
              <div className="mt-2 p-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)] space-y-1">
                <p>
                  <strong className="text-[var(--text-primary)]">Individual symptoms (0–4):</strong> Each symptom is rated from 0 (none) to 4 (very severe).
                </p>
                <p>
                  <strong className="text-[var(--text-primary)]">Average daily symptom score (0–24):</strong> Sums your 6 daily core symptoms on complete check-in days only (0–8 Mild · 8–16 Moderate · 16–24 Higher).
                </p>
              </div>
            )}
          </div>

          {/* Score + Colored Severity Pill + Segmented Track + Legend */}
          <div className="shrink-0 bg-[var(--card-bg)] px-4 py-3.5 rounded-2xl border border-[var(--card-border)] min-w-[220px] space-y-2">
            <div className="text-xs text-[var(--text-secondary)] font-medium">
              Average daily symptom score
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-baseline gap-1">
                <span className="font-serif text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tabular-nums">
                  {score !== null ? score : '—'}
                </span>
                <span className="text-xs text-[var(--text-secondary)] font-medium">/ 24</span>
              </div>
              {score !== null && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-xs font-semibold"
                  style={{ backgroundColor: severity.fill, color: severity.text }}
                >
                  {severity.label}
                </span>
              )}
            </div>

            {/* Thin segmented track (0-8 sage, 8-16 butter, 16-24 blush) */}
            <div className="relative pt-1">
              <div className="flex h-1.5 w-full rounded-full overflow-hidden gap-0.5">
                <div className="flex-1 bg-[#5E8F6B]/45" />
                <div className="flex-1 bg-[#E0B04F]/55" />
                <div className="flex-1 bg-[#D98C7A]/55" />
              </div>
              {markerPct !== null && (
                <div
                  className="absolute top-0.5 w-2.5 h-2.5 rounded-full bg-[var(--text-primary)] border-2 border-[var(--card-bg)] -translate-x-1/2"
                  style={{ left: `${markerPct}%` }}
                  aria-hidden="true"
                />
              )}
            </div>

            <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
              {overall_summary.prev_avg_daily_burden !== null
                ? `Previous ${selectedDays}d: ${overall_summary.prev_avg_daily_burden}/24`
                : 'No prior period baseline'}
              {overall_summary.burden_delta !== null && (
                <span className="ml-1 font-semibold text-[var(--text-primary)]">
                  ({overall_summary.burden_delta > 0 ? '+' : ''}
                  {overall_summary.burden_delta})
                </span>
              )}
            </div>
            <div className="text-[10px] text-[var(--text-secondary)] pt-0.5 border-t border-[var(--card-border)]">
              0–8 Mild · 8–16 Moderate · 16–24 Higher
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

interface HealthAtAGlanceProps {
  overview: PatientOverviewResponse;
  appointments?: any[];
  onDrillDownTrend: (symptomCode?: string) => void;
  onScrollToRanking: () => void;
  onOpenMedications: () => void;
  onOpenCareTeam: () => void;
}

export const HealthAtAGlanceSection: React.FC<HealthAtAGlanceProps> = ({
  overview,
  appointments = [],
  onDrillDownTrend,
  onScrollToRanking,
  onOpenMedications,
  onOpenCareTeam,
}) => {
  const { key_indicators, period, daily_life } = overview;
  const mostFreq = key_indicators.most_frequent_symptom;
  const daysLogged = key_indicators.days_logged;
  const meds = daily_life.medications;

  const nextAppt = appointments.find(
    (a) =>
      a &&
      (a.status === 'scheduled' ||
        a.status === 'confirmed' ||
        a.status === 'pending' ||
        a.status === 'requested')
  );

  return (
    <section className="space-y-3" aria-label="Your Health at a Glance">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        Your Health at a Glance
      </h3>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onDrillDownTrend()}
          className="text-left p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#5E8F6B]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-semibold">
            <span>Days checked in</span>
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.sageFill }}
            >
              <CalendarCheck className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.sageStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-xl font-bold text-[var(--text-primary)] tabular-nums mt-1.5">
            {daysLogged.logged_days} of {daysLogged.total_days}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            {daysLogged.complete_days} complete · {daysLogged.incomplete_days} partial
          </div>
        </button>

        <button
          type="button"
          onClick={onScrollToRanking}
          className="text-left p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#D98C7A]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-semibold">
            <span>Most frequent symptom</span>
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.blushFill }}
            >
              <Flame className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.blushStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] truncate mt-1.5">
            {mostFreq ? mostFreq.name : 'None recorded'}
          </div>
          <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
            {mostFreq
              ? mostFreq.assessed_days === 1
                ? 'Reported once'
                : `Reported ${mostFreq.reported_days} of ${mostFreq.assessed_days} days`
              : `${period.logged_days} ${period.logged_days === 1 ? 'day' : 'days'} logged`}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenMedications}
          className="text-left p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#6FA3BF]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-semibold">
            <span>Medications</span>
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.powderBlueFill }}
            >
              <Pill className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.powderBlueStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1.5">
            {meds.active_count === 0
              ? 'None active'
              : meds.taken_today_count > 0
              ? `${meds.taken_today_count} taken today`
              : 'In your care plan'}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            {meds.active_count === 0
              ? 'Manage in Calendar & Meds'
              : `${meds.taken_doses} taken · ${meds.confirmed_missed_doses} missed (before today)`}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenCareTeam}
          className="text-left p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#8E7FB8]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] font-semibold">
            <span>Next appointment</span>
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.lavenderFill }}
            >
              <Calendar className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.lavenderStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] truncate mt-1.5">
            {nextAppt
              ? nextAppt.scheduled_date || nextAppt.preferred_date || 'Requested'
              : 'None scheduled'}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            {nextAppt ? 'View in Care & Visits' : 'Request a visit anytime'}
          </div>
        </button>
      </div>
    </section>
  );
};
