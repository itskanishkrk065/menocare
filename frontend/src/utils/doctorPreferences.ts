import { useEffect, useState } from 'react';

export type DoctorWindowDays = 7 | 30 | 60 | 90;
export type LabUnitSystem = 'conventional' | 'si';
export type DoctorQueueDefaultTab = 'pending' | 'urgent';

export interface ClinicalTextTemplate {
  id: string;
  label: string;
  body: string;
}

export interface DoctorSoapTemplate {
  id: string;
  label: string;
  subjective: string;
  assessment: string;
  plan: string;
}

export interface DoctorNotificationPrefs {
  urgentReviews: boolean;
  appointments: boolean;
  patientMessages: boolean;
  labReports: boolean;
}

export interface DoctorWorkspacePreferences {
  defaultWindowDays: DoctorWindowDays;
  defaultQueueTab: DoctorQueueDefaultTab;
  labUnitSystem: LabUnitSystem;
  telehealthUrlTemplate: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  enableKeyboardShortcuts: boolean;
  notifications: DoctorNotificationPrefs;
  chatTemplates: ClinicalTextTemplate[];
  soapTemplates: DoctorSoapTemplate[];
}

export const DEFAULT_CHAT_TEMPLATES: ClinicalTextTemplate[] = [
  {
    id: 'tpl-checkin',
    label: 'Check-In Follow-Up',
    body: 'Thank you for logging your recent symptoms. Let us review these patterns at our next visit — please let me know if anything intensifies before then.',
  },
  {
    id: 'tpl-labs',
    label: 'Lab Panel Review Ready',
    body: 'I have reviewed your uploaded laboratory panel. Everything is noted in your chart, and we can walk through each marker together during your consultation.',
  },
  {
    id: 'tpl-hrt',
    label: 'HRT Tolerance Check',
    body: 'Checking in on how you are tolerating your current protocol. Please note any changes in sleep quality, hot flashes, or unexpected spotting in your daily log.',
  },
];

export const DEFAULT_SOAP_TEMPLATES: DoctorSoapTemplate[] = [
  {
    id: 'soap-vms',
    label: 'Vasomotor Follow-Up',
    subjective: 'Patient reports ongoing vasomotor fluctuations and nocturnal awakenings.',
    assessment: 'Perimenopausal vasomotor symptoms; review severity trajectory and sleep impact.',
    plan: 'Continue daily symptom logging for 4 weeks; discuss transdermal estradiol titration or non-hormonal options at follow-up.',
  },
  {
    id: 'soap-labs',
    label: 'Endocrine Lab Review',
    subjective: 'Reviewed patient-verified hormone, thyroid, and iron studies alongside symptom log.',
    assessment: 'Biomarker profile interpreted in context of STRAW+10 stage and bleeding pattern.',
    plan: 'Documented reference deviations; repeat targeted panel in 3 months if symptoms persist.',
  },
  {
    id: 'soap-hrt',
    label: 'HRT Initiation / Titration',
    subjective: 'Discussed symptom burden, cardiovascular/VTE history, and treatment goals.',
    assessment: 'Eligible for menopausal hormone therapy per NAMS/BMS safety screening.',
    plan: 'Initiate/adjust transdermal estradiol with micronized progesterone endometrial protection; review tolerance in 6 weeks.',
  },
];

export const DEFAULT_DOCTOR_PREFERENCES: DoctorWorkspacePreferences = {
  defaultWindowDays: 30,
  defaultQueueTab: 'pending',
  labUnitSystem: 'conventional',
  telehealthUrlTemplate: 'https://meet.jit.si/MenoCare-{patient_slug}',
  quietHoursStart: '',
  quietHoursEnd: '',
  enableKeyboardShortcuts: true,
  notifications: {
    urgentReviews: true,
    appointments: true,
    patientMessages: true,
    labReports: true,
  },
  chatTemplates: DEFAULT_CHAT_TEMPLATES,
  soapTemplates: DEFAULT_SOAP_TEMPLATES,
};

const PREFS_KEY = 'menocare_doctor_workspace_prefs_v1';
const LEGACY_NOTIF_KEY = 'menocare_doctor_notif_prefs';
const PREFS_EVENT = 'menocare:doctor-prefs-changed';

export function getDoctorPreferences(): DoctorWorkspacePreferences {
  if (typeof window === 'undefined') return DEFAULT_DOCTOR_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const legacyNotifRaw = !raw ? localStorage.getItem(LEGACY_NOTIF_KEY) : null;
    const legacyNotif = legacyNotifRaw ? JSON.parse(legacyNotifRaw) : {};

    return {
      ...DEFAULT_DOCTOR_PREFERENCES,
      ...parsed,
      notifications: {
        ...DEFAULT_DOCTOR_PREFERENCES.notifications,
        ...legacyNotif,
        ...(parsed.notifications || {}),
      },
      chatTemplates:
        Array.isArray(parsed.chatTemplates) && parsed.chatTemplates.length > 0
          ? parsed.chatTemplates
          : DEFAULT_CHAT_TEMPLATES,
      soapTemplates:
        Array.isArray(parsed.soapTemplates) && parsed.soapTemplates.length > 0
          ? parsed.soapTemplates
          : DEFAULT_SOAP_TEMPLATES,
    };
  } catch {
    return DEFAULT_DOCTOR_PREFERENCES;
  }
}

export function updateDoctorPreferences(
  patch: Partial<DoctorWorkspacePreferences>
): DoctorWorkspacePreferences {
  const current = getDoctorPreferences();
  const next: DoctorWorkspacePreferences = {
    ...current,
    ...patch,
    notifications: {
      ...current.notifications,
      ...(patch.notifications || {}),
    },
  };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    localStorage.setItem(LEGACY_NOTIF_KEY, JSON.stringify(next.notifications));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
  }
  return next;
}

export function resetDoctorPreferences(): DoctorWorkspacePreferences {
  try {
    localStorage.removeItem(PREFS_KEY);
    localStorage.removeItem(LEGACY_NOTIF_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: DEFAULT_DOCTOR_PREFERENCES }));
  }
  return DEFAULT_DOCTOR_PREFERENCES;
}

export function useDoctorPreferences(): [
  DoctorWorkspacePreferences,
  (patch: Partial<DoctorWorkspacePreferences>) => DoctorWorkspacePreferences
] {
  const [prefs, setPrefs] = useState<DoctorWorkspacePreferences>(() => getDoctorPreferences());

  useEffect(() => {
    const onChange = () => setPrefs(getDoctorPreferences());
    window.addEventListener(PREFS_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(PREFS_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  const update = (patch: Partial<DoctorWorkspacePreferences>) => {
    const next = updateDoctorPreferences(patch);
    setPrefs(next);
    return next;
  };

  return [prefs, update];
}

export function buildTelehealthRoomUrl(
  patientId: string,
  explicitLink?: string | null,
  template?: string
): string {
  if (explicitLink && /^https?:\/\//i.test(explicitLink.trim())) {
    return explicitLink.trim();
  }
  const slug = String(patientId || 'session').slice(0, 8);
  const rawTpl = (template || getDoctorPreferences().telehealthUrlTemplate || '').trim();
  if (!rawTpl) return `https://meet.jit.si/MenoCare-${slug}`;
  if (rawTpl.includes('{patient_slug}')) {
    return rawTpl.replace(/\{patient_slug\}/g, slug);
  }
  if (rawTpl.includes('{id}')) {
    return rawTpl.replace(/\{id\}/g, slug);
  }
  return rawTpl;
}

/**
 * Converts common conventional menopause biomarkers into SI units when `unitSystem === 'si'`.
 */
export function convertBiomarkerReading(
  name: string,
  value: number,
  unit: string,
  low?: number | null,
  high?: number | null,
  unitSystem: LabUnitSystem = 'conventional'
): { value: number; unit: string; low?: number | null; high?: number | null } {
  if (unitSystem !== 'si' || !Number.isFinite(value)) {
    return { value, unit, low, high };
  }
  const key = name.trim().toLowerCase();
  const round = (n: number, dec = 1) => Number(n.toFixed(dec));
  const scale = (factor: number, siUnit: string, dec = 1) => ({
    value: round(value * factor, dec),
    unit: siUnit,
    low: typeof low === 'number' ? round(low * factor, dec) : low,
    high: typeof high === 'number' ? round(high * factor, dec) : high,
  });

  if (key.includes('estradiol') || key === 'e2') return scale(3.671, 'pmol/L', 0);
  if (key.includes('testosterone')) return scale(0.0347, 'nmol/L', 2);
  if (key.includes('hemoglobin') || key === 'hb') return scale(10, 'g/L', 0);
  if (key.includes('free t4') || key === 'ft4') return scale(12.87, 'pmol/L', 1);
  if (key === 'amh' || key.includes('anti-mullerian')) return scale(7.14, 'pmol/L', 2);
  if (key.includes('ferritin')) return { value, unit: 'µg/L', low, high };
  if (key.includes('vitamin d') || key.includes('25-oh')) return scale(2.496, 'nmol/L', 0);
  if (key.includes('fsh') || key === 'lh') return { value, unit: 'IU/L', low, high };
  return { value, unit, low, high };
}
