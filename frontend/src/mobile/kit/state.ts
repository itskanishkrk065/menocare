/**
 * The one place that decides what the patient's data can support.
 *
 * Today, Insights and the report all ask this, so they can never disagree. It only reads what the
 * engines already return; it calculates nothing clinical.
 *
 * Three states:
 *  - `enough`:     the engine gives a current symptom score.
 *  - `rebuilding`: there are check-ins, but the engine has paused the score because recent
 *                  check-ins are too sparse. The engine says how many more it needs (a five-day
 *                  rule); until then the last known score may be shown, small and grey.
 *  - `no_data`:    no check-ins yet.
 */
import type { PatientOverviewResponse } from '../../types/patientOverview';

export type Level = 'mild' | 'moderate' | 'higher';

export type DataState =
  | { kind: 'enough'; score: number; max: number; level: Level; tier: string; delta: number | null; direction: string }
  | { kind: 'rebuilding'; done: number; needed: number; last: { score: number; tier: string; date: string } | null }
  | { kind: 'no_data' };

/** The engine's thresholds on the 0-24 score. Do not change these here: they mirror `canonical_score.py`. */
export const ENGINE_THRESHOLDS = { moderate: 9, high: 15 } as const;

/** Minimal and Mild share the calm colour; the word keeps them apart. */
export function levelOf(score: number): Level {
  if (score >= ENGINE_THRESHOLDS.high) return 'higher';
  if (score >= ENGINE_THRESHOLDS.moderate) return 'moderate';
  return 'mild';
}

/** The engine's own tier name in a patient's words. */
export function levelWord(tier: string | null | undefined): string {
  switch (tier) {
    case 'High':
      return 'Higher';
    case 'Moderate':
      return 'Moderate';
    case 'Mild':
      return 'Mild';
    case 'Minimal':
      return 'Low';
    default:
      return '';
  }
}

export function resolveDataState(overview: PatientOverviewResponse | null | undefined): DataState {
  if (!overview) return { kind: 'no_data' };
  const score = overview.canonical_symptom_score;
  const max = score?.scale_max || 24;
  if (score && typeof score.score === 'number') {
    return {
      kind: 'enough',
      score: score.score,
      max,
      level: levelOf(score.score),
      tier: score.tier ?? '',
      delta: typeof score.delta_vs_prior_30d === 'number' ? score.delta_vs_prior_30d : null,
      direction: score.direction ?? '',
    };
  }
  const continuity = overview.continuity;
  const done = Number(continuity?.reanchor_completed_days ?? 0);
  const needed = Number(continuity?.reanchor_required_days ?? 0);
  const hasCheckIns = (score?.complete_days_30d ?? 0) > 0 || (continuity?.lifetime_complete_days ?? 0) > 0;
  if (!hasCheckIns) return { kind: 'no_data' };
  const last = score?.last_known_score;
  return {
    kind: 'rebuilding',
    done,
    needed: needed > done ? needed - done : needed,
    last: last && typeof last.score === 'number' ? { score: last.score, tier: String(last.tier ?? ''), date: String(last.as_of_date ?? '') } : null,
  };
}

/** "down 3.1" style change from the engine's comparison; null when the engine makes no comparison. */
export function changeOf(state: Extract<DataState, { kind: 'enough' }>): { direction: 'down' | 'up' | 'same'; text: string } | null {
  if (state.delta === null || !Number.isFinite(state.delta)) return null;
  const size = Math.round(Math.abs(state.delta) * 10) / 10;
  if (size < 0.05) return { direction: 'same', text: 'same' };
  return { direction: state.delta > 0 ? 'up' : 'down', text: `${state.delta > 0 ? 'up' : 'down'} ${size}` };
}

/** Whether the score is high or climbing, which is when a patient may want her doctor. */
export function isHigher(state: Extract<DataState, { kind: 'enough' }>): boolean {
  return state.level === 'higher' || state.direction === 'worsening';
}
