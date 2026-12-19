import React from 'react';
import { Check } from 'lucide-react';
import { LEVEL_COLOR } from './Gauge';
import { levelOf } from './state';
import './kit.css';

export type DayPoint = { date: string; value: number | null; status?: string };

const weekdayLetter = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(new Date(`${iso}T00:00:00`));

/**
 * Check-ins done towards a goal, as dots. Used where the engine has paused the score and says
 * how many more check-ins it needs; the numbers are the engine's, never a fixed value here.
 */
export const DotProgress: React.FC<{ done: number; needed: number; summary: string }> = ({ done, needed, summary }) => {
  const total = Math.min(12, Math.max(0, done) + Math.max(0, needed));
  return (
    <div className="mc-kit-dots" role="img" aria-label={summary}>
      {Array.from({ length: total }, (_, index) => (
        <i key={index} data-pending={index >= done ? 'true' : undefined} />
      ))}
    </div>
  );
};

/** The last seven daily scores as small bars, coloured by level; days not logged stay empty. */
export const MiniBars7: React.FC<{ points: DayPoint[]; max?: number; summary: string }> = ({ points, max = 24, summary }) => {
  const days = points.slice(-7);
  const todayIso = days[days.length - 1]?.date;
  return (
    <div className="mc-kit-bars" role="img" aria-label={summary}>
      {days.map((point) => {
        const missing = point.value === null || point.value === undefined;
        return missing ? (
          <i key={point.date} data-missing="true" data-today={point.date === todayIso ? 'true' : undefined} style={{ height: '38px' }} />
        ) : (
          <i
            key={point.date}
            data-today={point.date === todayIso ? 'true' : undefined}
            style={{ height: `${Math.max(12, (point.value / max) * 38)}px`, background: LEVEL_COLOR[levelOf(point.value)] }}
          />
        );
      })}
    </div>
  );
};

/**
 * Seven equal day tiles that fill the width: the day's letter, the date, and a tick when the
 * day was logged. The tile is tinted by that day's level; days not logged are dashed; today is outlined.
 */
export const DayStrip: React.FC<{ points: DayPoint[]; summary: string }> = ({ points, summary }) => {
  const days = points.slice(-7);
  const todayIso = days[days.length - 1]?.date;
  return (
    <div className="mc-kit-days" role="img" aria-label={summary}>
      {days.map((point) => {
        const complete = point.value !== null && point.value !== undefined;
        return (
          <div
            key={point.date}
            className="mc-kit-day"
            data-status={complete ? 'complete' : 'missing'}
            data-today={point.date === todayIso ? 'true' : undefined}
            style={{ ['--day-color' as string]: complete ? LEVEL_COLOR[levelOf(point.value as number)] : undefined }}
          >
            <span className="mc-kit-day__letter">{weekdayLetter(point.date)}</span>
            <span className="mc-kit-day__date">{point.date.slice(8, 10)}</span>
            {complete ? (
              <Check className="w-[14px] h-[14px]" strokeWidth={3.2} aria-hidden="true" style={{ color: LEVEL_COLOR[levelOf(point.value as number)] }} />
            ) : (
              <span className="w-[14px] h-[14px]" aria-hidden="true" />
            )}
          </div>
        );
      })}
    </div>
  );
};

export const weekdayLetterOf = weekdayLetter;
