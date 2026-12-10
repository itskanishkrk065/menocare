import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Video,
  FileText,
  Download,
  Sparkles,
  Activity,
  PenTool,
  AlertTriangle,
  CheckCircle2,
  Droplet,
  FlaskConical,
  MessageSquare,
  Plus,
  ShieldAlert,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  Clock,
  Heart,
  Calendar,
  X,
  Stethoscope,
  Pill,
  Info,
  User,
  LayoutGrid,
  MoreVertical,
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
import type { PatientOverviewResponse, ReportingPeriodDays } from '../../types/patientOverview';
import { SymptomTrendsChart } from '../patient/SymptomTrendsChart';
import { HrtProtocolAdvisor } from './HrtProtocolAdvisor';
import { TelehealthConsultationRoom } from './TelehealthConsultationRoom';
import { DoctorChatHub } from './DoctorChatHub';

interface PatientProfileViewProps {
  patientId: string;
  patientsList?: any[];
  onSelectPatient?: (patientId: string) => void;
  onBack: () => void;
  onScheduleMeeting: (patientId: string) => void;
}

const PROFILE_TYPE = {
  sectionTitle: 'font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]',
  rowTitle: 'font-sans text-[14px] font-semibold text-[var(--text-primary)]',
  body: 'font-sans text-[13px] font-normal leading-relaxed text-[var(--text-secondary)]',
  meta: 'font-sans text-xs font-normal text-[var(--text-muted)] tabular-nums',
  pill: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium',
} as const;

const TIMELINE_DEFAULT_LIMIT = 12;

const SYMPTOM_CODE_LABELS: Record<string, string> = {
  VM_HF: 'Hot Flashes',
  VM_NS: 'Night Sweats',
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

function formatSymptomLabel(rawLabel?: string, rawCode?: string): string {
  const key = (rawCode || rawLabel || '').trim().toUpperCase();
  if (SYMPTOM_CODE_LABELS[key]) return SYMPTOM_CODE_LABELS[key];
  const label = (rawLabel || rawCode || '').trim();
  if (/^[A-Z]{2}_[A-Z]{2}$/.test(label)) {
    return label.replace('_', ' ');
  }
  return label;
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
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getMonth()]} ${d.getDate()}`;
}

export const PatientProfileView: React.FC<PatientProfileViewProps> = ({
  patientId,
  patientsList,
  onSelectPatient,
  onBack,
  onScheduleMeeting,
}) => {
  const [activeProfileTab, setActiveProfileTab] = useState<
    'overview' | 'feed' | 'charts' | 'differentials' | 'labs' | 'notes' | 'hrt_advisor' | 'messages' | 'personal_info'
  >('overview');
  const [isTelehealthLiveOpen, setIsTelehealthLiveOpen] = useState(false);

  const [patientDetails, setPatientDetails] = useState<any | null>(null);
  const [patientOverview, setPatientOverview] = useState<PatientOverviewResponse | null>(null);
  const [chartsData, setChartsData] = useState<any | null>(null);
  const [diffData, setDiffData] = useState<any | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [clinicalNotes, setClinicalNotes] = useState<any[]>([]);
  const [labReports, setLabReports] = useState<any[]>([]);
  const [aiReport, setAiReport] = useState<any | null>(null);
  const [windowDays, setWindowDays] = useState<number>(30);
  const [showScoreInfo, setShowScoreInfo] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [feedFilter, setFeedFilter] = useState<string>('all');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  // SOAP Composer state
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [subjective, setSubjective] = useState('');
  const [objective, setObjective] = useState('');
  const [assessment, setAssessment] = useState('');
  const [plan, setPlan] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Clinical Attention Alert Acknowledged State & Progressive Disclosure
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState<Record<string, boolean>>({});
  const [expandedFlagIds, setExpandedFlagIds] = useState<Record<string, boolean>>({});
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<Record<string, boolean>>({});
  const [expandedScreeningIds, setExpandedScreeningIds] = useState<Record<string, boolean>>({});
  const [showLabFiles, setShowLabFiles] = useState(false);
  const [showIdentityMenu, setShowIdentityMenu] = useState(false);
  const [mobileIdentityExpanded, setMobileIdentityExpanded] = useState(false);
  const [isFullTimelineExpanded, setIsFullTimelineExpanded] = useState(true);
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

  useEffect(() => {
    // BUG-007 Fix: Reset all transient patient-specific states to prevent data leaks across patient switches
    setActiveProfileTab('overview');
    setAiReport(null);
    setIsAddingNote(false);
    setSubjective('');
    setObjective('');
    setAssessment('');
    setPlan('');
    setFeedFilter('all');
    setAcknowledgedAlerts({});
    setExpandedFlagIds({});
    setExpandedTimelineIds({});
    setExpandedScreeningIds({});
    setExpandedOverviewCheckins({});
    setShowLabFiles(false);
    setShowIdentityMenu(false);
    setMobileIdentityExpanded(false);
    setIsFullTimelineExpanded(true);
    setTimelineLimit(TIMELINE_DEFAULT_LIMIT);
    loadAllPatientData(windowDays);
  }, [patientId]);

  const loadAllPatientData = async (days: number) => {
    setIsLoading(true);
    const overviewDays: ReportingPeriodDays =
      days === 7 || days === 30 || days === 60 || days === 90 ? days : 90;
    const todayISO = getLocalTodayISO();
    try {
      const [patientsList, overview, charts, diff, timeline, notes, labs] = await Promise.all([
        api.listAuthorizedPatients().catch(() => []),
        api.getPatientOverview(overviewDays, { patientId, clientDate: todayISO }).catch(() => null),
        api.getCharts(days, patientId, { clientDate: todayISO }).catch(() => null),
        api.getDifferential(patientId).catch(() => null),
        api.getPatientTimeline(patientId).catch(() => []),
        api.listPatientNotes(patientId).catch(() => []),
        api.listLabReports(patientId).catch(() => []),
      ]);

      const matched = patientsList.find((p: any) => (p.patient_id || p.id) === patientId);
      setPatientDetails(matched || null);
      setPatientOverview(overview);
      setChartsData(charts);
      setDiffData(diff);
      setTimelineEvents(timeline);
      setClinicalNotes(notes);
      setLabReports(labs);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleWindowChange = async (days: number) => {
    setWindowDays(days);
    const overviewDays: ReportingPeriodDays =
      days === 7 || days === 30 || days === 60 || days === 90 ? days : 90;
    const todayISO = getLocalTodayISO();
    try {
      const [overview, charts] = await Promise.all([
        api.getPatientOverview(overviewDays, { patientId, clientDate: todayISO }).catch(() => null),
        api.getCharts(days, patientId, { clientDate: todayISO }).catch(() => null),
      ]);
      if (overview) setPatientOverview(overview);
      if (charts) setChartsData(charts);
    } catch (err) {
      console.error(err);
    }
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
    } catch (err: any) {
      alert(err.message || 'Failed to save clinical note.');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleGenerateSummary = async () => {
    setIsGeneratingAi(true);
    try {
      const res = await api.generateSummary(windowDays, patientId);
      setAiReport(res);
    } catch (err: any) {
      alert(err.message || 'Failed to generate AI summary.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleDownloadPdf = () => {
    const url = api.downloadPdfUrl(windowDays, patientId);
    window.open(url, '_blank');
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
      <div className="p-20 text-center text-xs text-[var(--text-muted)] space-y-3 font-sans">
        <Activity className="w-8 h-8 text-[var(--primary)] animate-pulse mx-auto" />
        <p className="font-medium text-sm text-[var(--text-primary)]">
          Loading Comprehensive Patient Profile & Longitudinal Telemetry...
        </p>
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
  const burdenDelta = patientOverview?.overall_summary?.burden_delta ?? null;
  const burdenDirection = patientOverview?.overall_summary?.direction ?? 'insufficient_data';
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
  const symptomDistribution = (patientOverview?.symptom_ranking ?? []).slice(0, 8);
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
  const labCount =
    Object.keys(diffData?.verified_labs_used || {}).length || labReports.length;
  const urgentAlertCount = alertsList.filter((a: any) =>
    ['emergency', 'urgent', 'high'].includes(String(a.severity_level || '').toLowerCase())
  ).length;
  const sortedAlerts = [...alertsList].sort((a, b) => {
    const rank = (s?: string) => {
      const v = String(s || '').toLowerCase();
      if (v === 'emergency') return 3;
      if (v === 'urgent' || v === 'high') return 2;
      return 1;
    };
    return rank(b.severity_level) - rank(a.severity_level);
  });
  const activeMeds = Array.isArray(patientDetails?.current_medications)
    ? patientDetails.current_medications.filter(Boolean).join(', ')
    : patientDetails?.current_medications || '';

  return (
    <div className="space-y-5 font-sans text-[var(--text-primary)] pb-16">
      {/* ========================================================================= */}
      {/* 1. TOP ACTION BAR                                                         */}
      {/* ========================================================================= */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3" data-purpose="patient-top-actions">
        <div className="flex items-center">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] group motion-safe:transition-colors"
          >
            <span className="w-8 h-8 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] group-hover:bg-[var(--surface-soft)]">
              <ArrowLeft className="w-4 h-4" />
            </span>
            <span>Patient Profile</span>
          </button>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsTelehealthLiveOpen(true)}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-full bg-[var(--primary)] hover:opacity-90 text-[var(--text-on-accent)] text-xs font-semibold motion-safe:transition-opacity"
          >
            <Video className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Launch Telehealth</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateSummary}
            disabled={isGeneratingAi}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-soft)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-medium motion-safe:transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>{isGeneratingAi ? 'Synthesizing…' : 'AI Summary'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-soft)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-medium motion-safe:transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Passport PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveProfileTab('notes');
              setIsAddingNote(true);
            }}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full bg-[var(--card-bg)] hover:border-[var(--primary)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-medium motion-safe:transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Post Note</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. EDITORIAL CLINICAL WORKSPACE (Left Identity + Right Workspace)         */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Vertically Oriented Patient Identity Panel */}
        <aside
          className="lg:col-span-3 lg:sticky lg:top-6 bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] overflow-hidden relative"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.04)' }}
          data-purpose="patient-identity-panel"
        >
          {/* Mobile Collapsible Summary Header */}
          <div className="lg:hidden px-5 py-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-serif text-[26px] font-normal text-[var(--text-primary)] leading-tight truncate">
                {patientName}
              </h1>
              <div className="flex items-center gap-2 mt-1 text-xs text-[var(--text-secondary)]">
                {patientAge != null && <span>{patientAge} yrs</span>}
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--sage-fill)] text-[var(--sage-text)]">
                  {strawStage}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileIdentityExpanded((v) => !v)}
              aria-expanded={mobileIdentityExpanded}
              aria-label="Toggle patient dossier details"
              className="p-2 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-[var(--text-secondary)]"
            >
              {mobileIdentityExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div className={`${mobileIdentityExpanded ? 'block' : 'hidden'} lg:block p-5 sm:p-6 pb-16 space-y-5 relative z-10`}>
            {/* Top Medallion + Subtle Contextual Menu */}
            <div className="flex items-start justify-between">
              <div className="w-16 h-16 rounded-full bg-[var(--surface-soft)] border border-[var(--card-border)] flex items-center justify-center text-[var(--primary)]">
                <svg className="w-8 h-8" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                  <path d="M16 27V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M16 18C12 18 9 15 9 11C13 11 16 14 16 18Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M16 14C20 14 23 11 23 7C19 7 16 10 16 14Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowIdentityMenu((v) => !v)}
                  aria-label="Patient dossier actions"
                  aria-expanded={showIdentityMenu}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)] transition-colors"
                >
                  <MoreVertical className="w-4 h-4" aria-hidden="true" />
                </button>
                {showIdentityMenu && (
                  <div className="absolute right-0 mt-1 w-48 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-lg py-1.5 z-20 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowIdentityMenu(false);
                        setActiveProfileTab('personal_info');
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] text-[var(--text-primary)] font-medium"
                    >
                      View Personal Information
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowIdentityMenu(false);
                        setActiveProfileTab('feed');
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] text-[var(--text-primary)] font-medium"
                    >
                      Open Full Timeline
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowIdentityMenu(false);
                        onScheduleMeeting(patientId);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] text-[var(--primary)] font-medium"
                    >
                      Schedule Consultation
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Editorial Patient Name, Age & Stage */}
            <div className="space-y-2">
              <h1 className="hidden lg:block font-serif text-[27px] xl:text-[29px] font-normal text-[var(--text-primary)] tracking-[-0.015em] leading-[1.15]">
                {patientName}
              </h1>
              <div className="hidden lg:block text-[13px] font-medium text-[var(--text-secondary)]">
                {patientAge != null ? `${patientAge} yrs` : 'Age not recorded'}
              </div>
              <div className="hidden lg:flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--sage-fill)] text-[var(--sage-text)]">
                  {strawStage}
                </span>
                {hasCritical && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--blush-fill)] text-[var(--blush-text)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)]" aria-hidden="true" />
                    Priority
                  </span>
                )}
              </div>
            </div>

            <div className="border-t border-[var(--card-border)] pt-4 space-y-4">
              <div className="flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-[var(--text-muted)] mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">MRN</div>
                  <div className="text-[13px] font-mono text-[var(--text-primary)] mt-0.5">
                    #{patientId.substring(0, 8).toUpperCase()}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Pill className="w-4 h-4 text-[var(--text-muted)] mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">Protocol</div>
                  <div className="text-[13px] text-[var(--text-primary)] leading-snug mt-0.5">
                    {activeMeds || 'No active medications recorded'}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-[var(--text-muted)] mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">Amenorrhea</div>
                  <div className="text-[13px] text-[var(--text-primary)] tabular-nums mt-0.5">
                    {patientDetails?.surgical_history?.amenorrhea_days != null
                      ? `${patientDetails.surgical_history.amenorrhea_days} days`
                      : 'Not recorded'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Subtle Botanical Wash at Bottom of Left Panel */}
          <div
            className="hidden lg:block absolute inset-x-0 bottom-0 h-24 pointer-events-none opacity-45"
            aria-hidden="true"
            style={{
              background: 'linear-gradient(180deg, transparent 0%, var(--sage-fill) 100%)',
            }}
          />
        </aside>

        {/* RIGHT: Clinical Navigation + Active Workspace */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {/* 8-Tab Clinical Navigation (Exact Order, Personal Information Final) */}
          <nav
            className="overflow-x-auto custom-scrollbar pb-1"
            aria-label="Patient clinical sections"
            data-purpose="clinical-module-tabs"
          >
            <div
              className="flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap min-w-max"
              role="tablist"
            >
              {[
                { id: 'overview', label: 'Overview', icon: LayoutGrid },
                { id: 'feed', label: 'Timeline', icon: FileText },
                { id: 'charts', label: 'Trends', icon: Activity },
                { id: 'differentials', label: 'Screening', icon: ShieldAlert },
                { id: 'labs', label: 'Labs', icon: FlaskConical },
                { id: 'notes', label: 'SOAP Notes', icon: PenTool },
                { id: 'messages', label: 'Messages', icon: MessageSquare },
                { id: 'personal_info', label: 'Personal Information', icon: User },
              ].map((tab: any) => {
                const Icon = tab.icon;
                const isActive = activeProfileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      if (tab.id === 'feed') setIsFullTimelineExpanded(true);
                      setActiveProfileTab(tab.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full motion-safe:transition-colors ${
                      isActive
                        ? 'bg-[var(--sage-fill)] text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`} aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* OVERVIEW TAB: Centre Clinical Attention + Right Latest Symptom Updates */}
          {activeProfileTab === 'overview' && (() => {
            const nonAlertTimeline = timelineEvents.filter((e) => e.type !== 'alert');
            const latestTwoCheckins = timelineEvents.filter((e) => e.type === 'checkin').slice(0, 2);

            return (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* CENTRE: Clinical Attention & Priority Flags */}
                <section
                  className="xl:col-span-7 bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] overflow-hidden"
                  style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.04)' }}
                  data-purpose="clinical-attention-panel"
                >
                  <div className="px-5 py-4 border-b border-[var(--card-border)] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                      <h2 className="font-serif text-[18px] font-normal text-[var(--text-primary)] leading-snug">
                        Clinical Attention &amp; Priority Flags
                      </h2>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--card-border)] text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                      {sortedAlerts.length === 0
                        ? 'All clear'
                        : `${sortedAlerts.length} active · ${urgentAlertCount} urgent`}
                    </span>
                  </div>

                  {sortedAlerts.length === 0 ? (
                    <div className="px-5 py-5 flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
                      <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <span>No unreviewed clinical priority flags for this patient.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--card-border)]">
                      {sortedAlerts.map((al: any) => {
                        const sev = String(al.severity_level || 'review').toLowerCase();
                        const isUrgent = sev === 'emergency' || sev === 'urgent' || sev === 'high';
                        const isExpanded = Boolean(expandedFlagIds[al.id]);
                        const isAck = Boolean(acknowledgedAlerts[al.id] || al.is_acknowledged_by_doctor);
                        const cleanEvidence = sanitizeClinicalCopy(al.evidence_summary || al.description);
                        const cleanWorkup = sanitizeClinicalCopy(al.recommended_action);

                        return (
                          <div
                            key={al.id}
                            className={`px-5 py-4 border-l-[3px] ${
                              isUrgent ? 'border-l-[var(--blush-strong)]' : 'border-l-[var(--butter-strong)]'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 mt-1.5 sm:mt-0 ${
                                    isUrgent ? 'bg-[var(--blush-strong)]' : 'bg-[var(--butter-strong)]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="text-[14px] font-medium text-[var(--text-primary)] leading-snug">
                                  {al.condition_name}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase shrink-0 ${
                                    isUrgent
                                      ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                                      : 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                                  }`}
                                >
                                  {sev}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedFlagIds((prev) => ({ ...prev, [al.id]: !prev[al.id] }))
                                  }
                                  className="px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)] inline-flex items-center gap-1"
                                >
                                  <span>{isExpanded ? 'Hide' : 'Details'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setActiveProfileTab('differentials')}
                                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)] text-[var(--text-primary)]"
                                >
                                  Screening
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setAcknowledgedAlerts((prev) => ({ ...prev, [al.id]: true }))
                                  }
                                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                                    isAck
                                      ? 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                                      : 'bg-[var(--primary)] text-[var(--text-on-accent)] hover:opacity-90'
                                  }`}
                                >
                                  {isAck ? 'Acknowledged' : 'Acknowledge'}
                                </button>
                              </div>
                            </div>

                            {isExpanded && (cleanEvidence || cleanWorkup) && (
                              <div className="mt-3 p-3.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] space-y-2 text-[13px]">
                                {cleanEvidence && (
                                  <p className="text-[var(--text-secondary)] leading-relaxed">{cleanEvidence}</p>
                                )}
                                {cleanWorkup && (
                                  <p className="text-[var(--text-primary)] leading-relaxed">
                                    <strong className="font-semibold text-[var(--primary)]">Recommended Workup: </strong>
                                    {cleanWorkup}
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

                {/* RIGHT: Latest Symptom Updates (2 Most Recent Check-Ins) */}
                <section
                  className="xl:col-span-5 bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] overflow-hidden"
                  style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.04)' }}
                  data-purpose="latest-symptom-updates"
                >
                  <div className="px-5 py-4 border-b border-[var(--card-border)] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                    <h2 className="font-serif text-[18px] font-normal text-[var(--text-primary)] leading-snug">
                      Latest Symptom Updates
                    </h2>
                  </div>

                  {latestTwoCheckins.length === 0 ? (
                    <div className="px-5 py-6 text-[13px] text-[var(--text-secondary)]">
                      No daily symptom check-ins recorded yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--card-border)]">
                      {latestTwoCheckins.map((event) => {
                        const isExpanded = Boolean(expandedOverviewCheckins[event.id]);
                        const symptomsList: any[] = event.symptoms || [];
                        const activeSymptoms = symptomsList.filter((s: any) => (s.intensity ?? 0) > 0);
                        const defaultSymptoms = (activeSymptoms.length > 0 ? activeSymptoms : symptomsList).slice(0, 3);
                        const visibleSymptoms = isExpanded ? symptomsList : defaultSymptoms;
                        const hiddenCount = Math.max(0, symptomsList.length - defaultSymptoms.length);
                        const hasNotes = Boolean(event.patient_notes?.length);

                        return (
                          <div key={event.id} className="px-5 py-4 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
                                {event.date}
                              </span>
                              <div className="flex items-center gap-2">
                                {event.max_severity != null && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                                      event.max_severity >= 3
                                        ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                                        : event.max_severity >= 2
                                        ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                                        : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                                    }`}
                                  >
                                    Peak {event.max_severity}/4
                                  </span>
                                )}
                                {(hiddenCount > 0 || hasNotes) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedOverviewCheckins((prev) => ({
                                        ...prev,
                                        [event.id]: !prev[event.id],
                                      }))
                                    }
                                    className="text-[11px] font-medium text-[var(--primary)] hover:underline"
                                  >
                                    {isExpanded ? 'Less' : `+${hiddenCount || 1}`}
                                  </button>
                                )}
                              </div>
                            </div>

                            {visibleSymptoms.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {visibleSymptoms.map((s: any) => (
                                  <span
                                    key={s.code}
                                    className={`text-[12px] px-2.5 py-0.5 rounded-lg font-medium ${
                                      s.intensity >= 3
                                        ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                                        : s.intensity >= 2
                                        ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                                        : s.intensity >= 1
                                        ? 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                                        : 'bg-[var(--surface-soft)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    {formatSymptomLabel(s.label, s.code)} · <strong className="tabular-nums">{s.intensity}</strong>
                                  </span>
                                ))}
                              </div>
                            )}

                            {isExpanded && hasNotes && (
                              <div className="p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)] italic">
                                {event.patient_notes.map((note: string, idx: number) => (
                                  <p key={idx}>&ldquo;{note}&rdquo;</p>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {nonAlertTimeline.length > 0 && (
                    <div className="px-5 py-3 bg-[var(--surface-soft)]/50 border-t border-[var(--card-border)]">
                      <button
                        type="button"
                        onClick={() => {
                          setIsFullTimelineExpanded(true);
                          setActiveProfileTab('feed');
                        }}
                        className="w-full py-1.5 rounded-xl text-xs font-semibold text-[var(--text-primary)] bg-[var(--surface-soft)] hover:bg-[var(--sage-fill)] border border-[var(--card-border)] inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <span>View full timeline ({nonAlertTimeline.length} records)</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </section>
              </div>
            );
          })()}

      {/* AI Clinical Summary Banner (if generated) */}
      {aiReport && (
        <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--accent-border)] shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-teal-dark text-ivory flex items-center justify-center shadow-warm-sm">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-charcoal font-serif">Clinical Summary & Doctor's Notes</h3>
                <p className="text-xs text-charcoal-muted">
                  {aiReport.is_fallback_template
                    ? 'Structured Clinical Synthesis'
                    : 'AI-Assisted Clinical Summary (Doctor Review Required)'}
                </p>
              </div>
            </div>

            <span className="text-xs bg-[var(--accent-soft)] text-[var(--primary)] font-medium px-2.5 py-1 rounded-full border border-[var(--accent-border)]">
              Verified Clinical Synthesis
            </span>
          </div>

          <p className="text-xs text-charcoal leading-relaxed font-medium">
            {aiReport.ai_summary?.executive_overview}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div className="bg-[var(--surface-soft)] p-4 rounded-xl border border-[var(--card-border)]">
              <span className="text-xs font-bold text-charcoal uppercase tracking-wider block mb-2">Primary Symptom Drivers</span>
              <div className="space-y-2">
                {aiReport.ai_summary?.primary_symptom_drivers?.map((d: any, idx: number) => (
                  <div key={idx} className="text-xs text-charcoal-muted">
                    <span className="font-semibold text-charcoal">• {d.symptom_name} ({d.clinical_trajectory}):</span> {d.narrative}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[var(--surface-soft)] p-4 rounded-xl border border-[var(--card-border)]">
              <span className="text-xs font-bold text-charcoal uppercase tracking-wider block mb-2">Clinical Recommendations</span>
              <ul className="space-y-1.5 text-xs text-charcoal-muted list-disc list-inside">
                {aiReport.ai_summary?.pertinent_clinical_recommendations?.map((rec: string, idx: number) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: SOCIAL HEALTH TIMELINE FEED (Latest 2 Check-Ins by Default)        */}
      {/* ========================================================================= */}
      {activeProfileTab === 'feed' && (() => {
        const nonAlertTimeline = timelineEvents.filter((e) => e.type !== 'alert');
        const latestTwoCheckins = timelineEvents.filter((e) => e.type === 'checkin').slice(0, 2);
        const visibleEvents = isFullTimelineExpanded
          ? filteredFeed.slice(0, timelineLimit)
          : latestTwoCheckins;
        const hiddenTimelineCount = Math.max(0, nonAlertTimeline.length - latestTwoCheckins.length);

        return (
        <div className="space-y-3.5">
          {/* Filter Strip only shown when Full Timeline is expanded */}
          {isFullTimelineExpanded && (
            <section className="flex flex-wrap items-center justify-between gap-2 pb-1" data-purpose="filter-and-post-bar">
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
                {[
                  { id: 'all', label: `All (${nonAlertTimeline.length})` },
                  { id: 'checkin', label: `Check-Ins (${timelineEvents.filter((e) => e.type === 'checkin').length})` },
                  { id: 'bleeding', label: `Bleeding (${timelineEvents.filter((e) => e.type === 'bleeding').length})` },
                  { id: 'lab', label: `Labs (${timelineEvents.filter((e) => e.type === 'lab').length})` },
                  { id: 'notes', label: `Notes (${timelineEvents.filter((e) => e.type === 'doctor_note').length})` },
                ].map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => {
                      setFeedFilter(btn.id);
                      setTimelineLimit(TIMELINE_DEFAULT_LIMIT);
                    }}
                    className={`h-8 px-3 rounded-xl text-xs font-medium whitespace-nowrap tabular-nums motion-safe:transition-colors ${
                      feedFilter === btn.id
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] font-semibold'
                        : 'bg-[var(--card-bg)] hover:bg-[var(--surface-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--card-border)]'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsFullTimelineExpanded(false);
                  setFeedFilter('all');
                  setTimelineLimit(TIMELINE_DEFAULT_LIMIT);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span>Show latest 2 check-ins</span>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </section>
          )}

          {/* Unified Hairline-Divided Clinical Timeline Ledger */}
          <section
            className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] divide-y divide-[var(--card-border)] overflow-hidden"
            style={{ boxShadow: '0 1px 2px rgba(60, 50, 30, 0.04)' }}
            data-purpose="timeline-populated-feed"
          >
            {visibleEvents.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center justify-center">
                <FileText className="w-6 h-6 text-[var(--text-muted)] mb-2" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
                  {isFullTimelineExpanded
                    ? 'No health activity events recorded in this category'
                    : 'No daily symptom check-ins recorded in this window'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-sm mb-4 leading-relaxed">
                  Patient check-ins, bleeding logs, and verified lab findings will appear chronologically here.
                </p>
                <div className="flex items-center gap-2">
                  {!isFullTimelineExpanded && nonAlertTimeline.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsFullTimelineExpanded(true)}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[var(--primary)] bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)]"
                    >
                      View full timeline ({nonAlertTimeline.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleWindowChange(90)}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[var(--text-primary)] bg-[var(--surface-soft)] hover:border-[var(--primary)] border border-[var(--card-border)]"
                  >
                    Expand to 90-Day History
                  </button>
                </div>
              </div>
            ) : (
              visibleEvents.map((event) => {
                const isExpanded = Boolean(expandedTimelineIds[event.id]);

                // 1. Clinical Alert Row
                if (event.type === 'alert') {
                  const sev = String(event.severity_level || 'review').toLowerCase();
                  const isEmerg = sev === 'emergency' || sev === 'urgent' || sev === 'high';
                  const cleanDesc = sanitizeClinicalCopy(event.description);
                  const cleanWorkup = sanitizeClinicalCopy(event.recommended_action);

                  return (
                    <article
                      key={event.id}
                      className={`p-4 sm:px-6 sm:py-4 border-l-[3px] space-y-2 ${
                        isEmerg ? 'border-l-[var(--blush-strong)]' : 'border-l-[var(--butter-strong)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                            {event.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                              isEmerg
                                ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                                : 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                            }`}
                          >
                            {sev}
                          </span>
                        </div>
                        <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
                          {event.date}
                        </span>
                      </div>

                      {cleanDesc && (
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {cleanDesc}
                        </p>
                      )}

                      {isExpanded && cleanWorkup && (
                        <div className="p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] leading-relaxed">
                          <strong className="font-semibold text-[var(--primary)]">Recommended Workup: </strong>
                          {cleanWorkup}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-0.5">
                        {cleanWorkup ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTimelineIds((prev) => ({ ...prev, [event.id]: !prev[event.id] }))
                            }
                            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                          >
                            <span>{isExpanded ? 'Hide workup' : 'Recommended workup'}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        ) : (
                          <span />
                        )}

                        <button
                          type="button"
                          onClick={() => setActiveProfileTab('differentials')}
                          className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1"
                        >
                          <span>Review Protocol</span>
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                }

                // 2. Bleeding Log Row
                if (event.type === 'bleeding') {
                  return (
                    <article key={event.id} className="p-4 sm:px-6 sm:py-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Droplet className="w-3.5 h-3.5 text-[var(--blush-text)]" aria-hidden="true" />
                          <span className="text-[13px] font-semibold text-[var(--text-primary)]">{event.title}</span>
                        </div>
                        <span className="text-xs text-[var(--text-muted)] tabular-nums">{event.date}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                        <span>
                          Flow: <strong className="text-[var(--text-primary)]">{event.status || 'Spotting'}</strong>
                        </span>
                        <span className="tabular-nums">
                          Duration: <strong className="text-[var(--text-primary)]">{event.duration_days}d</strong>
                        </span>
                        <span className="tabular-nums">
                          Pelvic Pain: <strong className="text-[var(--text-primary)]">{event.pelvic_pain_intensity || 0}/4</strong>
                        </span>
                        <span>
                          Clots: <strong className="text-[var(--text-primary)]">{event.has_clots ? 'Yes' : 'None'}</strong>
                        </span>
                        {event.basal_body_temp && (
                          <span className="tabular-nums">
                            BBT: <strong className="text-[var(--text-primary)]">{event.basal_body_temp}°C</strong>
                          </span>
                        )}
                      </div>
                    </article>
                  );
                }

                // 3. Lab Milestone Row
                if (event.type === 'lab') {
                  return (
                    <article key={event.id} className="p-4 sm:px-6 sm:py-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <FlaskConical className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span className="text-[13px] font-semibold text-[var(--text-primary)]">{event.title}</span>
                          <span className="text-[11px] font-medium text-[var(--sage-text)]">Verified Lab</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-[var(--text-muted)] tabular-nums">{event.date}</span>
                          <button
                            type="button"
                            onClick={() => setActiveProfileTab('labs')}
                            className="text-xs font-semibold text-[var(--primary)] hover:underline"
                          >
                            Lab Vault →
                          </button>
                        </div>
                      </div>

                      {event.analytes?.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {event.analytes.map((ana: any, idx: number) => (
                            <div key={idx} className="p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)]">
                              <span className="text-[11px] text-[var(--text-secondary)] block truncate">{ana.name}</span>
                              <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                                <span className="text-sm font-semibold text-[var(--text-primary)]">{ana.value}</span>
                                <span className="text-[10px] text-[var(--text-muted)]">{ana.unit}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                }

                // 4. Doctor SOAP Note Row
                if (event.type === 'doctor_note') {
                  return (
                    <article key={event.id} className="p-4 sm:px-6 sm:py-5 bg-[var(--surface-soft)]/50 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PenTool className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <h4 className="font-serif text-base font-normal text-[var(--text-primary)]">{event.title}</h4>
                        </div>
                        <span className="text-xs text-[var(--text-muted)] tabular-nums">{event.date}</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[var(--text-secondary)]">
                        {event.subjective && (
                          <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Subjective (S)</b>
                            <p>{event.subjective}</p>
                          </div>
                        )}
                        {event.objective && (
                          <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Objective (O)</b>
                            <p>{event.objective}</p>
                          </div>
                        )}
                        {event.assessment && (
                          <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Assessment (A)</b>
                            <p>{event.assessment}</p>
                          </div>
                        )}
                        {event.plan && (
                          <div className="p-3 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Plan (P)</b>
                            <p>{event.plan}</p>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                }

                // 5. Daily Check-In Row (Progressive Disclosure: top 3 positive symptoms by default)
                const symptomsList: any[] = event.symptoms || [];
                const activeSymptoms = symptomsList.filter((s: any) => (s.intensity ?? 0) > 0);
                const defaultSymptoms = (activeSymptoms.length > 0 ? activeSymptoms : symptomsList).slice(0, 3);
                const visibleSymptoms = isExpanded ? symptomsList : defaultSymptoms;
                const hiddenCount = Math.max(0, symptomsList.length - defaultSymptoms.length);
                const hasNotes = Boolean(event.patient_notes?.length);

                return (
                  <article key={event.id} className="px-4 sm:px-6 py-3.5 space-y-2 hover:bg-[var(--surface-soft)]/40 motion-safe:transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={PROFILE_TYPE.rowTitle}>
                          {event.title}
                        </span>
                        <span
                          className={`${PROFILE_TYPE.pill} tabular-nums ${
                            event.max_severity >= 3
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : event.max_severity >= 2
                              ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                              : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                          }`}
                        >
                          Peak {event.max_severity}/4
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className={PROFILE_TYPE.meta}>{event.date}</span>
                        {(hiddenCount > 0 || hasNotes) && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTimelineIds((prev) => ({ ...prev, [event.id]: !prev[event.id] }))
                            }
                            className="text-xs font-medium text-[var(--primary)] hover:underline inline-flex items-center gap-0.5"
                          >
                            <span>{isExpanded ? 'Less' : `+${hiddenCount || 1} details`}</span>
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {visibleSymptoms.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {visibleSymptoms.map((s: any) => (
                          <span
                            key={s.code}
                            className={`text-xs px-2.5 py-0.5 rounded-lg font-medium border ${
                              s.intensity >= 3
                                ? 'bg-[var(--blush-fill)] text-[var(--blush-text)] border-[var(--card-border)]'
                                : s.intensity >= 2
                                ? 'bg-[var(--butter-fill)] text-[var(--butter-text)] border-[var(--card-border)]'
                                : s.intensity >= 1
                                ? 'bg-[var(--sage-fill)] text-[var(--sage-text)] border-[var(--card-border)]'
                                : 'bg-[var(--surface-soft)] text-[var(--text-muted)] border-[var(--card-border)]'
                            }`}
                          >
                            {formatSymptomLabel(s.label, s.code)}: <strong className="tabular-nums">{s.intensity}</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    {isExpanded && hasNotes && (
                      <div className="bg-[var(--surface-soft)] p-3 rounded-xl border border-[var(--card-border)] text-xs text-[var(--text-primary)] italic space-y-1">
                        <div className="flex items-center gap-1.5 text-[var(--text-muted)] font-semibold not-italic text-xs">
                          <MessageSquare className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span>Patient Note</span>
                        </div>
                        {event.patient_notes.map((note: string, idx: number) => (
                          <p key={idx}>&ldquo;{note}&rdquo;</p>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {!isFullTimelineExpanded && hiddenTimelineCount > 0 && (
              <div className="px-4 sm:px-6 py-3 bg-[var(--surface-soft)]/40 flex items-center justify-between text-xs">
                <span className={PROFILE_TYPE.meta}>
                  Showing latest {visibleEvents.length} daily symptom check-in{visibleEvents.length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsFullTimelineExpanded(true)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                >
                  <span>View full timeline ({nonAlertTimeline.length} records)</span>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {isFullTimelineExpanded && filteredFeed.length > timelineLimit && (
              <div className="px-4 sm:px-6 py-3 bg-[var(--surface-soft)]/50 flex items-center justify-between text-xs">
                <span className={PROFILE_TYPE.meta}>
                  Showing {Math.min(timelineLimit, filteredFeed.length)} of {filteredFeed.length} events
                </span>
                <button
                  type="button"
                  onClick={() => setTimelineLimit((prev) => prev + 12)}
                  className="font-semibold text-[var(--primary)] hover:underline"
                >
                  Show earlier history ({filteredFeed.length - timelineLimit} more)
                </button>
              </div>
            )}
          </section>
        </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* TAB 2: CLINICAL TRENDS STUDIO (Score History, Trajectory & Distribution)  */}
      {/* ========================================================================= */}
      {activeProfileTab === 'charts' && (
        <div className="space-y-5">
          {/* 1. Overall Symptom Score (/ 24) Time-Series */}
          <section
            className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                  Daily Symptom Score History (/ 24)
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Complete 6-domain daily check-in totals across the last {burdenPeriodDays} days
                  {completeDays > 0 ? ` (${completeDays} complete check-ins)` : ''}.
                </p>
              </div>
              <div className="flex items-center space-x-1 bg-[var(--surface-soft)] p-0.5 rounded-xl border border-[var(--card-border)] self-start">
                {[7, 30, 60, 90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleWindowChange(d)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums ${
                      burdenPeriodDays === d
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            <div className="h-60 sm:h-64 w-full">
              {burdenChartSeries.length < 2 ? (
                <div className="h-full flex flex-col items-center justify-center rounded-xl bg-[var(--surface-soft)] border border-dashed border-[var(--card-border)] p-4 text-center text-xs text-[var(--text-secondary)] space-y-1">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {burdenChartSeries.length === 0
                      ? `No complete 6-domain check-ins recorded in the last ${burdenPeriodDays} days.`
                      : `1 complete check-in recorded (${formatEpochShortDate(burdenChartSeries[0].ts)}: ${Number(burdenChartSeries[0].burden).toFixed(1)} / 24).`}
                  </span>
                  <span>
                    {burdenChartSeries.length === 1
                      ? 'At least 2 complete check-ins are needed to plot a symptom score trajectory.'
                      : 'Complete all 6 core symptom domains in a check-in to compute the 24-point score.'}
                  </span>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={burdenChartSeries} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis
                      dataKey="ts"
                      type="number"
                      scale="time"
                      domain={['dataMin', 'dataMax']}
                      tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--chart-grid)' }}
                      minTickGap={44}
                      tickFormatter={formatEpochShortDate}
                    />
                    <YAxis
                      domain={[0, 24]}
                      ticks={[0, 6, 12, 18, 24]}
                      tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                      tickLine={false}
                      axisLine={false}
                      width={36}
                    />
                    <Tooltip
                      labelFormatter={(label: any) => `Date: ${formatEpochShortDate(Number(label))}`}
                      formatter={(val: any, name: string) => {
                        if (val === null || val === undefined) return ['Not recorded', name];
                        return [`${Number(val).toFixed(1)} / 24`, name];
                      }}
                      contentStyle={{
                        backgroundColor: 'var(--chart-tooltip-bg)',
                        color: 'var(--chart-tooltip-text)',
                        borderColor: 'var(--chart-grid)',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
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
                      name="7-day rolling avg (recorded days)"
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

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--chart-1)]" />
                  <span>Daily score (/ 24)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[var(--chart-2)]" />
                  <span>7-day rolling avg (recorded days)</span>
                </span>
              </div>
              {burdenChartSeries.length > 0 && (
                <span className="text-[var(--text-muted)] tabular-nums">
                  {burdenChartSeries.length} recorded · up to {formatEpochShortDate(burdenChartSeries[burdenChartSeries.length - 1].ts)}
                </span>
              )}
            </div>
          </section>

          {/* 2. Individual Symptom Trajectory + 3. Symptom Distribution */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-7">
              <SymptomTrendsChart
                overview={patientOverview || undefined}
                chartsData={chartsData}
                windowDays={burdenPeriodDays}
                onWindowChange={handleWindowChange}
              />
            </div>

            <section
              className="xl:col-span-5 bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] flex flex-col justify-between gap-4"
              style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
            >
              <div>
                <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                  Symptom Severity Distribution
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Mean intensity (0–4) across assessed days in this window.
                </p>
              </div>

              <div className="h-60 sm:h-64 w-full">
                {symptomDistribution.length === 0 ? (
                  <div className="h-full flex items-center justify-center rounded-xl bg-[var(--surface-soft)] border border-dashed border-[var(--card-border)] p-4 text-center text-xs text-[var(--text-secondary)]">
                    No symptom distribution data recorded for this window.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={symptomDistribution}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, 4]}
                        ticks={[0, 1, 2, 3, 4]}
                        tick={{ fontSize: 11, fill: 'var(--chart-axis)' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={122}
                        tick={{ fontSize: 11, fill: 'var(--text-primary)' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(val: any) => [`${Number(val).toFixed(2)} / 4`, 'Mean intensity']}
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          color: 'var(--chart-tooltip-text)',
                          borderColor: 'var(--chart-grid)',
                          borderRadius: '10px',
                          fontSize: '11px',
                        }}
                      />
                      <Bar
                        dataKey="avg_intensity_across_assessed"
                        fill="var(--primary)"
                        radius={[0, 6, 6, 0]}
                        barSize={16}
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

      {/* ========================================================================= */}
      {/* TAB 3: DIAGNOSTIC DIFFERENTIAL MATRIX (Screening Accuracy & Basis)        */}
      {/* ========================================================================= */}
      {activeProfileTab === 'differentials' && (
        <div
          className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-5"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--card-border)] pb-4">
            <div>
              <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                Longitudinal Clinical Screening Patterns
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Pattern screening from symptom telemetry and verified labs — pending clinical workup before diagnosis.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-3 py-1 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-[var(--text-secondary)] tabular-nums">
                Basis: <strong className="text-[var(--text-primary)]">{totalCheckins}d logged</strong> ·{' '}
                <strong className="text-[var(--text-primary)]">{labCount} verified labs</strong>
              </span>
              <span className="px-3 py-1 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] font-semibold text-[var(--text-primary)]">
                {formatStageLabel(diffData?.straw_stage)}
              </span>
            </div>
          </div>

          {!diffData || !diffData.screenings || diffData.screenings.length === 0 ? (
            <div className="p-10 text-center text-xs text-[var(--text-secondary)] bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
              No screening patterns crossed the 40% match threshold based on current observations and verified labs.
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--card-border)] divide-y divide-[var(--card-border)] overflow-hidden">
              {(diffData?.screenings || []).map((cond: any) => {
                const isCritical = cond.risk_tier === 'critical';
                const isHigh = cond.risk_tier === 'high';
                const isExpanded = Boolean(expandedScreeningIds[cond.condition_code]);

                return (
                  <div
                    key={cond.condition_code}
                    className={`p-4 sm:px-5 sm:py-4 border-l-[3px] space-y-3 ${
                      isCritical
                        ? 'border-l-[var(--blush-strong)]'
                        : isHigh
                        ? 'border-l-[var(--butter-strong)]'
                        : 'border-l-[var(--sage-strong)]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <span className={PROFILE_TYPE.rowTitle}>{cond.condition_name}</span>
                        <span className={`${PROFILE_TYPE.meta} block mt-0.5`}>
                          {cond.category}
                          {(cond.evaluated_at || cond.recorded_at || cond.date || diffData?.evaluated_at) && (
                            <> · {String(cond.evaluated_at || cond.recorded_at || cond.date || diffData?.evaluated_at).slice(0, 10)}</>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`${PROFILE_TYPE.pill} ${
                            isCritical
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : isHigh
                              ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                              : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                          }`}
                        >
                          {isCritical ? 'Urgent Workup' : isHigh ? 'Review Suggested' : 'Monitor'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedScreeningIds((prev) => ({
                              ...prev,
                              [cond.condition_code]: !prev[cond.condition_code],
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)] inline-flex items-center gap-1"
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
                      <div className="p-3.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] space-y-2.5">
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            Matched Screening Criteria:
                          </span>
                          <ul className="text-xs text-[var(--text-secondary)] list-disc list-inside space-y-0.5">
                            {cond.matching_criteria_met.map((crit: string, idx: number) => (
                              <li key={idx}>{crit}</li>
                            ))}
                          </ul>
                        </div>

                        <p className="text-xs text-[var(--text-primary)] pt-2 border-t border-[var(--card-border)] leading-relaxed">
                          <strong className="font-semibold text-[var(--primary)]">Recommended Workup: </strong>
                          {sanitizeClinicalCopy(cond.recommended_workup)}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: BIOCHEMICAL LAB VAULT (Blood Tests & Labs)                          */}
      {/* ========================================================================= */}
      {activeProfileTab === 'labs' && (
        <div
          className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-5"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--card-border)] pb-3.5">
            <div>
              <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                Verified Laboratory Analytes
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Patient-verified lab values extracted from uploaded diagnostic reports.
              </p>
            </div>
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              {labCount} on file
            </span>
          </div>

          {Object.keys(diffData?.verified_labs_used || {}).length === 0 && labReports.length === 0 ? (
            <div className="p-10 text-center text-xs text-[var(--text-secondary)] bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
              No laboratory reports uploaded or verified for this patient yet.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Verified Analytes Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.entries(diffData?.verified_labs_used || {}).map(([name, val]: [string, any]) => (
                  <div key={name} className="p-3.5 bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
                    <span className="text-xs font-medium text-[var(--text-secondary)] block">{name}</span>
                    <p className="text-lg font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">{val}</p>
                  </div>
                ))}
              </div>

              {/* Lab Reports History List (Collapsible Progressive Disclosure) */}
              {labReports.length > 0 && (
                <div className="pt-4 border-t border-[var(--card-border)] space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowLabFiles((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--primary)]"
                  >
                    <span>Uploaded Diagnostic Files ({labReports.length})</span>
                    <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] font-medium">
                      <span>{showLabFiles ? 'Hide files' : 'Show files'}</span>
                      {showLabFiles ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </button>

                  {showLabFiles && (
                    <div className="divide-y divide-[var(--card-border)] border border-[var(--card-border)] rounded-xl overflow-hidden bg-[var(--surface-soft)]">
                      {labReports.map((report: any) => (
                        <div key={report.id} className="p-3.5 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2.5">
                            <FileText className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                            <div>
                              <span className="font-semibold text-[var(--text-primary)] block">{report.file_name}</span>
                              <span className={PROFILE_TYPE.meta}>Report Date: {report.report_date}</span>
                            </div>
                          </div>
                          <span className={`${PROFILE_TYPE.pill} bg-[var(--sage-fill)] text-[var(--sage-text)]`}>
                            {report.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: HORMONE THERAPY GUIDE (HRT Advisor)                                */}
      {/* ========================================================================= */}
      {activeProfileTab === 'hrt_advisor' && (
        <HrtProtocolAdvisor patient={patientDetails} />
      )}

      {/* ========================================================================= */}
      {/* TAB 6: DOCTOR SOAP NOTES & CARE PLAN                                      */}
      {/* ========================================================================= */}
      {activeProfileTab === 'notes' && (
        <div
          className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-5"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--card-border)] pb-3.5">
            <div>
              <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                Clinician SOAP Notes &amp; Care Plan
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Structured subjective, objective, assessment, and plan documentation.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsAddingNote(!isAddingNote)}
              className="h-9 inline-flex items-center space-x-1.5 px-3.5 bg-[var(--primary)] hover:opacity-90 text-[var(--text-on-accent)] rounded-xl text-xs font-semibold motion-safe:transition-opacity self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAddingNote ? 'Cancel Note' : 'Draft New SOAP Note'}</span>
            </button>
          </div>

          {/* Form Composer */}
          {isAddingNote && (
            <form onSubmit={handleSaveNote} className="bg-[var(--surface-soft)] p-5 rounded-2xl border border-[var(--card-border)] shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h4 className={PROFILE_TYPE.rowTitle}>
                  New SOAP Clinical Note
                </h4>
                <span className={PROFILE_TYPE.meta}>Auto-timestamped upon commit</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">Subjective (S)</label>
                  <textarea
                    rows={3}
                    value={subjective}
                    onChange={(e) => setSubjective(e.target.value)}
                    placeholder="Patient reports nocturnal hot flashes with insomnia..."
                    className="w-full p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">Objective (O)</label>
                  <textarea
                    rows={3}
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="Vitals: BP 118/76, HR 72. BMI 24.2. Serum E2 nadir 18 pg/mL..."
                    className="w-full p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">Assessment (A)</label>
                  <textarea
                    rows={3}
                    value={assessment}
                    onChange={(e) => setAssessment(e.target.value)}
                    placeholder="Late perimenopause transition with vasomotor exacerbation..."
                    className="w-full p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">Plan (P)</label>
                  <textarea
                    rows={3}
                    value={plan}
                    onChange={(e) => setPlan(e.target.value)}
                    placeholder="Titrate micronized progesterone to 200mg nightly. Re-evaluate in 30 days..."
                    className="w-full p-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)]"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddingNote(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-[var(--card-border)] text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingNote}
                  className="px-4 py-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary)] text-white text-xs font-semibold shadow-xs disabled:opacity-50"
                >
                  {isSavingNote ? 'Saving...' : 'Sign & Commit Note to EHR'}
                </button>
              </div>
            </form>
          )}

          {/* Notes List */}
          <div className="space-y-3">
            {clinicalNotes.length === 0 ? (
              <div className="p-12 text-center text-xs text-[var(--text-muted)] bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
                No formal clinician SOAP notes recorded for this patient yet.
              </div>
            ) : (
              clinicalNotes.map((note) => (
                <div key={note.id} className="p-4 bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)] text-xs space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-2">
                    <span className="font-bold text-[var(--text-primary)] font-serif">{note.doctor_name || 'Attending Clinician'}</span>
                    <span className="text-[var(--text-muted)] font-mono text-[11px]">{note.created_at}</span>
                  </div>
                  {note.content ? (
                    <p className="text-[var(--text-primary)] leading-relaxed">{note.content}</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[var(--text-secondary)]">
                      {note.subjective && <p><b className="text-[var(--text-primary)]">S:</b> {note.subjective}</p>}
                      {note.objective && <p><b className="text-[var(--text-primary)]">O:</b> {note.objective}</p>}
                      {note.assessment && <p><b className="text-[var(--text-primary)]">A:</b> {note.assessment}</p>}
                      {note.plan && <p><b className="text-[var(--text-primary)]">P:</b> {note.plan}</p>}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: PATIENT CHAT                                                       */}
      {/* ========================================================================= */}
      {activeProfileTab === 'messages' && (
        <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] shadow-sm">
          <DoctorChatHub
            patients={[patientDetails]}
            defaultPatientId={patientId}
          />
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 8: PERSONAL INFORMATION (Real Patient Record Fields, Progressive)     */}
      {/* ========================================================================= */}
      {activeProfileTab === 'personal_info' && (() => {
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

        const sections = [
          {
            id: 'demographics',
            title: 'Basic Identity & Demographics',
            rows: [
              { label: 'Full Name', value: patientDetails?.full_name || 'Not recorded' },
              { label: 'Age', value: patientAge != null ? `${patientAge} years` : 'Not recorded' },
              { label: 'Birth Year', value: patientDetails?.birth_year != null ? String(patientDetails.birth_year) : 'Not recorded' },
              { label: 'Medical Record Number (MRN)', value: `#${patientId.substring(0, 8).toUpperCase()}` },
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
              { label: 'Menopausal Transition Stage', value: strawStage },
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
            title: 'Menopausal & Symptom Baseline',
            rows: [
              {
                label: `Overall Symptom Score (${burdenPeriodDays}d)`,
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
            title: 'Active Protocol & Medications',
            rows: [
              {
                label: 'Current Medications',
                value: activeMeds || 'No active medications recorded',
              },
            ],
          },
          {
            id: 'medical',
            title: 'Relevant Medical & Surgical History',
            rows:
              extraSurgicalEntries.length > 0
                ? extraSurgicalEntries.map(([k, v]) => ({
                    label: k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                    value: formatBoolOrText(v),
                  }))
                : [{ label: 'Additional History', value: 'Not recorded' }],
          },
        ];

        return (
          <div
            className="bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] divide-y divide-[var(--card-border)] overflow-hidden"
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.04)' }}
            data-purpose="personal-information-tab"
          >
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-[18px] font-normal text-[var(--text-primary)]">
                  Personal Information
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Patient demographics, reproductive baseline, and clinical record details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const allOpen = sections.every((s) => expandedPersonalSections[s.id]);
                  const nextState: Record<string, boolean> = {};
                  sections.forEach((s) => {
                    nextState[s.id] = !allOpen;
                  });
                  setExpandedPersonalSections(nextState);
                }}
                className="text-xs font-medium text-[var(--primary)] hover:underline shrink-0"
              >
                {sections.every((s) => expandedPersonalSections[s.id]) ? 'Collapse all' : 'Expand all'}
              </button>
            </div>

            {sections.map((sec) => {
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
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-soft)]/50 transition-colors"
                  >
                    <span className="text-[14px] font-medium text-[var(--text-primary)]">
                      {sec.title}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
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
        );
      })()}
        </div>
      </div>

      {/* Telehealth Live Consultation Room Drawer / Modal */}
      {isTelehealthLiveOpen && (
        <TelehealthConsultationRoom
          patient={patientDetails}
          onClose={() => setIsTelehealthLiveOpen(false)}
        />
      )}
    </div>
  );
};
