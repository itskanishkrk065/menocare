import React, { useState } from 'react';
import {
  Check,
  Flame,
  Moon,
  ClipboardCheck,
  Pill,
  TrendingDown,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import type {
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardComponentView,
  DashboardRuntimeContext,
} from '../types';
import {
  getGoodDaysMetrics,
  getMyWeekMetrics,
  getMyWinsMetrics,
  type WeekDayEntry,
} from '../dashboardMetrics';

const BAND_COLORS = {
  mild: 'bg-[#5E8F6B] text-white border-[#5E8F6B]',
  moderate: 'bg-[#E0B04F] text-[#2C241E] border-[#E0B04F]',
  higher: 'bg-[#D98C7A] text-white border-[#D98C7A]',
  none: 'bg-transparent text-[var(--text-secondary)] border-dashed border-[var(--card-border)]',
};

const DOT_COLORS = {
  mild: 'bg-[#5E8F6B]',
  moderate: 'bg-[#E0B04F]',
  higher: 'bg-[#D98C7A]',
  none: 'bg-transparent border border-[var(--card-border)]',
};

export const MyWeekCard: React.FC<{
  ctx: DashboardRuntimeContext;
  view: DashboardComponentView;
  size: DashboardComponentSize;
  orientation?: DashboardComponentOrientation;
}> = ({ ctx, view, orientation = 'horizontal' }) => {
  const m = getMyWeekMetrics(ctx);
  const [selectedDay, setSelectedDay] = useState<WeekDayEntry | null>(null);

  if (view === 'summary') {
    return (
      <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-2">
        <div className="text-xs font-semibold text-[var(--text-secondary)]">My Week</div>
        <div className="font-serif text-lg font-semibold text-[var(--text-primary)]">
          {m.loggedCount} of 7 days logged
        </div>
        {m.dominantLine && (
          <p className="text-xs text-[var(--text-secondary)]">{m.dominantLine}</p>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">My Week</span>
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          {m.loggedCount} of 7 days
        </span>
      </div>

      <div className={orientation === 'vertical' ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-7 gap-1.5'}>
        {m.days.map((d) => {
          const isSelected = selectedDay?.date === d.date;
          const tileClass =
            d.status === 'future'
              ? 'bg-[var(--page-bg)]/50 border border-dotted border-[var(--card-border)] opacity-55'
              : d.status === 'missing'
              ? 'bg-transparent border border-dashed border-[var(--card-border)]'
              : d.status === 'incomplete'
              ? 'bg-[var(--page-bg)] border border-[var(--primary)]/50'
              : BAND_COLORS[d.severityBand];

          return (
            <button
              key={d.date}
              type="button"
              disabled={d.status === 'future'}
              onClick={() => setSelectedDay(isSelected ? null : d)}
              aria-label={`${d.dayLabel} ${d.dateNum}: ${d.severityLabel}`}
              aria-pressed={isSelected}
              className={`min-h-[64px] rounded-xl p-1.5 flex flex-col items-center justify-between transition-all ${tileClass} ${
                isSelected ? 'ring-2 ring-[var(--primary)] ring-offset-1' : ''
              }`}
            >
              <span className="text-[10px] font-semibold leading-none">{d.dayLabel}</span>
              <span className="text-xs font-bold tabular-nums leading-none">{d.dateNum}</span>
              <div className="flex items-center gap-0.5 h-3">
                {d.status === 'complete' && (
                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                )}
                {d.hasHotFlash && (
                  <Flame className="w-2.5 h-2.5" aria-hidden="true" />
                )}
                {d.hasSleep && (
                  <Moon className="w-2.5 h-2.5" aria-hidden="true" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {selectedDay && (
        <div className="p-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <div className="font-semibold text-[var(--text-primary)]">{selectedDay.date}</div>
            <div className="text-[var(--text-secondary)]">
              {selectedDay.burden !== null
                ? `Score: ${selectedDay.burden}/24 (${selectedDay.severityLabel})`
                : selectedDay.status === 'incomplete'
                ? 'Partial check-in recorded'
                : 'No check-in recorded'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => ctx.onOpenTab('calendar')}
            className="px-2.5 py-1 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] font-semibold text-[var(--primary)] inline-flex items-center gap-1"
          >
            <Calendar className="w-3 h-3" aria-hidden="true" />
            <span>Open History</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const GoodDaysCard: React.FC<{
  ctx: DashboardRuntimeContext;
  view: DashboardComponentView;
  orientation?: DashboardComponentOrientation;
}> = ({ ctx, view, orientation = 'horizontal' }) => {
  const m = getGoodDaysMetrics(ctx);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const selectedDot = selectedDate ? m.dots.find((d) => d.date === selectedDate) : null;

  if (view === 'summary') {
    return (
      <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-2">
        <div className="text-xs font-semibold text-[var(--text-secondary)]">Good Days</div>
        <div className="font-serif text-lg font-semibold text-[var(--text-primary)]">
          {m.mildCount} mild days
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {m.loggedCount > 0
            ? `${m.mildCount} mild days out of ${m.loggedCount} logged.`
            : 'No logged days in the last 30 days yet.'}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">Good Days</span>
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          {m.mildCount} mild / {m.loggedCount} logged
        </span>
      </div>

      {/* 30-dot grid: 6x5 horizontal or 5x6 vertical */}
      <div
        className={`grid gap-2 ${
          orientation === 'vertical' ? 'grid-cols-5 max-w-[220px]' : 'grid-cols-6 max-w-[260px]'
        }`}
        role="group"
        aria-label="30-day symptom level grid"
      >
        {m.dots.map((d) => {
          const isSelected = selectedDate === d.date;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setSelectedDate(isSelected ? null : d.date)}
              aria-label={`${d.date}: ${d.label}`}
              aria-pressed={isSelected}
              className={`w-6 h-6 rounded-full mx-auto transition-transform ${DOT_COLORS[d.band]} ${
                isSelected ? 'ring-2 ring-[var(--primary)] scale-110' : 'hover:scale-105'
              }`}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#5E8F6B]" /> Mild
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#E0B04F]" /> Moderate
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#D98C7A]" /> Higher
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full border border-[var(--card-border)]" /> No data
        </span>
      </div>

      {selectedDot && (
        <div className="p-2.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--text-primary)]">{selectedDot.date}</span>
          <span className="text-[var(--text-secondary)]">
            {selectedDot.burden !== null
              ? `${selectedDot.burden}/24 · ${selectedDot.label}`
              : 'Not recorded'}
          </span>
        </div>
      )}
    </div>
  );
};

export const QuickLogCard: React.FC<{
  ctx: DashboardRuntimeContext;
  orientation?: DashboardComponentOrientation;
}> = ({ ctx, orientation = 'horizontal' }) => {
  const [busyMedId, setBusyMedId] = useState<string | null>(null);
  const [medStatus, setMedStatus] = useState<string | null>(null);
  const [medError, setMedError] = useState<string | null>(null);

  const pendingMed = (ctx.medications || []).find((m) => m?.is_active !== false && !m?.taken_today);

  const handleLogPendingMed = async () => {
    if (!pendingMed || busyMedId) return;
    setBusyMedId(String(pendingMed.id));
    setMedError(null);
    setMedStatus(null);
    try {
      await api.toggleMedication(String(pendingMed.id));
      setMedStatus(`${pendingMed.name} logged.`);
      ctx.onRefreshMedications();
      setTimeout(() => setMedStatus(null), 3000);
    } catch {
      setMedError('Could not save medication log. Please try again.');
    } finally {
      setBusyMedId(null);
    }
  };

  return (
    <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">Quick Log</span>
        {ctx.hasCompletedCheckInToday && (
          <span className="px-2 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[10px] font-semibold">
            Today done
          </span>
        )}
      </div>

      <div className={`grid gap-2 ${orientation === 'vertical' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        <button
          type="button"
          onClick={ctx.onOpenCheckIn}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{ctx.hasCompletedCheckInToday ? 'Update Check-in' : 'Daily Check-in'}</span>
        </button>

        <button
          type="button"
          onClick={ctx.onQuickHotFlash}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[#EBC2B7] text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Hot Flash Note</span>
        </button>

        {pendingMed && (
          <button
            type="button"
            disabled={Boolean(busyMedId)}
            onClick={handleLogPendingMed}
            className="sm:col-span-2 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[var(--sage-fill)] text-[var(--sage-text)] border border-[var(--primary)]/30 text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Pill className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {busyMedId ? 'Saving...' : `Log ${pendingMed.name}`}
            </span>
          </button>
        )}
      </div>

      {medStatus && (
        <div role="status" className="text-xs font-semibold text-[var(--sage-text)] flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{medStatus}</span>
        </div>
      )}
      {medError && (
        <div role="alert" className="text-xs font-semibold text-[var(--blush-text)] flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{medError}</span>
        </div>
      )}
    </div>
  );
};

export const MyWinsCard: React.FC<{
  ctx: DashboardRuntimeContext;
  view: DashboardComponentView;
  orientation?: DashboardComponentOrientation;
}> = ({ ctx, view, orientation = 'horizontal' }) => {
  const { wins } = getMyWinsMetrics(ctx);

  if (wins.length === 0) {
    return (
      <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-1.5">
        <div className="text-xs font-semibold text-[var(--text-secondary)]">My Wins</div>
        <div className="font-serif text-base font-semibold text-[var(--text-primary)]">
          Your progress is still taking shape.
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          Keep recording your symptoms to build a clearer picture.
        </p>
      </div>
    );
  }

  if (view === 'summary') {
    return (
      <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-2">
        <div className="text-xs font-semibold text-[var(--text-secondary)]">My Wins</div>
        <ul className="space-y-1.5">
          {wins.map((w) => (
            <li key={w.code} className="text-xs text-[var(--text-primary)]">
              <strong>{w.name}</strong> averaged {w.delta} points lower.
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 sm:p-5 shadow-warm-sm space-y-2.5">
      <div className="text-xs font-semibold text-[var(--text-secondary)]">My Wins</div>
      <div className={`flex gap-2 ${orientation === 'vertical' ? 'flex-col' : 'flex-wrap'}`}>
        {wins.map((w) => (
          <span
            key={w.code}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--sage-fill)] text-[var(--sage-text)] text-xs font-semibold"
          >
            <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {w.name} ↓ {w.delta}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
};
