import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import type {
  PatientOverviewResponse,
  SymptomRankingItem,
  TimeSeriesPoint,
} from '../../types/patientOverview';

export interface SymptomTrendsChartProps {
  overview?: PatientOverviewResponse;
  selectedSymptomCode?: string;
  onSelectSymptomCode?: (code: string) => void;
  // Backward-compatible props for Doctor Portal consumers
  chartsData?: any;
  windowDays?: number;
  onWindowChange?: (days: number) => void | Promise<void>;
}

const SEVERITY_TICKS = [0, 1, 2, 3, 4];
const SEVERITY_LABELS: Record<number, string> = {
  0: 'None',
  1: 'Mild',
  2: 'Moderate',
  3: 'Severe',
  4: 'Very severe',
};

const LEGACY_SYMPTOM_LIST = [
  { code: 'VM_HF', name: 'Hot Flashes' },
  { code: 'VM_NS', name: 'Night Sweats' },
  { code: 'SL_SQ', name: 'Sleep Disruption' },
  { code: 'PS_MD', name: 'Mood Changes' },
  { code: 'PS_AX', name: 'Anxiety & Tension' },
  { code: 'PH_FT', name: 'Fatigue & Low Energy' },
];

function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[Number(parts[1]) - 1] || parts[1];
  return `${m} ${Number(parts[2])}`;
}

function formatEpochShortDate(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getMonth()]} ${d.getDate()}`;
}

export const SymptomTrendsChart: React.FC<SymptomTrendsChartProps> = ({
  overview,
  selectedSymptomCode,
  onSelectSymptomCode,
  chartsData,
  windowDays = 30,
  onWindowChange,
}) => {
  const [internalCode, setInternalCode] = useState<string>(selectedSymptomCode || 'VM_HF');
  const activeSelection = selectedSymptomCode || internalCode;
  const handleSelect = onSelectSymptomCode || setInternalCode;

  const ranking: SymptomRankingItem[] = useMemo(() => {
    if (overview) return overview.symptom_ranking;
    if (!chartsData?.symptom_summary) return [];
    return LEGACY_SYMPTOM_LIST.map((s) => {
      const sum = chartsData.symptom_summary[s.code] || {};
      const pts = chartsData.time_series_data?.[s.code] || [];
      return {
        code: s.code,
        name: sum.name || s.name,
        group: 'Vasomotor',
        domain: 'vasomotor',
        assessed_days: pts.length,
        reported_days: pts.filter((p: any) => (p.intensity ?? 0) > 0).length,
        reporting_frequency_pct: sum.presence_rate_pct ?? 0,
        avg_severity_when_reported: sum.mean_intensity ?? 0,
        avg_intensity_across_assessed: sum.mean_intensity ?? 0,
        severity_label: 'Recorded',
        prev_avg_intensity_across_assessed: null,
        prev_reporting_frequency_pct: null,
        direction:
          sum.trend === 'decreasing'
            ? 'improving'
            : sum.trend === 'increasing'
            ? 'worsening'
            : pts.length >= 4
            ? 'stable'
            : 'insufficient_data',
        delta_avg_intensity: 0,
        delta_frequency_pct: 0,
        current_obs_count: pts.length,
        previous_obs_count: 0,
        current_period: '',
        previous_period: '',
        classification_reason: `${pts.length} days recorded.`,
        total_intensity_points: 0,
      };
    });
  }, [overview, chartsData]);

  const activeItem: SymptomRankingItem | undefined = useMemo(() => {
    return ranking.find((s) => s.code === activeSelection) || ranking[0];
  }, [ranking, activeSelection]);

  const activeCode = activeItem?.code || 'VM_HF';
  const days = overview ? overview.period.days : windowDays;

  // Ensure chronological order, deduplicate dates, stop at today, and keep recorded observations with true calendar timestamps
  const recordedSeries = useMemo(() => {
    const todayISO = getLocalTodayISO();
    const raw: TimeSeriesPoint[] = overview
      ? overview.time_series[activeCode] || []
      : (chartsData?.time_series_data?.[activeCode] || []).map((p: any) => ({
          date: p.date,
          intensity: p.intensity ?? null,
          sma_7: p.sma_7 ?? null,
        }));

    const byDate = new Map<string, TimeSeriesPoint & { ts: number }>();
    for (const pt of raw) {
      if (!pt?.date || pt.date > todayISO) continue;
      if (pt.intensity === null || pt.intensity === undefined) continue;
      const ts = new Date(`${pt.date}T00:00:00`).getTime();
      if (Number.isNaN(ts)) continue;
      byDate.set(pt.date, {
        date: pt.date,
        ts,
        intensity: pt.intensity,
        sma_7: pt.sma_7 === undefined ? null : pt.sma_7,
      });
    }
    return Array.from(byDate.values()).sort((a, b) => a.ts - b.ts);
  }, [overview, chartsData, activeCode]);

  const hasEnoughPoints = recordedSeries.length >= 2;

  if (!overview && (!chartsData || !chartsData.time_series_data)) {
    return (
      <div className="bg-[var(--card-bg)] rounded-[22px] p-5 border border-[var(--card-border)] text-center text-xs text-[var(--text-secondary)]">
        No symptom data recorded yet.
      </div>
    );
  }

  const shortInterpretation = !activeItem
    ? ''
    : activeItem.direction === 'improving'
    ? `${activeItem.name} improved vs. the previous ${days} days.`
    : activeItem.direction === 'worsening'
    ? `${activeItem.name} increased vs. the previous ${days} days.`
    : activeItem.direction === 'stable'
    ? `${activeItem.name} stayed relatively steady.`
    : activeItem.direction === 'newly_reported'
    ? `${activeItem.name} is new this period.`
    : `${activeItem.assessed_days} day(s) recorded.`;

  const windowOptions = overview ? [7, 30, 60, 90] : [30, 90, 180];

  return (
    <div className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-4 h-full" style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
            Individual Symptom Trajectory
          </h3>
          {shortInterpretation && (
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">{shortInterpretation}</p>
          )}
        </div>

        {onWindowChange && (
          <div className="flex items-center space-x-1 bg-[var(--surface-soft)] p-0.5 rounded-xl border border-[var(--card-border)] self-start">
            {windowOptions.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onWindowChange(d)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums ${
                  days === d ? 'bg-[var(--primary)] text-[var(--text-on-accent)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Selectable Symptom Pills */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Select symptom">
        {ranking.slice(0, 8).map((s) => {
          const isSelected = s.code === activeCode;
          return (
            <button
              key={s.code}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelect(s.code)}
              className={`h-7 px-2.5 text-[11px] font-medium rounded-lg border motion-safe:transition-colors ${
                isSelected
                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)] font-semibold'
                  : 'bg-[var(--surface-soft)] text-[var(--text-secondary)] border-[var(--card-border)] hover:text-[var(--text-primary)]'
              }`}
            >
              {s.name}
            </button>
          );
        })}
      </div>

      {/* Chart Canvas */}
      <div className="h-60 sm:h-64 w-full">
        {!hasEnoughPoints ? (
          <div className="h-full flex flex-col items-center justify-center rounded-xl bg-[var(--surface-soft)] border border-dashed border-[var(--card-border)] p-4 text-center text-xs text-[var(--text-secondary)] space-y-1">
            <span className="font-semibold text-[var(--text-primary)]">
              {recordedSeries.length === 0
                ? `No observations recorded for ${activeItem?.name || 'this symptom'} in the last ${days} days.`
                : `1 observation recorded (${formatShortDate(recordedSeries[0].date)}: ${recordedSeries[0].intensity}/4).`}
            </span>
            {recordedSeries.length === 1 && (
              <span>At least 2 recorded days are needed to plot a symptom trajectory.</span>
            )}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={recordedSeries} margin={{ top: 12, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--chart-grid)' }}
                minTickGap={48}
                tickFormatter={formatEpochShortDate}
              />
              <YAxis
                domain={[0, 4]}
                ticks={SEVERITY_TICKS}
                tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                tickLine={false}
                axisLine={false}
                width={74}
                tickFormatter={(v: number) => SEVERITY_LABELS[v] ?? String(v)}
              />
              <Tooltip
                labelFormatter={(label: any) => `${activeItem?.name || 'Symptom'} · ${formatEpochShortDate(Number(label))}`}
                formatter={(value: any, name: string) => {
                  if (value === null || value === undefined) return ['Not recorded', name];
                  const lvl = SEVERITY_LABELS[Math.round(Number(value))];
                  return [`${value} / 4${lvl ? ` (${lvl})` : ''}`, name];
                }}
                contentStyle={{
                  backgroundColor: 'var(--chart-tooltip-bg)',
                  color: 'var(--chart-tooltip-text)',
                  borderColor: 'var(--chart-grid)',
                  borderRadius: '10px',
                  fontSize: '11px',
                }}
              />
              {activeItem?.prev_avg_intensity_across_assessed !== null &&
                activeItem?.prev_avg_intensity_across_assessed !== undefined && (
                  <ReferenceLine
                    y={activeItem.prev_avg_intensity_across_assessed}
                    stroke="var(--chart-6)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                )}
              <Line
                type="linear"
                dataKey="intensity"
                name="Daily symptom level"
                stroke="var(--chart-1)"
                strokeWidth={1.75}
                dot={{ r: 3, fill: 'var(--chart-1)', stroke: 'var(--card-bg)', strokeWidth: 1 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="sma_7"
                name="7-day rolling avg (recorded days)"
                stroke="var(--chart-2)"
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Compact Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-secondary)] pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--chart-1)]" />
          <span>Daily symptom level</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[var(--chart-2)]" />
          <span>7-day rolling avg (recorded days)</span>
        </span>
        {activeItem?.prev_avg_intensity_across_assessed !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[var(--chart-6)]" />
            <span>Previous period average ({activeItem?.prev_avg_intensity_across_assessed}/4)</span>
          </span>
        )}
      </div>
    </div>
  );
};
