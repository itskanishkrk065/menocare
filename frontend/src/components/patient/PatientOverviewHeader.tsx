import React, { useState } from 'react';
import {
  TrendingDown,
  TrendingUp,
  Minus,
  Info,
  Activity,
  Flame,
  CalendarCheck,
  Moon,
  PlusCircle,
} from 'lucide-react';
import type {
  PatientOverviewResponse,
  ReportingPeriodDays,
} from '../../types/patientOverview';

interface PatientOverviewHeaderProps {
  overview: PatientOverviewResponse;
  selectedDays: ReportingPeriodDays;
  onSelectDays: (days: ReportingPeriodDays) => void;
  isLoading?: boolean;
  onOpenCheckIn: () => void;
  onDrillDownTrend: (symptomCode?: string) => void;
  onScrollToRanking: () => void;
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
  onOpenCheckIn,
  onDrillDownTrend,
  onScrollToRanking,
}) => {
  const [showLearnMore, setShowLearnMore] = useState(false);

  const { overall_summary, key_indicators, period, data_quality } = overview;
  const dir = overall_summary.direction;

  const badge =
    dir === 'improving'
      ? { icon: TrendingDown, label: 'Decreased', cls: 'bg-sage-soft text-sage-dark border-sage/30' }
      : dir === 'worsening'
      ? { icon: TrendingUp, label: 'Increased', cls: 'bg-peach-soft text-[#9B4828] border-peach/40' }
      : dir === 'stable'
      ? { icon: Minus, label: 'Stable', cls: 'bg-oat-light text-charcoal border-[#E2DBD0]' }
      : { icon: Info, label: 'Need more days', cls: 'bg-oat-light text-charcoal-muted border-[#E2DBD0]' };

  const DirIcon = badge.icon;
  const mostFreq = key_indicators.most_frequent_symptom;
  const daysLogged = key_indicators.days_logged;
  const sleep = key_indicators.sleep_disruption;

  const friendlyHeadline =
    dir === 'improving'
      ? `Your average symptom level decreased vs. the previous ${selectedDays} days.`
      : dir === 'worsening'
      ? `Your average symptom level increased vs. the previous ${selectedDays} days.`
      : dir === 'stable'
      ? `Your average symptom level stayed steady over the last ${selectedDays} days.`
      : period.logged_days === 0
      ? `No check-ins recorded in the last ${selectedDays} days.`
      : `Your average symptom level is ${overall_summary.avg_daily_burden ?? '—'} out of 24.`;

  return (
    <section className="space-y-3" aria-label="Health summary">
      {/* Compact Header + Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-charcoal">
            Health summary
          </h2>
          <span className="text-[11px] text-charcoal-muted tabular-nums">
            {period.start_date} – {period.end_date}
          </span>
        </div>

        <div
          className="inline-flex items-center bg-cream p-0.5 rounded-xl border border-[#E2DBD0] self-start sm:self-auto"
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
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-sage-dark text-white shadow-warm-sm'
                    : 'text-charcoal-muted hover:text-charcoal'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Visual Anchor */}
      <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-lg sm:text-xl font-semibold text-charcoal">
                {friendlyHeadline}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badge.cls}`}
              >
                <DirIcon className="w-3 h-3" aria-hidden="true" />
                <span>{badge.label}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-charcoal-muted">
              <span>
                Based on <strong className="text-charcoal">{overall_summary.complete_days_used}</strong> complete check-in days
              </span>
              <button
                type="button"
                onClick={() => setShowLearnMore((v) => !v)}
                className="inline-flex items-center gap-1 text-sage-dark hover:underline font-medium"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                <span>How this is calculated</span>
              </button>
            </div>

            {showLearnMore && (
              <p className="mt-1.5 p-2.5 rounded-xl bg-ivory border border-[#E2DBD0] text-[11px] text-charcoal-muted">
                {overall_summary.scale_explanation} This reflects your logged symptoms, not an overall health score or diagnosis.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-4 shrink-0 bg-ivory px-4 py-3 rounded-xl border border-[#E2DBD0]">
            <div>
              <div className="text-[11px] text-charcoal-muted font-medium">
                Average symptom level
              </div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="font-serif text-2xl sm:text-3xl font-bold text-charcoal tabular-nums">
                  {overall_summary.avg_daily_burden !== null
                    ? overall_summary.avg_daily_burden
                    : '—'}
                </span>
                <span className="text-xs text-charcoal-muted font-medium">/ 24</span>
              </div>
              <div className="text-[11px] text-charcoal-muted">
                {overall_summary.burden_tier || 'No complete days'}
                {overall_summary.burden_delta !== null && (
                  <span className="ml-1 font-semibold text-charcoal">
                    ({overall_summary.burden_delta > 0 ? '+' : ''}
                    {overall_summary.burden_delta})
                  </span>
                )}
              </div>
            </div>

            {!data_quality.has_checked_in_today && (
              <button
                type="button"
                onClick={onOpenCheckIn}
                className="h-9 px-3.5 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Log Today</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4 Compact Headline Indicators */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onDrillDownTrend()}
          className="text-left p-3.5 rounded-2xl bg-ivory border border-[#E2DBD0] hover:border-sage/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] text-charcoal-muted font-semibold">
            <span>Average symptom level</span>
            <Activity className="w-3.5 h-3.5 text-sage-dark" aria-hidden="true" />
          </div>
          <div className="font-serif text-xl font-bold text-charcoal tabular-nums mt-1">
            {overall_summary.avg_daily_burden !== null ? `${overall_summary.avg_daily_burden}/24` : '—'}
          </div>
          <div className="text-[11px] text-charcoal-muted">
            {overall_summary.prev_avg_daily_burden !== null
              ? `Previous period: ${overall_summary.prev_avg_daily_burden}/24`
              : 'No previous period'}
          </div>
        </button>

        <button
          type="button"
          onClick={onScrollToRanking}
          className="text-left p-3.5 rounded-2xl bg-ivory border border-[#E2DBD0] hover:border-sage/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] text-charcoal-muted font-semibold">
            <span>Most frequent</span>
            <Flame className="w-3.5 h-3.5 text-peach" aria-hidden="true" />
          </div>
          <div className="font-serif text-base font-bold text-charcoal truncate mt-1">
            {mostFreq ? mostFreq.name : 'None'}
          </div>
          <div className="text-[11px] text-charcoal-muted tabular-nums">
            {mostFreq
              ? `${mostFreq.reported_days}/${mostFreq.assessed_days} days (${mostFreq.frequency_pct}%)`
              : `${period.logged_days} days recorded`}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenCheckIn}
          className="text-left p-3.5 rounded-2xl bg-ivory border border-[#E2DBD0] hover:border-sage/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] text-charcoal-muted font-semibold">
            <span>Days recorded</span>
            <CalendarCheck className="w-3.5 h-3.5 text-teal" aria-hidden="true" />
          </div>
          <div className="font-serif text-xl font-bold text-charcoal tabular-nums mt-1">
            {daysLogged.logged_days}/{daysLogged.total_days}
          </div>
          <div className="text-[11px] text-charcoal-muted tabular-nums">
            {daysLogged.adherence_pct}% · {daysLogged.complete_days} complete
          </div>
        </button>

        <button
          type="button"
          onClick={() => onDrillDownTrend('SL_SQ')}
          className="text-left p-3.5 rounded-2xl bg-ivory border border-[#E2DBD0] hover:border-sage/50 transition-colors"
        >
          <div className="flex items-center justify-between text-[11px] text-charcoal-muted font-semibold">
            <span>Sleep disruption</span>
            <Moon className="w-3.5 h-3.5 text-lavender" aria-hidden="true" />
          </div>
          <div className="font-serif text-xl font-bold text-charcoal tabular-nums mt-1">
            {sleep.assessed_days > 0 ? `${sleep.frequency_pct}%` : '—'}
          </div>
          <div className="text-[11px] text-charcoal-muted tabular-nums">
            {sleep.reported_days > 0
              ? `Avg ${sleep.avg_severity_when_reported}/4 intensity`
              : sleep.assessed_days > 0
              ? '0 disrupted days'
              : 'Not yet recorded'}
          </div>
        </button>
      </div>
    </section>
  );
};
