import React from 'react';
import type { DayPoint } from './Progress';
import './kit.css';

/**
 * A line of the last values with real gaps where nothing was logged. Drawn in the caller's
 * colour; nothing is smoothed or filled in.
 */
export const Sparkline: React.FC<{ points: DayPoint[]; max?: number; color: string; summary: string; height?: number }> = ({
  points,
  max = 4,
  color,
  summary,
  height = 44,
}) => {
  const width = 100;
  const inner = height - 6;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const x = (index: number) => (points.length > 1 ? index * step : width / 2);
  const y = (value: number) => inner + 3 - (Math.max(0, Math.min(1, value / max)) * inner);
  const segments: string[] = [];
  let current: string[] = [];
  points.forEach((point, index) => {
    if (point.value === null || point.value === undefined) {
      if (current.length) segments.push(current.join(' '));
      current = [];
      return;
    }
    current.push(`${current.length ? 'L' : 'M'} ${x(index).toFixed(2)} ${y(point.value).toFixed(2)}`);
  });
  if (current.length) segments.push(current.join(' '));
  const last = [...points].reverse().find((point) => point.value !== null && point.value !== undefined);
  const lastIndex = last ? points.length - 1 - [...points].reverse().indexOf(last) : -1;
  return (
    <svg className="mc-kit-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={summary} style={{ height }}>
      {points.map((point, index) =>
        point.value === null || point.value === undefined ? (
          <line key={point.date} x1={x(index)} x2={x(index)} y1={4} y2={height - 2} stroke="var(--mc-kit-missing)" strokeDasharray="2 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ) : null
      )}
      {segments.map((d, index) => (
        <path key={index} d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      ))}
      {last && last.value !== null && last.value !== undefined ? (
        <circle cx={x(lastIndex)} cy={y(last.value)} r={3} fill={color} vectorEffect="non-scaling-stroke" />
      ) : null}
    </svg>
  );
};

const DAY_MS = 24 * 60 * 60 * 1000;
const toTime = (iso: string) => new Date(`${String(iso).slice(0, 10)}T00:00:00`).getTime();
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(toTime(iso)));

/**
 * A timeline with today marked and an estimated window shaded. The window is an estimate from the
 * engine and is drawn dashed to say so.
 */
export const RangeBar: React.FC<{
  windowStart: string;
  windowEnd: string;
  today: string;
  summary: string;
}> = ({ windowStart, windowEnd, today, summary }) => {
  const start = toTime(windowStart);
  const end = toTime(windowEnd);
  const now = toTime(today);
  if (![start, end, now].every(Number.isFinite) || end < start) return null;
  const trackStart = Math.min(now, start) - 3 * DAY_MS;
  const trackEnd = end + 3 * DAY_MS;
  const pct = (time: number) => `${((time - trackStart) / (trackEnd - trackStart)) * 100}%`;
  return (
    <div role="img" aria-label={summary}>
      <div className="mc-kit-range">
        <div className="mc-kit-range__track" />
        <div className="mc-kit-range__window" style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }} />
        <div className="mc-kit-range__today" style={{ left: pct(now) }} />
      </div>
      <div className="mc-kit-range__labels">
        <span>{shortDate(windowStart)}</span>
        <span>{shortDate(windowEnd)}</span>
      </div>
    </div>
  );
};

/** Flow intensity as one of four shades of rose: spotting to heavy. */
const FLOW_SHADES = ['#e6b9b1', '#d69689', '#bf6e62', '#9d4a40'] as const;
export const FlowDot: React.FC<{ level: 0 | 1 | 2 | 3 | 4; label: string }> = ({ level, label }) =>
  level > 0 ? <span className="mc-kit-flow" role="img" aria-label={label} style={{ ['--flow-color' as string]: FLOW_SHADES[level - 1] }} /> : null;

/** Recent cycle lengths as a small bar chart. */
export const MiniBarChart: React.FC<{ values: number[]; summary: string }> = ({ values, summary }) => {
  const top = Math.max(...values, 1);
  return (
    <div className="mc-kit-minibars" role="img" aria-label={summary}>
      {values.map((value, index) => (
        <i key={index} style={{ height: `${Math.max(6, (value / top) * 44)}px` }} />
      ))}
    </div>
  );
};
