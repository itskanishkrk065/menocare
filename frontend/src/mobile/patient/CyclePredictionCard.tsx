import React from 'react';
import { CalendarClock } from 'lucide-react';
import type { CyclePrediction } from '../../types/patientOverview';
import { translateStage } from '../../utils/terminology';
import { Pill, Skeleton, type PillTone } from '../controls';
import { longDate } from './TodayScreen';
import { shortDate } from './ui';

/** The same status wording the desktop calendar shows, as a pill. */
function statusPill(prediction: CyclePrediction): { label: string; tone: PillTone } {
  if (prediction.status === 'predicted' || prediction.status === 'expected_soon') {
    const days = prediction.days_until_predicted_start;
    return {
      label: days !== null && days !== undefined && days > 0 ? `In ${days} ${days === 1 ? 'day' : 'days'}` : 'Expected soon',
      tone: 'sage',
    };
  }
  if (prediction.status === 'overdue') {
    return { label: `${prediction.days_overdue} ${prediction.days_overdue === 1 ? 'day' : 'days'} past estimate`, tone: 'sand' };
  }
  const label =
    prediction.status === 'not_applicable_postmenopause'
      ? 'Postmenopause'
      : prediction.status === 'not_applicable_surgical'
      ? 'Not applicable'
      : prediction.status === 'masked_by_hormonal_therapy'
      ? 'Hormonal therapy'
      : 'Needs more cycle data';
  return { label, tone: 'neutral' };
}

function confidenceLabel(confidence: string | null | undefined): string | null {
  const key = String(confidence || '').toLowerCase();
  if (key === 'high' || key === 'moderate' || key === 'low') return `${key[0].toUpperCase()}${key.slice(1)} confidence`;
  return null;
}

function roundDays(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
}

const LoadingCard: React.FC = () => (
  <div className="mc-mob-card p-5" aria-busy="true" aria-label="Loading your cycle prediction">
    <div className="flex items-center justify-between">
      <Skeleton className="h-[18px] w-[104px]" />
      <Skeleton className="h-[24px] w-[72px] rounded-full" />
    </div>
    <Skeleton className="h-[34px] w-[168px] mt-3" />
    <Skeleton className="h-[14px] w-full mt-3" />
    <Skeleton className="h-[14px] w-[82%] mt-2" />
    <Skeleton className="h-[14px] w-[64%] mt-2" />
    <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-[var(--border-hairline)]">
      <Skeleton className="h-[44px]" />
      <Skeleton className="h-[44px]" />
    </div>
  </div>
);

/**
 * The prediction, the days since bleeding and the stage, in one calm card. Every sentence
 * comes from the payload; the layout only decides where it sits.
 */
export const CyclePredictionCard: React.FC<{
  cyclePrediction: CyclePrediction | null | undefined;
  cycleSnapshot: { lastDate: string; daysSince: number } | null;
  stageLabel: string | null;
  /** While the overview is still on its way the card is a skeleton shaped like itself. */
  isLoading?: boolean;
}> = ({ cyclePrediction, cycleSnapshot, stageLabel, isLoading }) => {
  // Without the flag, a prediction that has not arrived yet is treated as still loading.
  const showSkeleton = isLoading === undefined ? cyclePrediction === undefined : isLoading;
  if (showSkeleton) return <LoadingCard />;

  const prediction = cyclePrediction ?? null;
  const start = prediction?.is_applicable ? prediction.predicted_next_start?.slice(0, 10) ?? null : null;
  const pill = prediction ? statusPill(prediction) : null;
  const confidence = prediction ? confidenceLabel(prediction.confidence) : null;
  const cycleLength = roundDays(prediction?.estimated_cycle_length_days);
  const variability = roundDays(prediction?.cycle_variability_days);
  const notes = (prediction?.clinical_notes || []).filter((note) => typeof note === 'string' && note.trim());
  const stage = stageLabel ? translateStage(stageLabel, 'patient') : null;

  const sinceLine = !cycleSnapshot
    ? 'None recorded'
    : cycleSnapshot.daysSince === 0
    ? 'Logged today'
    : `${cycleSnapshot.daysSince} ${cycleSnapshot.daysSince === 1 ? 'day' : 'days'}`;

  return (
    <section className="mc-mob-card p-5" aria-label="Cycle prediction">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold leading-tight text-[var(--text-primary)] m-0">{start ? 'Next period' : 'Your cycle'}</h2>
        {pill ? <Pill tone={pill.tone}>{pill.label}</Pill> : null}
      </div>

      {start ? (
        <p className="font-serif text-[28px] leading-tight font-medium text-[var(--text-primary)] mt-2.5 mb-0">{longDate(start)}</p>
      ) : null}

      {!start && prediction?.last_period_start ? (
        <p className="text-[14px] font-semibold text-[var(--text-primary)] mt-2 mb-0">Last period started {longDate(prediction.last_period_start)}</p>
      ) : null}

      <p className="text-[14.5px] leading-relaxed text-[var(--text-primary)] mt-3 mb-0">
        {prediction?.message || 'No cycle estimate is available right now.'}
      </p>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5 text-[13px] font-semibold text-[var(--text-secondary)]">
        {prediction?.is_applicable && prediction.predicted_window_start && prediction.predicted_window_end ? (
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="w-[15px] h-[15px] text-[var(--text-muted)]" aria-hidden="true" />
            Window {shortDate(prediction.predicted_window_start)} to {shortDate(prediction.predicted_window_end)}
          </span>
        ) : null}
        {cycleLength !== null ? (
          <span>
            About a {cycleLength}-day cycle{variability !== null ? ` · varies by ${variability} ${variability === 1 ? 'day' : 'days'}` : ''}
          </span>
        ) : null}
        {confidence ? <span className="text-[var(--text-muted)]">{confidence}</span> : null}
      </div>

      {notes.length > 0 ? (
        <ul className="mt-4 space-y-2 mb-0 pl-0 list-none" aria-label="Notes from your records">
          {notes.map((note, index) => (
            <li key={index} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-[var(--text-secondary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-tertiary)] shrink-0 mt-[7px]" aria-hidden="true" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] space-y-4">
        <div>
          <div className="text-[12px] font-semibold text-[var(--text-muted)]">Since last bleeding</div>
          <div className="font-serif text-[21px] leading-tight font-medium text-[var(--text-primary)] mt-0.5">{sinceLine}</div>
          {cycleSnapshot ? (
            <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">Last logged {longDate(cycleSnapshot.lastDate)}</div>
          ) : null}
        </div>
        {stage ? (
          <div>
            <div className="text-[12px] font-semibold text-[var(--text-muted)]">Menopause stage</div>
            <div className="text-[17px] font-semibold leading-snug text-[var(--text-primary)] mt-0.5">{stage}</div>
          </div>
        ) : null}
      </div>
    </section>
  );
};
