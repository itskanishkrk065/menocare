import React, { useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Droplet,
  Sparkles,
  Info,
  Clock,
  AlertCircle,
  Activity,
} from 'lucide-react';
import { translateStage } from '../../utils/terminology';

interface CycleCalendarViewProps {
  history: any[];
  strawStage?: string;
  onSelectDate?: (date: string) => void;
}

export const CycleCalendarView: React.FC<CycleCalendarViewProps> = ({
  history,
  strawStage = 'early_transition',
  onSelectDate,
}) => {
  const [currentMonthDate, setCurrentMonthDate] = useState<Date>(new Date());
  const [selectedDayRecord, setSelectedDayRecord] = useState<any | null>(null);

  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();

  // Create lookup map of records by 'YYYY-MM-DD'
  const historyMap = new Map<string, any>();
  history.forEach((h) => {
    historyMap.set(h.date, h);
  });

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // Calendar math
  const firstDayOfMonth = new Date(year, month, 1).getDay(); // 0 is Sunday
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const handlePrevMonth = () => {
    setCurrentMonthDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonthDate(new Date(year, month + 1, 1));
  };

  const pad = (n: number) => n.toString().padStart(2, '0');

  // Days since last bleeding
  let daysSinceLastBleed = 0;
  const bleedingDates = history
    .filter((h) => h.bleeding && h.bleeding.status && h.bleeding.status !== 'none')
    .map((h) => new Date(h.date).getTime())
    .sort((a, b) => b - a);

  if (bleedingDates.length > 0) {
    const diffTime = Math.abs(Date.now() - bleedingDates[0]);
    daysSinceLastBleed = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  return (
    <div className="bg-[var(--card-bg)] rounded-[26px] p-6 border border-[var(--card-border)] shadow-warm-sm space-y-6">
      
      {/* Top Banner & Cycle KPIs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--card-border)] pb-5">
        <div>
          <div className="flex items-center space-x-2.5">
            <span className="p-2 rounded-xl bg-[var(--peach-fill)] text-peach border border-[var(--peach-accent)] shadow-warm-sm">
              <Droplet className="w-5 h-5 text-[#C48068]" />
            </span>
            <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
              Cycle & Period Calendar
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Track cycle lengths, missed periods, and flow intensity during your menopause transition.
          </p>
        </div>

        {/* Amenorrhea Counter Badge */}
        <div className="flex items-stretch gap-3">
          <div className="bg-[var(--peach-fill)] px-4 py-2.5 rounded-xl border border-[var(--peach-accent)] text-center shadow-warm-sm flex flex-col justify-center">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Days Since Last Period
            </div>
            <div className="font-serif text-base sm:text-lg font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
              {daysSinceLastBleed > 0 ? `${daysSinceLastBleed} Days` : 'Period Active'}
            </div>
          </div>
          <div className="bg-[var(--accent-soft)] px-4 py-2.5 rounded-xl border border-[var(--accent-border)] text-center shadow-warm-sm flex flex-col justify-center">
            <div className="text-xs font-medium text-[var(--primary)]">
              Menopause Stage
            </div>
            <div className="font-serif text-base sm:text-lg font-bold text-[var(--primary)] mt-0.5">
              {translateStage(strawStage, 'patient')}
            </div>
          </div>
        </div>
      </div>

      {/* Calendar Controls */}
      <div className="flex items-center justify-between">
        <h4 className="font-serif text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-[var(--primary)]" />
          <span>{monthNames[month]} {year}</span>
        </h4>

        <div className="flex items-center space-x-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="p-1.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[var(--text-primary)] transition-all shadow-warm-sm"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCurrentMonthDate(new Date())}
            className="px-3 py-1 text-xs font-semibold text-[var(--text-primary)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] rounded-xl shadow-warm-sm"
          >
            Today
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            className="p-1.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[var(--text-primary)] transition-all shadow-warm-sm"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Headers */}
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-[var(--text-secondary)]">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-1">{d}</div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-2">
        {/* Empty cells before month starts */}
        {Array.from({ length: firstDayOfMonth }).map((_, i) => (
          <div key={`empty-${i}`} className="h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-[var(--surface-secondary)] opacity-40 border border-transparent" />
        ))}

        {/* Days of current month */}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const dayNum = i + 1;
          const dateStr = `${year}-${pad(month + 1)}-${pad(dayNum)}`;
          const record = historyMap.get(dateStr);
          const bleeding = record?.bleeding;
          const isBleeding = bleeding && bleeding.status && bleeding.status !== 'none';
          const isSelected = selectedDayRecord?.date === dateStr;
          const todayStr = new Date().toISOString().slice(0, 10);
          const isToday = dateStr === todayStr;

          // Flow color mapping using semantic palette tokens
          let bgClass = 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--primary)] hover:bg-[var(--surface-hover)]';
          if (isBleeding) {
            if (bleeding.status === 'spotting') {
              bgClass = 'bg-[var(--peach-fill)] border-[var(--peach-accent)] text-[var(--text-primary)] font-semibold';
            } else if (bleeding.status === 'light') {
              bgClass = 'bg-[var(--blush-fill)] border-[var(--blush-strong)] text-[var(--blush-text)] font-bold';
            } else if (bleeding.status === 'normal') {
              bgClass = 'bg-[var(--blush-strong)] border-[var(--blush-strong)] text-[var(--text-on-accent)] font-bold shadow-warm-sm';
            } else if (bleeding.status === 'heavy') {
              bgClass = 'bg-[#B85D51] border-[#9E463B] text-white font-bold ring-2 ring-[var(--blush-strong)]';
            }
          }

          if (isToday && !isSelected) {
            bgClass += ' ring-1 ring-[var(--accent-secondary)]';
          }
          if (isSelected) {
            bgClass += ' ring-2 ring-[var(--primary)] shadow-warm-md';
          }

          return (
            <div
              key={dateStr}
              onClick={() => {
                setSelectedDayRecord(record || { date: dateStr, responses: {}, bleeding: null });
                if (onSelectDate) onSelectDate(dateStr);
              }}
              className={`h-14 sm:h-20 rounded-xl sm:rounded-2xl border p-1 sm:p-2 transition-all cursor-pointer flex flex-col justify-between ${bgClass}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tabular-nums">{dayNum}</span>
                {isBleeding && (
                  <Droplet className="w-3 h-3 shrink-0 fill-current opacity-85" />
                )}
              </div>

              {/* Day indicator dots */}
              <div className="flex items-center gap-1 flex-wrap">
                {record?.hot_flashes > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--butter-strong)]" title="Hot Flash Logged" />
                )}
                {record?.mrs_total !== undefined && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--primary)]" title="MRS Recorded" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Day Telemetry Details Panel */}
      {selectedDayRecord && (
        <div className="p-5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--card-border)] shadow-warm-sm space-y-3">
          <div className="flex items-center justify-between">
            <h5 className="font-serif text-base font-semibold text-[var(--text-primary)]">
              Telemetry Record for {selectedDayRecord.date}
            </h5>
            <button
              onClick={() => setSelectedDayRecord(null)}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Clear
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
              <span className="text-[var(--text-secondary)] block">Flow Status:</span>
              <strong className="text-[var(--text-primary)] capitalize mt-0.5 block">
                {selectedDayRecord.bleeding?.status || 'No bleeding recorded'}
              </strong>
            </div>
            <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
              <span className="text-[var(--text-secondary)] block">Pelvic Pain / Cramps:</span>
              <strong className="text-[var(--text-primary)] mt-0.5 block">
                {selectedDayRecord.pelvic_pain_intensity ?? 'None reported'}
              </strong>
            </div>
            <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
              <span className="text-[var(--text-secondary)] block">Sentinel Hot Flashes:</span>
              <strong className="text-[var(--text-primary)] mt-0.5 block">
                {selectedDayRecord.hot_flashes ?? 0} episodes
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Color Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--card-border)]">
        <span className="font-semibold text-[var(--text-primary)]">Flow Guide:</span>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[var(--peach-fill)] border border-[var(--peach-accent)]" />
          <span>Spotting</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[var(--blush-strong)] border border-[var(--blush-strong)]" />
          <span>Moderate Flow</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[#B85D51]" />
          <span>Heavy Flow</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--butter-strong)]" />
          <span>Vasomotor Event</span>
        </div>
      </div>

    </div>
  );
};
