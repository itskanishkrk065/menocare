import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import type {
  PatientOverviewResponse,
  ReportingPeriodDays,
} from '../../types/patientOverview';
import {
  deriveChartTimelineMeta,
  transformOverviewBurdenSeries,
  type TransformedBurdenPoint,
} from '../../utils/overviewChartTransform';

interface OverviewBurdenChartProps {
  overview: PatientOverviewResponse;
  selectedDays: ReportingPeriodDays;
  onSelectDays: (days: ReportingPeriodDays) => void;
  onOpenDetailedTrends: () => void;
}

const PERIOD_OPTIONS: { days: ReportingPeriodDays; label: string }[] = [
  { days: 7, label: '7d' },
  { days: 30, label: '30d' },
  { days: 60, label: '60d' },
  { days: 90, label: '90d' },
];

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[Number(parts[1]) - 1] || parts[1];
  return `${m} ${Number(parts[2])}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: TransformedBurdenPoint }>;
}

const BurdenChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const shortDate = formatShortDate(point.date);

  return (
    <div className="bg-[#FFFDF9] border border-[#E2DBD0] rounded-[10px] px-2.5 py-2 shadow-sm text-[11px] text-charcoal space-y-0.5">
      {point.status === 'complete' && point.burden !== null ? (
        <>
          <div className="font-semibold text-charcoal">
            {shortDate} · Symptom level: {point.burden}/24
          </div>
          {point.sma_7 !== null && (
            <div className="text-[#527772]">
              7-day average: {point.sma_7}/24
            </div>
          )}
        </>
      ) : point.status === 'incomplete' ? (
        <>
          <div className="font-semibold text-charcoal">
            {shortDate} · Incomplete check-in
          </div>
          <div className="text-charcoal-muted">
            Not included in symptom level.
          </div>
        </>
      ) : (
        <div className="font-medium text-charcoal-muted">
          {shortDate} · No check-in
        </div>
      )}
    </div>
  );
};

export const OverviewBurdenChart: React.FC<OverviewBurdenChartProps> = ({
  overview,
  selectedDays,
  onSelectDays,
  onOpenDetailedTrends,
}) => {
  const { overall_summary, burden_series, period } = overview;

  const series = useMemo(
    () => transformOverviewBurdenSeries(burden_series, period.start_date, period.end_date),
    [burden_series, period.start_date, period.end_date]
  );

  const timelineMeta = useMemo(
    () => deriveChartTimelineMeta(series, period),
    [series, period]
  );

  const interpretation =
    overall_summary.direction === 'improving'
      ? 'Your symptom levels have generally decreased.'
      : overall_summary.direction === 'worsening'
      ? 'Your symptom levels have increased.'
      : overall_summary.direction === 'stable'
      ? 'Your symptom levels have remained similar.'
      : timelineMeta.loggedCount === 0
      ? 'No check-ins in this period.'
      : 'Not enough data to show a trend.';

  const statusLine = useMemo(() => {
    if (!timelineMeta.latestRecordedDate) {
      return 'No check-ins in this period';
    }
    const lastLabel = formatShortDate(timelineMeta.latestRecordedDate);
    if (timelineMeta.hasTrailingGap) {
      return `Last check-in: ${lastLabel} · No check-ins since ${lastLabel}`;
    }
    if (!timelineMeta.latestCompleteDate) {
      return `Last check-in: ${lastLabel} · Incomplete check-in`;
    }
    return `Last check-in: ${lastLabel}`;
  }, [timelineMeta]);

  return (
    <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-base font-semibold text-charcoal">
              Your symptom trend
            </h3>
            <span className="text-[11px] text-charcoal-muted bg-ivory border border-[#E2DBD0] rounded-full px-2 py-0.5">
              {statusLine}
            </span>
          </div>
          <p className="text-xs text-charcoal-muted mt-0.5">{interpretation}</p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div
            className="inline-flex items-center bg-ivory p-0.5 rounded-lg border border-[#E2DBD0]"
            role="group"
            aria-label="Trend period"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => onSelectDays(opt.days)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  selectedDays === opt.days
                    ? 'bg-sage-dark text-white'
                    : 'text-charcoal-muted hover:text-charcoal'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenDetailedTrends}
            className="text-xs font-semibold text-sage-dark hover:underline px-1"
          >
            By symptom →
          </button>
        </div>
      </div>

      <div className="h-44 sm:h-48 w-full">
        {timelineMeta.loggedCount === 0 ? (
          <div className="h-full flex items-center justify-center rounded-xl bg-ivory border border-dashed border-[#E2DBD0] p-4 text-center text-xs text-charcoal-muted">
            No check-ins recorded in the last {selectedDays} days.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 10, right: 14, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2DBD0" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10, fill: '#544E45' }}
                tickLine={false}
                axisLine={{ stroke: '#E2DBD0' }}
                minTickGap={48}
                interval="preserveStartEnd"
                tickFormatter={formatShortDate}
              />
              <YAxis
                domain={[0, 24]}
                ticks={[0, 6, 12, 18, 24]}
                tick={{ fontSize: 10, fill: '#544E45' }}
                tickLine={false}
                axisLine={false}
                width={32}
              />
              <Tooltip content={<BurdenChartTooltip />} />
              {timelineMeta.hasTrailingGap && timelineMeta.latestRecordedDate && (
                <>
                  <ReferenceArea
                    x1={timelineMeta.latestRecordedDate}
                    x2={period.end_date}
                    fill="#EAE2D3"
                    fillOpacity={0.5}
                    ifOverflow="extendDomain"
                  />
                  <ReferenceLine
                    x={timelineMeta.latestRecordedDate}
                    stroke="#8C8275"
                    strokeDasharray="3 3"
                    strokeOpacity={0.65}
                    label={{
                      value: 'No recent check-ins',
                      position: 'insideTopRight',
                      fill: '#756C60',
                      fontSize: 10,
                    }}
                  />
                </>
              )}
              {overall_summary.prev_avg_daily_burden !== null && (
                <ReferenceLine
                  y={overall_summary.prev_avg_daily_burden}
                  stroke="#C96A4B"
                  strokeDasharray="4 4"
                  strokeOpacity={0.75}
                />
              )}
              {/* 1. Complete daily burden: solid markers connected across consecutive valid days; breaks on missing/incomplete */}
              <Line
                type="linear"
                dataKey="burden"
                name="Daily symptom level"
                stroke="#4D6B53"
                strokeWidth={1.75}
                dot={{ r: 3, fill: '#2F4836', stroke: '#FFFDF9', strokeWidth: 1 }}
                activeDot={{ r: 4.5, fill: '#2F4836', stroke: '#FFFDF9', strokeWidth: 1.5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
              {/* 2. Incomplete check-in marker: subtle outlined circle on date axis, never connected or counted as 0 */}
              <Line
                type="linear"
                dataKey="incompleteMarker"
                name="Incomplete check-in"
                stroke="transparent"
                strokeWidth={0}
                dot={{ r: 3.5, fill: '#FAF5ED', stroke: '#8C8275', strokeWidth: 1.5 }}
                activeDot={{ r: 4.5, fill: '#FAF5ED', stroke: '#544E45', strokeWidth: 1.5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
              {/* 3. Seven-day moving average: thinner dashed teal line breaking at null gaps */}
              <Line
                type="monotone"
                dataKey="sma_7"
                name="7-day average"
                stroke="#527772"
                strokeWidth={1.35}
                strokeDasharray="4 3"
                dot={{ r: 1.5, fill: '#527772', strokeWidth: 0 }}
                activeDot={{ r: 3.5, fill: '#527772' }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-charcoal-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#2F4836]" />
          <span>Complete check-in (0–24)</span>
        </span>
        {timelineMeta.incompleteCount > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#FAF5ED] border border-[#8C8275]" />
            <span>Incomplete check-in</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#527772]" />
          <span>7-day average</span>
        </span>
        {overall_summary.prev_avg_daily_burden !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#C96A4B]" />
            <span>Previous period average ({overall_summary.prev_avg_daily_burden}/24)</span>
          </span>
        )}
      </div>
    </div>
  );
};
