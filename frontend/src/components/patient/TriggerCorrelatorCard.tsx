import React, { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Coffee,
  Wine,
  Zap,
  Activity,
  Moon,
  Droplets,
  Wind,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  computeFactorPatterns,
  countRecentHabitDays,
  type DailyFactorLogsByDate,
} from './factorCorrelation';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';

interface TriggerCorrelatorCardProps {
  userId?: string;
  history?: any[];
}

const TRIGGERS = [
  { id: 'caffeine_late', label: 'Late Caffeine', icon: Coffee },
  { id: 'alcohol_evening', label: 'Evening Alcohol', icon: Wine },
  { id: 'spicy_food', label: 'Spicy Meal', icon: Flame },
  { id: 'stress_high', label: 'High Stress', icon: Zap },
  { id: 'room_warm', label: 'Warm Room', icon: Moon },
  { id: 'intense_exercise_late', label: 'Late Workout', icon: Activity },
];

const HABITS = [
  { id: 'hydration', label: 'Hydration 6+ cups', icon: Droplets },
  { id: 'movement', label: '20m Walk / Move', icon: Activity },
  { id: 'wind_down', label: 'Cool & Wind Down', icon: Wind },
  { id: 'steady_bedtime', label: 'Steady Bedtime', icon: Moon },
];

function readStoredLogs(storageKey: string): DailyFactorLogsByDate {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export const TriggerCorrelatorCard: React.FC<TriggerCorrelatorCardProps> = ({
  userId,
  history = [],
}) => {
  const storageKey = `menocare_daily_factors_${userId || 'default'}`;
  const todayIso = getLocalTodayISO();

  const [logsByDate, setLogsByDate] = useState<DailyFactorLogsByDate>(() =>
    readStoredLogs(storageKey)
  );

  // Factor logs are stored per user. Re-read them whenever `userId` changes so a
  // different account never keeps showing the previous user's triggers/habits.
  useEffect(() => {
    setLogsByDate(readStoredLogs(storageKey));
  }, [userId, storageKey]);

  const todayLog = logsByDate[todayIso] || { triggers: [], habits: [] };

  const persist = (next: DailyFactorLogsByDate) => {
    setLogsByDate(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const toggleItem = (kind: 'triggers' | 'habits', id: string) => {
    const current = todayLog[kind] || [];
    const updatedList = current.includes(id)
      ? current.filter((x) => x !== id)
      : [...current, id];
    persist({
      ...logsByDate,
      [todayIso]: {
        triggers: kind === 'triggers' ? updatedList : todayLog.triggers,
        habits: kind === 'habits' ? updatedList : todayLog.habits,
      },
    });
  };

  const habitDays7d = useMemo(
    () => countRecentHabitDays(logsByDate, todayIso, 7),
    [logsByDate, todayIso]
  );

  const patterns = useMemo(
    () => computeFactorPatterns(history, logsByDate),
    [history, logsByDate]
  );

  return (
    <div className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] shadow-warm-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-serif font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <span>Today&apos;s Factors &amp; Habits</span>
        </h3>
        <span className="px-2.5 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[11px] font-semibold">
          {habitDays7d}/7 days with habits
        </span>
      </div>

      {/* Supportive Habits */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Supportive Habits Today
        </div>
        <div className="grid grid-cols-2 gap-2">
          {HABITS.map((h) => {
            const Icon = h.icon;
            const active = todayLog.habits.includes(h.id);
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => toggleItem('habits', h.id)}
                aria-pressed={active}
                className={`mc-press min-h-[44px] min-w-0 px-3 py-2 rounded-xl border text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--sage-fill)] border-[var(--primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:border-[var(--primary)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                  <span className="min-w-0 whitespace-normal leading-tight">{h.label}</span>
                </span>
                {active && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Potential Triggers */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Triggers Today
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {TRIGGERS.map((t) => {
            const Icon = t.icon;
            const active = todayLog.triggers.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleItem('triggers', t.id)}
                aria-pressed={active}
                className={`mc-press min-h-[44px] min-w-0 px-3 py-2 rounded-xl border text-left text-xs font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--blush-fill)] border-[var(--blush-strong)] text-[var(--text-primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:border-[var(--primary)]'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 whitespace-normal leading-tight">{t.label}</span>
                </span>
                {active && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--blush-strong)] shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real Data-Backed Factor–Symptom Patterns */}
      <div className="p-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">Observed Patterns</span>
          <span className="text-[10px] text-[var(--text-secondary)]">Association only · Not a diagnosis</span>
        </div>
        {patterns.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Log factors across 3+ check-in days to see how they align with your symptoms.
          </p>
        ) : (
          <ul className="space-y-1">
            {patterns.slice(0, 3).map((p) => (
              <li key={p.factorId} className="text-xs text-[var(--text-primary)]">
                <strong>{p.factorLabel}:</strong> {p.symptomLabel} averaged{' '}
                <span className="font-semibold">{p.avgWithFactor}/4</span> vs{' '}
                <span>{p.avgWithoutFactor}/4</span> on other days ({p.daysWithFactor}d).
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
