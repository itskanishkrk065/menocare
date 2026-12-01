import type { BurdenSeriesPoint, OverviewPeriodInfo } from '../types/patientOverview';

export type BurdenDayStatus = 'complete' | 'incomplete' | 'missing';

export interface TransformedBurdenPoint {
  date: string;
  burden: number | null;
  sma_7: number | null;
  status: BurdenDayStatus;
  /** Plots a subtle outlined marker on the date axis (y=0) for incomplete check-ins; null otherwise. */
  incompleteMarker: number | null;
}

export interface ChartTimelineMeta {
  latestRecordedDate: string | null;
  latestCompleteDate: string | null;
  hasTrailingGap: boolean;
  completeCount: number;
  incompleteCount: number;
  loggedCount: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function addUtcDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure, deterministic transformation for the Overview Symptom Burden chart.
 * - Sorts chronologically by YYYY-MM-DD date string (no UTC->local shift)
 * - Deduplicates calendar dates (keeps latest canonical observation)
 * - Preserves null/missing observations (never converts null to 0)
 * - Distinguishes complete vs. incomplete vs. missing check-in days
 * - Clamps valid numerical values to [0, 24]
 * - When periodStartDate and periodEndDate are provided, excludes out-of-range/future dates
 *   and guarantees every calendar date in [periodStartDate, periodEndDate] is present.
 */
export function transformOverviewBurdenSeries(
  burdenSeries: BurdenSeriesPoint[] | undefined | null,
  periodStartDate?: string,
  periodEndDate?: string
): TransformedBurdenPoint[] {
  const hasRange =
    typeof periodStartDate === 'string' &&
    typeof periodEndDate === 'string' &&
    ISO_DATE_RE.test(periodStartDate) &&
    ISO_DATE_RE.test(periodEndDate) &&
    periodStartDate <= periodEndDate;

  const byDate = new Map<string, TransformedBurdenPoint>();
  if (burdenSeries && burdenSeries.length > 0) {
    for (const pt of burdenSeries) {
      if (!pt || typeof pt.date !== 'string' || !ISO_DATE_RE.test(pt.date)) {
        continue;
      }
      if (hasRange && (pt.date < periodStartDate! || pt.date > periodEndDate!)) {
        continue;
      }
      const burdenNum = pt.burden === null || pt.burden === undefined ? NaN : Number(pt.burden);
      const burden = !Number.isFinite(burdenNum)
        ? null
        : Math.max(0, Math.min(24, burdenNum));
      const smaNum = pt.sma_7 === null || pt.sma_7 === undefined ? NaN : Number(pt.sma_7);
      const sma7 = !Number.isFinite(smaNum)
        ? null
        : Math.max(0, Math.min(24, smaNum));

      const status: BurdenDayStatus =
        burden !== null
          ? 'complete'
          : pt.status === 'incomplete'
          ? 'incomplete'
          : 'missing';

      byDate.set(pt.date, {
        date: pt.date,
        burden,
        sma_7: status === 'complete' ? sma7 : null,
        status,
        incompleteMarker: status === 'incomplete' ? 0 : null,
      });
    }
  }

  if (hasRange) {
    let cursor = periodStartDate!;
    let guard = 0;
    while (cursor <= periodEndDate! && guard < 400) {
      if (!byDate.has(cursor)) {
        byDate.set(cursor, {
          date: cursor,
          burden: null,
          sma_7: null,
          status: 'missing',
          incompleteMarker: null,
        });
      }
      cursor = addUtcDays(cursor, 1);
      guard += 1;
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Derives period-scoped latest recorded & complete dates and trailing inactivity state.
 */
export function deriveChartTimelineMeta(
  series: TransformedBurdenPoint[],
  period: Pick<OverviewPeriodInfo, 'start_date' | 'end_date' | 'latest_recorded_date' | 'latest_complete_date'>
): ChartTimelineMeta {
  let completeCount = 0;
  let incompleteCount = 0;
  let derivedLatestRecorded: string | null = null;
  let derivedLatestComplete: string | null = null;

  for (const pt of series) {
    if (pt.status === 'complete') {
      completeCount += 1;
      derivedLatestRecorded = pt.date;
      derivedLatestComplete = pt.date;
    } else if (pt.status === 'incomplete') {
      incompleteCount += 1;
      derivedLatestRecorded = pt.date;
    }
  }

  const latestRecordedDate =
    period.latest_recorded_date !== undefined
      ? period.latest_recorded_date
      : derivedLatestRecorded;
  const latestCompleteDate =
    period.latest_complete_date !== undefined
      ? period.latest_complete_date
      : derivedLatestComplete;

  const hasTrailingGap =
    latestRecordedDate !== null &&
    latestRecordedDate >= period.start_date &&
    latestRecordedDate < period.end_date;

  return {
    latestRecordedDate,
    latestCompleteDate,
    hasTrailingGap,
    completeCount,
    incompleteCount,
    loggedCount: completeCount + incompleteCount,
  };
}
