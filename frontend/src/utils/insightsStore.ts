/**
 * Per-user persistence for Overview collapsible sections and Insights tab items.
 * TODO: Persist to backend user_preferences endpoint when available; currently uses localStorage.
 */

export type InsightStatus = 'active' | 'done' | 'snoozed' | 'dismissed';

export interface StoredInsightState {
  id: string;
  status: InsightStatus;
  firstNoticedAt: string;
  updatedAt: string;
  signature: string;
}

export interface CollapsePrefs {
  patternCollapsed: boolean;
  nextStepsCollapsed: boolean;
  lastPatternSignature: string | null;
  lastDirection: string | null;
}

const INSIGHTS_KEY_PREFIX = 'menocare_insights_v1_';
const COLLAPSE_KEY_PREFIX = 'menocare_collapse_v1_';

export function loadInsightStates(userId: string): Record<string, StoredInsightState> {
  try {
    const raw = localStorage.getItem(`${INSIGHTS_KEY_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveInsightStates(
  userId: string,
  map: Record<string, StoredInsightState>
): void {
  try {
    localStorage.setItem(`${INSIGHTS_KEY_PREFIX}${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function reconcileInsightState(
  map: Record<string, StoredInsightState>,
  id: string,
  signature: string
): StoredInsightState {
  const existing = map[id];
  const now = new Date().toISOString();
  if (!existing) {
    return { id, status: 'active', firstNoticedAt: now, updatedAt: now, signature };
  }
  // Re-activate dismissed/done/snoozed item if underlying data changes materially
  if (existing.status !== 'active' && existing.signature !== signature) {
    return { ...existing, status: 'active', updatedAt: now, signature };
  }
  return existing;
}

export function loadCollapsePrefs(userId: string): CollapsePrefs {
  try {
    const raw = localStorage.getItem(`${COLLAPSE_KEY_PREFIX}${userId}`);
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback
  }
  return {
    patternCollapsed: false,
    nextStepsCollapsed: false,
    lastPatternSignature: null,
    lastDirection: null,
  };
}

export function saveCollapsePrefs(userId: string, prefs: CollapsePrefs): void {
  try {
    localStorage.setItem(`${COLLAPSE_KEY_PREFIX}${userId}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
