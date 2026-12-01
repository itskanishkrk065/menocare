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

  const variant =
    dir === 'improving'
      ? {
          icon: TrendingDown,
          label: 'Easing',
          headline: 'You’re doing better',
          cardBg: 'linear-gradient(135deg, #E4EFE6 0%, #F4F8F2 100%)',
          pillBg: OVERVIEW_COLORS.cardBg,
          pillFg: OVERVIEW_COLORS.sageText,
          pillBorder: '#C7DFCD',
        }
      : dir === 'worsening'
      ? {
          icon: TrendingUp,
          label: 'Higher',
          headline: 'Symptoms have been stronger lately. Your doctor can help, and you’re not alone.',
          cardBg: OVERVIEW_COLORS.blushFill,
          pillBg: OVERVIEW_COLORS.cardBg,
          pillFg: OVERVIEW_COLORS.blushText,
          pillBorder: '#EBC2B7',
        }
      : dir === 'stable'
      ? {
          icon: Minus,
          label: 'Steady',
          headline: 'Things have been steady',
          cardBg: OVERVIEW_COLORS.sandFill,
          pillBg: OVERVIEW_COLORS.cardBg,
          pillFg: OVERVIEW_COLORS.textPrimary,
          pillBorder: OVERVIEW_COLORS.cardBorder,
        }
      : {
          icon: Info,
          label: 'Not enough data',
          headline: 'Log a few more days to see your trend',
          cardBg: OVERVIEW_COLORS.cardBg,
          pillBg: OVERVIEW_COLORS.sandFill,
          pillFg: OVERVIEW_COLORS.textSecondary,
          pillBorder: OVERVIEW_COLORS.cardBorder,
        };

  const DirIcon = variant.icon;

  const supportingLine =
    dir === 'improving'
      ? `Based on ${period.complete_days} of ${period.days} days · Your symptoms are lower than in your previous ${selectedDays}-day period.`
      : dir === 'worsening'
      ? `Based on ${period.complete_days} of ${period.days} days · Your symptoms are higher than in your previous ${selectedDays}-day period.`
      : dir === 'stable'
      ? `Based on ${period.complete_days} of ${period.days} days · Your symptoms are similar to your previous ${selectedDays}-day period.`
      : `Based on ${period.complete_days} of ${period.days} days · At least 3 complete days in both periods are needed for a trend.`;

  const score = overall_summary.avg_daily_burden;
  const severity = scoreToSeverity(score, 24);
  const markerPct = score !== null ? Math.max(2, Math.min(98, (score / 24) * 100)) : null;

  return (
    <section className="space-y-2.5" aria-label="Current Health Status">
      {/* Single Global Time-Range Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            Current Health Status
          </h2>
          <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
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
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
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

      {/* Compact Dominant Status Card (~180px) */}
      <div
        className="rounded-2xl p-4 sm:p-5 border border-[var(--card-border)]"
        style={{
          background: variant.cardBg,
          boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                {variant.headline}
              </h3>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0"
                style={{
                  backgroundColor: variant.pillBg,
                  color: variant.pillFg,
                  borderColor: variant.pillBorder,
                }}
              >
                <DirIcon className="w-3 h-3" aria-hidden="true" />
                <span>{variant.label}</span>
              </span>
            </div>

            <p className="text-xs sm:text-sm text-[var(--text-primary)]">
              {supportingLine}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
              {period.logged_days > 0 && (
                <span>
                  Logged on <strong className="text-[var(--text-primary)]">{period.logged_days}</strong> {period.logged_days === 1 ? 'day' : 'days'} this period.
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
              <div className="mt-1.5 p-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] text-[var(--text-secondary)]">
                Each symptom is rated 0–4. Your average daily symptom score (0–24) sums your 6 daily core symptoms on complete check-in days only.
              </div>
            )}
          </div>

          {/* Score + Segmented Bar + Legend in one compact row/block */}
          <div className="shrink-0 bg-[var(--card-bg)] px-4 py-2.5 rounded-xl border border-[var(--card-border)] flex flex-wrap sm:flex-nowrap items-center gap-4">
            <div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium">
                Average daily symptom score
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                  {score !== null ? score : '—'}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">/ 24</span>
                {score !== null && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{ backgroundColor: severity.fill, color: severity.text }}
                  >
                    {severity.label}
                  </span>
                )}
              </div>
            </div>

            <div className="min-w-[140px] space-y-1">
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
              <div className="text-[10px] text-[var(--text-secondary)] tabular-nums">
                {overall_summary.prev_avg_daily_burden !== null
                  ? `Prior ${selectedDays}d: ${overall_summary.prev_avg_daily_burden}/24`
                  : 'No prior baseline'}
              </div>
              <div className="text-[10px] text-[var(--text-secondary)]">
                0–8 Mild · 8–16 Mod · 16–24 High
              </div>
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
    <section className="space-y-2" aria-label="Your Health at a Glance">
      <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
        Your Health at a Glance
      </h3>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onDrillDownTrend()}
          className="text-left p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#5E8F6B]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold">
            <span>Days checked in</span>
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.sageFill }}
            >
              <CalendarCheck className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.sageStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-lg font-bold text-[var(--text-primary)] tabular-nums mt-1">
            {daysLogged.logged_days} of {daysLogged.total_days}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {daysLogged.complete_days} complete · {daysLogged.incomplete_days} partial
          </div>
        </button>

        <button
          type="button"
          onClick={onScrollToRanking}
          className="text-left p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#D98C7A]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold">
            <span>Most frequent symptom</span>
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.blushFill }}
            >
              <Flame className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.blushStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] truncate mt-1">
            {mostFreq ? mostFreq.name : 'None recorded'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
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
          className="text-left p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#6FA3BF]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold">
            <span>Medications</span>
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.powderBlueFill }}
            >
              <Pill className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.powderBlueStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1">
            {meds.active_count === 0
              ? 'None active'
              : meds.taken_today_count > 0
              ? `${meds.taken_today_count} taken today`
              : 'In your care plan'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {meds.active_count === 0
              ? 'Manage in Calendar & Meds'
              : `${meds.taken_doses} taken · ${meds.confirmed_missed_doses} missed (before today)`}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenCareTeam}
          className="text-left p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#8E7FB8]/50 transition-colors"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold">
            <span>Next appointment</span>
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.lavenderFill }}
            >
              <Calendar className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.lavenderStrong }} aria-hidden="true" />
            </span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] truncate mt-1">
            {nextAppt
              ? nextAppt.scheduled_date || nextAppt.preferred_date || 'Requested'
              : 'None scheduled'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {nextAppt ? 'View in Care & Visits' : 'Request a visit anytime'}
          </div>
        </button>
      </div>
    </section>
  );
};
