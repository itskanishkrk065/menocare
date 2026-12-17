import React from 'react';
import {
  Moon,
  Flame,
  Smile,
  Activity,
  Zap,
  Calendar,
  Heart,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import type { PatientOverviewResponse } from '../../types/patientOverview';
import type {
  HealthPriorityCode,
  ExplanationStyle,
} from '../../types/personalisation';
import { HEALTH_PRIORITY_OPTIONS } from '../../types/personalisation';
import { OVERVIEW_COLORS, scoreToSeverity } from '../../theme/overviewTokens';

interface PriorityFocusStripProps {
  priorities: HealthPriorityCode[];
  explanationStyle: ExplanationStyle;
  overview: PatientOverviewResponse;
  history: any[];
  onDrillDownTrend: (symptomCode?: string) => void;
  onOpenCalendar: () => void;
  onOpenAnalytics: () => void;
  onOpenMyMenoCare: () => void;
}

const PRIORITY_SYMPTOM_CODES: Record<HealthPriorityCode, string[]> = {
  hot_flashes_night_sweats: ['VM_HF', 'VM_NS'],
  sleep: ['SL_SQ'],
  mood_wellbeing: ['PS_MD'],
  anxiety_stress: ['PS_AX', 'PS_IR'],
  fatigue_energy: ['PH_FT', 'COG_FOG'],
  joint_muscle: ['PH_JP'],
  period_cycle: ['ROT_GI_PELV', 'PH_PELV'],
  intimate_pelvic: ['ROT_UG_DRY', 'ROT_UG_BLAD', 'ROT_GI_PELV'],
};

function priorityIcon(code: HealthPriorityCode) {
  switch (code) {
    case 'sleep':
      return Moon;
    case 'hot_flashes_night_sweats':
      return Flame;
    case 'mood_wellbeing':
      return Smile;
    case 'fatigue_energy':
      return Zap;
    case 'period_cycle':
      return Calendar;
    case 'intimate_pelvic':
      return Heart;
    default:
      return Activity;
  }
}

export const PriorityFocusStrip: React.FC<PriorityFocusStripProps> = ({
  priorities,
  explanationStyle,
  overview,
  history,
  onDrillDownTrend,
  onOpenCalendar,
  onOpenAnalytics,
  onOpenMyMenoCare,
}) => {
  if (!priorities || priorities.length === 0) return null;

  const isDetailed = explanationStyle === 'detailed';
  const periodDays = overview.period.days;
  const startIso = overview.period.start_date;
  const endIso = overview.period.end_date;

  const periodHistory = history.filter((h) => {
    const d = h?.date || h?.assessment_date;
    return typeof d === 'string' && d >= startIso && d <= endIso;
  });

  const bleedingDates = periodHistory
    .filter((h) => h?.bleeding?.status && h.bleeding.status !== 'none')
    .map((h) => h.date || h.assessment_date)
    .sort((a: string, b: string) => b.localeCompare(a));

  const totalHotFlashEvents = periodHistory.reduce((acc, h) => {
    return acc + (typeof h?.hot_flashes === 'number' ? h.hot_flashes : 0);
  }, 0);

  const hasCompleteDays = overview.period.complete_days > 0;

  return (
    <section className="space-y-2.5" aria-label="Your Health Priorities">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            Focused on Your Priorities
          </h3>
          <span className="text-xs text-[var(--text-secondary)]">
            ({periodDays}-day view · {isDetailed ? 'Detailed' : 'Concise'})
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenMyMenoCare}
          className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 min-h-[36px]"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Update priorities</span>
        </button>
      </div>

      <div className={`grid grid-cols-1 ${priorities.length === 2 ? 'md:grid-cols-2' : priorities.length >= 3 ? 'md:grid-cols-3' : ''} gap-3`}>
        {priorities.map((code) => {
          const meta = HEALTH_PRIORITY_OPTIONS.find((o) => o.code === code);
          const Icon = priorityIcon(code);
          const candidateCodes = PRIORITY_SYMPTOM_CODES[code] || [];
          const matchedSymptoms = overview.symptom_ranking.filter((s) =>
            candidateCodes.includes(s.code)
          );
          const primarySymptom = matchedSymptoms[0] || null;

          let headline = 'No records yet';
          let summary = 'Log daily check-ins to see patterns here.';
          let detailExtra: string | null = null;
          let actionLabel = 'View trend';
          let onAction = () => onDrillDownTrend(primarySymptom?.code);

          if (code === 'sleep') {
            const sleep = overview.daily_life.sleep;
            if (sleep.assessed_days === 0) {
              headline = 'Sleep Overview';
              summary = 'Your sleep history will appear here as you complete your check-ins.';
            } else {
              const sevLabel = scoreToSeverity(sleep.avg_severity_when_reported, 4).label;
              headline = `${sleep.reported_days} of ${sleep.assessed_days} days disrupted`;
              summary =
                sleep.reported_days > 0
                  ? `${sevLabel} when disrupted across your recorded check-ins.`
                  : 'No sleep disruption reported on your completed check-ins.';
              if (isDetailed) {
                detailExtra = `Reported on ${Math.round(sleep.frequency_pct)}% of ${sleep.assessed_days} assessed days (avg intensity ${sleep.avg_intensity_across_assessed.toFixed(1)}/4 over ${periodDays}d).`;
              }
            }
            onAction = () => onDrillDownTrend('SL_SQ');
          } else if (code === 'hot_flashes_night_sweats') {
            const hf = overview.symptom_ranking.find((s) => s.code === 'VM_HF');
            if (!hasCompleteDays && totalHotFlashEvents === 0) {
              headline = 'Hot Flash History';
              summary = 'Your hot flash history will appear here as you complete your check-ins.';
            } else if (totalHotFlashEvents === 0 && (!hf || hf.reported_days === 0)) {
              headline = '0 logged events';
              summary = 'No hot flashes have been logged during this period.';
              if (isDetailed) {
                detailExtra = `Checked across ${overview.period.complete_days} completed check-in days in the last ${periodDays} days.`;
              }
            } else {
              headline = `${totalHotFlashEvents} logged ${totalHotFlashEvents === 1 ? 'event' : 'events'}`;
              const sev = hf ? scoreToSeverity(hf.avg_severity_when_reported, 4).label : 'Mild';
              summary = hf
                ? `Intensity: ${sev} (${hf.reported_days} of ${hf.assessed_days} days).`
                : `Recorded across ${periodHistory.length} check-in days.`;
              if (isDetailed && hf) {
                detailExtra = `Frequency (${hf.reported_days}/${hf.assessed_days} days) is tracked separately from average intensity (${hf.avg_severity_when_reported.toFixed(1)}/4 when reported).`;
              }
            }
            onAction = () => onDrillDownTrend('VM_HF');
          } else if (code === 'period_cycle') {
            actionLabel = 'Open cycle calendar';
            onAction = onOpenCalendar;
            if (bleedingDates.length === 0) {
              headline = 'Cycle Overview';
              summary = 'Add your cycle information to begin building your cycle history.';
            } else {
              const latest = bleedingDates[0];
              headline = `${bleedingDates.length} recorded bleeding ${bleedingDates.length === 1 ? 'day' : 'days'}`;
              summary = `Recorded most recently on ${latest}.`;
              if (isDetailed) {
                const approxNext = new Date(`${latest}T00:00:00`);
                approxNext.setDate(approxNext.getDate() + 28);
                const approxIso = approxNext.toISOString().slice(0, 10);
                detailExtra = `Recorded: ${latest}. Estimated next window (approx., 28-day reference): ${approxIso}.`;
              }
            }
          } else {
            if (!primarySymptom || primarySymptom.assessed_days === 0) {
              headline = meta?.label || 'Focus Area';
              summary = 'Your recorded history for this area will appear as you complete check-ins.';
            } else {
              const sev = scoreToSeverity(primarySymptom.avg_severity_when_reported, 4).label;
              headline = `${primarySymptom.reported_days} of ${primarySymptom.assessed_days} days`;
              summary =
                primarySymptom.reported_days > 0
                  ? `${primarySymptom.name}: ${sev} when reported.`
                  : `${primarySymptom.name}: none reported in ${primarySymptom.assessed_days} assessed days.`;
              if (isDetailed) {
                detailExtra = `${primarySymptom.classification_reason} (${periodDays}-day window).`;
              }
            }
            onAction = () =>
              primarySymptom ? onDrillDownTrend(primarySymptom.code) : onOpenAnalytics();
          }

          return (
            <div
              key={code}
              className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-2.5"
              style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: OVERVIEW_COLORS.sageText }}
                  >
                    <Icon className="w-3.5 h-3.5" style={{ color: OVERVIEW_COLORS.sageStrong }} aria-hidden="true" />
                    <span>{meta?.label || code}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E4EFE6] text-[#264A30] text-[11px] font-semibold">
                    Priority
                  </span>
                </div>
                <div className="font-serif text-base font-bold text-[var(--text-primary)]">
                  {headline}
                </div>
                <p className="text-sm text-[var(--text-secondary)] leading-snug">
                  {summary}
                </p>
                {detailExtra && (
                  <p className="text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--card-border)]">
                    {detailExtra}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={onAction}
                  className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 min-h-[36px]"
                >
                  <span>{actionLabel}</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                {isDetailed && (
                  <button
                    type="button"
                    onClick={onOpenAnalytics}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline min-h-[36px]"
                  >
                    Detailed Analytics
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
