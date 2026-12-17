export interface DailyFactorLog {
  triggers: string[];
  habits: string[];
}

export type DailyFactorLogsByDate = Record<string, DailyFactorLog>;

export interface FactorPatternObservation {
  factorId: string;
  factorLabel: string;
  symptomLabel: string;
  avgWithFactor: number;
  avgWithoutFactor: number;
  daysWithFactor: number;
}

const FACTOR_META: Record<string, { label: string; symptomCodes: string[]; symptomLabel: string }> = {
  caffeine_late: {
    label: 'Late Caffeine',
    symptomCodes: ['SL_SQ', 'CORE_SL_DIS', 'VM_HF', 'CORE_VM_HF'],
    symptomLabel: 'Sleep & Hot Flashes',
  },
  alcohol_evening: {
    label: 'Evening Alcohol',
    symptomCodes: ['VM_NS', 'CORE_VM_NS', 'SL_SQ', 'CORE_SL_DIS'],
    symptomLabel: 'Night Sweats & Sleep',
  },
  spicy_food: {
    label: 'Spicy Meal',
    symptomCodes: ['VM_HF', 'CORE_VM_HF'],
    symptomLabel: 'Hot Flashes',
  },
  stress_high: {
    label: 'High Stress',
    symptomCodes: ['PS_AX', 'CORE_PS_ANX', 'PS_MD', 'CORE_PS_MOOD', 'SL_SQ', 'CORE_SL_DIS'],
    symptomLabel: 'Mood & Sleep',
  },
  room_warm: {
    label: 'Warm Room',
    symptomCodes: ['VM_NS', 'CORE_VM_NS', 'SL_SQ', 'CORE_SL_DIS'],
    symptomLabel: 'Night Sweats & Sleep',
  },
  intense_exercise_late: {
    label: 'Late Workout',
    symptomCodes: ['SL_SQ', 'CORE_SL_DIS'],
    symptomLabel: 'Sleep Disruption',
  },
};

function getDayKey(entry: any): string | null {
  const raw = entry?.date || entry?.assessment_date || entry?.recorded_at || entry?.created_at;
  if (!raw || typeof raw !== 'string') return null;
  return raw.slice(0, 10);
}

function getSymptomAvg(entry: any, codes: string[]): number | null {
  if (!entry?.responses) return null;
  const vals: number[] = [];
  if (!Array.isArray(entry.responses) && typeof entry.responses === 'object') {
    for (const c of codes) {
      const v = entry.responses[c]?.intensity;
      if (typeof v === 'number') vals.push(v);
    }
  } else if (Array.isArray(entry.responses)) {
    for (const r of entry.responses) {
      if (codes.includes(r?.question_code) && typeof r?.intensity === 'number') {
        vals.push(r.intensity);
      }
    }
  }
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function computeFactorPatterns(
  history: any[],
  logsByDate: DailyFactorLogsByDate
): FactorPatternObservation[] {
  if (!Array.isArray(history) || history.length < 3) return [];
  const observations: FactorPatternObservation[] = [];

  for (const [factorId, meta] of Object.entries(FACTOR_META)) {
    const withVals: number[] = [];
    const withoutVals: number[] = [];

    for (const entry of history) {
      const day = getDayKey(entry);
      if (!day) continue;
      const log = logsByDate[day];
      if (!log) continue;
      const avg = getSymptomAvg(entry, meta.symptomCodes);
      if (avg === null) continue;

      if (log.triggers.includes(factorId)) {
        withVals.push(avg);
      } else {
        withoutVals.push(avg);
      }
    }

    if (withVals.length >= 2 && withoutVals.length >= 1) {
      const avgWith = withVals.reduce((a, b) => a + b, 0) / withVals.length;
      const avgWithout = withoutVals.reduce((a, b) => a + b, 0) / withoutVals.length;
      if (avgWith - avgWithout >= 0.3) {
        observations.push({
          factorId,
          factorLabel: meta.label,
          symptomLabel: meta.symptomLabel,
          avgWithFactor: Number(avgWith.toFixed(1)),
          avgWithoutFactor: Number(avgWithout.toFixed(1)),
          daysWithFactor: withVals.length,
        });
      }
    }
  }

  return observations.sort(
    (a, b) => b.avgWithFactor - b.avgWithoutFactor - (a.avgWithFactor - a.avgWithoutFactor)
  );
}

export function countRecentHabitDays(
  logsByDate: DailyFactorLogsByDate,
  todayIso: string,
  days = 7
): number {
  const base = new Date(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return 0;
  let count = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    if (logsByDate[key]?.habits && logsByDate[key].habits.length > 0) {
      count++;
    }
  }
  return count;
}
