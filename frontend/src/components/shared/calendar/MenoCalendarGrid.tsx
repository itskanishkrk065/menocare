import React from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

export interface CalendarCell {
  iso: string;
  dayNum: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function getLocalTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Builds a Monday-first 42-cell (6x7) month grid with overflow dates from adjacent months.
 */
export function buildMonthMatrix(year: number, monthIndex: number): CalendarCell[] {
  const todayIso = getLocalTodayISO();
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const iso = formatLocalISO(cellDate);
    cells.push({
      iso,
      dayNum: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex && cellDate.getFullYear() === year,
      isToday: iso === todayIso,
    });
  }
  return cells;
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

interface MenoCalendarHeaderProps {
  label: string;
  onPrev: () => void;
  onToday: () => void;
  onNext: () => void;
  rightSlot?: React.ReactNode;
}

export function MenoCalendarHeader({
  label,
  onPrev,
  onToday,
  onNext,
  rightSlot,
}: MenoCalendarHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous period"
            className="w-9 h-9 rounded-lg bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToday}
            className="h-9 px-3 rounded-lg bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[12.5px] font-semibold text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next period"
            className="w-9 h-9 rounded-lg bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <h3 className="font-sans text-[15px] sm:text-[16px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 tabular-nums">
          <CalendarIcon className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </h3>
      </div>

      {rightSlot && <div className="flex items-center gap-2 flex-wrap">{rightSlot}</div>}
    </div>
  );
}

interface MenoCalendarGridProps {
  cells: CalendarCell[];
  selectedIso: string | null;
  onSelectDay: (iso: string) => void;
  cellHeightClassName?: string;
  getCellClassName?: (cell: CalendarCell, isSelected: boolean) => string;
  renderCellHeaderRight?: (cell: CalendarCell) => React.ReactNode;
  renderCellBody?: (cell: CalendarCell) => React.ReactNode;
}

export function MenoCalendarGrid({
  cells,
  selectedIso,
  onSelectDay,
  cellHeightClassName = 'min-h-[68px] sm:min-h-[92px]',
  getCellClassName,
  renderCellHeaderRight,
  renderCellBody,
}: MenoCalendarGridProps) {
  return (
    <div className="space-y-2">
      {/* Weekday Header Row */}
      <div className="grid grid-cols-7 gap-2 text-center text-[11.5px] font-semibold text-[var(--text-muted)]">
        {WEEKDAY_LABELS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>

      {/* 42-Cell Monday-First Matrix */}
      <div className="grid grid-cols-7 gap-2">
        {cells.map((cell) => {
          const isSelected = selectedIso === cell.iso;
          const customClass = getCellClassName?.(cell, isSelected);
          const defaultBase = !cell.inCurrentMonth
            ? 'bg-[var(--surface-tint)] border-transparent opacity-45 hover:opacity-75'
            : cell.isToday
            ? 'bg-[var(--accent-wash)] border-[var(--accent-border)]'
            : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-subtle)]';

          return (
            <div
              key={cell.iso}
              role="button"
              tabIndex={0}
              aria-label={cell.iso}
              aria-pressed={isSelected}
              onClick={() => onSelectDay(cell.iso)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDay(cell.iso);
                }
              }}
              className={`${cellHeightClassName} rounded-xl border p-1.5 sm:p-2 flex flex-col justify-between gap-1 text-left transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer ${
                customClass ?? defaultBase
              } ${isSelected ? 'ring-2 ring-[var(--primary)] border-[var(--primary)] shadow-warm-sm' : ''}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[12px] font-semibold tabular-nums shrink-0 ${
                    cell.isToday
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {cell.dayNum}
                </span>
                {renderCellHeaderRight?.(cell)}
              </div>

              <div className="flex-1 flex flex-col justify-end min-w-0">
                {renderCellBody?.(cell)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
