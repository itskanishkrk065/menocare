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
import { OVERVIEW_COLORS, scoreToSeverity } from '../../theme/overviewTokens';

interface OverviewBurdenChartProps {
  overview: PatientOverviewResponse;
  selectedDays: ReportingPeriodDays;
  onOpenDetailedTrends: () => void;
}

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
  todayIso: string;
}

const BurdenChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload, todayIso }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const isToday = point.date === todayIso;
  const dateLabel = isToday ? `Today (${formatShortDate(point.date)})` : formatShortDate(point.date);

  return (
    <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl px-3 py-2 shadow-sm text-xs text-[var(--text-primary)] space-y-0.5">
      {point.status === 'complete' && point.burden !== null ? (
        <div className="font-semibold">
          {dateLabel} · {scoreToSeverity(point.burden, 24).label} ({point.burden}/24)
        </div>
      ) : point.status === 'incomplete' ? (
        <>
          <div className="font-semibold">
            {dateLabel} · Incomplete check-in
          </div>
          <div className="text-[var(--text-secondary)]">
            Partial entry — not included in daily score.
          </div>
        </>
      ) : (
        <div className="font-medium text-[var(--text-secondary)]">
          {dateLabel} · No check-in
        </div>
      )}
    </div>
  );
};

export const OverviewBurdenChart: React.FC<OverviewBurdenChartProps> = ({
  overview,
  selectedDays,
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

  const statusByDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const pt of series) map.set(pt.date, pt.status);
    return map;
  }, [series]);

  const missingDaysCount = Math.max(0, period.days - period.logged_days);

  const interpretation =
    overall_summary.direction === 'improving'
      ? 'Your daily symptom levels have been milder overall.'
      : overall_summary.direction === 'worsening'
      ? 'Your daily symptom levels have been stronger overall.'
      : overall_summary.direction === 'stable'
      ? 'Your daily symptom levels have stayed similar.'
      : timelineMeta.loggedCount === 0
      ? 'No check-ins in this period.'
      : 'Not enough complete days yet to show a trend.';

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

  const renderDailyDot = (props: any) => {
    const { cx, cy, payload } = props;
    if (cx == null || cy == null || !payload || payload.burden === null) return null;
    const isToday = payload.date === period.end_date;
    if (isToday) {
      return (
        <g key={`dot-${payload.date}`}>
          <circle
            cx={cx}
            cy={cy}
            r={7}
            fill={OVERVIEW_COLORS.sageFill}
            stroke={OVERVIEW_COLORS.primary}
            strokeWidth={1.5}
          />
          <circle
            cx={cx}
            cy={cy}
            r={3.5}
            fill={OVERVIEW_COLORS.primary}
            stroke={OVERVIEW_COLORS.cardBg}
            strokeWidth={1}
          />
        </g>
      );
    }
    return (
      <circle
        key={`dot-${payload.date}`}
        cx={cx}
        cy={cy}
        r={3}
        fill={OVERVIEW_COLORS.sageStrong}
        stroke={OVERVIEW_COLORS.cardBg}
        strokeWidth={1}
      />
    );
  };

  const renderXAxisTick = (props: any) => {
    const { x, y, payload } = props;
    const iso = payload?.value;
    const st = statusByDate.get(iso);
    const isMissing = st === 'missing';
    return (
      <g transform={`translate(${x},${y})`}>
        {isMissing && (
          <line
            x1={0}
            y1={-4}
            x2={0}
            y2={1}
            stroke={OVERVIEW_COLORS.textSecondary}
            strokeOpacity={0.35}
            strokeWidth={1}
          />
        )}
        <text
          x={0}
          y={12}
          textAnchor="middle"
          fill={OVERVIEW_COLORS.textSecondary}
          fontSize={10}
        >
          {formatShortDate(iso)}
        </text>
      </g>
    );
  };

  return (
    <div
      className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-3"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
              Symptom Trend
            </h3>
            <span className="text-[11px] text-[var(--text-secondary)] bg-[var(--page-bg)] border border-[var(--card-border)] rounded-full px-2.5 py-0.5">
              {statusLine}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {interpretation}
            {timelineMeta.loggedCount > 0 && missingDaysCount > 0 && (
              <span>
                {' '}
                {missingDaysCount} {missingDaysCount === 1 ? 'day' : 'days'} without a check-in, so this trend may not show the complete picture.
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenDetailedTrends}
          className="text-xs font-semibold text-[var(--primary)] hover:underline px-1 self-start sm:self-auto shrink-0"
        >
          Your Health Details →
        </button>
      </div>

      <div className="h-44 sm:h-48 w-full">
        {timelineMeta.loggedCount === 0 ? (
          <div className="h-full flex items-center justify-center rounded-xl bg-[var(--page-bg)] border border-dashed border-[var(--card-border)] p-4 text-center text-xs text-[var(--text-secondary)]">
            No check-ins recorded in the last {selectedDays} days.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 10, right: 64, left: 0, bottom: 0 }}>
              {/* Soft horizontal severity bands: 0-8 Mild (sage), 8-16 Moderate (butter), 16-24 Higher (blush) */}
              <ReferenceArea
                y1={0}
                y2={8}
                fill={OVERVIEW_COLORS.sageFill}
                fillOpacity={0.45}
                ifOverflow="extendDomain"
              />
              <ReferenceArea
                y1={8}
                y2={16}
                fill={OVERVIEW_COLORS.butterFill}
                fillOpacity={0.35}
                ifOverflow="extendDomain"
              />
              <ReferenceArea
                y1={16}
                y2={24}
                fill={OVERVIEW_COLORS.blushFill}
                fillOpacity={0.35}
                ifOverflow="extendDomain"
              />

              {/* Right-edge tiny band labels */}
              <ReferenceLine
                y={4}
                stroke="none"
                label={{ value: 'Mild', position: 'right', fill: OVERVIEW_COLORS.sageText, fontSize: 10 }}
              />
              <ReferenceLine
                y={12}
                stroke="none"
                label={{ value: 'Moderate', position: 'right', fill: OVERVIEW_COLORS.butterText, fontSize: 10 }}
              />
              <ReferenceLine
                y={20}
                stroke="none"
                label={{ value: 'Higher', position: 'right', fill: OVERVIEW_COLORS.blushText, fontSize: 10 }}
              />

              <CartesianGrid strokeDasharray="3 3" stroke={OVERVIEW_COLORS.cardBorder} vertical={false} />
              <XAxis
                dataKey="date"
                tick={renderXAxisTick}
                tickLine={false}
                axisLine={{ stroke: OVERVIEW_COLORS.cardBorder }}
                minTickGap={48}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={[0, 24]}
                ticks={[0, 8, 16, 24]}
                tick={{ fontSize: 10, fill: OVERVIEW_COLORS.textSecondary }}
                tickLine={false}
                axisLine={false}
                width={28}
              />
              <Tooltip content={<BurdenChartTooltip todayIso={period.end_date} />} />
              {timelineMeta.hasTrailingGap && timelineMeta.latestRecordedDate && (
                <>
                  <ReferenceArea
                    x1={timelineMeta.latestRecordedDate}
                    x2={period.end_date}
                    fill={OVERVIEW_COLORS.sandFill}
                    fillOpacity={0.55}
                    ifOverflow="extendDomain"
                  />
                  <ReferenceLine
                    x={timelineMeta.latestRecordedDate}
                    stroke={OVERVIEW_COLORS.textSecondary}
                    strokeDasharray="3 3"
                    strokeOpacity={0.55}
                    label={{
                      value: 'No recent check-ins',
                      position: 'insideTopRight',
                      fill: OVERVIEW_COLORS.textSecondary,
                      fontSize: 10,
                    }}
                  />
                </>
              )}
              <span className="inline-flex items-center gap-1.5">
          <span
            className="w-0.5 h-2.5 inline-block"
            style={{ backgroundColor: OVERVIEW_COLORS.textSecondary, opacity: 0.45 }}
          />
          <span>No check-in</span>
        </span>
        {overall_summary.prev_avg_daily_burden !== null && (
                <ReferenceLine
                  y={overall_summary.prev_avg_daily_burden}
                  stroke={OVERVIEW_COLORS.blushStrong}
                  strokeDasharray="4 4"
                  strokeOpacity={0.85}
                />
              )}
              {/* 1. Complete daily symptom score: connected across consecutive valid days; breaks on missing/incomplete */}
              <Line
                type="linear"
                dataKey="burden"
                name="Daily symptom score"
                stroke={OVERVIEW_COLORS.sageStrong}
                strokeWidth={1.75}
                dot={renderDailyDot}
                activeDot={{ r: 5, fill: OVERVIEW_COLORS.primary, stroke: OVERVIEW_COLORS.cardBg, strokeWidth: 1.5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
              {/* 2. Incomplete check-in marker: subtle hollow marker on date axis */}
              <Line
                type="linear"
                dataKey="incompleteMarker"
                name="Incomplete check-in"
                stroke="transparent"
                strokeWidth={0}
                dot={{ r: 3.5, fill: OVERVIEW_COLORS.cardBg, stroke: OVERVIEW_COLORS.textSecondary, strokeWidth: 1.5 }}
                activeDot={{ r: 4.5, fill: OVERVIEW_COLORS.cardBg, stroke: OVERVIEW_COLORS.textPrimary, strokeWidth: 1.5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: OVERVIEW_COLORS.sageStrong }} />
          <span>Complete check-in (0–24)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full border"
            style={{ backgroundColor: OVERVIEW_COLORS.sageFill, borderColor: OVERVIEW_COLORS.primary }}
          />
          <span>Today</span>
        </span>
        {timelineMeta.incompleteCount > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full border"
              style={{ backgroundColor: OVERVIEW_COLORS.cardBg, borderColor: OVERVIEW_COLORS.textSecondary }}
            />
            <span>Incomplete check-in</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-0.5 h-2.5 inline-block"
            style={{ backgroundColor: OVERVIEW_COLORS.textSecondary, opacity: 0.45 }}
          />
          <span>No check-in</span>
        </span>
        {overall_summary.prev_avg_daily_burden !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 border-t-2 border-dashed" style={{ borderColor: OVERVIEW_COLORS.blushStrong }} />
            <span>Previous period average ({overall_summary.prev_avg_daily_burden}/24)</span>
          </span>
        )}
      </div>
    </div>
  );
};
