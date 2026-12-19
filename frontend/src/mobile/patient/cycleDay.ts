/**
 * How a check-in record reads on the cycle calendar: which days bled, what was logged.
 * Pure functions only, so the calendar, the day sheet and the legend all describe a day the
 * same way the desktop calendar does.
 */

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Symptom codes as the patient reads them (the names the desktop calendar uses). */
const SYMPTOM_NAMES: Record<string, string> = {
  VM_HF: 'Hot Flashes',
  CORE_VM_HF: 'Hot Flashes',
  VM_NS: 'Night Sweats',
  CORE_VM_NS: 'Night Sweats',
  SL_SQ: 'Sleep Disruption',
  CORE_SL_DIS: 'Sleep Disruption',
  SL_IN: 'Sleep Disruption',
  PS_MD: 'Mood Changes',
  CORE_PS_MOOD: 'Mood Changes',
  MD_MS: 'Mood Changes',
  PS_AX: 'Anxiety & Tension',
  CORE_PS_ANX: 'Anxiety & Tension',
  MD_AN: 'Anxiety & Tension',
  PH_FT: 'Fatigue & Low Energy',
  CORE_PH_FAT: 'Fatigue & Low Energy',
  SO_FT: 'Fatigue & Low Energy',
  ROT_COG_FOG: 'Brain Fog',
  CG_BF: 'Brain Fog',
  ROT_COG_MEM: 'Memory Lapses',
  ROT_PS_IRR: 'Irritability',
  ROT_PS_CONF: 'Emotional Overwhelm',
  ROT_SL_EMA: 'Early Awakening',
  SL_NW: 'Early Awakening',
  ROT_VAS_DIZ: 'Dizziness & Lightheadedness',
  ROT_MSK_JNT: 'Joint Discomfort',
  SO_JA: 'Joint Discomfort',
  ROT_MSK_BCK: 'Back & Pelvic Ache',
  ROT_URO_DRY: 'Vaginal Dryness',
  UG_VD: 'Vaginal Dryness',
  ROT_URO_URG: 'Urinary Urgency',
  ROT_URO_PAIN: 'Pelvic or Urogenital Discomfort',
  ROT_CAR_PAL: 'Heart Palpitations',
  ROT_SKN_DRY: 'Skin Changes',
  ROT_GAS_BLT: 'Abdominal Bloating',
  ROT_SEX_LIB: 'Libido & Intimacy Changes',
  ROT_NEU_HA: 'Headaches & Migraines',
  ROT_THY_CHL: 'Cold Sensitivity',
  ROT_MET_APP: 'Appetite & Cravings',
};

/** Bleeding statuses in the check-in payload, in the patient's words. */
const BLEEDING_LABELS: Record<string, string> = {
  spotting: 'Spotting',
  light: 'Light',
  normal: 'Normal',
  heavy: 'Heavy',
};

/** How strongly each status shows on the calendar: the number of marks under the day. */
const BLEEDING_MARKS: Record<string, number> = { spotting: 1, light: 2, normal: 3, heavy: 4 };

export function dateKey(record: any): string {
  const raw = String(record?.date || record?.assessment_date || '').slice(0, 10);
  return DAY_PATTERN.test(raw) ? raw : '';
}

export function historyByDate(history: any[] | null | undefined): Map<string, any> {
  const map = new Map<string, any>();
  for (const record of history || []) {
    const key = dateKey(record);
    if (key) map.set(key, record);
  }
  return map;
}

/** "Light" for a bleeding status, or null for none / not recorded. */
export function bleedingLabel(status: any): string | null {
  if (typeof status !== 'string') return null;
  const key = status.toLowerCase();
  return key === 'none' ? null : BLEEDING_LABELS[key] ?? key;
}

export function bleedingMarks(status: any): number {
  return typeof status === 'string' ? BLEEDING_MARKS[status.toLowerCase()] ?? 1 : 0;
}

/** The bleeding status of a record, or null when there is none. */
export function bleedingStatus(record: any): string | null {
  const status = record?.bleeding?.status;
  return typeof status === 'string' && status.toLowerCase() !== 'none' && status ? status : null;
}

/** Codes that carry an answer but are not a symptom rating. */
function isMetadataCode(code: string): boolean {
  const upper = code.trim().toUpperCase();
  if (!upper || upper.startsWith('_')) return true;
  if (upper === 'CORE_BL_STAT') return true;
  return upper.startsWith('ADAPT_') || upper.startsWith('MRS_');
}

function symptomLabel(code: string, value: any): string {
  if (SYMPTOM_NAMES[code]) return SYMPTOM_NAMES[code];
  const upper = code.trim().toUpperCase();
  if (SYMPTOM_NAMES[upper]) return SYMPTOM_NAMES[upper];
  const explicit =
    typeof value?.label === 'string' && value.label.trim()
      ? value.label.trim()
      : typeof value?.name === 'string' && value.name.trim()
      ? value.name.trim()
      : '';
  if (explicit) return explicit;
  return code
    .replace(/^(CORE_|ROT_|ADAPT_)/i, '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function numeric(value: any): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
}

/** "2 / 4", "3 / 4 · 2 episodes", the text the patient typed, or "Logged". */
/**
 * "2 / 4", or "2 / 4 · 1 episode" for the two symptoms whose episodes are counted, as the
 * desktop calendar shows them.
 */
export function symptomValue(value: any, code = ''): string {
  if (typeof value === 'number') return `${value} / 4`;
  if (!value || typeof value !== 'object') return 'Logged';
  const intensity = numeric(value.intensity);
  if (intensity !== null) {
    const upper = code.toUpperCase();
    const counted = upper === 'VM_HF' || upper === 'CORE_VM_HF' || upper === 'VM_NS' || upper === 'CORE_VM_NS';
    const episodes = counted ? numeric(value.frequency ?? value.frequency_count) : null;
    return episodes !== null && episodes > 0
      ? `${intensity} / 4 · ${episodes} episode${episodes === 1 ? '' : 's'}`
      : `${intensity} / 4`;
  }
  if (typeof value.text_response === 'string' && value.text_response.trim()) return value.text_response.trim();
  if (typeof value.frequency_label === 'string' && value.frequency_label) return value.frequency_label;
  return 'Logged';
}

export interface DaySymptom {
  code: string;
  label: string;
  value: string;
}

export interface DaySummary {
  hasRecord: boolean;
  /** "Light" for a bleeding day, null otherwise. */
  bleeding: string | null;
  pelvicPain: number | null;
  symptoms: DaySymptom[];
}

/** What one day's check-in says, grouped the way the day sheet lists it. */
export function summarizeDay(record: any): DaySummary {
  if (!record) return { hasRecord: false, bleeding: null, pelvicPain: null, symptoms: [] };

  const pelvic = numeric(record?.bleeding?.pelvic_pain_intensity ?? record?.pelvic_pain_intensity);
  // Two codes can share one name (a legacy and a current one); keep the stronger rating.
  const byLabel = new Map<string, { entry: DaySymptom; intensity: number | null }>();
  const responses: Record<string, any> = record.responses || {};
  for (const [code, value] of Object.entries(responses)) {
    if (isMetadataCode(code)) continue;
    const entry: DaySymptom = { code, label: symptomLabel(code, value), value: symptomValue(value, code) };
    const intensity = typeof value === 'number' ? value : numeric(value?.intensity);
    const existing = byLabel.get(entry.label);
    if (!existing || (intensity !== null && (existing.intensity === null || intensity > existing.intensity))) {
      byLabel.set(entry.label, { entry, intensity });
    }
  }

  return {
    hasRecord: true,
    bleeding: bleedingLabel(record?.bleeding?.status),
    pelvicPain: pelvic,
    symptoms: Array.from(byLabel.values()).map((item) => item.entry),
  };
}

/** "Monday, December 14" for a YYYY-MM-DD date. */
export function dayHeading(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(date);
}
