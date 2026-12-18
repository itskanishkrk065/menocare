import React, { useEffect, useState } from 'react';
import { api } from '../../../api/client';
import type { Forecast } from '../../../types/clinicalState';
import { OVERVIEW_COLORS } from '../../../theme/overviewTokens';
import { useEngineFeature } from '../../../features';

/**
 * The week ahead in plain words, with one small bar per symptom.
 * Shows nothing to a patient beyond likelihood words: no percentages, no scores.
 * Renders nothing when there is too little history to say anything useful.
 */

const HORIZON_DAYS = 7;

function severityWord(mean: number): string {
  if (mean < 1) return 'likely mild';
  if (mean < 2) return 'mild to moderate';
  if (mean < 3) return 'moderate';
  return 'heavy';
}

function barStyle(mean: number): React.CSSProperties {
  if (mean >= 3) return { backgroundColor: OVERVIEW_COLORS.blushStrong };
  if (mean >= 2) return { backgroundColor: OVERVIEW_COLORS.butterStrong };
  return { backgroundColor: OVERVIEW_COLORS.sageStrong };
}

export function SymptomOutlookCard({ patientId, clientDate }: { patientId?: string; clientDate?: string }) {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const enabled = useEngineFeature('patient_outlook');

  useEffect(() => {
    if (!enabled) {
      setForecast(null);
      return;
    }
    let alive = true;
    api
      .getSymptomForecast(HORIZON_DAYS, patientId, clientDate)
      .then((result) => alive && setForecast(result as Forecast))
      .catch(() => alive && setForecast(null));
    return () => {
      alive = false;
    };
  }, [enabled, patientId, clientDate]);

  const symptoms = Object.values(forecast?.symptoms ?? {}).filter((s) => s.confidence !== 'low');
  if (!forecast || symptoms.length === 0) return null;

  return (
    <section aria-label="Week ahead" className="mc-studio-card p-4 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          {forecast.headline}
        </h2>
        <p className="text-[13px] text-[var(--text-secondary)]">{forecast.message}</p>
      </div>

      <ul className="space-y-2.5">
        {symptoms.map((symptom) => (
          <li key={symptom.name} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-[12.5px] text-[var(--text-secondary)] capitalize">{symptom.name}</span>
            <span
              className="flex-1 h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden"
              role="img"
              aria-label={`${symptom.name} expected ${severityWord(symptom.mean_week)} this week`}
            >
              <span
                className="block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${Math.max(6, Math.min(100, (symptom.mean_week / 4) * 100))}%`, ...barStyle(symptom.mean_week) }}
              />
            </span>
            <span className="w-32 shrink-0 text-right text-[12px] text-[var(--text-muted)]">{severityWord(symptom.mean_week)}</span>
          </li>
        ))}
      </ul>

      <p className="text-[11.5px] text-[var(--text-muted)]">
        Based on {symptoms.reduce((total, s) => Math.max(total, s.logged_days_30d), 0)} check-ins in the last 30 days. An outlook, not a
        promise: log how it actually goes so the next one improves.
      </p>
    </section>
  );
}

export default SymptomOutlookCard;
