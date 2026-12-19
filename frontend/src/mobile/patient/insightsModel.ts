/**
 * How the Insights tab reads the engines' payloads. Pure functions, kept apart from the
 * layout, so a trend, a pattern or a next step is read exactly as the desktop reads it.
 */

import type { NextActionItem, PatientOverviewResponse, TrendBucketItem } from '../../types/patientOverview';
import type { InsightStatus } from '../../utils/insightsStore';
import { getPatientFriendlyAlertCopy, type PatientFriendlyAlertCopy } from '../../components/patient/AnomalyBanner';
import { filterAndFormatNextActions } from '../../components/patient/PatientNextActionsCard';
import type { DayPoint } from '../kit/Progress';

export type InsightStateMap = Record<string, { status?: InsightStatus; firstNoticedAt?: string } | undefined>;

/* ---------------------------------------------------------------------------------------------- */
/* Patterns (the open alerts)                                                                      */
/* ---------------------------------------------------------------------------------------------- */

export interface PatternEntry {
  id: string;
  signature: string;
  status: InsightStatus;
  firstNoticed: string;
  alert: any;
  copy: PatientFriendlyAlertCopy;
  /** The engine's own name for the pattern. */
  name: string;
  urgent: boolean;
}

function patternStatus(alert: any, states: InsightStateMap, id: string): InsightStatus {
  return states[id]?.status ?? (alert?.is_acknowledged_by_patient ? 'done' : 'active');
}

export function buildPatterns(alerts: any[], states: InsightStateMap): PatternEntry[] {
  return (alerts || [])
    .filter((alert) => alert)
    .map((alert) => {
      const id = `pattern:${alert.condition_code || alert.id}`;
      const stored = states[id];
      const severity = String(alert.severity_level || '').toLowerCase();
      const copy = getPatientFriendlyAlertCopy(alert);
      return {
        id,
        signature: `${alert.id}:${alert.condition_code || ''}`,
        status: patternStatus(alert, states, id),
        firstNoticed: stored?.firstNoticedAt ? String(stored.firstNoticedAt).slice(0, 10) : String(alert.created_at || '').slice(0, 10) || 'Recent',
        alert,
        copy,
        name: alert.condition_name ? String(alert.condition_name) : copy.shortTitle,
        urgent: Boolean(copy.isUrgent || alert.trigger_type === 'red_flag' || severity === 'emergency'),
      };
    });
}

export const STATUS_LABEL: Record<InsightStatus, string> = {
  active: 'Active',
  done: 'Done',
  snoozed: 'Snoozed',
  dismissed: 'Dismissed',
};

/* ---------------------------------------------------------------------------------------------- */
/* Next steps                                                                                      */
/* ---------------------------------------------------------------------------------------------- */

export interface StepEntry {
  id: string;
  signature: string;
  status: InsightStatus;
  act: NextActionItem;
}

export function buildSteps(actions: NextActionItem[] | null | undefined, appointments: any[], states: InsightStateMap): StepEntry[] {
  return filterAndFormatNextActions(actions || [], false, appointments || []).map((act) => {
    const id = `step:${act.id}`;
    return { id, signature: `${act.id}:${act.description}`, status: states[id]?.status ?? 'active', act };
  });
}

/** The engine writes "1 active clinical notice(s)"; the desktop insights page tidies it the same way. */
export function tidyStepText(text: string): string {
  return String(text)
    .replace(/\b1 active clinical notice\(s\)/gi, '1 active clinical notice')
    .replace(/\b(\d+) active clinical notice\(s\)/gi, '$1 active clinical notices')
    .replace(/\b1 uploaded lab report\(s\)/gi, '1 uploaded lab report')
    .replace(/\b(\d+) uploaded lab report\(s\)/gi, '$1 uploaded lab reports');
}

/* ---------------------------------------------------------------------------------------------- */
/* Trends                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

export type TrendDirection = 'improving' | 'worsening' | 'stable' | 'newly_reported';

/** The engine's minimum before a symptom is ranked: three days assessed in the period. */
export const MIN_ASSESSED_DAYS = 3;

const DIRECTION_LABEL: Record<TrendDirection, string> = {
  improving: 'Improving',
  worsening: 'Higher',
  stable: 'Steady',
  newly_reported: 'New',
};

/** Reading order: what needs a look first, then what is easing, then what is new and what is steady. */
const DIRECTION_ORDER: TrendDirection[] = ['worsening', 'improving', 'newly_reported', 'stable'];

export interface TrendItem {
  item: TrendBucketItem;
  direction: TrendDirection;
  /** Average rating across the assessed days of the period, 0 to 4; null when the engine gives none. */
  value: number | null;
  group: string;
  /** The day's rating for every day of the period; null on days without a check-in. */
  points: DayPoint[];
}

export function trendPoints(overview: PatientOverviewResponse | null | undefined, code: string): DayPoint[] {
  return (overview?.time_series?.[code] ?? []).map((point) => ({
    date: point.date,
    value: typeof point.intensity === 'number' && Number.isFinite(point.intensity) ? point.intensity : null,
  }));
}

/** Every symptom the engine could compare, in reading order, each with at least three assessed days. */
export function collectTrends(overview: PatientOverviewResponse | null | undefined): TrendItem[] {
  const buckets = overview?.trend_buckets;
  if (!buckets) return [];
  const ranking = new Map((overview?.symptom_ranking ?? []).map((symptom) => [symptom.code, symptom]));
  const items: TrendItem[] = [];
  for (const direction of DIRECTION_ORDER) {
    for (const item of buckets[direction] ?? []) {
      // The engine already keeps symptoms with fewer assessed days out of these groups; the rule
      // is applied again here so a tile can never show a symptom ranked on one or two days.
      if ((item.current_obs_count ?? 0) < MIN_ASSESSED_DAYS) continue;
      const symptom = ranking.get(item.code);
      items.push({
        item,
        direction,
        value: typeof symptom?.avg_intensity_across_assessed === 'number' ? symptom.avg_intensity_across_assessed : null,
        group: symptom?.group ?? 'Physical & Other',
        points: trendPoints(overview, item.code),
      });
    }
  }
  return items;
}

/** The change the engine measured, in words: "down 0.3", "up 1.5" or "same". */
export function changeText(item: TrendBucketItem): { text: string; arrow: 'down' | 'up' | 'same' } {
  const delta = item.delta_avg_intensity;
  if (typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) < 0.05) return { text: 'same', arrow: 'same' };
  const size = Math.round(Math.abs(delta) * 10) / 10;
  return delta < 0 ? { text: `down ${size}`, arrow: 'down' } : { text: `up ${size}`, arrow: 'up' };
}

export function directionLabel(direction: TrendDirection): string {
  return DIRECTION_LABEL[direction];
}

/** The number of symptoms the engine left out for want of assessed days. */
export function unrankedCount(overview: PatientOverviewResponse | null | undefined): number {
  return overview?.trend_buckets?.insufficient_data?.length ?? 0;
}
