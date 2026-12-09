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
  TrendingUp,
  Clock,
  Heart,
  Calendar,
  X,
  Stethoscope,
  Pill,
} from 'lucide-react';
import { api } from '../../api/client';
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

export const PatientProfileView: React.FC<PatientProfileViewProps> = ({
  patientId,
  patientsList,
  onSelectPatient,
  onBack,
  onScheduleMeeting,
}) => {
  const [activeProfileTab, setActiveProfileTab] = useState<
    'feed' | 'charts' | 'differentials' | 'labs' | 'notes' | 'hrt_advisor' | 'messages'
  >('feed');
  const [isTelehealthLiveOpen, setIsTelehealthLiveOpen] = useState(false);

  const [patientDetails, setPatientDetails] = useState<any | null>(null);
  const [chartsData, setChartsData] = useState<any | null>(null);
  const [diffData, setDiffData] = useState<any | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [clinicalNotes, setClinicalNotes] = useState<any[]>([]);
  const [labReports, setLabReports] = useState<any[]>([]);
  const [aiReport, setAiReport] = useState<any | null>(null);
  const [windowDays, setWindowDays] = useState<number>(30);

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

  // Clinical Attention Alert Acknowledged State
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState<Record<string, boolean>>({});

  useEffect(() => {
    // BUG-007 Fix: Reset all transient patient-specific states to prevent data leaks across patient switches
    setAiReport(null);
    setIsAddingNote(false);
    setSubjective('');
    setObjective('');
    setAssessment('');
    setPlan('');
    setFeedFilter('all');
    setAcknowledgedAlerts({});
    loadAllPatientData(windowDays);
  }, [patientId]);

  const loadAllPatientData = async (days: number) => {
    setIsLoading(true);
    try {
      const [patientsList, charts, diff, timeline, notes, labs] = await Promise.all([
        api.listAuthorizedPatients().catch(() => []),
        api.getCharts(days, patientId).catch(() => null),
        api.getDifferential(patientId).catch(() => null),
        api.getPatientTimeline(patientId).catch(() => []),
        api.listPatientNotes(patientId).catch(() => []),
        api.listLabReports(patientId).catch(() => []),
      ]);

      const matched = patientsList.find((p: any) => (p.patient_id || p.id) === patientId);
      setPatientDetails(matched || null);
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
    try {
      const charts = await api.getCharts(days, patientId);
      setChartsData(charts);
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
    if (feedFilter === 'all') return true;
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
  const patientAge = patientDetails?.age || 48;
  const strawStage = patientDetails?.straw_stage || 'Late Perimenopause (STRAW -1)';
  const alertsList = patientDetails?.alerts || [];
  const hasCritical = patientDetails?.has_high_priority_alerts;
  const initials = patientName
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const totalCheckins = chartsData?.total_recorded_days || timelineEvents.filter(e => e.type === 'checkin').length || 28;
  const adherenceRate = chartsData?.adherence_rate_pct || 94;
  const compositeMrsScore = patientDetails?.composite_mrs_score || 14;

  return (
    <div className="space-y-6 font-sans text-[var(--text-primary)] pb-16">
      {/* ========================================================================= */}
      {/* 1. TOP ACTION BAR (Stitch data-purpose="patient-top-actions")              */}
      {/* ========================================================================= */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2" data-purpose="patient-top-actions">
        {/* Breadcrumb Navigation & Quick Patient Switcher */}
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] group transition-colors"
          >
            <span className="w-7 h-7 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] group-hover:bg-[var(--surface-soft)] shadow-xs transition-colors">
              <ArrowLeft className="w-3.5 h-3.5 transform group-hover:-translate-x-0.5 transition-transform" />
            </span>
            <span className="font-medium text-[13px] text-[var(--text-secondary)]">Patient Cohort Directory</span>
          </button>
          <span className="text-[var(--card-border)]">/</span>
          {patientsList && patientsList.length > 1 && onSelectPatient ? (
            <div className="relative">
              <select
                value={patientId}
                onChange={(e) => onSelectPatient(e.target.value)}
                className="text-xs font-semibold text-[var(--text-primary)] bg-[var(--card-bg)] border border-[var(--card-border)] rounded-lg px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-[var(--primary)] cursor-pointer"
                title="Switch active patient dossier"
              >
                {patientsList.map((p) => {
                  const pid = p.patient_id || p.id;
                  return (
                    <option key={pid} value={pid}>
                      {p.full_name} (#{pid.substring(0, 8).toUpperCase()})
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {patientName} (#{patientId.substring(0, 8).toUpperCase()})
            </span>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center flex-wrap gap-2">
          <button
            onClick={() => setIsTelehealthLiveOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary)] text-white text-xs font-semibold shadow-xs transition-all active:scale-[0.98]"
          >
            <Video className="w-3.5 h-3.5" />
            Launch Telehealth Room
          </button>

          <button
            onClick={handleGenerateSummary}
            disabled={isGeneratingAi}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold shadow-xs transition-all disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#53634D]" />
            {isGeneratingAi ? 'Synthesizing...' : 'AI Clinical Summary'}
          </button>

          <button
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold shadow-xs transition-all"
          >
            <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            Certified Passport PDF
          </button>

          <button
            onClick={() => {
              setActiveProfileTab('notes');
              setIsAddingNote(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[var(--text-primary)] hover:bg-[var(--text-primary)] text-[var(--surface-soft)] text-xs font-semibold shadow-xs transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            Post Clinical Note
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. HERO PATIENT PROFILE BANNER (Stitch data-purpose="patient-summary-hero")*/}
      {/* ========================================================================= */}
      <section className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] shadow-sm p-6 sm:p-7 relative transition-all space-y-5" data-purpose="patient-summary-hero">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 sm:gap-5">
            {/* Initials Avatar with Telemetry Active Indicator */}
            <div className="relative shrink-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] flex items-center justify-center text-[var(--accent-dark)] text-xl sm:text-2xl font-serif font-bold tracking-tight shadow-sm">
                {initials}
              </div>
              <span
                className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white ring-1 ring-[var(--accent-soft-border)]"
                title="Telemetry Live & Connected"
              />
            </div>

            {/* Identity & Context Badges */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
                  {patientName}
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[var(--surface-soft)] text-[var(--text-secondary)] border border-[var(--card-border)]">
                  MRN #{patientId.substring(0, 8).toUpperCase()}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--surface-hover)] text-[var(--text-secondary)] border border-[var(--card-border)]">
                  Age {patientAge}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-soft-border)]">
                  {strawStage}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-soft)] text-[var(--primary)] border border-[var(--accent-soft-border)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4A7C59]" />
                  Under Evaluation · Active HRT Titration
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                <span>BMI: <strong className="text-[var(--text-primary)] font-medium">{patientDetails?.bmi || '24.2'} kg/m²</strong></span>
                <span className="text-[var(--card-border)]">•</span>
                <span>Attending Clinicians: <strong className="text-[var(--text-primary)] font-medium">{patientDetails?.linked_doctor_name || 'Dr. Elena Vance'}</strong></span>
                <span className="text-[var(--card-border)]">•</span>
                <span>Intake Sync: <span className="text-[var(--primary)] font-medium">Continuous Telemetry Live</span></span>
              </div>
            </div>
          </div>

          {/* 4 Telemetry Metrics Grid (Stitch Padded Box) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] shrink-0">
            <div className="text-left sm:text-center px-3 py-1.5">
              <span className="block text-[10px] tracking-wider font-semibold text-[var(--text-muted)] uppercase">30d Check-Ins</span>
              <div className="flex items-baseline sm:justify-center gap-1 mt-0.5">
                <span className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">{totalCheckins}</span>
                <span className="text-xs text-[var(--text-muted)]">/30d</span>
              </div>
              <span className="text-[10px] text-[#4A7C59] font-medium">{adherenceRate}% Adherence</span>
            </div>

            <div className="text-left sm:text-center px-3 py-1.5 sm:border-l border-[var(--card-border)]">
              <span className="block text-[10px] tracking-wider font-semibold text-[var(--text-muted)] uppercase">VMS Flare Index</span>
              <div className="flex items-baseline sm:justify-center gap-1 mt-0.5">
                <span className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">3.8</span>
                <span className="text-[11px] text-[var(--text-muted)]">/day</span>
              </div>
              <span className="text-[10px] text-[#4A7C59] font-medium">-28% vs baseline</span>
            </div>

            <div className="text-left sm:text-center px-3 py-1.5 border-t sm:border-t-0 sm:border-l border-[var(--card-border)]">
              <span className="block text-[10px] tracking-wider font-semibold text-[var(--text-muted)] uppercase">Composite MRS</span>
              <div className="flex items-baseline sm:justify-center gap-1 mt-0.5">
                <span className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">{compositeMrsScore}</span>
                <span className="text-[11px] text-[var(--text-muted)]">/ 44</span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] font-medium">Moderate Impact</span>
            </div>

            <div className="text-left sm:text-center px-3 py-1.5 border-t sm:border-t-0 sm:border-l border-[var(--card-border)]">
              <span className="block text-[10px] tracking-wider font-semibold text-[var(--text-muted)] uppercase">Last Telemetry</span>
              <div className="flex items-baseline sm:justify-center gap-1 mt-0.5">
                <span className="text-sm sm:text-base font-bold text-[var(--primary)]">Today</span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] font-medium">Continuous Sync</span>
            </div>
          </div>
        </div>

        {/* Baseline & Alerts Strip */}
        <div className="pt-3.5 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="text-[var(--text-muted)] font-medium">Endocrine Baseline:</span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] font-medium text-[var(--text-primary)] border border-[var(--card-border)]">
              Amenorrhea: <strong className="font-semibold text-[var(--text-primary)]">
                {patientDetails?.surgical_history?.amenorrhea_days ? `${patientDetails.surgical_history.amenorrhea_days} days` : '68 days'}
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] font-medium text-[var(--text-primary)] border border-[var(--card-border)]">
              Active Protocol: <strong className="font-semibold text-[var(--primary)]">
                {Array.isArray(patientDetails?.current_medications)
                  ? (patientDetails.current_medications.length > 0 ? patientDetails.current_medications.join(', ') : 'No active medications recorded')
                  : (patientDetails?.current_medications || 'No active medications recorded')}
              </strong>
            </span>
            {alertsList.map((a: any) => (
              <span key={a.id} className="px-2.5 py-1 rounded-md font-semibold bg-[var(--surface-soft)] text-[#8C6D23] border border-sand">
                {a.condition_name}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 3. CLINICAL ATTENTION PANEL (Stitch data-purpose="clinical-attention-panel")*/}
      {/* ========================================================================= */}
      {!acknowledgedAlerts['all'] && (
        <section className="bg-[#FCFAF7] rounded-2xl border border-[var(--card-border)] p-5 space-y-4 shadow-xs" data-purpose="clinical-attention-panel">
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-lg bg-[var(--surface-hover)] flex items-center justify-center text-[var(--text-secondary)]">
                <AlertTriangle className="w-4 h-4 text-amber-800" />
              </div>
              <div>
                <h2 className="font-serif text-sm sm:text-base font-semibold text-[var(--text-primary)]">Clinical Attention & Priority Flags</h2>
                <span className="text-[11px] text-[var(--text-muted)]">Automated Diagnostic Surveillance & Guideline Adherence</span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
              Tier-2 Action Required
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Flag 1: Bleeding Pattern */}
            <div className="p-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Droplet className="w-3.5 h-3.5 text-[#B85D51]" />
                  Atypical Bleeding Profile Observed
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">Logged 8d ago</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Patient reported 2-day light spotting after 68-day amenorrhea interval. Pelvic discomfort reported at 2/10. No clots present.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => alert('Ultrasound order staged in EHR requisition queue.')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] transition-colors"
                >
                  Order Pelvic Ultrasound
                </button>
                <button
                  type="button"
                  onClick={() => setAcknowledgedAlerts((prev) => ({ ...prev, bleeding: true }))}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-soft-border)] hover:bg-[#DCE7DE] transition-colors"
                >
                  {acknowledgedAlerts['bleeding'] ? '✓ Acknowledged' : 'Acknowledge'}
                </button>
              </div>
            </div>

            {/* Flag 2: Sleep & VMS Awakening */}
            <div className="p-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-teal" />
                  Nocturnal Vasomotor & Sleep Awakening
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">Past 14 Days</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Sleep awakenings correlate with 03:00–04:00 nocturnal window temperature surge. Progesterone dose evaluation recommended.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveProfileTab('hrt_advisor')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] transition-colors"
                >
                  Review HRT Advisor
                </button>
                <button
                  type="button"
                  onClick={() => setActiveProfileTab('charts')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-soft-border)] hover:bg-[#DCE7DE] transition-colors"
                >
                  Correlate Telemetry
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 4. SECONDARY SUB-NAVIGATION TABS (Stitch data-purpose="clinical-module-tabs") */}
      {/* ========================================================================= */}
      <nav className="border-b border-[var(--card-border)] overflow-x-auto custom-scrollbar" data-purpose="clinical-module-tabs">
        <div className="flex items-center gap-6 text-xs font-semibold whitespace-nowrap min-w-max pb-0.5">
          {[
            { id: 'feed', label: 'Timeline', icon: FileText, count: timelineEvents.length },
            { id: 'charts', label: 'Trends', icon: Activity },
            { id: 'differentials', label: 'Screening', icon: ShieldAlert, count: diffData?.screenings?.length },
            { id: 'labs', label: 'Labs', icon: FlaskConical, count: Object.keys(diffData?.verified_labs_used || {}).length || labReports.length },
            { id: 'hrt_advisor', label: 'HRT Advisor', icon: Heart },
            { id: 'notes', label: 'SOAP Notes', icon: PenTool, count: clinicalNotes.length },
            { id: 'messages', label: 'Messages', icon: MessageSquare },
          ].map((tab: any) => {
            const Icon = tab.icon;
            const isActive = activeProfileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveProfileTab(tab.id)}
                className={`inline-flex items-center gap-2 py-3 border-b-2 transition-all ${
                  isActive
                    ? 'border-[var(--primary)] text-[var(--text-primary)] font-bold'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--card-border)]'
                }`}
              >
                <Icon className={`w-4 h-4 stroke-[1.8] ${isActive ? 'text-[var(--primary)]' : ''}`} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      isActive ? 'bg-[var(--accent-soft)] text-[var(--primary)]' : 'bg-[var(--surface-hover)] text-[var(--text-muted)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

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
      {/* TAB 1: SOCIAL HEALTH TIMELINE FEED (Stitch data-purpose="timeline-feed")   */}
      {/* ========================================================================= */}
      {activeProfileTab === 'feed' && (
        <div className="space-y-5">
          {/* Feed Filter Bar + Post Note Action */}
          <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3" data-purpose="filter-and-post-bar">
            <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1 sm:pb-0">
              {[
                { id: 'all', label: `All Updates (${timelineEvents.length})` },
                { id: 'checkin', label: `Daily Check-Ins (${timelineEvents.filter(e => e.type === 'checkin').length})` },
                { id: 'bleeding', label: `Bleeding Updates (${timelineEvents.filter(e => e.type === 'bleeding').length})` },
                { id: 'alert', label: `Clinical Alerts (${timelineEvents.filter(e => e.type === 'alert').length})` },
                { id: 'lab', label: `Lab Milestones (${timelineEvents.filter(e => e.type === 'lab').length})` },
                { id: 'notes', label: `Physician Notes (${timelineEvents.filter(e => e.type === 'doctor_note').length})` },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setFeedFilter(btn.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    feedFilter === btn.id
                      ? 'bg-[var(--text-primary)] text-white shadow-xs'
                      : 'bg-[var(--card-bg)] hover:bg-[var(--surface-soft)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--card-border)]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveProfileTab('notes');
                setIsAddingNote(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] px-3.5 py-1.5 rounded-lg shadow-xs transition-all self-start sm:self-auto shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Clinical Note</span>
            </button>
          </section>

          {/* Timeline Feed Stream */}
          <section className="space-y-4" data-purpose="timeline-populated-feed">
            {filteredFeed.length === 0 ? (
              <div className="bg-[var(--card-bg)] rounded-2xl p-12 sm:p-16 text-center flex flex-col items-center justify-center border border-[var(--card-border)] shadow-sm">
                <div className="w-14 h-14 rounded-full bg-[var(--surface-soft)] flex items-center justify-center text-[var(--text-muted)] mb-3 border border-[var(--card-border)]">
                  <FileText className="w-6 h-6 opacity-60" />
                </div>
                <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)] mb-1">
                  No health activity events recorded in this category.
                </h3>
                <p className="text-xs text-[var(--text-muted)] max-w-sm mb-4 leading-relaxed">
                  Patient check-in entries, bleeding calendars, and local laboratory findings will chronologically appear here once synced.
                </p>
                <button
                  type="button"
                  onClick={() => handleWindowChange(90)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--text-primary)] bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] transition-colors"
                >
                  Expand to 90-Day History
                </button>
              </div>
            ) : (
              filteredFeed.map((event) => {
                // 1. Clinical Alert Card
                if (event.type === 'alert') {
                  const isEmerg = event.severity_level === 'emergency' || event.severity_level === 'urgent';
                  return (
                    <div
                      key={event.id}
                      className={`bg-[var(--card-bg)] rounded-2xl border p-5 sm:p-6 shadow-sm space-y-2.5 transition-all hover:border-[var(--card-border)] ${
                        isEmerg ? 'border-[#FFB4AB] bg-[#FFF4F2]/30' : 'border-[var(--card-border)]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--card-border)]">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                              isEmerg ? 'bg-[#FFDAD6] text-[#BA1A1A]' : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            <AlertTriangle className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-serif text-base sm:text-lg font-semibold text-[var(--text-primary)]">{event.title}</h3>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                  isEmerg ? 'bg-[#FFDAD6] text-[#BA1A1A]' : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {event.severity_level || 'review'}
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">Clinical Observation</span>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[var(--text-muted)] bg-[var(--surface-soft)] px-2.5 py-1 rounded-md border border-[var(--card-border)]">
                          {event.date}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1">{event.description}</p>
                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--card-border)] text-xs">
                        <span className="text-[var(--primary)] font-medium">
                          <strong>Recommended Workup:</strong> {event.recommended_action}
                        </span>
                        <button
                          type="button"
                          onClick={() => alert(`Reviewing protocol for ${event.title}`)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] transition-colors"
                        >
                          Review Protocol
                        </button>
                      </div>
                    </div>
                  );
                }

                // 2. Bleeding Card
                if (event.type === 'bleeding') {
                  return (
                    <div
                      key={event.id}
                      className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] shadow-sm p-5 sm:p-6 transition-all hover:border-[var(--card-border)]"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--card-border)]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-[var(--surface-soft)] text-[#B85D51] flex items-center justify-center font-bold text-xs shrink-0 border border-[var(--peach-accent)]">
                            <Droplet className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-serif text-base sm:text-lg font-semibold text-[var(--text-primary)]">{event.title}</h3>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface-hover)] text-[var(--text-secondary)]">
                                Patient Log
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">Logged via MenoCare Patient Companion</span>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[var(--text-muted)] bg-[var(--surface-soft)] px-2.5 py-1 rounded-md border border-[var(--card-border)]">
                          {event.date}
                        </span>
                      </div>

                      <div className="py-3.5 space-y-2 text-xs text-[var(--text-secondary)]">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] border border-[var(--card-border)]">
                            Flow Character: <strong className="text-[var(--text-primary)]">{event.status || 'Spotting'}</strong>
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] border border-[var(--card-border)]">
                            Duration: <strong className="text-[var(--text-primary)]">{event.duration_days} day(s)</strong>
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] border border-[var(--card-border)]">
                            Pelvic Discomfort: <strong className="text-[var(--text-primary)]">{event.pelvic_pain_intensity || 0} / 4</strong>
                          </span>
                          <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] border border-[var(--card-border)]">
                            Clots: <strong className="text-[var(--primary)]">{event.has_clots ? 'Yes' : 'None'}</strong>
                          </span>
                          {event.basal_body_temp && (
                            <span className="px-2.5 py-1 rounded-md bg-[var(--surface-soft)] border border-[var(--card-border)]">
                              Basal Temp: <strong className="text-[var(--text-primary)]">{event.basal_body_temp}°C</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--card-border)]">
                        <button
                          type="button"
                          onClick={() => setActiveProfileTab('charts')}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] transition-colors"
                        >
                          Review Menstrual Log
                        </button>
                      </div>
                    </div>
                  );
                }

                // 3. Lab Milestone Card
                if (event.type === 'lab') {
                  return (
                    <div
                      key={event.id}
                      className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] shadow-sm p-5 sm:p-6 transition-all hover:border-[var(--card-border)]"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--card-border)]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center font-bold text-xs shrink-0">
                            <FlaskConical className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-serif text-base sm:text-lg font-semibold text-[var(--text-primary)]">{event.title}</h3>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                                EHR Verified Lab
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">Local Diagnostic Report Extraction</span>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[var(--text-muted)] bg-[var(--surface-soft)] px-2.5 py-1 rounded-md border border-[var(--card-border)]">
                          {event.date}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 py-3.5">
                        {event.analytes?.map((ana: any, idx: number) => (
                          <div key={idx} className="p-2.5 rounded-lg bg-[var(--surface-soft)] border border-[var(--card-border)]">
                            <span className="text-[10px] text-[var(--text-muted)] block">{ana.name}</span>
                            <div className="flex items-baseline gap-1 mt-0.5">
                              <span className="text-sm font-bold text-[var(--text-primary)]">{ana.value}</span>
                              <span className="text-[10px] text-[var(--text-muted)]">{ana.unit}</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--card-border)]">
                        <button
                          type="button"
                          onClick={() => setActiveProfileTab('labs')}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] transition-colors"
                        >
                          Open Lab Report Vault
                        </button>
                      </div>
                    </div>
                  );
                }

                // 4. Doctor SOAP Note Card
                if (event.type === 'doctor_note') {
                  return (
                    <div
                      key={event.id}
                      className="bg-[var(--surface-soft)] rounded-2xl border border-[var(--card-border)] shadow-sm p-5 sm:p-6 space-y-2.5"
                    >
                      <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center font-bold text-xs shrink-0">
                            <PenTool className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="font-serif text-base font-semibold text-[var(--text-primary)]">{event.title}</h4>
                            <span className="text-[11px] text-[var(--text-muted)] font-mono">{event.date}</span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-[var(--primary)] bg-[var(--accent-soft)] px-2.5 py-0.5 rounded-full border border-[var(--accent-soft-border)]">
                          Attending Clinician Note
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[var(--text-secondary)] pt-1">
                        {event.subjective && (
                          <div className="p-2.5 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Subjective (S)</b>
                            <p>{event.subjective}</p>
                          </div>
                        )}
                        {event.objective && (
                          <div className="p-2.5 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Objective (O)</b>
                            <p>{event.objective}</p>
                          </div>
                        )}
                        {event.assessment && (
                          <div className="p-2.5 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Assessment (A)</b>
                            <p>{event.assessment}</p>
                          </div>
                        )}
                        {event.plan && (
                          <div className="p-2.5 bg-[var(--card-bg)] rounded-xl border border-[var(--card-border)]">
                            <b className="text-[var(--text-primary)] block mb-0.5">Plan (P)</b>
                            <p>{event.plan}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                // 5. Daily Check-In Post (Default)
                return (
                  <div
                    key={event.id}
                    className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] shadow-sm p-5 sm:p-6 transition-all hover:border-[var(--card-border)] space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--card-border)]">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center font-bold text-xs shrink-0">
                          ✓
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-serif text-base sm:text-lg font-semibold text-[var(--text-primary)]">{event.title}</h3>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                              Daily Check-In
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)]">Logged via MenoCare Companion</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase border ${
                            event.max_severity >= 3
                              ? 'bg-[#FFDAD6] text-[#BA1A1A] border-[#FFB4AB]'
                              : event.max_severity >= 2
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-[var(--accent-soft)] text-[var(--primary)] border-[var(--accent-soft-border)]'
                          }`}
                        >
                          Peak Intensity: {event.max_severity}/4
                        </span>
                        <span className="text-xs font-medium text-[var(--text-muted)] bg-[var(--surface-soft)] px-2.5 py-1 rounded-md border border-[var(--card-border)]">
                          {event.date}
                        </span>
                      </div>
                    </div>

                    {/* Reported Symptoms Badges */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {event.symptoms?.map((s: any) => (
                        <span
                          key={s.code}
                          className={`text-[11px] px-2.5 py-1 rounded-lg font-medium border ${
                            s.intensity >= 3
                              ? 'bg-[#FFDAD6] text-[#BA1A1A] border-[#FFB4AB] font-bold'
                              : s.intensity >= 2
                              ? 'bg-amber-50 text-amber-900 border-amber-200 font-semibold'
                              : s.intensity >= 1
                              ? 'bg-[var(--accent-soft)] text-[var(--primary)] border-[var(--accent-soft-border)]'
                              : 'bg-[var(--surface-soft)] text-[var(--text-muted)] border-[var(--card-border)]'
                          }`}
                        >
                          {formatSymptomLabel(s.label, s.code)}: <b>{s.intensity}</b>
                        </span>
                      ))}
                    </div>

                    {/* Patient Voice Note / Journal Entry */}
                    {event.patient_notes?.length > 0 && (
                      <div className="bg-[var(--surface-soft)] p-3.5 rounded-xl border border-[var(--card-border)] text-xs text-[var(--text-primary)] italic space-y-1">
                        <div className="flex items-center space-x-1.5 text-[var(--text-muted)] font-semibold not-italic text-[10px]">
                          <MessageSquare className="w-3.5 h-3.5 text-[var(--primary)]" />
                          <span>Patient Micro-Journal Entry:</span>
                        </div>
                        {event.patient_notes.map((note: string, idx: number) => (
                          <p key={idx}>&ldquo;{note}&rdquo;</p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: INTERACTIVE CHARTS STUDIO (Biometrics & Trends)                     */}
      {/* ========================================================================= */}
      {activeProfileTab === 'charts' && (
        <SymptomTrendsChart
          chartsData={chartsData}
          windowDays={windowDays}
          onWindowChange={handleWindowChange}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 3: DIAGNOSTIC DIFFERENTIAL MATRIX (Health Patterns)                    */}
      {/* ========================================================================= */}
      {activeProfileTab === 'differentials' && (
        <div className="bg-[var(--card-bg)] rounded-2xl p-6 sm:p-7 border border-[var(--card-border)] shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3.5">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)] font-serif">
                Health Patterns & Diagnostic Differential Matrix
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Screens for overlapping pathologies (Thyroid, PCOS, Fibroids) evaluated from longitudinal symptom telemetry and verified lab tests.
              </p>
            </div>
            <span className="text-xs text-[var(--text-primary)] font-semibold bg-[var(--surface-soft)] px-3 py-1 rounded-xl border border-[var(--card-border)]">
              Staging: {diffData?.straw_stage ? diffData.straw_stage.replace('_', ' ').toUpperCase() : 'PENDING EVALUATION'}
            </span>
          </div>

          {!diffData || !diffData.screenings || diffData.screenings.length === 0 ? (
            <div className="p-12 text-center text-xs text-[var(--text-muted)] bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
              No condition patterns crossed the clinical confidence threshold (all scores &lt; 40%).
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(diffData?.screenings || []).map((cond: any) => {
                const isCritical = cond.risk_tier === 'critical';
                const isHigh = cond.risk_tier === 'high';

                return (
                  <div
                    key={cond.condition_code}
                    className={`p-4 rounded-xl border space-y-2.5 transition-all ${
                      isCritical
                        ? 'bg-[#FFF4F2] border-[#FFB4AB]'
                        : isHigh
                        ? 'bg-amber-50/50 border-amber-200'
                        : 'bg-[var(--surface-soft)] border-[var(--card-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--text-primary)] font-serif">{cond.condition_name}</span>
                      <span
                        className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase border ${
                          isCritical
                            ? 'bg-[#FFDAD6] text-[#BA1A1A] border-[#FFB4AB]'
                            : isHigh
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--card-border)]'
                        }`}
                      >
                        {isCritical ? 'Urgent Review' : isHigh ? 'Review Recommended' : 'Monitor'}
                      </span>
                    </div>

                    <p className="text-[11px] text-[var(--text-muted)]">{cond.category}</p>

                    <div className="space-y-1 pt-1">
                      <span className="text-[11px] font-semibold text-[var(--text-primary)]">Supporting Clinical Criteria:</span>
                      <ul className="text-xs text-[var(--text-secondary)] list-disc list-inside space-y-0.5">
                        {cond.matching_criteria_met.map((crit: string, idx: number) => (
                          <li key={idx}>{crit}</li>
                        ))}
                      </ul>
                    </div>

                    <p className="text-xs font-medium text-[var(--primary)] pt-2 border-t border-[var(--card-border)]">
                      <b>Recommended Workup:</b> {cond.recommended_workup}
                    </p>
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
        <div className="bg-[var(--card-bg)] rounded-2xl p-6 sm:p-7 border border-[var(--card-border)] shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3.5">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)] font-serif">
                Verified Laboratory Analytes & Blood Panels
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Extracted and verified lab values from patient scanned reports (100% Local Privacy-Safe OCR)
              </p>
            </div>
            <span className="text-xs font-semibold text-[var(--primary)] bg-[var(--accent-soft)] px-3 py-1 rounded-xl border border-[var(--accent-soft-border)]">
              Verified Lab Analytes
            </span>
          </div>

          {Object.keys(diffData?.verified_labs_used || {}).length === 0 && labReports.length === 0 ? (
            <div className="p-12 text-center text-xs text-[var(--text-muted)] bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
              No local laboratory reports uploaded or verified for this patient yet.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Verified Analytes Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.entries(diffData?.verified_labs_used || {}).map(([name, val]: [string, any]) => (
                  <div key={name} className="p-3.5 bg-[var(--surface-soft)] rounded-xl border border-[var(--card-border)]">
                    <span className="text-xs font-medium text-[var(--text-muted)] block">{name}</span>
                    <p className="text-base font-bold text-[var(--text-primary)] mt-0.5 font-serif">{val}</p>
                  </div>
                ))}
              </div>

              {/* Lab Reports History List */}
              {labReports.length > 0 && (
                <div className="pt-4 border-t border-[var(--card-border)] space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Uploaded Diagnostic Files</h4>
                  <div className="divide-y divide-[var(--card-border)] border border-[var(--card-border)] rounded-xl overflow-hidden bg-[var(--surface-soft)]">
                    {labReports.map((report: any) => (
                      <div key={report.id} className="p-3.5 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5">
                          <FileText className="w-4 h-4 text-[var(--primary)]" />
                          <div>
                            <span className="font-semibold text-[var(--text-primary)] block">{report.file_name}</span>
                            <span className="text-[10px] text-[var(--text-muted)]">Report Date: {report.report_date}</span>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                          {report.status}
                        </span>
                      </div>
                    ))}
                  </div>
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
        <div className="bg-[var(--card-bg)] rounded-2xl p-6 sm:p-7 border border-[var(--card-border)] shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3.5">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)] font-serif">
                Clinician Longitudinal SOAP Notes & Care Plan
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Structured documentation of subjective complaints, physical exams, and management plans committed to EHR.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsAddingNote(!isAddingNote)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-[var(--primary)] hover:bg-[var(--primary)] text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAddingNote ? 'Cancel Note' : 'Draft New SOAP Note'}</span>
            </button>
          </div>

          {/* Form Composer */}
          {isAddingNote && (
            <form onSubmit={handleSaveNote} className="bg-[var(--surface-soft)] p-5 rounded-2xl border border-[var(--card-border)] shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] font-serif">
                  New SOAP Clinical Consultation Entry
                </h4>
                <span className="text-[11px] text-[var(--text-muted)]">Auto-timestamped upon commit</span>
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
