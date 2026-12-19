import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CyclePrediction } from '../../types/patientOverview';
import { buildMonthMatrix, getLocalTodayISO, WEEKDAY_LABELS } from '../../components/shared/calendar/MenoCalendarGrid';
import { useMobileChrome } from '../MobileRoot';
import { useHaptics } from '../controls';
import { CycleDaySheet } from './CycleDaySheet';
import { bleedingLabel, bleedingMarks, bleedingStatus, dayHeading, historyByDate } from './cycleDay';

/** The predicted period window as plain dates, or null when there is none to draw. */
function predictionWindow(prediction: CyclePrediction | null | undefined): { start: string; end: string } | null {
  if (!prediction?.is_applicable || !prediction.predicted_window_start || !prediction.predicted_window_end) return null;
  return { start: prediction.predicted_window_start.slice(0, 10), end: prediction.predicted_window_end.slice(0, 10) };
}

interface CycleCalendarProps {
  year: number;
  /** 0-based month, as on a Date. */
  month: number;
  onMonthChange: (year: number, month: number) => void;
  history: any[];
  cyclePrediction: CyclePrediction | null | undefined;
  onOpenCheckIn?: () => void;
}

/**
 * A month built for a thumb: Monday-first, every day a cell at least 40pt wide and 54pt tall,
 * bleeding days tinted by flow, the predicted window dashed, today filled.
 */
export const CycleCalendar: React.FC<CycleCalendarProps> = ({ year, month, onMonthChange, history, cyclePrediction, onOpenCheckIn }) => {
  const { pushSheet } = useMobileChrome();
  const vibrate = useHaptics();

  const cells = useMemo(() => buildMonthMatrix(year, month), [year, month]);
  const byDate = useMemo(() => historyByDate(history), [history]);
  const window = useMemo(() => predictionWindow(cyclePrediction), [cyclePrediction]);
  const monthLabel = useMemo(
    () => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(year, month, 1)),
    [year, month]
  );

  const today = new Date();
  const todayIso = getLocalTodayISO();
  const viewingThisMonth = year === today.getFullYear() && month === today.getMonth();

  const shift = (delta: number) => {
    vibrate('light');
    const next = new Date(year, month + delta, 1);
    onMonthChange(next.getFullYear(), next.getMonth());
  };

  const openDay = (iso: string) => {
    vibrate('light');
    const record = byDate.get(iso) ?? null;
    pushSheet({
      key: `cycle-day:${iso}`,
      title: iso === todayIso ? `Today · ${dayHeading(iso)}` : dayHeading(iso),
      content: <CycleDaySheet iso={iso} record={record} isToday={iso === todayIso} onOpenCheckIn={onOpenCheckIn} />,
    });
  };

  return (
    <div className="mc-mob-card px-1 pt-1 pb-3">
      {/* Month navigation */}
      <div className="grid grid-cols-[44px_1fr_44px] items-center px-1">
        <button type="button" className="mc-mob-iconbtn" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft className="w-[22px] h-[22px]" aria-hidden="true" />
        </button>
        <div className="text-center min-h-[44px] flex flex-col items-center justify-center">
          <h2 className="text-[16px] font-semibold leading-tight text-[var(--text-primary)] m-0" aria-live="polite">
            {monthLabel}
          </h2>
          {viewingThisMonth ? null : (
            <button
              type="button"
              className="text-[13px] font-semibold leading-none text-[var(--primary)] py-2 px-3 -mb-1"
              onClick={() => {
                vibrate('light');
                onMonthChange(today.getFullYear(), today.getMonth());
              }}
            >
              Back to today
            </button>
          )}
        </div>
        <button type="button" className="mc-mob-iconbtn" aria-label="Next month" onClick={() => shift(1)}>
          <ChevronRight className="w-[22px] h-[22px]" aria-hidden="true" />
        </button>
      </div>

      {/* Weekdays, Monday first */}
      <div className="grid grid-cols-7 text-center text-[12px] font-semibold text-[var(--text-muted)] pt-1" aria-hidden="true">
        {WEEKDAY_LABELS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>

      <div className="mc-mob-cal__grid" role="group" aria-label={`${monthLabel}, bleeding and check-ins`}>
        {cells.map((cell) => {
          const record = byDate.get(cell.iso);
          const flow = bleedingStatus(record);
          const inWindow = Boolean(window && cell.iso >= window.start && cell.iso <= window.end);
          const marks = bleedingMarks(flow);
          const spoken = [dayHeading(cell.iso)];
          if (cell.isToday) spoken.push('today');
          if (flow) spoken.push(`${bleedingLabel(flow)?.toLowerCase()} bleeding`);
          if (inWindow && !flow) spoken.push('predicted period');
          if (record) spoken.push('check-in logged');

          return (
            <button
              key={cell.iso}
              type="button"
              className="mc-mob-cal__day"
              data-outside={!cell.inCurrentMonth}
              data-today={cell.isToday}
              data-flow={flow ?? undefined}
              data-window={inWindow && !flow ? 'true' : undefined}
              aria-label={spoken.join(', ')}
              onClick={() => openDay(cell.iso)}
            >
              <span className="mc-mob-cal__num">{cell.dayNum}</span>
              <span className="mc-mob-cal__marks" aria-hidden="true">
                {flow
                  ? Array.from({ length: marks }).map((_, index) => <span key={index} className="mc-mob-cal__dot" />)
                  : record
                  ? [<span key="checkin" className="mc-mob-cal__dot mc-mob-cal__dot--checkin" />]
                  : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 px-2 pt-3 text-[12px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex gap-[2px]" aria-hidden="true">
            <span className="mc-mob-cal__dot" />
          </span>
          Spotting
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex gap-[2px]" aria-hidden="true">
            <span className="mc-mob-cal__dot" />
            <span className="mc-mob-cal__dot" />
          </span>
          Light
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex gap-[2px]" aria-hidden="true">
            <span className="mc-mob-cal__dot" />
            <span className="mc-mob-cal__dot" />
            <span className="mc-mob-cal__dot" />
          </span>
          Normal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex gap-[2px]" aria-hidden="true">
            <span className="mc-mob-cal__dot" />
            <span className="mc-mob-cal__dot" />
            <span className="mc-mob-cal__dot" />
            <span className="mc-mob-cal__dot" />
          </span>
          Heavy
        </span>
        {window ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="mc-mob-cal__window" aria-hidden="true" />
            Predicted period
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <span className="mc-mob-cal__dot mc-mob-cal__dot--checkin" aria-hidden="true" />
          Check-in
        </span>
      </div>
    </div>
  );
};
