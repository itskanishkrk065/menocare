/**
 * Names, labels and small formats shared by the doctor's phone screens.
 *
 * Nothing clinical is written here. Every condition, reason or recommendation a doctor sees comes
 * from a payload unchanged; this file only decides how a tier, a status or a date is spelled.
 * It has no React or CSS imports so it can run under `node --test`.
 */

/** Soft tones of the theme, the same set the frame's `Pill` accepts. */
export type Tone = 'sage' | 'sand' | 'blush' | 'lavender' | 'neutral' | 'powder';

/* ---------------------------------------------------------------------------------------------- */
/* People                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

export const FALLBACK_PATIENT_NAME = 'Patient';

export function patientIdOf(patient: any | null | undefined): string {
  if (!patient) return '';
  return String(patient.patient_id ?? patient.id ?? '');
}

export function patientNameOf(patient: any | null | undefined): string {
  const name = String(patient?.full_name ?? patient?.name ?? '').trim();
  return name || FALLBACK_PATIENT_NAME;
}

/** Names by patient id, for payloads (alerts, the queue) that only carry the id. */
export function buildNameMap(patients: any[] | null | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  for (const patient of patients || []) {
    const id = patientIdOf(patient);
    if (id) map[id] = patientNameOf(patient);
  }
  return map;
}

/** "early_transition" and "Early Transition" both read as "Early Transition". */
export function stageLabel(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return 'Unspecified';
  return text.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** The key a stage is filtered by, whichever way the payload spells it. */
export function stageKey(raw: unknown): string {
  const text = String(raw ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return text || 'unclassified';
}

/**
 * A patient's age, or null when it is not known.
 * The panel answers 48 when the birth year is missing; that default is not a fact about the
 * patient, so it is not shown.
 */
export function ageOf(patient: any | null | undefined): number | null {
  const year = Number(patient?.birth_year);
  const age = Number(patient?.age);
  if (!(year > 0) || !Number.isFinite(age)) return null;
  return age;
}

/** Same test as the desktop directory: a high-priority flag or any unreviewed observation. */
export function needsReview(patient: any | null | undefined): boolean {
  if (!patient) return false;
  return Boolean(patient.has_high_priority_alerts) || (Number(patient.unacknowledged_alerts_count) || 0) > 0;
}

export function displayDoctorName(raw: unknown): string {
  const name = String(raw ?? '').trim().replace(/^(Dr\.\s*)+/i, 'Dr. ');
  return name === 'Dr.' ? '' : name;
}

export function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/* ---------------------------------------------------------------------------------------------- */
/* The triage queue                                                                                */
/* ---------------------------------------------------------------------------------------------- */

export type QueueTier = 'urgent_clinical' | 'clinical_attention' | 'administrative_followup' | 'routine';

export interface TierSpec {
  id: QueueTier;
  /** Short name used in group headers and toasts. */
  label: string;
  /** The one colour of the tier: its band, its dot and its selected state. */
  color: string;
}

/** Most severe first. Red belongs to the urgent tier alone. */
export const TIERS: readonly TierSpec[] = [
  { id: 'urgent_clinical', label: 'Urgent', color: 'var(--status-error, #C14335)' },
  { id: 'clinical_attention', label: 'Attention', color: 'var(--butter-strong, #C99635)' },
  { id: 'administrative_followup', label: 'Follow-up', color: 'var(--powder-blue-strong, #4F88A8)' },
  { id: 'routine', label: 'Routine', color: 'var(--accent-tertiary, #6C9B91)' },
];

const TIER_ALIASES: Record<string, QueueTier> = {
  urgent_clinical: 'urgent_clinical',
  urgent: 'urgent_clinical',
  clinical_attention: 'clinical_attention',
  attention: 'clinical_attention',
  administrative_followup: 'administrative_followup',
  administrative: 'administrative_followup',
  admin_followup: 'administrative_followup',
  routine: 'routine',
};

/** The tier an item belongs to, or null for a value this screen does not know. */
export function tierKeyOf(raw: unknown): QueueTier | null {
  return TIER_ALIASES[String(raw ?? '').trim().toLowerCase()] ?? null;
}

export function tierSpecOf(raw: unknown): TierSpec | null {
  const key = tierKeyOf(raw);
  return key ? TIERS.find((tier) => tier.id === key) ?? null : null;
}

export function tierLabel(raw: unknown): string {
  return tierSpecOf(raw)?.label ?? 'Other';
}

const CANONICAL_TIERS = new Set<string>(TIERS.map((tier) => tier.id));

/** A tier the change-tier request accepts, spelled exactly as the API requires. Aliases are never sent. */
export function isQueueTier(raw: unknown): raw is QueueTier {
  return typeof raw === 'string' && CANONICAL_TIERS.has(raw);
}

export interface QueueItem {
  task_id?: string | null;
  patient_id?: string | null;
  patient_name?: string | null;
  patient_age?: number | null;
  straw_stage?: string | null;
  priority_tier?: string | null;
  priority_score?: number | null;
  status?: string | null;
  override_tier?: string | null;
  override_notes?: string | null;
  reasons?: any;
  unified_evaluation?: any;
  created_at?: string | null;
  updated_at?: string | null;
}

export const RESOLVED = 'resolved';

export function isResolved(item: QueueItem | null | undefined): boolean {
  return String(item?.status ?? '').trim().toLowerCase() === RESOLVED;
}

export interface StatusSpec {
  label: string;
  tone: Tone;
}

const STATUS_SPECS: Record<string, StatusSpec> = {
  pending: { label: 'Pending', tone: 'neutral' },
  reviewed: { label: 'Reviewed', tone: 'sage' },
  acknowledged: { label: 'Acknowledged', tone: 'powder' },
  resolved: { label: 'Resolved', tone: 'sage' },
};

export function statusSpec(raw: unknown): StatusSpec {
  const key = String(raw ?? '').trim().toLowerCase();
  if (STATUS_SPECS[key]) return STATUS_SPECS[key];
  return { label: key ? key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Unknown', tone: 'neutral' };
}

/** "100", "62.5"; a missing score is a dash, never a zero. */
export function formatScore(raw: unknown): string {
  const value = Number(raw);
  if (raw === null || raw === undefined || raw === '' || !Number.isFinite(value)) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** The reasons of a task in the engine's own words, first one first. */
export function reasonTexts(item: QueueItem | null | undefined): string[] {
  const reasons = Array.isArray(item?.reasons) ? item.reasons : [];
  return reasons
    .map((reason) => (typeof reason === 'string' ? reason : String(reason?.reason_text ?? '')))
    .map((text) => text.trim())
    .filter(Boolean);
}

export function isOverridden(item: QueueItem | null | undefined): boolean {
  return Boolean(String(item?.override_tier ?? '').trim());
}

/**
 * Whether the task carries an unreviewed EMERGENCY red flag, which the queue never lets a resolved
 * task or a Routine override hide: it brings the task back as Urgent until the flag is reviewed.
 * The queue's own rule also covers red flags raised by trigger type, which the payload does not
 * spell out; those are only caught after the fact (see QueueScreen's `settle`).
 */
export function hasEmergencyRedFlag(item: QueueItem | null | undefined): boolean {
  const reasons = Array.isArray(item?.reasons) ? item.reasons : [];
  return reasons.some(
    (reason) => reason?.category === 'red_flag' && /\((EMERGENCY)\)\s*$/.test(String(reason?.reason_text ?? ''))
  );
}

export interface EngineOpinion {
  /** One calm line, as the engine scored it. */
  text: string;
  /** The engine's own words for what differs, if it gave any. */
  changes: string[];
}

/**
 * The engine's second opinion, only when it is there and it disagrees with the tier in use.
 * The two are never merged: the doctor sees the queue's tier and, under it, the engine's.
 */
export function engineOpinion(item: QueueItem | null | undefined): EngineOpinion | null {
  const engine = item?.unified_evaluation;
  if (!engine || typeof engine !== 'object') return null;
  const engineTier = tierSpecOf(engine.tier);
  if (!engineTier || engineTier.id === tierKeyOf(item?.priority_tier)) return null;
  const changes = Array.isArray(engine.changes) ? engine.changes.filter((change) => typeof change === 'string' && change.trim()) : [];
  return { text: `Engine: ${engineTier.label.toLowerCase()}, ${formatScore(engine.score)}`, changes };
}

export interface QueueGroup {
  /** The tier id, or "other" for a tier this screen does not know (never hidden). */
  key: string;
  tier: TierSpec | null;
  /** Waiting tasks first, each half in the order the engine ranked them. */
  items: QueueItem[];
  waiting: number;
  resolved: number;
}

/** Tasks by tier, most severe tier first, every known tier present even when empty. */
export function groupQueue(items: QueueItem[] | null | undefined): QueueGroup[] {
  const buckets = new Map<string, QueueItem[]>();
  for (const item of items || []) {
    const key = tierKeyOf(item?.priority_tier) ?? 'other';
    const bucket = buckets.get(key) ?? [];
    bucket.push(item);
    buckets.set(key, bucket);
  }
  const groups: QueueGroup[] = TIERS.map((tier) => ({ key: tier.id, tier, items: buckets.get(tier.id) ?? [], waiting: 0, resolved: 0 }));
  if (buckets.has('other')) groups.push({ key: 'other', tier: null, items: buckets.get('other') ?? [], waiting: 0, resolved: 0 });
  for (const group of groups) {
    // Stable sort: waiting tasks rise, the engine's order (score, descending) is kept within each half.
    const rank = (item: QueueItem) => (isResolved(item) ? 1 : 0);
    group.items = group.items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map((entry) => entry.item);
    group.resolved = group.items.filter(isResolved).length;
    group.waiting = group.items.length - group.resolved;
  }
  return groups;
}

export function waitingCount(items: QueueItem[] | null | undefined): number {
  return (items || []).filter((item) => !isResolved(item)).length;
}

/* ---------------------------------------------------------------------------------------------- */
/* Observations (alerts)                                                                           */
/* ---------------------------------------------------------------------------------------------- */

export interface SeveritySpec {
  label: string;
  tone: Tone;
}

const SEVERITY_SPECS: Record<string, SeveritySpec> = {
  emergency: { label: 'Emergency', tone: 'blush' },
  urgent: { label: 'Urgent', tone: 'blush' },
  high: { label: 'High', tone: 'blush' },
  warning: { label: 'Warning', tone: 'sand' },
  moderate: { label: 'Moderate', tone: 'sand' },
};

export function severitySpec(raw: unknown): SeveritySpec {
  const key = String(raw ?? '').trim().toLowerCase();
  if (SEVERITY_SPECS[key]) return SEVERITY_SPECS[key];
  return { label: key ? key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Review', tone: 'neutral' };
}

/** Smaller is more severe. */
export function severityRank(raw: unknown): number {
  const order = ['emergency', 'urgent', 'high', 'warning', 'moderate'];
  const index = order.indexOf(String(raw ?? '').trim().toLowerCase());
  return index === -1 ? order.length : index;
}

/** An observation the doctor has not marked reviewed. */
export function isOpenAlert(alert: any | null | undefined): boolean {
  return Boolean(alert) && alert.id != null && !alert.is_acknowledged_by_doctor;
}

/** The portal counts an unreviewed emergency or urgent observation as critical. */
export function isCriticalAlert(alert: any | null | undefined): boolean {
  const severity = String(alert?.severity_level ?? '').trim().toLowerCase();
  return severity === 'emergency' || severity === 'urgent';
}

/** Most severe first; observations of the same severity, newest first. */
export function sortAlerts(alerts: any[] | null | undefined): any[] {
  return (alerts || [])
    .filter(isOpenAlert)
    .map((alert, index) => ({ alert, index }))
    .sort(
      (a, b) =>
        severityRank(a.alert.severity_level) - severityRank(b.alert.severity_level) ||
        (timeOf(b.alert.created_at) ?? 0) - (timeOf(a.alert.created_at) ?? 0) ||
        a.index - b.index
    )
    .map((entry) => entry.alert);
}

/* ---------------------------------------------------------------------------------------------- */
/* Appointments                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

/** "2026-12-19": the calendar day of a date or datetime, whatever its time zone. */
export function dateKeyOf(raw: unknown): string {
  const text = String(raw ?? '').trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const ms = timeOf(text);
  if (ms === null) return '';
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** The reason without the engine's leading tag, as the desktop schedule shows it. */
export function cleanReason(raw: unknown): string {
  return (String(raw ?? '') || 'Clinical consultation').replace(/^\[[A-Z0-9_]+\]\s*/i, '').trim();
}

function isLive(appt: any): boolean {
  const status = String(appt?.status ?? '').toLowerCase();
  return status !== 'cancelled';
}

/** What the overview counts as "today": dated today and not cancelled. */
export function todaysAppointments(appointments: any[] | null | undefined, todayIso: string): any[] {
  return (appointments || []).filter((appt) => isLive(appt) && dateKeyOf(appt?.requested_date ?? appt?.date_time) === todayIso);
}

/** The first appointment still ahead: dated today or later, and not finished or cancelled. */
export function nextAppointment(appointments: any[] | null | undefined, todayIso: string): any | null {
  return (
    (appointments || [])
      .filter((appt) => {
        const status = String(appt?.status ?? '').toLowerCase();
        const key = dateKeyOf(appt?.requested_date ?? appt?.date_time);
        return Boolean(key) && key >= todayIso && (status === 'pending' || status === 'confirmed');
      })
      .sort((a, b) => dateKeyOf(a.requested_date).localeCompare(dateKeyOf(b.requested_date)))[0] ?? null
  );
}

/* ---------------------------------------------------------------------------------------------- */
/* Dates and numbers                                                                               */
/* ---------------------------------------------------------------------------------------------- */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A payload timestamp in milliseconds, or null when it is missing or unreadable. */
export function timeOf(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const text = String(raw).trim();
  let ms = Date.parse(text);
  if (Number.isNaN(ms)) ms = Date.parse(text.replace(/(\.\d{3})\d+/, '$1'));
  return Number.isNaN(ms) ? null : ms;
}

export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function shortDate(raw: unknown): string {
  const text = String(raw ?? '').trim();
  const key = dateKeyOf(text);
  if (!key) return '';
  const date = new Date(`${key}T00:00:00`);
  if (Number.isNaN(date.getTime())) return text;
  const sameYear = key.slice(0, 4) === String(new Date().getFullYear());
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) }).format(date);
}

/** "just now", "12 min ago", "3 h ago", "2 days ago"; after two months, the date. */
export function timeAgo(raw: unknown, now: number = Date.now()): string {
  const ms = timeOf(raw);
  if (ms === null) return '';
  const elapsed = now - ms;
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.round(elapsed / HOUR)} h ago`;
  const days = Math.round(elapsed / DAY);
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  return shortDate(raw);
}

export function longDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(date);
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}
