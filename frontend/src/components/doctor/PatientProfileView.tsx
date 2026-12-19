import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Video,
  FileText,
  Download,
  ClipboardCheck,
  Activity,
  PenTool,
  CheckCircle2,
  Droplet,
  FlaskConical,
  Pill,
  Plus,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Calendar,
  X,
  User,
  MoreVertical,
  MoreHorizontal,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Line,
} from 'recharts';
import { api } from '../../api/client';
import { useIsMobile } from '../../mobile/useIsMobile';
import type { PatientOverviewResponse, ReportingPeriodDays } from '../../types/patientOverview';
import {
  convertBiomarkerReading,
  useDoctorPreferences,
  type DoctorSoapTemplate,
  type LabUnitSystem,
} from '../../utils/doctorPreferences';
import { SymptomTrendsChart } from '../shared/charts/lazy';
import { HrtProtocolAdvisor } from './HrtProtocolAdvisor';
import { TelehealthConsultationRoom } from './TelehealthConsultationRoom';
import { ClinicalStatePanel } from '../shared/clinical/ClinicalStatePanel';
import { DoctorChatHub } from './DoctorChatHub';
import {
  AnimatedAccordion,
  AnimatedCheckmark,
  AnimatedNumber,
  BotanicalGoalCelebration,
  HatchedProgressBar,
  RadialArcGauge,
  MiniSparkline,
  MonogramAvatar,
  EligibilityProgressBanner,
  PageTransitionContainer,
  SegmentedControl,
  StatusPill,
  SlideDrawer,
  EmptyState,
  TOGGLE_SPRING,
  useToast,
  MENO_TOOLTIP_CONTENT_STYLE,
  MENO_TOOLTIP_LABEL_STYLE,
  MENO_TOOLTIP_ITEM_STYLE,
  MENO_GRID_PROPS,
  MENO_AXIS_TICK,
  type DiagnosticEligibility,
} from '../shared';

interface PatientProfileViewProps {
  patientId: string;
  patientsList?: any[];
  /** Monotonic counter bumped by the parent shell whenever cross-tab data mutates. */
  refreshKey?: number;
  /** Notifies the parent shell that chart data changed (notes saved, flags reviewed…). */
  onMutated?: () => void;
  /** Notifies the parent shell right after a clinical flag is marked reviewed. */
  onAlertReviewed?: () => void;
  onSelectPatient?: (patientId: string) => void;
  onBack: () => void;
  onScheduleMeeting: (patientId: string) => void;
}

type ProfileTab = 'overview' | 'timeline' | 'screening' | 'care_plan' | 'messages';
type TimelineDisplayMode = 'all' | 'trends' | 'log';
type ScreeningSubTab = 'screening' | 'labs';
type CarePlanSubTab = 'soap' | 'hrt';

const TIMELINE_DEFAULT_LIMIT = 12;
const DIAGNOSTIC_BASELINE_DAYS = 30;

const PROFILE_TABS: Array<{ id: ProfileTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'timeline', label: 'Timeline & Trends' },
  { id: 'screening', label: 'Screening & Labs' },
  { id: 'care_plan', label: 'Care Plan & Notes' },
  { id: 'messages', label: 'Messages' },
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Canonical symptom labels. Timeline payloads can carry legacy codes (VM_HF), adaptive
 * core codes (CORE_VM_HF) or any of the 18 rotating codes (ROT_COG_FOG) — raw codes must
 * never reach the clinician's screen.
 */
const SYMPTOM_CODE_LABELS: Record<string, string> = {
  // Canonical core codes
  VM_HF: 'Hot Flashes',
  VM_NS: 'Night Sweats',
  SL_SQ: 'Sleep Disruption',
  PS_MD: 'Mood Swings',
  PS_AX: 'Anxiety',
  PH_FT: 'Fatigue',
  // Adaptive core aliases
  CORE_VM_HF: 'Hot Flashes',
  CORE_VM_NS: 'Night Sweats',
  CORE_SL_DIS: 'Sleep Disruption',
  CORE_PS_MOOD: 'Mood Swings',
  CORE_PS_ANX: 'Anxiety',
  CORE_PH_FAT: 'Fatigue',
  CORE_BL_STAT: 'Bleeding Status',
  // 18 rotating adaptive symptoms
  ROT_COG_FOG: 'Brain Fog',
  ROT_COG_MEM: 'Memory Lapses',
  ROT_PS_IRR: 'Irritability',
  ROT_PS_CONF: 'Emotional Overwhelm',
  ROT_SL_EMA: 'Early Awakening',
  ROT_VAS_DIZ: 'Dizziness & Lightheadedness',
  ROT_MSK_JNT: 'Joint Discomfort',
  ROT_MSK_BCK: 'Back & Pelvic Ache',
  ROT_URO_DRY: 'Vaginal Dryness',
  ROT_URO_URG: 'Urinary Urgency',
  ROT_URO_PAIN: 'Pelvic or Urogenital Discomfort',
  ROT_CAR_PAL: 'Heart Palpitations',
  ROT_SKN_DRY: 'Skin Changes',
  ROT_GAS_BLT: 'Abdominal Bloating',
  ROT_SEX_LIB: 'Libido & Intimacy Changes',
  ROT_NEU_HA: 'Headaches & Migraines',
  ROT_THY_CHL: 'Cold Sensitivity',
  ROT_MET_APP: 'Appetite & Cravings',
  // Legacy / older client aliases
  SL_IN: 'Insomnia',
  SL_NW: 'Night Waking',
  SL_DA: 'Daytime Fatigue',
  MD_MS: 'Mood Swings',
  MD_AN: 'Anxiety',
  MD_DP: 'Low Mood',
  MD_IR: 'Irritability',
  CG_BF: 'Brain Fog',
  CG_MM: 'Memory Lapses',
  SO_FT: 'Fatigue',
  SO_JA: 'Joint & Muscle Pain',
  SO_HA: 'Headaches',
  SO_PA: 'Heart Palpitations',
  UG_VD: 'Vaginal Dryness',
  UG_UF: 'Urinary Frequency',
  UG_LB: 'Low Libido',
};

const CODE_LIKE_PATTERN = /^(?:CORE_|ROT_)?[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;

function toSymptomCodeKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

function humanizeSymptomCode(codeKey: string): string {
  return codeKey
    .replace(/^(CORE|ROT)_/, '')
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ');
}

function formatSymptomLabel(rawLabel?: string | null, rawCode?: string | null): string {
  const codeKey = toSymptomCodeKey(rawCode);
  const label = String(rawLabel || '').trim();
  const labelKey = toSymptomCodeKey(label);

  // 1. Curated mapping for the code always wins (label may be blank or a title-cased code).
  if (codeKey && SYMPTOM_CODE_LABELS[codeKey]) return SYMPTOM_CODE_LABELS[codeKey];

  // 2. A genuinely human-readable label is kept as-is.
  const labelIsCodeLike = Boolean(labelKey) && CODE_LIKE_PATTERN.test(labelKey);
  if (label && !labelIsCodeLike) return label;

  // 3. The label itself is a raw code (e.g. "ROT COG_FOG") → canonicalize it.
  if (labelKey && SYMPTOM_CODE_LABELS[labelKey]) return SYMPTOM_CODE_LABELS[labelKey];

  // 4. Unknown code → never render the raw code; humanize it instead.
  const fallbackKey = codeKey || labelKey;
  if (fallbackKey && CODE_LIKE_PATTERN.test(fallbackKey)) return humanizeSymptomCode(fallbackKey);

  return label;
}

type PatientAccessError = 'forbidden' | 'not_found' | null;

/** Maps a failed patient-scoped request to an honest access state (403 / 404). */
function classifyPatientAccessError(err: any): Exclude<PatientAccessError, null> | null {
  const rawStatus = Number(err?.status ?? err?.statusCode);
  const msg = String(err?.message || '');
  const statusMatch = msg.match(/status\s*(\d{3})/i);
  const status = Number.isFinite(rawStatus) && rawStatus > 0 ? rawStatus : statusMatch ? Number(statusMatch[1]) : 0;
  if (status === 401 || status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (/not authorized|forbidden|unauthori[sz]ed|access denied|no longer (linked|authori[sz]ed)/i.test(msg)) {
    return 'forbidden';
  }
  if (/patient (profile )?not found|no active (link|access)|record (was )?removed/i.test(msg)) {
    return 'not_found';
  }
  return null;
}

function formatStageLabel(stage?: string | null): string {
  if (!stage) return 'Unspecified stage';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function sanitizeClinicalCopy(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\(\s*\d{1,3}(?:\.\d+)?%\s*confidence\s*\)\s*:?\s*/gi, '')
    .replace(/\bDr\.\s+Dr\.\s+/gi, 'Dr. ')
    .replace(/\.{2,}/g, '.')
    .trim();
}

function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatEpochShortDate(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

function formatShortDateLabel(raw?: string | null): string {
  if (!raw) return '—';
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const monthIdx = Number(isoMatch[2]) - 1;
    const dayNum = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && dayNum > 0) {
      return `${SHORT_MONTHS[monthIdx]} ${dayNum}`;
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${SHORT_MONTHS[parsed.getMonth()]} ${parsed.getDate()}`;
  }
  return str;
}

function severityDotClass(intensity: number): string {
  if (intensity >= 3) return 'bg-[var(--blush-strong)]';
  if (intensity >= 2) return 'bg-[var(--butter-strong)]';
  if (intensity >= 1) return 'bg-[var(--sage-strong)]';
  return 'bg-[var(--text-muted)] opacity-50';
}

function formatLabReading(
  name: string,
  rawValue: any,
  rawUnit?: string,
  unitSystem: LabUnitSystem = 'conventional'
): string {
  if (rawValue === null || rawValue === undefined || rawValue === '') return '—';
  let numericVal: number | null = null;
  let unit = rawUnit ? String(rawUnit).trim() : '';

  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    numericVal = rawValue;
  } else {
    const str = String(rawValue).trim();
    const match = str.match(/^(-?\d+(?:\.\d+)?)\s*(.*)$/);
    if (match) {
      numericVal = Number(match[1]);
      if (!unit && match[2]) unit = match[2].trim();
    } else {
      return unit ? `${str} ${unit}` : str;
    }
  }

  if (numericVal === null || !Number.isFinite(numericVal)) {
    return String(rawValue);
  }

  const converted = convertBiomarkerReading(name, numericVal, unit, undefined, undefined, unitSystem);
  return converted.unit ? `${converted.value} ${converted.unit}` : String(converted.value);
}

export const PatientProfileView: React.FC<PatientProfileViewProps> = ({
  patientId,
  patientsList,
  refreshKey = 0,
  onMutated,
  onAlertReviewed,
  onBack,
  onScheduleMeeting,
}) => {
  const [doctorPrefs] = useDoctorPreferences();
  const [activeProfileTab, setActiveProfileTab] = useState<ProfileTab>('overview');
  const [timelineView, setTimelineView] = useState<TimelineDisplayMode>('all');
  const [screeningSubTab, setScreeningSubTab] = useState<ScreeningSubTab>('screening');
  const [carePlanSubTab, setCarePlanSubTab] = useState<CarePlanSubTab>('soap');

  const [isTelehealthLiveOpen, setIsTelehealthLiveOpen] = useState(false);
  // On a phone the record's name wraps (up to three lines) rather than being cut off.
  const isMobile = useIsMobile();
  const [isDetailsDrawerOpen, setIsDetailsDrawerOpen] = useState(false);
  const [mobileActionsMenuOpen, setMobileActionsMenuOpen] = useState(false);

  const [patientDetails, setPatientDetails] = useState<any | null>(null);
  const [patientOverview, setPatientOverview] = useState<PatientOverviewResponse | null>(null);
  const [chartsData, setChartsData] = useState<any | null>(null);
  const [diffData, setDiffData] = useState<any | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [clinicalNotes, setClinicalNotes] = useState<any[]>([]);
  const [labReports, setLabReports] = useState<any[]>([]);
  const [aiReport, setAiReport] = useState<any | null>(null);
  const [aiDisabledNotice, setAiDisabledNotice] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<PatientAccessError>(null);
  const [windowDays, setWindowDays] = useState<number>(() => doctorPrefs.defaultWindowDays);
  const prevDefaultWindowRef = useRef<number>(doctorPrefs.defaultWindowDays);

  const [isLoading, setIsLoading] = useState(true);
  const [feedFilter, setFeedFilter] = useState<string>('all');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // SOAP Composer state
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [subjective, setSubjective] = useState('');
  const [objective, setObjective] = useState('');
  const [assessment, setAssessment] = useState('');
  const [plan, setPlan] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  const toast = useToast();

  // Clinical Attention Alert Acknowledged State & Progressive Disclosure
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState<Record<string, boolean>>({});
  const [acknowledgingAlertIds, setAcknowledgingAlertIds] = useState<Record<string, boolean>>({});
  const [expandedFlagIds, setExpandedFlagIds] = useState<Record<string, boolean>>({});
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<Record<string, boolean>>({});
  const [expandedScreeningIds, setExpandedScreeningIds] = useState<Record<string, boolean>>({});
  const [showLabFiles, setShowLabFiles] = useState(false);
  const [showIdentityMenu, setShowIdentityMenu] = useState(false);
  const [mobileIdentityExpanded, setMobileIdentityExpanded] = useState(false);
  const [expandedOverviewCheckins, setExpandedOverviewCheckins] = useState<Record<string, boolean>>({});
  const [expandedPersonalSections, setExpandedPersonalSections] = useState<Record<string, boolean>>({
    demographics: true,
    contact: true,
    reproductive: true,
    menopausal: false,
    medical: false,
    protocol: false,
  });
  const [timelineLimit, setTimelineLimit] = useState<number>(TIMELINE_DEFAULT_LIMIT);

  // Request lifecycle guards (stale-response protection on rapid patient / window switches)
  const loadSeqRef = useRef(0);
  // Seq of the request currently responsible for the full-page loading state (null = none)
  const loadingReqSeqRef = useRef<number | null>(null);
  const windowReqSeqRef = useRef(0);
  const windowAbortRef = useRef<AbortController | null>(null);
  const patientIdRef = useRef(patientId);
  patientIdRef.current = patientId;
  const windowDaysRef = useRef(windowDays);
  windowDaysRef.current = windowDays;
  const patientsListRef = useRef(patientsList);
  patientsListRef.current = patientsList;

  // Latest callback refs so async loaders never fire stale parent callbacks
  const onMutatedRef = useRef(onMutated);
  onMutatedRef.current = onMutated;
  const onAlertReviewedRef = useRef(onAlertReviewed);
  onAlertReviewedRef.current = onAlertReviewed;

  // Mobile overflow menu + 5-tab pill bar scroll management
  const mobileActionsMenuRef = useRef<HTMLDivElement | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [tabScrollCues, setTabScrollCues] = useState({ left: false, right: false });

  const updateTabScrollCues = useCallback(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    setTabScrollCues({
      left: el.scrollLeft > 4,
      right: el.scrollLeft < maxScrollLeft - 4,
    });
  }, []);

  // Roving-focus keyboard navigation for the 5-tab pill bar
  const handleTablistKeyDown = (e: React.KeyboardEvent) => {
    const idx = PROFILE_TABS.findIndex((t) => t.id === activeProfileTab);
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PROFILE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + PROFILE_TABS.length) % PROFILE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = PROFILE_TABS.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const next = PROFILE_TABS[nextIdx];
    setActiveProfileTab(next.id);
    tabButtonRefs.current[next.id]?.focus();
  };

  // Resolve the patient's roster record from the parent-provided authorized list
  // (avoids a redundant GET /doctors/patients round-trip on every chart open).
  const matchedRosterPatient = useMemo(() => {
    if (!Array.isArray(patientsList) || patientsList.length === 0) return null;
    return (
      patientsList.find((p: any) => p && (p.patient_id || p.id) === patientId) || null
    );
  }, [patientsList, patientId]);

  useEffect(() => {
    setPatientDetails(matchedRosterPatient);
  }, [matchedRosterPatient]);

  // Legacy fallback: when no roster is supplied by the parent, fetch it once per patient.
  useEffect(() => {
    if (patientsList !== undefined) return;
    let active = true;
    api
      .listAuthorizedPatients()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : [];
        const matched = list.find((p: any) => (p.patient_id || p.id) === patientId) || null;
        setPatientDetails(matched);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [patientId, patientsList]);

  useEffect(() => {
    // Reset all transient patient-specific states to prevent data leaks across patient switches
    setActiveProfileTab('overview');
    setTimelineView('all');
    setScreeningSubTab('screening');
    setCarePlanSubTab('soap');
    setIsDetailsDrawerOpen(false);
    setMobileActionsMenuOpen(false);
    setAiReport(null);
    setAiDisabledNotice(null);
    setIsAddingNote(false);
    setSubjective('');
    setObjective('');
    setAssessment('');
    setPlan('');
    setFeedFilter('all');
    setAcknowledgedAlerts({});
    setAcknowledgingAlertIds({});
    setExpandedFlagIds({});
    setExpandedTimelineIds({});
    setExpandedScreeningIds({});
    setExpandedOverviewCheckins({});
    setShowLabFiles(false);
    setShowIdentityMenu(false);
    setMobileIdentityExpanded(false);
    setTimelineLimit(TIMELINE_DEFAULT_LIMIT);
    setWindowDays(doctorPrefs.defaultWindowDays);
    void loadAllPatientData(doctorPrefs.defaultWindowDays);
    return () => {
      // Invalidate any in-flight requests belonging to the previous patient
      loadSeqRef.current += 1;
      windowReqSeqRef.current += 1;
      windowAbortRef.current?.abort();
    };
  }, [patientId]);

  // Cross-tab live sync: the parent bumps `refreshKey` whenever shared data mutates.
  const lastRefreshKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (lastRefreshKeyRef.current === null) {
      lastRefreshKeyRef.current = refreshKey;
      return;
    }
    if (lastRefreshKeyRef.current === refreshKey) return;
    lastRefreshKeyRef.current = refreshKey;
    void loadAllPatientData(windowDaysRef.current, true);
  }, [refreshKey]);

  useEffect(() => {
    if (prevDefaultWindowRef.current !== doctorPrefs.defaultWindowDays) {
      prevDefaultWindowRef.current = doctorPrefs.defaultWindowDays;
      void handleWindowChange(doctorPrefs.defaultWindowDays);
    }
  }, [doctorPrefs.defaultWindowDays]);

  // Auto-scroll the active 5-tab pill into view (container scrollLeft only — never the window)
  useEffect(() => {
    if (isLoading || accessError) return;
    const el = tabsScrollRef.current;
    const activeBtn = tabButtonRefs.current[activeProfileTab];
    if (!el) return;
    if (activeBtn) {
      const targetLeft = activeBtn.offsetLeft - (el.clientWidth - activeBtn.offsetWidth) / 2;
      const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
      const reducedMotion =
        document.documentElement.getAttribute('data-motion') === 'reduced' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ left: Math.max(0, Math.min(maxScrollLeft, targetLeft)), behavior: reducedMotion ? 'auto' : 'smooth' });
      } else {
        el.scrollLeft = Math.max(0, Math.min(maxScrollLeft, targetLeft));
      }
    }
    updateTabScrollCues();
  }, [activeProfileTab, isLoading, accessError, updateTabScrollCues]);

  useEffect(() => {
    if (isLoading || accessError) return;
    const el = tabsScrollRef.current;
    if (!el) return;
    updateTabScrollCues();
    const onScroll = () => updateTabScrollCues();
    el.addEventListener('scroll', onScroll, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateTabScrollCues());
      resizeObserver.observe(el);
    }
    window.addEventListener('resize', updateTabScrollCues);
    return () => {
      el.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateTabScrollCues);
    };
  }, [isLoading, accessError, updateTabScrollCues]);

  // Dismiss the mobile overflow menu on outside click or Escape
  useEffect(() => {
    if (!mobileActionsMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (mobileActionsMenuRef.current && !mobileActionsMenuRef.current.contains(e.target as Node)) {
        setMobileActionsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileActionsMenuOpen]);

  const loadAllPatientData = async (days: number, silent = false) => {
    const requestPatientId = patientIdRef.current;
    const seq = ++loadSeqRef.current;
    if (!silent) {
      loadingReqSeqRef.current = seq;
      setIsLoading(true);
      setAccessError(null);
    }
    const overviewDays: ReportingPeriodDays =
      days === 7 || days === 30 || days === 60 || days === 90 ? days : 90;
    const todayISO = getLocalTodayISO();
    let hardError: Exclude<PatientAccessError, null> | null = null;
    let anyRequestFailed = false;
    const captureAccessError = (err: any) => {
      if (!hardError) hardError = classifyPatientAccessError(err);
    };
    try {
      const [overview, charts, diff, timeline, notes, labs] = await Promise.all([
        api
          .getPatientOverview(overviewDays, { patientId: requestPatientId, clientDate: todayISO })
          .catch((err) => {
            anyRequestFailed = true;
            captureAccessError(err);
            return null;
          }),
        api.getCharts(days, requestPatientId, { clientDate: todayISO }).catch((err) => {
          anyRequestFailed = true;
          captureAccessError(err);
          return null;
        }),
        api.getDifferential(requestPatientId).catch((err) => {
          anyRequestFailed = true;
          captureAccessError(err);
          return null;
        }),
        api.getPatientTimeline(requestPatientId).catch((err) => {
          anyRequestFailed = true;
          captureAccessError(err);
          return [] as any[];
        }),
        api.listPatientNotes(requestPatientId).catch((err) => {
          anyRequestFailed = true;
          captureAccessError(err);
          return [] as any[];
        }),
        api.listLabReports(requestPatientId).catch((err) => {
          anyRequestFailed = true;
          captureAccessError(err);
          return [] as any[];
        }),
      ]);

      // A newer request (patient switch / live refresh) already superseded this one.
      if (seq !== loadSeqRef.current || requestPatientId !== patientIdRef.current) return;

      const roster = patientsListRef.current;
      const rosterExcludesPatient =
        Array.isArray(roster) &&
        roster.length > 0 &&
        !roster.some((p: any) => p && (p.patient_id || p.id) === requestPatientId);
      const nothingLoaded =
        !overview && !charts && !diff && timeline.length === 0 && notes.length === 0 && labs.length === 0;
      if (!hardError && rosterExcludesPatient && nothingLoaded && anyRequestFailed) {
        hardError = 'forbidden';
      }
      setAccessError(hardError);

      setPatientOverview(overview);
      setChartsData(charts);
      setDiffData(diff);
      setTimelineEvents(timeline);
      setClinicalNotes(notes);
      setLabReports(labs);
    } catch (err) {
      console.error(err);
    } finally {
      // Whichever request is newest ends the loading state — even if a silent live-sync reload
      // superseded the initial load (otherwise the skeleton could stick forever).
      if (seq === loadSeqRef.current && loadingReqSeqRef.current !== null) {
        loadingReqSeqRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const loadProfileData = () => {
    void loadAllPatientData(windowDaysRef.current, true);
    onMutatedRef.current?.();
  };

  const handleWindowChange = async (days: number) => {
    const requestPatientId = patientIdRef.current;
    setWindowDays(days);
    // A summary synthesized for a different reporting window must never linger
    setAiReport(null);
    setAiDisabledNotice(null);

    const overviewDays: ReportingPeriodDays =
      days === 7 || days === 30 || days === 60 || days === 90 ? days : 90;
    const todayISO = getLocalTodayISO();

    // Monotonic sequence + AbortController: only the most recent window request may commit.
    const seq = ++windowReqSeqRef.current;
    windowAbortRef.current?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    windowAbortRef.current = controller;

    try {
      const [overview, charts] = await Promise.all([
        api
          .getPatientOverview(overviewDays, {
            patientId: requestPatientId,
            clientDate: todayISO,
            signal: controller?.signal,
          })
          .catch(() => null),
        api.getCharts(days, requestPatientId, { clientDate: todayISO }).catch(() => null),
      ]);
      if (seq !== windowReqSeqRef.current || requestPatientId !== patientIdRef.current) return;
      // Commit unconditionally so a failed fetch never leaves another window's data on screen
      setPatientOverview(overview);
      setChartsData(charts);
    } catch (err) {
      console.error(err);
    } finally {
      if (windowAbortRef.current === controller) {
        windowAbortRef.current = null;
      }
    }
  };

  const handleApplySoapTemplate = (tpl: DoctorSoapTemplate) => {
    setSubjective((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.subjective}` : tpl.subjective));
    setAssessment((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.assessment}` : tpl.assessment));
    setPlan((prev) => (prev.trim() ? `${prev.trim()}\n${tpl.plan}` : tpl.plan));
    toast.success(`Inserted "${tpl.label}" snippet`);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingNote(true);
    try {
      await api.createPatientNote(patientId, {
        note_type: 'soap',
        subjective,
        objective,
        assessment,
        plan,
      });
      setIsAddingNote(false);
      setSubjective('');
      setObjective('');
      setAssessment('');
      setPlan('');
      const updatedNotes = await api.listPatientNotes(patientId);
      setClinicalNotes(updatedNotes);
      const updatedTimeline = await api.getPatientTimeline(patientId);
      setTimelineEvents(updatedTimeline);
      toast.success('SOAP note saved to chart');
      // Keep every other workspace surface (overview widgets, directory) live-synced
      onMutatedRef.current?.();
    } catch (err: any) {
      toast.error('Could not save clinical note', err?.message || 'Please try again.');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleGenerateSummary = async () => {
    if (isGeneratingAi) return;
    const requestPatientId = patientIdRef.current;
    const requestWindowDays = windowDaysRef.current;
    setIsGeneratingAi(true);
    setAiDisabledNotice(null);
    try {
      const res = await api.generateSummary(requestWindowDays, requestPatientId);
      if (requestPatientId !== patientIdRef.current || requestWindowDays !== windowDaysRef.current) {
        return;
      }
      const summary = res?.ai_summary ?? null;
      if (res?.ai_summary_enabled === false || summary === null) {
        // Honest disabled state — never fake a summary or fire a success toast.
        setAiReport(null);
        setAiDisabledNotice(
          res?.ai_disabled_reason ||
            'Clinical AI Summary is disabled until Gemini API credentials are configured.'
        );
        return;
      }
      setAiReport(res);
      toast.success('Clinical summary synthesized');
    } catch (err: any) {
      if (requestPatientId === patientIdRef.current) {
        toast.error('Could not generate clinical summary', err?.message || 'Please try again.');
      }
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    if (!alertId || acknowledgingAlertIds[alertId]) return;
    setAcknowledgingAlertIds((prev) => ({ ...prev, [alertId]: true }));
    try {
      await api.acknowledgeAlert(alertId);
      setAcknowledgedAlerts((prev) => ({ ...prev, [alertId]: true }));
      setPatientDetails((prev: any) => {
        if (!prev) return prev;
        const nextAlerts = (prev.alerts || []).map((a: any) =>
          a.id === alertId ? { ...a, is_acknowledged_by_doctor: true } : a
        );
        const stillHasUrgent = nextAlerts.some(
          (a: any) =>
            !a.is_acknowledged_by_doctor &&
            ['emergency', 'urgent', 'high'].includes(String(a.severity_level || '').toLowerCase())
        );
        return {
          ...prev,
          alerts: nextAlerts,
          has_high_priority_alerts: stillHasUrgent,
        };
      });
      toast.success('Flag marked reviewed');
      // Notify the parent shell immediately so triage counters stay live everywhere
      (onAlertReviewedRef.current || onMutatedRef.current)?.();
    } catch (err: any) {
      toast.error('Could not mark flag reviewed', err?.message || 'Please try again.');
    } finally {
      setAcknowledgingAlertIds((prev) => ({ ...prev, [alertId]: false }));
    }
  };

  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    const pdfDays = Math.min(90, Math.max(7, windowDays || 30));
    try {
      await api.downloadClinicalPdfBlob(pdfDays, patientId);
      toast.success('Clinical PDF downloaded', `Exported ${pdfDays}-day patient summary.`);
    } catch (err: any) {
      toast.error('Could not download PDF', err?.message || 'Please try again.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const filteredFeed = timelineEvents.filter((ev) => {
    if (feedFilter === 'all') return ev.type !== 'alert';
    if (feedFilter === 'checkin') return ev.type === 'checkin';
    if (feedFilter === 'bleeding') return ev.type === 'bleeding';
    if (feedFilter === 'alert') return ev.type === 'alert';
    if (feedFilter === 'notes') return ev.type === 'doctor_note';
    if (feedFilter === 'lab') return ev.type === 'lab';
    return true;
  });

  if (isLoading) {
    return (
      <div className="mc-studio-card p-16 text-center text-[13px] text-[var(--text-muted)] space-y-3 font-sans">
        <Activity className="w-7 h-7 text-[var(--primary)] animate-pulse mx-auto" />
        <p className="font-medium text-[var(--text-primary)]">Loading patient chart…</p>
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="mc-studio-card p-8 sm:p-14 text-center font-sans" role="alert">
        <div className="mx-auto w-12 h-12 rounded-full bg-[var(--blush-fill)] border border-[var(--urgent-border)] flex items-center justify-center">
          <ShieldCheck className="w-5 h-5 text-[var(--blush-text)]" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-sans text-[16px] font-semibold text-[var(--text-primary)]">
          {accessError === 'not_found' ? 'Patient record not found' : 'No access to this patient chart'}
        </h2>
        <p className="mt-1.5 text-[13px] text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
          {accessError === 'not_found'
            ? 'This patient record could not be found. It may have been removed, or the link you followed is out of date.'
            : 'This patient is not in your authorized roster. They may have unlinked from your practice, or the connection was revoked. Ask the patient to re-enter your Clinic Pairing Code, then reopen the chart.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 min-h-[40px] inline-flex items-center gap-2 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold motion-safe:transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Patients</span>
        </button>
      </div>
    );
  }

  const patientName = patientDetails?.full_name || 'Patient';
  const patientAge = patientDetails?.age;
  const strawStage = formatStageLabel(patientDetails?.straw_stage);
  const alertsList: any[] = patientDetails?.alerts || [];
  const hasCritical = Boolean(patientDetails?.has_high_priority_alerts);

  const totalCheckins =
    patientOverview?.period?.logged_days ??
    chartsData?.total_recorded_days ??
    timelineEvents.filter((e) => e.type === 'checkin').length;
  const completeDays = patientOverview?.period?.complete_days ?? 0;
  const burdenPeriodDays = patientOverview?.period?.days ?? windowDays;
  const burdenScore = patientOverview?.overall_summary?.avg_daily_burden ?? null;
  const burdenTier = patientOverview?.overall_summary?.burden_tier ?? null;
  const burdenSeries = patientOverview?.burden_series ?? [];
  const localTodayISO = getLocalTodayISO();
  const burdenChartSeries = burdenSeries
    .filter((pt) => pt.date && pt.date <= localTodayISO && pt.burden !== null && pt.burden !== undefined)
    .map((pt) => ({
      ...pt,
      ts: new Date(`${pt.date}T00:00:00`).getTime(),
    }))
    .filter((pt) => !Number.isNaN(pt.ts))
    .sort((a, b) => a.ts - b.ts);
  const symptomDistribution = (patientOverview?.symptom_ranking ?? []).slice(0, 8).map((item) => ({
    ...item,
    name: formatSymptomLabel(item.name, item.code),
  }));
  const adherenceRate =
    patientOverview?.period?.adherence_pct ??
    chartsData?.adherence_rate_pct ??
    Math.min(100, Math.round((totalCheckins / Math.max(1, windowDays)) * 100));
  const compositeMrsScore = patientDetails?.composite_mrs_score;
  const mrsLabel =
    compositeMrsScore == null
      ? 'Not scored'
      : compositeMrsScore >= 17
      ? 'Severe'
      : compositeMrsScore >= 9
      ? 'Moderate'
      : 'Mild';
  const verifiedLabEntries = Object.entries(diffData?.verified_labs_used || {});
  const labCount = verifiedLabEntries.length || labReports.length;
  const screeningList: any[] = diffData?.screenings || [];
  // 30-day diagnostic observation eligibility (differential endpoint first, overview as fallback)
  const diagnosticEligibility: Partial<DiagnosticEligibility> | null =
    (diffData?.eligibility as Partial<DiagnosticEligibility> | undefined) ??
    ((patientOverview as any)?.diagnostic_eligibility as Partial<DiagnosticEligibility> | undefined) ??
    ((patientOverview as any)?.eligibility as Partial<DiagnosticEligibility> | undefined) ??
    null;
  const eligibilityRequiredDays =
    typeof diagnosticEligibility?.required_observation_days === 'number' &&
    diagnosticEligibility.required_observation_days > 0
      ? diagnosticEligibility.required_observation_days
      : DIAGNOSTIC_BASELINE_DAYS;
  const eligibilityValidDays =
    typeof diagnosticEligibility?.valid_observation_days === 'number' &&
    diagnosticEligibility.valid_observation_days >= 0
      ? diagnosticEligibility.valid_observation_days
      : 0;
  const eligibilityLocked =
    diagnosticEligibility?.is_eligible === false || diffData?.is_eligible_for_differential === false;
  const urgentAlertCount = alertsList.filter((a: any) => {
    const isAck = Boolean(acknowledgedAlerts[a.id] || a.is_acknowledged_by_doctor);
    return (
      !isAck &&
      ['emergency', 'urgent', 'high'].includes(String(a.severity_level || '').toLowerCase())
    );
  }).length;
  const sortedAlerts = [...alertsList].sort((a, b) => {
    const rank = (s?: string) => {
      const v = String(s || '').toLowerCase();
      if (v === 'emergency') return 3;
      if (v === 'urgent' || v === 'high') return 2;
      return 1;
    };
    return rank(b.severity_level) - rank(a.severity_level);
  });
  const activeMedsList: string[] = Array.isArray(patientDetails?.current_medications)
    ? patientDetails.current_medications.map((m: any) => String(m || '').trim()).filter(Boolean)
    : typeof patientDetails?.current_medications === 'string'
    ? patientDetails.current_medications
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];
  const activeMeds = activeMedsList.join(', ');
  const latestNote = clinicalNotes.length > 0 ? clinicalNotes[0] : null;
  const nonAlertTimeline = timelineEvents.filter((e) => e.type !== 'alert');
  const burdenSparkValues = burdenChartSeries
    .map((pt) => Number(pt.burden))
    .filter((v) => Number.isFinite(v));
  const abnormalLabCount = (() => {
    const seen = new Set<string>();
    let count = 0;
    const sortedReps = [...labReports].sort((a, b) => {
      const aVer = a.status === 'verified' ? 1 : 0;
      const bVer = b.status === 'verified' ? 1 : 0;
      if (bVer !== aVer) return bVer - aVer;
      return String(b.report_date || b.created_at || '').localeCompare(
        String(a.report_date || a.created_at || '')
      );
    });
    for (const rep of sortedReps) {
      for (const a of rep.analytes || []) {
        const key = String(a.analyte_name || a.name || '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const f = String(a.flag || '').toLowerCase();
        const numVal = Number(a.numeric_value ?? a.value);
        const refLow =
          a.reference_range_low != null && Number.isFinite(Number(a.reference_range_low))
            ? Number(a.reference_range_low)
            : null;
        const refHigh =
          a.reference_range_high != null && Number.isFinite(Number(a.reference_range_high))
            ? Number(a.reference_range_high)
            : null;
        if (
          f === 'high' ||
          f === 'elevated' ||
          f === 'low' ||
          f === 'critical' ||
          (Number.isFinite(numVal) &&
            ((refHigh !== null && numVal > refHigh) || (refLow !== null && numVal < refLow)))
        ) {
          count += 1;
        }
      }
    }
    return count;
  })();
  const lastCheckinDateRaw =
    patientOverview?.period?.latest_recorded_date ||
    timelineEvents.find((e) => e.type === 'checkin')?.date ||
    null;
  const lastCheckinLabel = lastCheckinDateRaw
    ? formatShortDateLabel(lastCheckinDateRaw)
    : 'No check-ins yet';
  const mrsPct =
    compositeMrsScore != null ? Math.min(100, Math.round((Number(compositeMrsScore) / 44) * 100)) : 0;
  const mrsColor =
    compositeMrsScore != null && compositeMrsScore >= 17
      ? 'var(--blush-strong)'
      : compositeMrsScore != null && compositeMrsScore >= 9
      ? 'var(--butter-strong)'
      : 'var(--primary)';
  const unreviewedAlertCount = sortedAlerts.filter(
    (a) => !(acknowledgedAlerts[a.id] || a.is_acknowledged_by_doctor)
  ).length;

  // Personal Information drawer sections
  const buildPersonalSections = () => {
    const sh = patientDetails?.surgical_history || {};
    const knownReproductiveKeys = new Set(['amenorrhea_days', 'hysterectomy', 'oophorectomy']);
    const extraSurgicalEntries = Object.entries(sh).filter(
      ([k, v]) => !knownReproductiveKeys.has(k) && v !== null && v !== undefined && v !== ''
    );

    const formatBoolOrText = (val: any) => {
      if (val === true) return 'Yes';
      if (val === false) return 'No';
      if (val === null || val === undefined || val === '') return 'Not recorded';
      return String(val);
    };

    return [
      {
        id: 'demographics',
        title: 'Identity & Demographics',
        rows: [
          { label: 'Full Name', value: patientDetails?.full_name || 'Not recorded' },
          { label: 'Age', value: patientAge != null ? `${patientAge} years` : 'Not recorded' },
          {
            label: 'Birth Year',
            value: patientDetails?.birth_year != null ? String(patientDetails.birth_year) : 'Not recorded',
          },
          { label: 'MRN', value: `#${patientId.substring(0, 8).toUpperCase()}` },
          { label: 'Linked to Clinic', value: patientDetails?.linked_at || 'Not recorded' },
        ],
      },
      {
        id: 'contact',
        title: 'Contact & Care Team',
        rows: [
          { label: 'Email Address', value: patientDetails?.email || 'Not recorded' },
          {
            label: 'Attending Clinician',
            value: patientDetails?.linked_doctor_name
              ? sanitizeClinicalCopy(
                  /^dr\.?\s/i.test(patientDetails.linked_doctor_name.trim())
                    ? patientDetails.linked_doctor_name.trim()
                    : `Dr. ${patientDetails.linked_doctor_name.trim()}`
                )
              : 'Not recorded',
          },
        ],
      },
      {
        id: 'reproductive',
        title: 'Menstrual & Reproductive History',
        rows: [
          { label: 'STRAW+10 Stage', value: strawStage },
          {
            label: 'Amenorrhea Duration',
            value: sh.amenorrhea_days != null ? `${sh.amenorrhea_days} days` : 'Not recorded',
          },
          { label: 'Hysterectomy', value: formatBoolOrText(sh.hysterectomy) },
          { label: 'Oophorectomy', value: formatBoolOrText(sh.oophorectomy) },
        ],
      },
      {
        id: 'menopausal',
        title: 'Symptom Baseline',
        rows: [
          {
            label: `Symptom Score (${burdenPeriodDays}d)`,
            value:
              burdenScore != null
                ? `${burdenScore.toFixed(1)} / 24${burdenTier ? ` (${burdenTier})` : ''}`
                : 'Insufficient data',
          },
          {
            label: 'Composite MRS Score',
            value: compositeMrsScore != null ? `${compositeMrsScore} (${mrsLabel})` : 'Not scored',
          },
          {
            label: 'Check-In Adherence',
            value: `${totalCheckins} / ${burdenPeriodDays} days (${adherenceRate}%)`,
          },
          { label: 'Verified Lab Panels', value: String(labCount) },
        ],
      },
      {
        id: 'protocol',
        title: 'Active Medications',
        rows: [
          {
            label: 'Current Protocol',
            value: activeMeds || 'No active medications recorded',
          },
        ],
      },
      {
        id: 'medical',
        title: 'Medical & Surgical History',
        rows:
          extraSurgicalEntries.length > 0
            ? extraSurgicalEntries.map(([k, v]) => ({
                label: k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                value: formatBoolOrText(v),
              }))
            : [{ label: 'Additional History', value: 'Not recorded' }],
      },
    ];
  };

  // Helper to render redesigned uncluttered daily check-in row
  const renderCheckinRow = (
    event: any,
    expandedMap: Record<string, boolean>,
    setExpandedMap: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
    compact = false
  ) => {
    const isExpanded = Boolean(expandedMap[event.id]);
    const symptomsList: any[] = event.symptoms || [];
    const activeSymptoms = symptomsList.filter((s: any) => (s.intensity ?? 0) > 0);
    const defaultSymptoms = (activeSymptoms.length > 0 ? activeSymptoms : symptomsList).slice(0, 3);
    const visibleSymptoms = isExpanded ? symptomsList : defaultSymptoms;
    const hiddenCount = Math.max(0, symptomsList.length - defaultSymptoms.length);
    const hasNotes = Boolean(event.patient_notes?.length);
    const peak = event.max_severity ?? 0;

    return (
      <article
        key={event.id}
        className={`${compact ? 'px-5 py-3.5' : 'px-5 sm:px-6 py-3.5'} space-y-2 hover:bg-[var(--surface-tint)] motion-safe:transition-colors`}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          {/* Date + Peak Score with tiny severity dot */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums min-w-[54px]">
              {formatShortDateLabel(event.date)}
            </span>
            {event.max_severity != null && (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${severityDotClass(peak)}`}
                  aria-hidden="true"
                />
                <span>Peak {peak}/4</span>
              </span>
            )}
          </div>

          {/* Inline neutral text summary with tiny colored dots (when not compact) */}
          {!compact && visibleSymptoms.length > 0 && (
            <div className="flex-1 min-w-[200px] flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--text-secondary)]">
              {visibleSymptoms.map((s: any, idx: number) => (
                <React.Fragment key={s.code || idx}>
                  {idx > 0 && (
                    <span className="text-[var(--card-border)]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${severityDotClass(s.intensity ?? 0)}`}
                      aria-hidden="true"
                    />
                    <span className="text-[var(--text-primary)]">
                      {formatSymptomLabel(s.label, s.code)}
                    </span>
                    <span className="text-[var(--text-muted)] font-semibold tabular-nums">
                      {s.intensity}
                    </span>
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Subtle +N expand toggle */}
          {(hiddenCount > 0 || hasNotes) && (
            <button
              type="button"
              onClick={() =>
                setExpandedMap((prev) => ({
                  ...prev,
                  [event.id]: !prev[event.id],
                }))
              }
              className="px-2 py-0.5 rounded-full text-[11.5px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] transition-colors tabular-nums shrink-0 cursor-pointer"
            >
              {isExpanded ? 'Less' : `+${hiddenCount || 1}`}
            </button>
          )}
        </div>

        {/* Compact mode shows inline summary neatly on second line */}
        {compact && visibleSymptoms.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--text-secondary)]">
            {visibleSymptoms.map((s: any, idx: number) => (
              <React.Fragment key={s.code || idx}>
                {idx > 0 && (
                  <span className="text-[var(--card-border)]" aria-hidden="true">
                    ·
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${severityDotClass(s.intensity ?? 0)}`}
                    aria-hidden="true"
                  />
                  <span className="text-[var(--text-primary)]">
                    {formatSymptomLabel(s.label, s.code)}
                  </span>
                  <span className="text-[var(--text-muted)] font-semibold tabular-nums">
                    {s.intensity}
                  </span>
                </span>
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Expanded Patient Note (Unboxed italic quote) */}
        {isExpanded && hasNotes && (
          <div className="pt-2 border-t border-[var(--border-hairline)] text-[12.5px] text-[var(--text-secondary)] italic space-y-1">
            {event.patient_notes.map((note: string, idx: number) => (
              <p key={idx}>&ldquo;{note}&rdquo;</p>
            ))}
          </div>
        )}
      </article>
    );
  };

  const personalSections = buildPersonalSections();

  return (
    <div className="space-y-5 font-sans text-[var(--text-primary)] pb-16">
      {/* =================================================================== */}
      {/* 1. TOP ACTION BAR — one crisp row on mobile (Back · Start Visit · ⋯) */}
      {/*    with the full secondary set cleanly visible on md+               */}
      {/* =================================================================== */}
      <div
        className="flex items-center justify-between gap-2"
        data-purpose="patient-top-actions"
      >
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 min-h-[40px] md:h-9 md:min-h-0 inline-flex items-center gap-2 px-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] shadow-[var(--mc-studio-shadow)] hover:bg-[var(--surface-secondary)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] motion-safe:transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Patients</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {/* Desktop secondary actions (inline on md+; collapsed into ⋯ overflow on <md) */}
          <div className="hidden md:flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateSummary()}
              disabled={isGeneratingAi}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[var(--text-primary)] text-[12.5px] font-medium motion-safe:transition-colors disabled:opacity-50 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>{isGeneratingAi ? 'Synthesizing…' : 'AI Summary'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={isDownloadingPdf}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[var(--text-primary)] text-[12.5px] font-medium motion-safe:transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>{isDownloadingPdf ? 'Exporting…' : 'PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCarePlanSubTab('soap');
                setActiveProfileTab('care_plan');
                setIsAddingNote(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[var(--text-primary)] text-[12.5px] font-medium motion-safe:transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Note</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsTelehealthLiveOpen(true)}
            className="min-h-[40px] md:h-9 md:min-h-0 inline-flex items-center gap-1.5 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold motion-safe:transition-colors mc-press cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <Video className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Start Visit</span>
          </button>

          {/* Mobile compact overflow menu (trailing edge on <md): PDF Export · + Note · AI Summary */}
          <div className="relative md:hidden" ref={mobileActionsMenuRef}>
            <button
              type="button"
              onClick={() => setMobileActionsMenuOpen((v) => !v)}
              aria-label="More patient actions"
              aria-haspopup="menu"
              aria-expanded={mobileActionsMenuOpen}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] shadow-[var(--mc-studio-shadow)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] motion-safe:transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>

            {mobileActionsMenuOpen && (
              <div
                role="menu"
                aria-label="Patient actions"
                className="absolute right-0 top-full mt-1.5 w-52 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-lg py-1.5 z-30 text-[12.5px] mc-animate-fade"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={isDownloadingPdf}
                  onClick={() => {
                    setMobileActionsMenuOpen(false);
                    void handleDownloadPdf();
                  }}
                  className="w-full min-h-[44px] text-left px-3.5 py-2.5 inline-flex items-center gap-2.5 hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>{isDownloadingPdf ? 'Exporting…' : 'PDF Export'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileActionsMenuOpen(false);
                    setCarePlanSubTab('soap');
                    setActiveProfileTab('care_plan');
                    setIsAddingNote(true);
                  }}
                  className="w-full min-h-[44px] text-left px-3.5 py-2.5 inline-flex items-center gap-2.5 hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>+ Note</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isGeneratingAi}
                  onClick={() => {
                    setMobileActionsMenuOpen(false);
                    void handleGenerateSummary();
                  }}
                  className="w-full min-h-[44px] text-left px-3.5 py-2.5 inline-flex items-center gap-2.5 hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] font-medium disabled:opacity-50 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>{isGeneratingAi ? 'Synthesizing…' : 'AI Summary'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. CLEAN 2-COLUMN EDITORIAL ARCHITECTURE (290px Rail + Workspace)   */}
      {/* =================================================================== */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* LEFT: Sticky Clinical Rail (290px) with Botanical Top Wash */}
        <aside
          className="w-full lg:w-[290px] shrink-0 lg:sticky lg:top-6 mc-studio-card overflow-hidden"
          data-purpose="patient-identity-panel"
        >
          {/* Mobile Collapsible Summary Header */}
          <div className="lg:hidden mc-finish-sage px-5 py-4 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
            <div className="flex items-center gap-3 min-w-0">
              <MonogramAvatar name={patientName} size="md" />
              <div className="min-w-0">
                <h1
                  className={`font-serif text-[22px] font-normal text-[var(--text-primary)] leading-tight ${
                    isMobile ? 'line-clamp-3 break-words' : 'truncate'
                  }`}
                >
                  {patientName}
                </h1>
                <div className="text-[12px] text-[var(--text-muted)] truncate mt-0.5 tabular-nums">
                  {patientAge != null ? `${patientAge} yrs · ` : ''}
                  {strawStage}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileIdentityExpanded((v) => !v)}
              aria-expanded={mobileIdentityExpanded}
              aria-label="Toggle patient summary"
              className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              {mobileIdentityExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div className={`${mobileIdentityExpanded ? 'block' : 'hidden'} lg:block`}>
            {/* Desktop Subtle Botanical Top Wash Header */}
            <div className="hidden lg:block mc-finish-sage p-6 pb-5 border-b border-[var(--border-hairline)] space-y-4">
              <div className="flex items-start justify-between">
                <MonogramAvatar name={patientName} size="lg" />

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowIdentityMenu((v) => !v)}
                    aria-label="Patient actions"
                    aria-expanded={showIdentityMenu}
                    className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer"
                  >
                    <MoreVertical className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {showIdentityMenu && (
                    <div className="absolute right-0 mt-1 w-48 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-lg py-1.5 z-20 text-[12.5px]">
                      <button
                        type="button"
                        onClick={() => {
                          setShowIdentityMenu(false);
                          setIsDetailsDrawerOpen(true);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] font-medium cursor-pointer"
                      >
                        Full Patient Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowIdentityMenu(false);
                          onScheduleMeeting(patientId);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] text-[var(--primary)] font-medium cursor-pointer"
                      >
                        Schedule Consultation
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Editorial Patient Name, Age · Stage & Priority Pill */}
              <div className="space-y-1.5">
                <h1 className="font-serif text-[25px] font-normal text-[var(--text-primary)] tracking-[-0.02em] leading-[1.15]">
                  {patientName}
                </h1>
                <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                  {patientAge != null ? `${patientAge} yrs` : 'Age not recorded'} · {strawStage}
                </div>
                <div className="pt-1">
                  {hasCritical || urgentAlertCount > 0 ? (
                    <StatusPill tone="urgent" dot>
                      Priority review
                    </StatusPill>
                  ) : unreviewedAlertCount > 0 ? (
                    <StatusPill tone="caution" dot className="tabular-nums">
                      {unreviewedAlertCount} {unreviewedAlertCount === 1 ? 'flag' : 'flags'} to review
                    </StatusPill>
                  ) : (
                    <StatusPill tone="positive" dot>
                      Stable
                    </StatusPill>
                  )}
                </div>
              </div>
            </div>

            {/* Clean Hairline Metadata + Actions */}
            <div className="p-5 lg:p-6 lg:pt-4 space-y-5">
              <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)] text-[13px]">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[var(--text-muted)]">MRN</span>
                  <span className="font-mono text-[12.5px] font-medium text-[var(--text-primary)]">
                    #{patientId.substring(0, 8).toUpperCase()}
                  </span>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[var(--text-muted)]">Amenorrhea</span>
                  <span className="font-medium text-[var(--text-primary)] tabular-nums">
                    {patientDetails?.surgical_history?.amenorrhea_days != null
                      ? `${patientDetails.surgical_history.amenorrhea_days} days`
                      : 'Not recorded'}
                  </span>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[var(--text-muted)]">Last Check-in</span>
                  <span className="font-medium text-[var(--text-primary)] tabular-nums">
                    {lastCheckinLabel}
                  </span>
                </div>

                <div className="py-2.5 space-y-1">
                  <span className="text-[12px] text-[var(--text-muted)] block">Protocol</span>
                  <p className="text-[12.5px] font-medium text-[var(--text-primary)] leading-snug">
                    {activeMeds || 'None recorded'}
                  </p>
                </div>
              </div>

              {/* Drawer Trigger + Schedule */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setIsDetailsDrawerOpen(true)}
                  className="w-full min-h-[40px] lg:min-h-0 lg:h-9 px-3.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[12.5px] font-medium text-[var(--text-primary)] flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <User className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                    <span>Full Patient Details</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onScheduleMeeting(patientId)}
                  className="w-full min-h-[40px] lg:min-h-0 lg:h-9 px-3.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--surface-tint)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Schedule Visit</span>
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* RIGHT: 5-Tab Floating Pill Navigation + Active Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Sleek 5-Tab Floating Pill Bar (never flat-sliced; auto-centers active tab + edge fade cues) */}
          <nav
            className="relative w-full md:w-fit max-w-full rounded-full bg-[var(--card-bg)] border border-[var(--mc-studio-border)] shadow-[var(--mc-studio-shadow)] overflow-hidden"
            aria-label="Patient chart sections"
            data-purpose="clinical-module-tabs"
          >
            <div
              ref={tabsScrollRef}
              onScroll={updateTabScrollCues}
              className="overflow-x-auto scrollbar-none p-1.5"
            >
              <div
                className="inline-flex items-center gap-1 whitespace-nowrap"
                role="tablist"
                onKeyDown={handleTablistKeyDown}
              >
                {PROFILE_TABS.map((tab) => {
                  const isActive = activeProfileTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabButtonRefs.current[tab.id] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => setActiveProfileTab(tab.id)}
                      className={`relative min-h-[40px] shrink-0 px-4 py-2 rounded-full text-[13px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                        isActive
                          ? 'text-[var(--text-on-accent)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-tint)] font-medium'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="doctor-profile-tab-pill"
                          transition={TOGGLE_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-[var(--primary)] shadow-warm-xs"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Subtle scroll fade cues (only while more tabs remain off-screen) */}
            {tabScrollCues.left && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-9 z-10 rounded-l-full"
                style={{ background: 'linear-gradient(to right, var(--card-bg) 24%, transparent 100%)' }}
              />
            )}
            {tabScrollCues.right && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-9 z-10 rounded-r-full"
                style={{ background: 'linear-gradient(to left, var(--card-bg) 24%, transparent 100%)' }}
              />
            )}
          </nav>

          {/* Clinical AI Summary disabled — honest, calm notice (no fake summary) */}
          {aiDisabledNotice && (
            <section
              role="status"
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-tint)] p-4 sm:p-5 flex items-start gap-3"
            >
              <span className="shrink-0 w-8 h-8 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]">
                <FileText className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-sans text-[14px] font-semibold text-[var(--text-primary)]">
                  Clinical AI Summary unavailable
                </h3>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  {aiDisabledNotice} The deterministic report was still saved to the chart, and all clinical
                  analytics on this page are unaffected.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiDisabledNotice(null)}
                aria-label="Dismiss notice"
                className="min-w-[40px] min-h-[40px] -m-2 shrink-0 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            </section>
          )}

          {/* AI Clinical Summary Banner (if generated) */}
          {aiReport && aiReport.ai_summary && (
            <section className="mc-studio-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                <div className="flex items-center gap-2.5">
                  <ClipboardCheck className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                      Clinical Summary
                    </h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      {aiReport.is_fallback_template
                        ? 'Structured Clinical Synthesis'
                        : 'AI-Assisted Synthesis · Clinician review required'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAiReport(null)}
                  aria-label="Dismiss clinical summary"
                  className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[13.5px] text-[var(--text-primary)] leading-relaxed">
                {aiReport.ai_summary?.executive_overview}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-[var(--border-hairline)] text-[12.5px]">
                <div className="space-y-2">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)] block">
                    Primary Symptom Drivers
                  </span>
                  <div className="space-y-1.5 text-[var(--text-secondary)]">
                    {aiReport.ai_summary?.primary_symptom_drivers?.map((d: any, idx: number) => (
                      <p key={idx} className="leading-relaxed">
                        <span className="font-medium text-[var(--text-primary)]">
                          {d.symptom_name} ({d.clinical_trajectory}):
                        </span>{' '}
                        {d.narrative}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)] block">
                    Clinical Recommendations
                  </span>
                  <ul className="space-y-1.5 text-[var(--text-secondary)] list-disc list-inside leading-relaxed">
                    {aiReport.ai_summary?.pertinent_clinical_recommendations?.map(
                      (rec: string, idx: number) => (
                        <li key={idx}>{rec}</li>
                      )
                    )}
                  </ul>
                </div>
              </div>
            </section>
          )}

          <PageTransitionContainer pageKey={activeProfileTab}>
          {/* =============================================================== */}
          {/* TAB 1: OVERVIEW (4-Card Hero + 7/5 Flags/Updates + Care Strip)  */}
          {/* =============================================================== */}
          {activeProfileTab === 'overview' && (() => {
            const latestCheckins = timelineEvents.filter((e) => e.type === 'checkin').slice(0, 4);

            return (
              <div className="space-y-5">
                {/* BAND 1: Top 4-Card Visual Clinical Hero Strip */}
                <section
                  aria-label="Clinical baseline metrics"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mc-stagger"
                >
                  {/* 1. 30d Symptom Score + MiniSparkline */}
                  <div className="mc-studio-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-muted)]">
                        {burdenPeriodDays}d Symptom Score
                      </span>
                      {burdenTier && (
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)] capitalize">
                          {burdenTier}
                        </span>
                      )}
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div className="flex items-baseline gap-1">
                        {burdenScore != null ? (
                          <>
                            <AnimatedNumber
                              value={burdenScore}
                              decimals={1}
                              className="text-[28px] font-semibold tracking-[-0.025em] leading-none text-[var(--text-primary)]"
                            />
                            <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                              /24
                            </span>
                          </>
                        ) : (
                          <span className="text-[24px] font-semibold leading-none text-[var(--text-muted)]">
                            —
                          </span>
                        )}
                      </div>
                      <MiniSparkline
                        values={burdenSparkValues}
                        width={84}
                        height={28}
                        stroke={
                          burdenScore != null && burdenScore >= 14
                            ? 'var(--blush-strong)'
                            : 'var(--primary)'
                        }
                      />
                    </div>
                    <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                      {completeDays > 0
                        ? `${completeDays} complete check-ins`
                        : 'Avg daily 6-domain burden'}
                    </span>
                  </div>

                  {/* 2. Logging Adherence + HatchedProgressBar */}
                  <div className="mc-studio-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-muted)]">
                        Logging Adherence
                      </span>
                      <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                        {totalCheckins}/{burdenPeriodDays}d
                      </span>
                    </div>
                    <AnimatedNumber
                      value={adherenceRate}
                      suffix="%"
                      className="text-[28px] font-semibold tracking-[-0.025em] leading-none text-[var(--text-primary)]"
                    />
                    <HatchedProgressBar
                      valuePct={adherenceRate}
                      heightClassName="h-2.5"
                      tone={adherenceRate >= 60 ? 'primary' : 'caution'}
                      ariaLabel="Logging adherence"
                    />
                  </div>

                  {/* 3. MRS Score + RadialArcGauge */}
                  <div className="mc-studio-card p-5 flex flex-col justify-between gap-3">
                    <span className="text-[12px] font-medium text-[var(--text-muted)]">
                      MRS Score
                    </span>
                    {compositeMrsScore != null ? (
                      <div className="flex items-center gap-3.5">
                        <RadialArcGauge
                          valuePct={mrsPct}
                          size={58}
                          strokeWidth={6.5}
                          color={mrsColor}
                          centerLabel={compositeMrsScore}
                          centerSublabel="/44"
                        />
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--text-primary)] leading-tight">
                            {mrsLabel}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                            Baseline composite
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-0.5">
                        <StatusPill tone="neutral">Not scored</StatusPill>
                        <p className="text-[11.5px] text-[var(--text-muted)]">
                          Baseline MRS pending
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 4. Verified Labs + Out-of-Range Pill + View Panels */}
                  <div className="mc-studio-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-muted)]">
                        Verified Labs
                      </span>
                      <FlaskConical className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <AnimatedNumber
                        value={labCount}
                        className="text-[28px] font-semibold tracking-[-0.025em] leading-none text-[var(--text-primary)]"
                      />
                      {abnormalLabCount > 0 ? (
                        <StatusPill tone="urgent" dot className="tabular-nums">
                          {abnormalLabCount} flagged
                        </StatusPill>
                      ) : labCount > 0 ? (
                        <StatusPill tone="positive">In range</StatusPill>
                      ) : (
                        <StatusPill tone="neutral">None</StatusPill>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setScreeningSubTab('labs');
                        setActiveProfileTab('screening');
                      }}
                      className="self-start text-[12px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      View panels →
                    </button>
                  </div>
                </section>

                {/* Unified clinical evidence: data quality, safety flags, stage from records, per-condition evidence */}
                <ClinicalStatePanel patientId={patientId} />

                {/* BAND 2: Balanced 7/5 Row (Priority Flags + Latest Symptom Updates) */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                  {/* LEFT 7 COLS: Priority Flags */}
                  <section
                    className="xl:col-span-7 mc-studio-card overflow-hidden flex flex-col"
                    data-purpose="clinical-attention-panel"
                  >
                    <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
                      <h2 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                        Priority Flags
                      </h2>
                      <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
                        {unreviewedAlertCount === 0
                          ? 'All clear'
                          : `${unreviewedAlertCount} unreviewed${urgentAlertCount > 0 ? ` · ${urgentAlertCount} urgent` : ''}`}
                      </span>
                    </div>

                    {sortedAlerts.length === 0 ? (
                      <BotanicalGoalCelebration
                        size="compact"
                        title="All caught up"
                        subtitle="No unreviewed priority flags for this patient."
                      />
                    ) : (
                      <div className="divide-y divide-[var(--border-hairline)]">
                        {sortedAlerts.map((al: any) => {
                          const sev = String(al.severity_level || 'review').toLowerCase();
                          const isUrgent = sev === 'emergency' || sev === 'urgent' || sev === 'high';
                          const isExpanded = Boolean(expandedFlagIds[al.id]);
                          const isAck = Boolean(acknowledgedAlerts[al.id] || al.is_acknowledged_by_doctor);
                          const cleanEvidence = sanitizeClinicalCopy(al.evidence_summary || al.description);
                          const cleanWorkup = sanitizeClinicalCopy(al.recommended_action);

                          const rowTintClass = isAck
                            ? 'bg-transparent'
                            : isUrgent
                            ? 'bg-[var(--blush-fill)]'
                            : 'bg-[var(--butter-fill)]';

                          return (
                            <div
                              key={al.id}
                              className={`px-6 py-4 space-y-2.5 motion-safe:transition-colors ${rowTintClass}`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${
                                      isAck
                                        ? 'bg-[var(--sage-strong)]'
                                        : isUrgent
                                        ? 'bg-[var(--blush-strong)]'
                                        : 'bg-[var(--butter-strong)]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <span className="text-[14px] font-semibold text-[var(--text-primary)] leading-snug block">
                                      {al.condition_name}
                                    </span>
                                    <span
                                      className={`text-[11.5px] capitalize font-medium ${
                                        !isAck && isUrgent
                                          ? 'text-[var(--blush-text)]'
                                          : 'text-[var(--text-muted)]'
                                      }`}
                                    >
                                      {sev}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {(cleanEvidence || cleanWorkup) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedFlagIds((prev) => ({ ...prev, [al.id]: !prev[al.id] }))
                                      }
                                      className="min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <span>{isExpanded ? 'Hide' : 'Details'}</span>
                                      {isExpanded ? (
                                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : (
                                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                      )}
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setScreeningSubTab('screening');
                                      setActiveProfileTab('screening');
                                    }}
                                    className="min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer"
                                  >
                                    Screening
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isAck || Boolean(acknowledgingAlertIds[al.id])}
                                    onClick={() => handleAcknowledgeAlert(al.id)}
                                    className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-full text-[12px] font-medium transition-colors disabled:opacity-75 inline-flex items-center gap-1.5 cursor-pointer ${
                                      isAck
                                        ? 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                                        : 'bg-[var(--card-bg)] border border-[var(--accent-border)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] hover:border-[var(--primary)]'
                                    }`}
                                  >
                                    {isAck ? (
                                      <>
                                        <AnimatedCheckmark size={13} />
                                        <span>Reviewed</span>
                                      </>
                                    ) : acknowledgingAlertIds[al.id] ? (
                                      'Saving…'
                                    ) : (
                                      'Mark reviewed'
                                    )}
                                  </button>
                                </div>
                              </div>

                              <AnimatedAccordion isOpen={isExpanded && Boolean(cleanEvidence || cleanWorkup)}>
                                <div className="pl-4 pt-2 border-t border-[var(--border-hairline)] space-y-1.5 text-[12.5px]">
                                  {cleanEvidence && (
                                    <p className="text-[var(--text-secondary)] leading-relaxed">{cleanEvidence}</p>
                                  )}
                                  {cleanWorkup && (
                                    <p className="text-[var(--text-primary)] leading-relaxed">
                                      <strong className="font-semibold text-[var(--primary)]">Workup: </strong>
                                      {cleanWorkup}
                                    </p>
                                  )}
                                </div>
                              </AnimatedAccordion>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* RIGHT 5 COLS: Latest Symptom Updates */}
                  <section
                    className="xl:col-span-5 mc-studio-card overflow-hidden flex flex-col"
                    data-purpose="latest-symptom-updates"
                  >
                    <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
                      <h2 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                        Latest Symptom Updates
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setTimelineView('all');
                          setActiveProfileTab('timeline');
                        }}
                        className="text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                      >
                        Trends →
                      </button>
                    </div>

                    {latestCheckins.length === 0 ? (
                      <div className="px-5 py-8 text-[13px] text-[var(--text-secondary)] flex-1">
                        No daily symptom check-ins recorded yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--border-hairline)] flex-1">
                        {latestCheckins.map((event) =>
                          renderCheckinRow(event, expandedOverviewCheckins, setExpandedOverviewCheckins, true)
                        )}
                      </div>
                    )}

                    {nonAlertTimeline.length > 0 && (
                      <div className="mt-auto px-5 py-3.5 border-t border-[var(--border-hairline)]">
                        <button
                          type="button"
                          onClick={() => {
                            setTimelineView('all');
                            setActiveProfileTab('timeline');
                          }}
                          className="w-full py-1.5 text-[12.5px] font-semibold text-[var(--primary)] hover:underline inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <span>View full timeline ({nonAlertTimeline.length} records)</span>
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </section>
                </div>

                {/* BAND 3: Bottom Compact Active Care Plan & Latest Note Strip */}
                <section className="mc-studio-card p-5 sm:p-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:divide-x divide-[var(--border-hairline)] text-[13px]">
                    {/* Active Medications & HRT Advisor */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                          <Pill className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span>Active Care Plan</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCarePlanSubTab('hrt');
                            setActiveProfileTab('care_plan');
                          }}
                          className="text-[12px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          HRT Advisor →
                        </button>
                      </div>
                      {activeMedsList.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {activeMedsList.map((med, idx) => (
                            <span
                              key={`${med}-${idx}`}
                              className="px-2.5 py-1 rounded-full bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-primary)]"
                            >
                              {med}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          No active medications recorded.
                        </p>
                      )}
                    </div>

                    {/* Latest Clinical Note + Quick Add */}
                    <div className="md:pl-6 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                          <PenTool className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span>Latest Clinical Note</span>
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setCarePlanSubTab('soap');
                              setActiveProfileTab('care_plan');
                              setIsAddingNote(true);
                            }}
                            className="text-[12px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            + Add Note
                          </button>
                          {latestNote && (
                            <button
                              type="button"
                              onClick={() => {
                                setCarePlanSubTab('soap');
                                setActiveProfileTab('care_plan');
                              }}
                              className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                            >
                              All notes →
                            </button>
                          )}
                        </div>
                      </div>
                      {latestNote ? (
                        <div className="space-y-1">
                          <p className="text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                            {latestNote.assessment || latestNote.plan || latestNote.subjective || latestNote.content}
                          </p>
                          {(latestNote.doctor_name || latestNote.created_at) && (
                            <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                              {latestNote.doctor_name ? `${latestNote.doctor_name}` : 'Attending Clinician'}
                              {latestNote.created_at ? ` · ${formatShortDateLabel(latestNote.created_at)}` : ''}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          No SOAP notes recorded yet. Start a structured visit note anytime.
                        </p>
                      )}
                    </div>
                  </div>
                </section>
              </div>
            );
          })()}

          {/* =============================================================== */}
          {/* TAB 2: TIMELINE & TRENDS (Unified Charts + Clean Ledger)        */}
          {/* =============================================================== */}
          {activeProfileTab === 'timeline' && (() => {
            const visibleEvents = filteredFeed.slice(0, timelineLimit);

            return (
              <div className="space-y-5">
                {/* Inline View Switcher + Window Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <SegmentedControl<TimelineDisplayMode>
                    size="sm"
                    ariaLabel="Timeline display"
                    value={timelineView}
                    onChange={setTimelineView}
                    options={[
                      { value: 'all', label: 'Trends & Timeline' },
                      { value: 'trends', label: 'Trends Only' },
                      { value: 'log', label: 'Timeline Only' },
                    ]}
                  />

                  <SegmentedControl<number>
                    size="sm"
                    ariaLabel="Reporting window"
                    value={burdenPeriodDays}
                    onChange={(d) => handleWindowChange(Number(d))}
                    options={[
                      { value: 7, label: '7d' },
                      { value: 30, label: '30d' },
                      { value: 60, label: '60d' },
                      { value: 90, label: '90d' },
                    ]}
                  />
                </div>

                {/* TRENDS CHARTS SECTION */}
                {(timelineView === 'all' || timelineView === 'trends') && (
                  <div className="space-y-5">
                    {/* Overall Symptom Score (/ 24) AreaChart */}
                    <section className="mc-studio-card p-6 space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <h3 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                            Daily Symptom Score (/ 24)
                          </h3>
                          <p className="text-[12px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                            {completeDays > 0
                              ? `${completeDays} complete 6-domain check-ins over ${burdenPeriodDays} days`
                              : `Complete 6-domain check-in totals over ${burdenPeriodDays} days`}
                          </p>
                        </div>
                        {burdenChartSeries.length > 0 && (
                          <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                            Through {formatEpochShortDate(burdenChartSeries[burdenChartSeries.length - 1].ts)}
                          </span>
                        )}
                      </div>

                      <div className="h-56 sm:h-60 w-full">
                        {burdenChartSeries.length < 2 ? (
                          <div className="h-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--card-border)] p-4 text-center text-[12.5px] text-[var(--text-secondary)] space-y-1">
                            <span className="font-medium text-[var(--text-primary)]">
                              {burdenChartSeries.length === 0
                                ? `No complete 6-domain check-ins in the last ${burdenPeriodDays} days.`
                                : `1 complete check-in (${formatEpochShortDate(burdenChartSeries[0].ts)}: ${Number(burdenChartSeries[0].burden).toFixed(1)} / 24).`}
                            </span>
                            <span className="text-[12px] text-[var(--text-muted)]">
                              At least 2 complete check-ins are needed to plot a trajectory.
                            </span>
                          </div>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={burdenChartSeries} margin={{ top: 10, right: 14, left: 0, bottom: 4 }}>
                              <CartesianGrid {...MENO_GRID_PROPS} />
                              <XAxis
                                dataKey="ts"
                                type="number"
                                scale="time"
                                domain={['dataMin', 'dataMax']}
                                tick={MENO_AXIS_TICK}
                                tickLine={false}
                                axisLine={{ stroke: 'var(--chart-grid)' }}
                                minTickGap={44}
                                tickFormatter={formatEpochShortDate}
                              />
                              <YAxis
                                domain={[0, 24]}
                                ticks={[0, 6, 12, 18, 24]}
                                tick={MENO_AXIS_TICK}
                                tickLine={false}
                                axisLine={false}
                                width={34}
                              />
                              <Tooltip
                                labelFormatter={(label: any) => formatEpochShortDate(Number(label))}
                                formatter={(val: any, name: string) => {
                                  if (val === null || val === undefined) return ['Not recorded', name];
                                  return [`${Number(val).toFixed(1)} / 24`, name];
                                }}
                                contentStyle={MENO_TOOLTIP_CONTENT_STYLE}
                                labelStyle={MENO_TOOLTIP_LABEL_STYLE}
                                itemStyle={MENO_TOOLTIP_ITEM_STYLE}
                              />
                              <Area
                                type="monotone"
                                dataKey="burden"
                                name="Daily score"
                                stroke="var(--chart-1)"
                                fill="var(--chart-1)"
                                fillOpacity={0.14}
                                strokeWidth={2}
                                isAnimationActive={false}
                              />
                              <Line
                                type="monotone"
                                dataKey="sma_7"
                                name="7-day rolling avg"
                                stroke="var(--chart-2)"
                                strokeWidth={1.75}
                                strokeDasharray="4 3"
                                dot={false}
                                connectNulls
                                isAnimationActive={false}
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-[var(--text-muted)]">
                        <div className="flex flex-wrap items-center gap-4">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-1)]" />
                            <span>Daily score</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[var(--chart-2)]" />
                            <span>7-day rolling avg</span>
                          </span>
                        </div>
                        {patientOverview?.cycle_prediction && (
                          <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] tabular-nums">
                            <span className="font-semibold text-[var(--text-primary)]">
                              Next Predicted Period:
                            </span>
                            {patientOverview.cycle_prediction.predicted_next_start ? (
                              <span>
                                {patientOverview.cycle_prediction.predicted_next_start}
                                {patientOverview.cycle_prediction.estimated_cycle_length_days
                                  ? ` (~${Math.round(patientOverview.cycle_prediction.estimated_cycle_length_days)}d cycle · ${patientOverview.cycle_prediction.regularity.replace(/_/g, ' ')})`
                                  : ''}
                              </span>
                            ) : (
                              <span>
                                {patientOverview.cycle_prediction.status === 'not_applicable_postmenopause'
                                  ? 'Postmenopausal (N/A)'
                                  : patientOverview.cycle_prediction.status === 'not_applicable_surgical'
                                  ? 'Surgical (N/A)'
                                  : patientOverview.cycle_prediction.status === 'masked_by_hormonal_therapy'
                                  ? 'Masked by hormonal therapy'
                                  : 'Insufficient cycle logs'}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </section>

                    {/* Individual Symptom Trajectory + Distribution */}
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                      <div className="xl:col-span-7">
                        <SymptomTrendsChart
                          overview={patientOverview || undefined}
                          chartsData={chartsData}
                          windowDays={burdenPeriodDays}
                          onWindowChange={handleWindowChange}
                        />
                      </div>

                      <section className="xl:col-span-5 mc-studio-card p-6 flex flex-col justify-between gap-4">
                        <div>
                          <h3 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                            Severity Distribution
                          </h3>
                          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                            Mean intensity (0–4) across assessed days
                          </p>
                        </div>

                        <div className="h-56 sm:h-64 w-full">
                          {symptomDistribution.length === 0 ? (
                            <div className="h-full flex items-center justify-center rounded-2xl border border-dashed border-[var(--card-border)] p-4 text-center text-[12.5px] text-[var(--text-muted)]">
                              No distribution data for this window.
                            </div>
                          ) : (
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart
                                data={symptomDistribution}
                                layout="vertical"
                                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                              >
                                <CartesianGrid {...MENO_GRID_PROPS} vertical horizontal={false} />
                                <XAxis
                                  type="number"
                                  domain={[0, 4]}
                                  ticks={[0, 1, 2, 3, 4]}
                                  tick={MENO_AXIS_TICK}
                                  axisLine={false}
                                  tickLine={false}
                                />
                                <YAxis
                                  type="category"
                                  dataKey="name"
                                  width={120}
                                  tick={{ fontSize: 11, fill: 'var(--text-primary)' }}
                                  axisLine={false}
                                  tickLine={false}
                                />
                                <Tooltip
                                  formatter={(val: any) => [`${Number(val).toFixed(2)} / 4`, 'Mean intensity']}
                                  contentStyle={MENO_TOOLTIP_CONTENT_STYLE}
                                  labelStyle={MENO_TOOLTIP_LABEL_STYLE}
                                  itemStyle={MENO_TOOLTIP_ITEM_STYLE}
                                />
                                <Bar
                                  dataKey="avg_intensity_across_assessed"
                                  fill="var(--primary)"
                                  radius={[0, 6, 6, 0]}
                                  barSize={15}
                                  isAnimationActive={false}
                                />
                              </BarChart>
                            </ResponsiveContainer>
                          )}
                        </div>
                      </section>
                    </div>
                  </div>
                )}

                {/* CHRONOLOGICAL TIMELINE SECTION */}
                {(timelineView === 'all' || timelineView === 'log') && (
                  <section className="mc-studio-card overflow-hidden" data-purpose="timeline-populated-feed">
                    {/* Card Header + Compact Category Filter Pills */}
                    <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h3 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                        Chronological Timeline
                      </h3>

                      <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                        {[
                          { id: 'all', label: `All (${nonAlertTimeline.length})` },
                          {
                            id: 'checkin',
                            label: `Check-Ins (${timelineEvents.filter((e) => e.type === 'checkin').length})`,
                          },
                          {
                            id: 'bleeding',
                            label: `Bleeding (${timelineEvents.filter((e) => e.type === 'bleeding').length})`,
                          },
                          {
                            id: 'lab',
                            label: `Labs (${timelineEvents.filter((e) => e.type === 'lab').length})`,
                          },
                          {
                            id: 'notes',
                            label: `Notes (${timelineEvents.filter((e) => e.type === 'doctor_note').length})`,
                          },
                        ].map((btn) => (
                          <button
                            key={btn.id}
                            type="button"
                            onClick={() => {
                              setFeedFilter(btn.id);
                              setTimelineLimit(TIMELINE_DEFAULT_LIMIT);
                            }}
                            className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-full text-[12px] font-medium whitespace-nowrap tabular-nums motion-safe:transition-colors cursor-pointer ${
                              feedFilter === btn.id
                                ? 'bg-[var(--primary)] text-[var(--text-on-accent)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
                            }`}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {visibleEvents.length === 0 ? (
                      <div className="p-8">
                        <EmptyState
                          compact
                          icon={<FileText className="w-5 h-5" aria-hidden="true" />}
                          title="No activity recorded in this category"
                          description="Daily symptom check-ins, bleeding logs, verified labs, and SOAP notes appear chronologically here."
                          action={
                            <button
                              type="button"
                              onClick={() => handleWindowChange(90)}
                              className="px-4 py-1.5 rounded-full text-[12px] font-semibold border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[var(--text-primary)] cursor-pointer"
                            >
                              Expand to 90-Day History
                            </button>
                          }
                        />
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--border-hairline)]">
                        {visibleEvents.map((event) => {
                          const isExpanded = Boolean(expandedTimelineIds[event.id]);

                          // 1. Clinical Alert Row (Zero border-l bar)
                          if (event.type === 'alert') {
                            const sev = String(event.severity_level || 'review').toLowerCase();
                            const isEmerg = sev === 'emergency' || sev === 'urgent' || sev === 'high';
                            const cleanDesc = sanitizeClinicalCopy(event.description);
                            const cleanWorkup = sanitizeClinicalCopy(event.recommended_action);

                            return (
                              <article key={event.id} className="px-5 sm:px-6 py-4 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums min-w-[54px]">
                                      {formatShortDateLabel(event.date)}
                                    </span>
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${
                                        isEmerg ? 'bg-[var(--blush-strong)]' : 'bg-[var(--butter-strong)]'
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                                      {event.title}
                                    </span>
                                    <span className="text-[11.5px] capitalize text-[var(--text-muted)]">
                                      {sev}
                                    </span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setScreeningSubTab('screening');
                                      setActiveProfileTab('screening');
                                    }}
                                    className="text-[12px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                                  >
                                    Screening →
                                  </button>
                                </div>

                                {cleanDesc && (
                                  <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                                    {cleanDesc}
                                  </p>
                                )}

                                {cleanWorkup && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTimelineIds((prev) => ({ ...prev, [event.id]: !prev[event.id] }))
                                    }
                                    className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <span>{isExpanded ? 'Hide workup' : 'Recommended workup'}</span>
                                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  </button>
                                )}

                                {isExpanded && cleanWorkup && (
                                  <p className="text-[12.5px] text-[var(--text-primary)] pt-1.5 border-t border-[var(--border-hairline)] leading-relaxed">
                                    {cleanWorkup}
                                  </p>
                                )}
                              </article>
                            );
                          }

                          // 2. Bleeding Log Row
                          if (event.type === 'bleeding') {
                            return (
                              <article key={event.id} className="px-5 sm:px-6 py-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                                  <div className="flex items-center gap-3">
                                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums min-w-[54px]">
                                      {formatShortDateLabel(event.date)}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                                      <Droplet className="w-3.5 h-3.5 text-[var(--blush-strong)]" aria-hidden="true" />
                                      <span>{event.status || 'Spotting'}</span>
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                                    <span>Duration {event.duration_days}d</span>
                                    <span className="text-[var(--card-border)]">·</span>
                                    <span>Pelvic pain {event.pelvic_pain_intensity || 0}/4</span>
                                    <span className="text-[var(--card-border)]">·</span>
                                    <span>Clots: {event.has_clots ? 'Yes' : 'None'}</span>
                                    {event.basal_body_temp && (
                                      <>
                                        <span className="text-[var(--card-border)]">·</span>
                                        <span>BBT {event.basal_body_temp}°C</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </article>
                            );
                          }

                          // 3. Lab Milestone Row (Unboxed inline analytes)
                          if (event.type === 'lab') {
                            return (
                              <article key={event.id} className="px-5 sm:px-6 py-4 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-3">
                                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums min-w-[54px]">
                                      {formatShortDateLabel(event.date)}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--text-primary)]">
                                      <FlaskConical className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                                      <span>{event.title}</span>
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setScreeningSubTab('labs');
                                      setActiveProfileTab('screening');
                                    }}
                                    className="text-[12px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                                  >
                                    Labs →
                                  </button>
                                </div>

                                {event.analytes?.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                                    {event.analytes.map((ana: any, idx: number) => (
                                      <React.Fragment key={idx}>
                                        {idx > 0 && <span className="text-[var(--card-border)]">·</span>}
                                        <span>
                                          <span className="text-[var(--text-primary)] font-medium">{ana.name}</span>{' '}
                                          {formatLabReading(ana.name, ana.value, ana.unit, doctorPrefs.labUnitSystem)}
                                        </span>
                                      </React.Fragment>
                                    ))}
                                  </div>
                                )}
                              </article>
                            );
                          }

                          // 4. Doctor SOAP Note Row (Unboxed clean layout)
                          if (event.type === 'doctor_note') {
                            return (
                              <article key={event.id} className="px-5 sm:px-6 py-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-3">
                                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums min-w-[54px]">
                                      {formatShortDateLabel(event.date)}
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--text-primary)]">
                                      <PenTool className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                                      <span>{event.title}</span>
                                    </span>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px] text-[var(--text-secondary)]">
                                  {event.subjective && (
                                    <p className="leading-relaxed">
                                      <strong className="text-[var(--text-primary)]">S:</strong> {event.subjective}
                                    </p>
                                  )}
                                  {event.objective && (
                                    <p className="leading-relaxed">
                                      <strong className="text-[var(--text-primary)]">O:</strong> {event.objective}
                                    </p>
                                  )}
                                  {event.assessment && (
                                    <p className="leading-relaxed">
                                      <strong className="text-[var(--text-primary)]">A:</strong> {event.assessment}
                                    </p>
                                  )}
                                  {event.plan && (
                                    <p className="leading-relaxed">
                                      <strong className="text-[var(--text-primary)]">P:</strong> {event.plan}
                                    </p>
                                  )}
                                </div>
                              </article>
                            );
                          }

                          // 5. Daily Check-In Row (Redesigned uncluttered row)
                          return renderCheckinRow(event, expandedTimelineIds, setExpandedTimelineIds, false);
                        })}
                      </div>
                    )}

                    {filteredFeed.length > timelineLimit && (
                      <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[12px]">
                        <span className="text-[var(--text-muted)] tabular-nums">
                          Showing {Math.min(timelineLimit, filteredFeed.length)} of {filteredFeed.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setTimelineLimit((prev) => prev + 12)}
                          className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          Show earlier ({filteredFeed.length - timelineLimit} more)
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </div>
            );
          })()}

          {/* =============================================================== */}
          {/* TAB 3: SCREENING & LABS (Unified with Clean Sub-Toggle)         */}
          {/* =============================================================== */}
          {activeProfileTab === 'screening' && (
            <div className="space-y-5">
              <SegmentedControl<ScreeningSubTab>
                size="sm"
                ariaLabel="Screening and labs sections"
                value={screeningSubTab}
                onChange={setScreeningSubTab}
                options={[
                  { value: 'screening', label: 'Screening', badge: screeningList.length },
                  { value: 'labs', label: 'Labs & Biomarkers', badge: labCount },
                ]}
              />

              {screeningSubTab === 'screening' ? (
                <>
                  {/* 30-Day Eligibility Progress — makes the chronic-screening gate explicit */}
                  <EligibilityProgressBanner
                    eligibility={diagnosticEligibility}
                    subjectLabel={patientName}
                  />

                  <section className="mc-studio-card p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-[var(--border-hairline)]">
                      <div>
                        <h3 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                          Differential Screening Patterns
                        </h3>
                        <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                          {totalCheckins}d logged · {labCount} verified labs ·{' '}
                          {formatStageLabel(diffData?.straw_stage || patientDetails?.straw_stage)}
                        </p>
                      </div>
                    </div>

                    {screeningList.length === 0 ? (
                      eligibilityLocked ? (
                        <EmptyState
                          compact
                          icon={<Activity className="w-5 h-5" aria-hidden="true" />}
                          title={`Chronic pattern screening unlocks at ${eligibilityRequiredDays} valid observation days`}
                          description={`${eligibilityValidDays} of ${eligibilityRequiredDays} complete observation days recorded so far. Chronic differential screening becomes available once this baseline is reached, so no chronic pattern can be ruled in or out yet. Acute safety red flags remain monitored from Day 1 and surface immediately in Priority Flags.`}
                        />
                      ) : (
                        <EmptyState
                          compact
                          title="No elevated screening patterns"
                          description="No differential patterns crossed the match threshold based on current telemetry and verified labs."
                        />
                      )
                    ) : (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {screeningList.map((cond: any) => {
                        const isCritical = cond.risk_tier === 'critical';
                        const isHigh = cond.risk_tier === 'high';
                        const isExpanded = Boolean(expandedScreeningIds[cond.condition_code]);

                        return (
                          <div key={cond.condition_code} className="py-4 first:pt-0 last:pb-0 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    isCritical
                                      ? 'bg-[var(--blush-strong)]'
                                      : isHigh
                                      ? 'bg-[var(--butter-strong)]'
                                      : 'bg-[var(--sage-strong)]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <span className="text-[14px] font-semibold text-[var(--text-primary)] block">
                                    {cond.condition_name}
                                  </span>
                                  <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
                                    {cond.category}
                                    {(cond.evaluated_at || cond.recorded_at || cond.date || diffData?.evaluated_at) && (
                                      <>
                                        {' '}
                                        ·{' '}
                                        {String(
                                          cond.evaluated_at || cond.recorded_at || cond.date || diffData?.evaluated_at
                                        ).slice(0, 10)}
                                      </>
                                    )}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <StatusPill
                                  tone={isCritical ? 'urgent' : isHigh ? 'caution' : 'positive'}
                                >
                                  {isCritical ? 'Urgent Workup' : isHigh ? 'Review Suggested' : 'Monitor'}
                                </StatusPill>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedScreeningIds((prev) => ({
                                      ...prev,
                                      [cond.condition_code]: !prev[cond.condition_code],
                                    }))
                                  }
                                  className="px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <span>{isExpanded ? 'Hide' : 'Details'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="pl-4 pt-2 border-t border-[var(--border-hairline)] space-y-2.5 text-[12.5px]">
                                {cond.matching_criteria_met?.length > 0 && (
                                  <div className="space-y-1">
                                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                                      Matched Criteria
                                    </span>
                                    <ul className="text-[var(--text-secondary)] list-disc list-inside space-y-0.5">
                                      {cond.matching_criteria_met.map((crit: string, idx: number) => (
                                        <li key={idx}>{crit}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {cond.recommended_workup && (
                                  <p className="text-[var(--text-primary)] leading-relaxed">
                                    <strong className="font-semibold text-[var(--primary)]">Workup: </strong>
                                    {sanitizeClinicalCopy(cond.recommended_workup)}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  </section>
                </>
              ) : (
                <section className="mc-studio-card p-6 space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[var(--border-hairline)]">
                    <div>
                      <h3 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                        Verified Laboratory Analytes
                      </h3>
                      <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                        {labCount} verified on file
                      </p>
                    </div>
                    <StatusPill tone="neutral" className="text-[11px]">
                      {doctorPrefs.labUnitSystem === 'si' ? 'SI International' : 'Conventional US'}
                    </StatusPill>
                  </div>

                  {verifiedLabEntries.length === 0 && labReports.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
                      title="No lab reports on file"
                      description="Uploaded and verified hormone, thyroid, and metabolic analytes will appear here."
                    />
                  ) : (
                    <div className="space-y-5">
                      {verifiedLabEntries.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                          {verifiedLabEntries.map(([name, val]: [string, any]) => (
                            <div
                              key={name}
                              className="py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3"
                            >
                              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                                {name}
                              </span>
                              <span className="text-[14.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                                {formatLabReading(name, val, undefined, doctorPrefs.labUnitSystem)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {labReports.length > 0 && (
                        <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
                          <button
                            type="button"
                            onClick={() => setShowLabFiles((v) => !v)}
                            className="w-full flex items-center justify-between text-[13px] font-semibold text-[var(--text-primary)] hover:text-[var(--primary)] cursor-pointer"
                          >
                            <span>Uploaded Diagnostic Files ({labReports.length})</span>
                            <span className="inline-flex items-center gap-1 text-[12px] text-[var(--text-muted)] font-medium">
                              <span>{showLabFiles ? 'Hide' : 'Show'}</span>
                              {showLabFiles ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </span>
                          </button>

                          {showLabFiles && (
                            <div className="divide-y divide-[var(--border-hairline)]">
                              {labReports.map((report: any) => (
                                <div
                                  key={report.id}
                                  className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3 text-[13px]"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <FileText className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                                    <div className="min-w-0">
                                      <span className="font-medium text-[var(--text-primary)] block truncate">
                                        {report.file_name}
                                      </span>
                                      <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                                        {report.report_date}
                                      </span>
                                    </div>
                                  </div>
                                  <StatusPill
                                    tone={report.status === 'verified' ? 'positive' : 'caution'}
                                    dot
                                    className="capitalize"
                                  >
                                    {report.status}
                                  </StatusPill>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: CARE PLAN & NOTES (SOAP Notes + HRT Protocol Advisor)    */}
          {/* =============================================================== */}
          {activeProfileTab === 'care_plan' && (
            <div className="space-y-5">
              <SegmentedControl<CarePlanSubTab>
                size="sm"
                ariaLabel="Care plan sections"
                value={carePlanSubTab}
                onChange={setCarePlanSubTab}
                options={[
                  { value: 'soap', label: 'SOAP Notes', badge: clinicalNotes.length },
                  { value: 'hrt', label: 'HRT Advisor' },
                ]}
              />

              {carePlanSubTab === 'soap' ? (
                <section className="mc-studio-card p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                    <div>
                      <h3 className="font-sans text-[15.5px] font-semibold text-[var(--text-primary)]">
                        Clinician SOAP Notes
                      </h3>
                      <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                        {clinicalNotes.length} {clinicalNotes.length === 1 ? 'note' : 'notes'} on record
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsAddingNote(!isAddingNote)}
                      className="h-9 inline-flex items-center gap-1.5 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold motion-safe:transition-colors self-start sm:self-auto cursor-pointer"
                    >
                      {isAddingNote ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{isAddingNote ? 'Cancel' : 'New SOAP Note'}</span>
                    </button>
                  </div>

                  {/* SOAP Composer */}
                  {isAddingNote && (
                    <form
                      onSubmit={handleSaveNote}
                      className="pb-5 border-b border-[var(--border-hairline)] space-y-4"
                    >
                      {doctorPrefs.soapTemplates.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                            Quick-Insert SOAP Snippets
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {doctorPrefs.soapTemplates.map((tpl) => (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => handleApplySoapTemplate(tpl)}
                                className="px-3 py-1 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--accent-wash)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[11.5px] font-medium text-[var(--text-primary)] hover:text-[var(--primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                              >
                                + {tpl.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12.5px]">
                        <div>
                          <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                            Subjective (S)
                          </label>
                          <textarea
                            rows={3}
                            value={subjective}
                            onChange={(e) => setSubjective(e.target.value)}
                            placeholder="Patient reports nocturnal hot flashes with insomnia…"
                            className="w-full p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                            Objective (O)
                          </label>
                          <textarea
                            rows={3}
                            value={objective}
                            onChange={(e) => setObjective(e.target.value)}
                            placeholder="Vitals: BP 118/76, HR 72. Serum E2 nadir 18 pg/mL…"
                            className="w-full p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                            Assessment (A)
                          </label>
                          <textarea
                            rows={3}
                            value={assessment}
                            onChange={(e) => setAssessment(e.target.value)}
                            placeholder="Late perimenopause transition with vasomotor exacerbation…"
                            className="w-full p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                            Plan (P)
                          </label>
                          <textarea
                            rows={3}
                            value={plan}
                            onChange={(e) => setPlan(e.target.value)}
                            placeholder="Titrate micronized progesterone to 200mg nightly. Follow up in 30 days…"
                            className="w-full p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsAddingNote(false)}
                          className="px-4 py-2 rounded-full border border-[var(--card-border)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSavingNote}
                          className="px-5 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isSavingNote ? 'Saving…' : 'Sign & Save Note'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Hairline-Divided Notes List */}
                  {clinicalNotes.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<PenTool className="w-5 h-5" aria-hidden="true" />}
                      title="No SOAP notes yet"
                      description="Document clinical assessments, visit findings, and treatment plans here."
                    />
                  ) : (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {clinicalNotes.map((note) => (
                        <article key={note.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5 text-[13px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {note.doctor_name || 'Attending Clinician'}
                            </span>
                            <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                              {note.created_at}
                            </span>
                          </div>
                          {note.content ? (
                            <p className="text-[var(--text-primary)] leading-relaxed">{note.content}</p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[var(--text-secondary)]">
                              {note.subjective && (
                                <p className="leading-relaxed">
                                  <strong className="text-[var(--text-primary)]">S:</strong> {note.subjective}
                                </p>
                              )}
                              {note.objective && (
                                <p className="leading-relaxed">
                                  <strong className="text-[var(--text-primary)]">O:</strong> {note.objective}
                                </p>
                              )}
                              {note.assessment && (
                                <p className="leading-relaxed">
                                  <strong className="text-[var(--text-primary)]">A:</strong> {note.assessment}
                                </p>
                              )}
                              {note.plan && (
                                <p className="leading-relaxed whitespace-pre-line">
                                  <strong className="text-[var(--text-primary)]">P:</strong> {note.plan}
                                </p>
                              )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              ) : (
                <HrtProtocolAdvisor
                  patient={patientDetails}
                  patientDetails={patientDetails}
                  onApplyProtocolToSoap={(planText) => {
                    setPlan((prev) => (prev ? `${prev}\n\n${planText}` : planText));
                    setCarePlanSubTab('soap');
                    setIsAddingNote(true);
                  }}
                />
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 5: MESSAGES (Embedded DoctorChatHub)                        */}
          {/* =============================================================== */}
          {activeProfileTab === 'messages' && (
            <DoctorChatHub
              patients={patientDetails ? [patientDetails] : []}
              defaultPatientId={patientId}
              refreshKey={refreshKey}
              onThreadRead={onMutated}
              onMutated={onMutated}
              compactEmbedded
            />
          )}
          </PageTransitionContainer>
        </div>
      </div>

      {/* =================================================================== */}
      {/* FULL PATIENT DETAILS SLIDE DRAWER (Personal Information)            */}
      {/* =================================================================== */}
      <SlideDrawer
        open={isDetailsDrawerOpen}
        onClose={() => setIsDetailsDrawerOpen(false)}
        title={patientName}
        subtitle={`${patientAge != null ? `${patientAge} yrs · ` : ''}${strawStage} · MRN #${patientId
          .substring(0, 8)
          .toUpperCase()}`}
        widthClassName="sm:max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-[var(--text-muted)]">
              Demographics, baseline &amp; clinical history
            </span>
            <button
              type="button"
              onClick={() => {
                const allOpen = personalSections.every((s) => expandedPersonalSections[s.id]);
                const nextState: Record<string, boolean> = {};
                personalSections.forEach((s) => {
                  nextState[s.id] = !allOpen;
                });
                setExpandedPersonalSections(nextState);
              }}
              className="text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
            >
              {personalSections.every((s) => expandedPersonalSections[s.id])
                ? 'Collapse all'
                : 'Expand all'}
            </button>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {personalSections.map((sec) => {
              const isOpen = Boolean(expandedPersonalSections[sec.id]);
              return (
                <div key={sec.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPersonalSections((prev) => ({
                        ...prev,
                        [sec.id]: !prev[sec.id],
                      }))
                    }
                    aria-expanded={isOpen}
                    className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:text-[var(--primary)] transition-colors cursor-pointer"
                  >
                    <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {sec.title}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="pb-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
                      {sec.rows.map((row) => (
                        <div key={row.label} className="space-y-0.5">
                          <div className="text-[11px] font-medium text-[var(--text-muted)]">
                            {row.label}
                          </div>
                          <div className="text-[13px] font-medium text-[var(--text-primary)] tabular-nums break-words">
                            {row.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </SlideDrawer>

      {/* Telehealth Live Consultation Room */}
      <TelehealthConsultationRoom
        open={isTelehealthLiveOpen}
        patient={patientDetails}
        labReports={labReports}
        overviewData={patientOverview}
        alerts={alertsList}
        medications={activeMedsList}
        onNoteSaved={loadProfileData}
        onClose={() => setIsTelehealthLiveOpen(false)}
      />
    </div>
  );
};
