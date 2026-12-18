import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Eye,
  FileText,
  FlaskConical,
  Loader2,
  Minus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import type {
  PatientOverviewResponse,
  ReportingPeriodDays,
} from '../../types/patientOverview';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';
import { cleanAppointmentReason } from '../shared/calendar/AppointmentCard';
import {
  AnimatedNumber,
  AnimatedOverlay,
  BotanicalWatermark,
  HatchedProgressBar,
  MiniSparkline,
  OpenCanvasHeader,
  SegmentedControl,
  StatusPill,
  useToast,
} from '../shared';
import type { StatusTone } from '../shared';
import {
  EligibilityProgressBanner,
  extractOverviewEligibility,
  type DiagnosticEligibility,
} from './PatientInsightsView';
import { formatStageLabel } from './MyMenoCareView';

export interface PatientReportsViewProps {
  overview: PatientOverviewResponse | null;
  profile: any | null;
  history: any[];
  appointments: any[];
  selectedDays: ReportingPeriodDays;
  onSelectDays: (days: ReportingPeriodDays) => void;
  onOpenReportPreview: () => void;
  onOpenLabs: () => void;
  onOpenVisitPrep: () => void;
  onOpenUploadLab: () => void;
  /** Bump to re-fetch the lab vault (e.g. after a lab is verified or uploaded). */
  refreshKey?: number;
  /** 30-day clinical data-collection eligibility (falls back to `overview.diagnostic_eligibility`). */
  eligibility?: DiagnosticEligibility | null;
}

interface LabAnalyteRecord {
  id?: string;
  analyte_name: string;
  numeric_value: number;
  unit: string;
  reference_range_low?: number | null;
  reference_range_high?: number | null;
  flag?: string;
  is_verified_by_user?: boolean;
}

interface LabReportRecord {
  id: string;
  file_name: string;
  report_date?: string | null;
  status: string;
  created_at?: string;
  analytes?: LabAnalyteRecord[];
}

interface AiSummaryPayload {
  executive_overview?: string;
  primary_symptom_drivers?: Array<{
    symptom_name: string;
    clinical_trajectory?: string;
    narrative?: string;
    data_citation?: string;
  }>;
  differential_screening_highlights?: Array<{
    condition_name: string;
    confidence_score?: string;
    clinical_rationale?: string;
  }>;
  functional_and_qol_impact?: string;
  data_quality_and_adherence?: string;
  pertinent_clinical_recommendations?: string[];
}

interface GeneratedReportPayload {
  report_id?: string;
  is_fallback_template?: boolean;
  generated_at?: string;
  ai_summary_enabled?: boolean;
  ai_disabled_reason?: string | null;
  ai_summary?: AiSummaryPayload | null;
}

const PERIOD_OPTIONS: ReportingPeriodDays[] = [7, 30, 60, 90];

/**
 * Gemini availability is read from the non-mutating system health endpoint so the
 * Reports page never has to create a stored clinical report just to learn whether
 * the Clinical AI Summary is configured. Any failure simply leaves the status unknown.
 */
import { API_ORIGIN_BASE } from '../../api/config';

async function fetchAiSummaryStatus(): Promise<boolean | null> {
  if (typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${API_ORIGIN_BASE}/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const data = await res.json().catch(() => null);
    return typeof data?.ai_summary_enabled === 'boolean' ? data.ai_summary_enabled : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function hasRenderableAiSummary(summary: AiSummaryPayload | null | undefined): summary is AiSummaryPayload {
  if (!summary || typeof summary !== 'object') return false;
  return Boolean(
    (summary.executive_overview && summary.executive_overview.trim()) ||
    (Array.isArray(summary.primary_symptom_drivers) && summary.primary_symptom_drivers.length > 0) ||
    (Array.isArray(summary.pertinent_clinical_recommendations) &&
      summary.pertinent_clinical_recommendations.length > 0) ||
    (summary.functional_and_qol_impact && summary.functional_and_qol_impact.trim()) ||
    (summary.data_quality_and_adherence && summary.data_quality_and_adherence.trim())
  );
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const cleaned = String(iso).slice(0, 10);
  const parsed = new Date(`${cleaned}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatWindowRange(
  startIso?: string | null,
  endIso?: string | null,
  fallbackDays: number = 30
): string {
  if (startIso && endIso) {
    const s = new Date(`${String(startIso).slice(0, 10)}T00:00:00`);
    const e = new Date(`${String(endIso).slice(0, 10)}T00:00:00`);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      const sameYear = s.getFullYear() === e.getFullYear();
      const startLabel = s.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : { year: 'numeric' }),
      });
      const endLabel = e.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return `${startLabel} – ${endLabel}`;
    }
  }
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - fallbackDays);
  return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

function intensityLabel(avg: number): string {
  if (avg >= 3.0) return 'Severe';
  if (avg >= 2.0) return 'Strong';
  if (avg >= 1.0) return 'Moderate';
  if (avg > 0) return 'Mild';
  return 'None';
}

function tierToTone(tier?: string | null): StatusTone {
  if (tier === 'High') return 'urgent';
  if (tier === 'Moderate') return 'caution';
  if (tier === 'Mild' || tier === 'Minimal') return 'positive';
  return 'neutral';
}

function trajectoryTone(direction?: string | null): StatusTone {
  const norm = String(direction || '').toLowerCase();
  if (norm === 'improving' || norm === 'decreasing') return 'positive';
  if (norm === 'worsening' || norm === 'increasing') return 'urgent';
  if (norm === 'stable') return 'neutral';
  return 'info';
}

function formatDoctorName(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.trim().replace(/^(?:dr\.?\s+)+/i, '').trim();
  return cleaned ? `Dr. ${cleaned}` : null;
}

type AiAvailability = 'unknown' | 'enabled' | 'disabled';
type AiCardState = 'probing' | 'unknown' | 'available' | 'disabled' | 'unavailable' | 'ready';

export const PatientReportsView: React.FC<PatientReportsViewProps> = ({
  overview,
  profile,
  history,
  appointments,
  selectedDays,
  onSelectDays,
  onOpenReportPreview,
  onOpenLabs,
  onOpenVisitPrep,
  onOpenUploadLab,
  refreshKey,
  eligibility,
}) => {
  const toast = useToast();
  const todayIso = getLocalTodayISO();

  const [labReports, setLabReports] = useState<LabReportRecord[]>([]);
  const [isLoadingLabs, setIsLoadingLabs] = useState<boolean>(true);
  const hasLoadedLabsRef = useRef(false);

  const [generatedReport, setGeneratedReport] = useState<GeneratedReportPayload | null>(null);
  const [generatedForDays, setGeneratedForDays] = useState<ReportingPeriodDays | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  // Honest Clinical AI Summary availability (null/unknown until confirmed by the server)
  const [aiAvailability, setAiAvailability] = useState<AiAvailability>('unknown');
  const [isProbingAi, setIsProbingAi] = useState<boolean>(true);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [isAiSummaryOpen, setIsAiSummaryOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isAiSummaryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsAiSummaryOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAiSummaryOpen]);

  // Non-blocking lab vault fetch; re-runs whenever `refreshKey` changes (e.g. lab verified)
  useEffect(() => {
    let active = true;
    const isFirstLoad = !hasLoadedLabsRef.current;
    if (isFirstLoad) setIsLoadingLabs(true);
    api
      .listLabReports()
      .then((res) => {
        if (active && Array.isArray(res)) {
          setLabReports(res);
        }
      })
      .catch(() => {
        if (active && isFirstLoad) setLabReports([]);
      })
      .finally(() => {
        if (active) {
          hasLoadedLabsRef.current = true;
          setIsLoadingLabs(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  // Non-mutating availability probe (never creates a stored ClinicalReport row)
  useEffect(() => {
    let active = true;
    fetchAiSummaryStatus().then((enabled) => {
      if (!active) return;
      if (enabled !== null) setAiAvailability(enabled ? 'enabled' : 'disabled');
      setIsProbingAi(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // "Unlocks automatically": while disabled, quietly re-check when the patient returns
  // to the tab so a newly configured Gemini key is picked up without a hard reload.
  useEffect(() => {
    if (aiAvailability !== 'disabled') return;
    let active = true;
    const reprobe = () => {
      fetchAiSummaryStatus().then((enabled) => {
        if (active && enabled === true) setAiAvailability('enabled');
      });
    };
    window.addEventListener('focus', reprobe);
    document.addEventListener('visibilitychange', reprobe);
    return () => {
      active = false;
      window.removeEventListener('focus', reprobe);
      document.removeEventListener('visibilitychange', reprobe);
    };
  }, [aiAvailability]);

  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      await api.downloadClinicalPdfBlob(selectedDays);
      toast.success(
        'Health Passport PDF downloaded',
        `Saved your ${selectedDays}-day watermarked clinical summary.`
      );
    } catch (err: any) {
      toast.error(
        'Export failed',
        err?.message || 'Unable to download the PDF report right now.'
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleGenerateSummary = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setGenerateError(null);
    try {
      const res = await api.generateSummary(selectedDays);
      const aiEnabled = res?.ai_summary_enabled === true;
      const hasSummary = hasRenderableAiSummary(res?.ai_summary);

      // The server is explicit when Gemini is not configured (or returns no summary at
      // all): show the honest "pending configuration" state, never placeholder prose.
      if (!hasSummary && !aiEnabled) {
        setAiAvailability('disabled');
        setGeneratedReport(null);
        setGeneratedForDays(null);
        setGenerateError(null);
        return;
      }

      if (!hasSummary) {
        // Gemini is configured but returned no validated narrative (timeout / factual-check guard)
        setAiAvailability('enabled');
        setGeneratedReport(null);
        setGeneratedForDays(null);
        setGenerateError(
          'The AI service returned no validated narrative for this window. No placeholder text has been added — your deterministic analytics are unaffected.'
        );
        return;
      }

      setAiAvailability('enabled');
      setGeneratedReport(res);
      setGeneratedForDays(selectedDays);
      toast.success(
        'Clinical AI summary ready',
        `A ${selectedDays}-day narrative was synthesized from your recorded check-ins and verified labs.`
      );
    } catch (err: any) {
      toast.error(
        'Could not generate summary',
        err?.message || 'Please try again in a moment.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCloseSummary = () => {
    setIsAiSummaryOpen(false);
  };

  // Clinical metrics derived from real overview + history
  const avgDailyBurden = overview?.overall_summary?.avg_daily_burden ?? null;
  const burdenTier = overview?.overall_summary?.burden_tier ?? null;
  const scaleMax = overview?.overall_summary?.scale_max ?? 24;

  const burdenSparkValues = useMemo(() => {
    return (overview?.burden_series || [])
      .map((pt) => pt.burden)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  }, [overview?.burden_series]);

  const loggedDays = overview?.period?.logged_days ?? Math.min(history.length, selectedDays);
  const periodDays = overview?.period?.days ?? selectedDays;
  const adherencePct = useMemo(() => {
    if (typeof overview?.period?.adherence_pct === 'number') {
      return Math.max(0, Math.min(100, Math.round(overview.period.adherence_pct)));
    }
    return Math.max(0, Math.min(100, Math.round((loggedDays / Math.max(1, periodDays)) * 100)));
  }, [overview?.period?.adherence_pct, loggedDays, periodDays]);

  const topSymptoms = useMemo(() => {
    return (overview?.symptom_ranking || [])
      .filter((s) => s.reported_days > 0 || s.assessed_days > 0)
      .slice(0, 4);
  }, [overview?.symptom_ranking]);

  // Real Lab Vault aggregates
  const labStats = useMemo(() => {
    const totalPanels = labReports.length;
    const verifiedPanels = labReports.filter((r) => r.status === 'verified').length;
    const pendingPanels = Math.max(0, totalPanels - verifiedPanels);
    let totalAnalytes = 0;
    let verifiedAnalytes = 0;
    let flaggedAnalytes = 0;

    for (const report of labReports) {
      const analytes = Array.isArray(report.analytes) ? report.analytes : [];
      totalAnalytes += analytes.length;
      for (const a of analytes) {
        if (a.is_verified_by_user || report.status === 'verified') {
          verifiedAnalytes += 1;
        }
        const f = String(a.flag || '').toLowerCase();
        if (f === 'high' || f === 'low' || f === 'critical') {
          flaggedAnalytes += 1;
        }
      }
    }

    const sorted = [...labReports].sort((a, b) =>
      String(b.report_date || b.created_at || '').localeCompare(
        String(a.report_date || a.created_at || '')
      )
    );
    return {
      totalPanels,
      verifiedPanels,
      pendingPanels,
      totalAnalytes,
      verifiedAnalytes,
      flaggedAnalytes,
      latestReport: sorted[0] || null,
    };
  }, [labReports]);

  // Upcoming appointment for Visit Prep card
  const upcomingVisit = useMemo(() => {
    const valid = (appointments || []).filter((a) => {
      if (!a) return false;
      const st = String(a.status || '').toLowerCase();
      if (st === 'completed' || st === 'cancelled') return false;
      if (a.requested_date && String(a.requested_date).slice(0, 10) < todayIso) {
        return false;
      }
      return true;
    });
    valid.sort((a, b) =>
      String(a.requested_date || '9999-12-31').localeCompare(
        String(b.requested_date || '9999-12-31')
      )
    );
    return valid[0] || null;
  }, [appointments, todayIso]);

  // Transparent clinical Data Readiness % for Health Passport Focal Card
  const readiness = useMemo(() => {
    const checkInScore = Math.min(60, Math.round((adherencePct / 100) * 60));
    const labScore = labStats.verifiedAnalytes > 0 ? 20 : labStats.totalPanels > 0 ? 10 : 0;
    const profileScore = profile?.straw_stage ? 10 : 0;
    const symptomContextScore = topSymptoms.length > 0 || history.length > 0 ? 10 : 0;
    const pct = Math.max(0, Math.min(100, checkInScore + labScore + profileScore + symptomContextScore));
    const label =
      pct >= 75
        ? 'Consultation ready'
        : pct >= 40
        ? 'Building strong record'
        : 'Getting started';
    return { pct, label };
  }, [adherencePct, labStats.verifiedAnalytes, labStats.totalPanels, profile?.straw_stage, topSymptoms.length, history.length]);

  const stageLabel = profile?.straw_stage
    ? formatStageLabel(profile.straw_stage)
    : 'Menopause Transition';
  const linkedDoctor = formatDoctorName(profile?.linked_doctor_name || profile?.doctor_name);
  const windowRangeLabel = formatWindowRange(
    overview?.period?.start_date,
    overview?.period?.end_date,
    selectedDays
  );

  const resolvedEligibility = eligibility ?? extractOverviewEligibility(overview);

  const summary = hasRenderableAiSummary(generatedReport?.ai_summary)
    ? generatedReport!.ai_summary
    : null;
  const isStaleWindow =
    generatedReport !== null && generatedForDays !== null && generatedForDays !== selectedDays;

  const aiCardState: AiCardState = summary
    ? 'ready'
    : aiAvailability === 'disabled'
    ? 'disabled'
    : aiAvailability === 'enabled'
    ? generateError
      ? 'unavailable'
      : 'available'
    : isProbingAi
    ? 'probing'
    : 'unknown';

  const renderAiSummaryModal = () => {
    const statusBadge =
      aiCardState === 'ready' && summary
        ? { tone: 'accent' as StatusTone, label: 'AI-Assisted' }
        : aiCardState === 'unavailable'
        ? { tone: 'caution' as StatusTone, label: 'Unavailable' }
        : aiCardState === 'disabled'
        ? { tone: 'neutral' as StatusTone, label: 'Disabled' }
        : null;

    const isUnconfirmed = aiCardState === 'probing' || aiCardState === 'unknown';

    const modal = (
      <AnimatedOverlay
        open={isAiSummaryOpen}
        onClose={handleCloseSummary}
        variant="modal"
        zIndexClassName="z-50"
        backdropClassName="flex items-center justify-center p-4 sm:p-6 backdrop-blur-sm"
        ariaLabelledBy="clinical-ai-summary-title"
        panelClassName="mc-studio-card w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
          {/* Modal Header */}
          <div className="flex items-start justify-between gap-3 p-5 sm:p-6 pb-4 border-b border-[var(--border-hairline)] shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    id="clinical-ai-summary-title"
                    className="text-[15.5px] font-semibold text-[var(--text-primary)]"
                  >
                    Clinical AI Summary
                  </h3>
                  {statusBadge && (
                    <StatusPill tone={statusBadge.tone} className="text-[10.5px] px-2 py-0">
                      {statusBadge.label}
                    </StatusPill>
                  )}
                  {aiCardState === 'ready' && generatedForDays && (
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {generatedForDays}-day window
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                  {aiCardState === 'ready' && summary
                    ? 'Grounded in your recorded check-ins and verified labs · For clinician discussion'
                    : aiCardState === 'disabled'
                    ? 'Awaiting Gemini API key configuration'
                    : `Optional clinician-ready synthesis for your ${selectedDays}-day report`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {aiCardState === 'ready' && summary && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={handleGenerateSummary}
                  className="min-h-[38px] px-3 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[11.5px] font-semibold text-[var(--primary)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-55 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${isGenerating ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isStaleWindow ? `Update (${selectedDays}d)` : 'Refresh'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCloseSummary}
                aria-label="Close clinical AI summary"
                className="min-w-[40px] min-h-[40px] rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] inline-flex items-center justify-center transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4">
            {/* 1) Real, server-validated Gemini narrative (only when credentials are configured) */}
            {aiCardState === 'ready' && summary && (
              <>
                {summary.executive_overview && (
                  <p className="text-[13.5px] text-[var(--text-primary)] leading-relaxed">
                    {summary.executive_overview}
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-[var(--border-hairline)] text-[12.5px]">
                  {summary.primary_symptom_drivers &&
                    summary.primary_symptom_drivers.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] block">
                          Primary Symptom Drivers
                        </span>
                        <div className="space-y-2">
                          {summary.primary_symptom_drivers.slice(0, 4).map((d, idx) => (
                            <div key={idx} className="space-y-0.5 leading-relaxed">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {d.symptom_name}
                                </span>
                                {d.clinical_trajectory && (
                                  <StatusPill
                                    tone={trajectoryTone(d.clinical_trajectory)}
                                    className="text-[10px] px-1.5 py-0 capitalize"
                                  >
                                    {d.clinical_trajectory}
                                  </StatusPill>
                                )}
                                {d.data_citation && (
                                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                                    {d.data_citation}
                                  </span>
                                )}
                              </div>
                              {d.narrative && (
                                <p className="text-[12px] text-[var(--text-secondary)]">
                                  {d.narrative}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {summary.pertinent_clinical_recommendations &&
                    summary.pertinent_clinical_recommendations.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] block">
                          Discussion Points for Your Visit
                        </span>
                        <ul className="space-y-2 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                          {summary.pertinent_clinical_recommendations.map((rec, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2
                                className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{rec}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>

                {summary.differential_screening_highlights &&
                  summary.differential_screening_highlights.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                      <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] block">
                        Screening Highlights for Your Clinician
                      </span>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {summary.differential_screening_highlights.map((h, idx) => (
                          <li
                            key={`${h.condition_name}-${idx}`}
                            className="p-3 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-1"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                                {h.condition_name}
                              </span>
                              {h.confidence_score && (
                                <StatusPill
                                  tone="neutral"
                                  className="text-[10.5px] px-2 py-0 tabular-nums"
                                >
                                  {h.confidence_score}
                                </StatusPill>
                              )}
                            </div>
                            {h.clinical_rationale && (
                              <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                                {h.clinical_rationale}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Screening highlights are pattern matches for discussion with your clinician — not a diagnosis.
                      </p>
                    </div>
                  )}

                {(summary.functional_and_qol_impact || summary.data_quality_and_adherence) && (
                  <div className="pt-3 border-t border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                    {summary.functional_and_qol_impact && (
                      <p>
                        <strong className="font-semibold text-[var(--text-primary)]">
                          Daily impact:{' '}
                        </strong>
                        {summary.functional_and_qol_impact}
                      </p>
                    )}
                    {summary.data_quality_and_adherence && (
                      <p>
                        <strong className="font-semibold text-[var(--text-primary)]">
                          Data completeness:{' '}
                        </strong>
                        {summary.data_quality_and_adherence}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {/* 2) Gemini is configured but produced no validated narrative for this request */}
            {aiCardState === 'unavailable' && (
              <div className="space-y-3">
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {generateError}
                </p>
                <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
                  Deterministic analytics and watermarked PDF export remain active.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={handleGenerateSummary}
                    className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 shadow-warm-xs transition-colors disabled:opacity-60 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Retrying…</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Try Again</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* 3) Gemini is not configured: an honest, calm status notice. Never any placeholder prose. */}
            {aiCardState === 'disabled' && (
              <div className="space-y-2.5">
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Clinical AI Summary is currently disabled (awaiting Gemini API key).
                </p>
                <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                  Deterministic analytics, 30-day eligibility tracking, and watermarked PDF export
                  are fully active. AI narrative synthesis will unlock automatically once Gemini API
                  credentials are configured.
                </p>
              </div>
            )}

            {/* 4) Gemini is configured (or status is unconfirmed): explicit, user-initiated generation only */}
            {(aiCardState === 'available' || aiCardState === 'probing' || aiCardState === 'unknown') && (
              <div className="space-y-4">
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {aiCardState === 'probing'
                    ? 'Checking whether AI narrative synthesis is configured for your care platform…'
                    : isUnconfirmed
                    ? 'AI narrative synthesis is only available when Gemini API credentials are configured. Deterministic analytics, 30-day eligibility tracking, and watermarked PDF export are always available.'
                    : `Synthesize your ${selectedDays}-day symptom trajectory, adherence, and verified biomarkers into clinician-ready notes.`}
                </p>

                <button
                  type="button"
                  disabled={isGenerating || aiCardState === 'probing'}
                  onClick={handleGenerateSummary}
                  className="mc-press min-h-[42px] px-5 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 shadow-warm-xs transition-colors disabled:opacity-60 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Synthesizing…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isUnconfirmed ? 'Check Availability' : 'Generate Clinical Summary'}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
      </AnimatedOverlay>
    );

    return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
  };

  return (
    <div className="space-y-6 pb-8">
      <OpenCanvasHeader
        title="Reports"
        subtitle="Export structured clinical summaries, verified lab panels, and visit dossiers."
        actions={
          <SegmentedControl<ReportingPeriodDays>
            options={PERIOD_OPTIONS.map((d) => ({ value: d, label: `${d}d` }))}
            value={selectedDays}
            onChange={onSelectDays}
            ariaLabel="Reporting period"
            size="sm"
            className="[&_button]:min-h-[40px] [&_button]:min-w-[42px]"
          />
        }
      />

      {/* 30-Day Clinical Data Collection Progress */}
      <EligibilityProgressBanner eligibility={resolvedEligibility} compact />

      {/* Asymmetric 8/4 Studio Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start mc-stagger">
        {/* LEFT 8 COLS: Live Editorial Dossier Preview Card */}
        <section
          aria-label="Clinical Health Passport Dossier Preview"
          className="lg:col-span-8 mc-studio-card p-4 sm:p-7 space-y-6"
        >
          {/* Crisp Document Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--primary)]">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Live Clinical Dossier</span>
                </span>
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
                  {windowRangeLabel}
                </span>
              </div>

              <h2 className="font-serif text-[22px] sm:text-[25px] font-normal tracking-[-0.02em] text-[var(--text-primary)] leading-tight">
                MenoCare Clinical Health Passport
              </h2>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <StatusPill tone="accent" dot>
                  {stageLabel}
                </StatusPill>
                {linkedDoctor && (
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    Prepared for <span className="font-medium text-[var(--text-primary)]">{linkedDoctor}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsAiSummaryOpen(true)}
                className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--accent-wash)] hover:bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clinical AI Summary</span>
              </button>
              <button
                type="button"
                onClick={onOpenReportPreview}
                className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>Print / Preview</span>
              </button>
            </div>
          </div>

          {/* 3-Column Hairline-Divided Clinical Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
            {/* Metric 1: Single Canonical Symptom Score + History Sparkline */}
            <div className="pb-4 sm:pb-0 sm:pr-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">
                  Symptom Score
                </span>
                {overview?.canonical_symptom_score?.status === 'inconsistent_recent_data' ? (
                  <StatusPill tone="caution" className="text-[10.5px] px-2 py-0">
                    Inconsistent data
                  </StatusPill>
                ) : overview?.canonical_symptom_score?.status === 'building_baseline' ||
                  overview?.canonical_symptom_score?.status === 'no_data' ? (
                  <StatusPill tone="neutral" className="text-[10.5px] px-2 py-0">
                    Not enough data
                  </StatusPill>
                ) : (
                  burdenTier && (
                    <StatusPill tone={tierToTone(burdenTier)} className="text-[10.5px] px-2 py-0">
                      {burdenTier}
                    </StatusPill>
                  )
                )}
              </div>

              <div className="flex items-end justify-between gap-2">
                <div className="flex items-baseline gap-1">
                  <span className="font-sans text-[28px] font-semibold tracking-[-0.025em] text-[var(--text-primary)] leading-none tabular-nums">
                    {avgDailyBurden !== null ? (
                      <AnimatedNumber value={avgDailyBurden} decimals={1} />
                    ) : (
                      '—'
                    )}
                  </span>
                  <span className="text-[13px] font-medium text-[var(--text-muted)] tabular-nums">
                    /{scaleMax}
                  </span>
                </div>
                <MiniSparkline values={burdenSparkValues} width={84} height={26} />
              </div>

              <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {overview?.canonical_symptom_score?.status === 'inconsistent_recent_data'
                  ? 'Recent check-ins inconsistent — score paused'
                  : overview?.canonical_symptom_score?.status === 'building_baseline'
                  ? `Collecting 30-day baseline (${overview.canonical_symptom_score.baseline_days_collected ?? overview.canonical_symptom_score.complete_days_30d} of 30 days)`
                  : burdenSparkValues.length > 1
                  ? `${burdenSparkValues.length} scored days in ${selectedDays}d history`
                  : 'Log check-ins to track trajectory'}
              </p>
            </div>

            {/* Metric 2: Check-In Coverage + HatchedProgressBar */}
            <div className="py-4 sm:py-0 sm:px-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">
                  Check-In Coverage
                </span>
                <span className="text-[12px] font-semibold text-[var(--primary)] tabular-nums">
                  {adherencePct}%
                </span>
              </div>

              <div className="flex items-baseline gap-1">
                <span className="font-sans text-[28px] font-semibold tracking-[-0.025em] text-[var(--text-primary)] leading-none tabular-nums">
                  <AnimatedNumber value={loggedDays} />
                </span>
                <span className="text-[13px] font-medium text-[var(--text-muted)] tabular-nums">
                  /{periodDays} days
                </span>
              </div>

              <HatchedProgressBar
                valuePct={adherencePct}
                tone="primary"
                heightClassName="h-2.5"
                ariaLabel={`Check-in coverage ${adherencePct} percent`}
              />
            </div>

            {/* Metric 3: Verified Labs */}
            <div className="pt-4 sm:pt-0 sm:pl-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[var(--text-muted)]">
                  Verified Labs
                </span>
                {labStats.flaggedAnalytes > 0 && (
                  <StatusPill tone="caution" className="text-[10.5px] px-2 py-0 tabular-nums">
                    {labStats.flaggedAnalytes} flagged
                  </StatusPill>
                )}
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="font-sans text-[28px] font-semibold tracking-[-0.025em] text-[var(--text-primary)] leading-none tabular-nums">
                  {isLoadingLabs ? '—' : <AnimatedNumber value={labStats.verifiedAnalytes} />}
                </span>
                <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                  {labStats.verifiedAnalytes === 1 ? 'marker' : 'markers'}
                </span>
              </div>

              <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {isLoadingLabs
                  ? 'Checking lab vault…'
                  : labStats.totalPanels > 0
                  ? `${labStats.totalPanels} ${labStats.totalPanels === 1 ? 'panel' : 'panels'} · ${labStats.verifiedPanels} verified`
                  : 'No lab panels uploaded yet'}
              </p>
              {!isLoadingLabs && labStats.flaggedAnalytes > 0 && (
                <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                  Your doctor reviews flagged markers with you — no need to interpret alone.
                </p>
              )}
            </div>
          </div>

          {/* Top Reported Symptoms Compact Hairline List */}
          <div className="pt-5 border-t border-[var(--border-hairline)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-sans text-[13.5px] font-semibold text-[var(--text-primary)]">
                Top Reported Symptoms
              </h3>
              <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                Last {selectedDays} days · 0–4 intensity scale
              </span>
            </div>

            {topSymptoms.length === 0 ? (
              <div className="rounded-xl bg-[var(--surface-tint)] border border-dashed border-[var(--border-subtle)] px-4 py-5 text-[12.5px] text-[var(--text-secondary)] text-center">
                No symptoms logged in this {selectedDays}-day window yet. Complete daily check-ins to populate your clinical profile.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {topSymptoms.map((s) => {
                  const avg = s.avg_intensity_across_assessed;
                  const barPct = Math.max(4, Math.min(100, Math.round((avg / 4) * 100)));
                  const tone = trajectoryTone(s.direction);
                  return (
                    <div
                      key={s.code}
                      className="py-2.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                            {s.name}
                          </span>
                          <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                            {s.reported_days}/{s.assessed_days}d · {intensityLabel(avg)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="w-24 sm:w-28 h-1.5 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--primary)] mc-bar-grow-x"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>

                        <span className="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums w-11 text-right">
                          {avg.toFixed(1)}/4
                        </span>

                        <StatusPill tone={tone} className="text-[10.5px] px-2 py-0">
                          {s.direction === 'improving' ? (
                            <TrendingDown className="w-3 h-3" aria-hidden="true" />
                          ) : s.direction === 'worsening' ? (
                            <TrendingUp className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>
                            {s.direction === 'improving'
                              ? 'Easing'
                              : s.direction === 'worsening'
                              ? 'Higher'
                              : s.direction === 'stable'
                              ? 'Steady'
                              : 'New'}
                          </span>
                        </StatusPill>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT 4 COLS: Document Vault Stack */}
        <div className="lg:col-span-4 space-y-5 mc-stagger">
          {/* 1. Health Passport Focal Card (Deep Eucalyptus Gradient + BotanicalWatermark) */}
          <section
            aria-label="Health Passport Export"
            className="mc-studio-card mc-finish-eucalyptus p-6 relative overflow-hidden"
          >
            <BotanicalWatermark className="absolute -bottom-5 -right-5 w-44 h-36 text-current opacity-85" />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 opacity-90" aria-hidden="true" />
                  <h2 className="font-sans text-[14.5px] font-semibold tracking-[-0.01em]">
                    Health Passport
                  </h2>
                </div>
                <span
                  className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold"
                  style={{
                    backgroundColor:
                      'color-mix(in srgb, var(--text-on-accent) 16%, transparent)',
                  }}
                >
                  {selectedDays}d PDF
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11.5px] opacity-80 block">Data Readiness</span>
                <div className="flex items-baseline justify-between gap-2">
                  <AnimatedNumber
                    value={readiness.pct}
                    suffix="%"
                    className="font-sans text-[34px] font-semibold tracking-[-0.025em] leading-none"
                  />
                  <span className="text-[12px] font-medium opacity-90">
                    {readiness.label}
                  </span>
                </div>
              </div>

              {/* Frosted Tactile Readiness Bar */}
              <div className="space-y-1.5">
                <div
                  role="progressbar"
                  aria-valuenow={readiness.pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Health Passport data readiness"
                  className="w-full h-3 rounded-full overflow-hidden p-[2px]"
                  style={{
                    backgroundColor:
                      'color-mix(in srgb, var(--text-on-accent) 18%, transparent)',
                  }}
                >
                  <div
                    className="h-full rounded-full mc-bar-grow-x"
                    style={{
                      width: `${readiness.pct > 0 ? Math.max(readiness.pct, 8) : 0}%`,
                      backgroundColor: 'var(--text-on-accent)',
                      backgroundImage:
                        'repeating-linear-gradient(-45deg, rgba(0, 0, 0, 0.08) 0px, rgba(0, 0, 0, 0.08) 3px, transparent 3px, transparent 8px)',
                    }}
                  />
                </div>
                <p className="text-[11px] opacity-80 leading-snug">
                  Combines check-in coverage, symptom trends, STRAW+10 stage, and verified labs.
                </p>
              </div>

              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={handleDownloadPdf}
                className="mc-press w-full min-h-[44px] px-4 py-2.5 rounded-full text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 backdrop-blur-md transition-opacity hover:opacity-95 disabled:opacity-60 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-on-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--primary)] cursor-pointer"
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--text-on-accent) 16%, transparent)',
                  border:
                    '1px solid color-mix(in srgb, var(--text-on-accent) 28%, transparent)',
                  color: 'var(--text-on-accent)',
                }}
              >
                {isDownloadingPdf ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Exporting PDF…</span>
                  </>
                ) : (
                  <>
                    <span>Download Watermarked PDF</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </section>

          {/* 2. Lab & Biomarker Vault Card */}
          <section
            aria-label="Lab and Biomarker Vault"
            className="mc-studio-card p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                  <FlaskConical className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-sans text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
                    Lab &amp; Biomarker Vault
                  </h2>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    OCR-verified hormone &amp; metabolic panels
                  </p>
                </div>
              </div>
              {!isLoadingLabs && labStats.pendingPanels > 0 && (
                <StatusPill tone="caution" className="text-[10.5px] px-2 py-0 shrink-0">
                  {labStats.pendingPanels} pending
                </StatusPill>
              )}
            </div>

            <div className="grid grid-cols-2 divide-x divide-[var(--border-hairline)] py-1">
              <div className="pr-3 space-y-0.5">
                <span className="text-[11.5px] text-[var(--text-muted)] block">
                  Lab Panels
                </span>
                <span className="font-sans text-[22px] font-semibold text-[var(--text-primary)] tabular-nums leading-tight block">
                  {isLoadingLabs ? '—' : labStats.totalPanels}
                </span>
              </div>
              <div className="pl-4 space-y-0.5">
                <span className="text-[11.5px] text-[var(--text-muted)] block">
                  Verified Markers
                </span>
                <span className="font-sans text-[22px] font-semibold text-[var(--text-primary)] tabular-nums leading-tight block">
                  {isLoadingLabs ? '—' : labStats.verifiedAnalytes}
                </span>
              </div>
            </div>

            {labStats.latestReport ? (
              <div className="p-3 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                    {labStats.latestReport.file_name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                    {formatShortDate(
                      labStats.latestReport.report_date || labStats.latestReport.created_at
                    ) || 'Uploaded panel'}
                  </p>
                </div>
                <StatusPill
                  tone={labStats.latestReport.status === 'verified' ? 'positive' : 'caution'}
                  className="text-[10.5px] px-2 py-0 shrink-0"
                >
                  {labStats.latestReport.status === 'verified' ? 'Verified' : 'Review'}
                </StatusPill>
              </div>
            ) : (
              <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                {isLoadingLabs
                  ? 'Loading uploaded lab records…'
                  : 'Upload blood work (FSH, Estradiol, TSH, Ferritin) to attach verified biomarkers to your reports.'}
              </p>
            )}

            <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenLabs}
                className="min-h-[40px] px-1 rounded-md text-[12.5px] font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <span>View Labs</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenUploadLab}
                className="mc-press min-h-[40px] px-3 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>Upload PDF</span>
              </button>
            </div>
          </section>

          {/* 3. Next Visit Prep Packet Card */}
          <section
            aria-label="Next Visit Prep Packet"
            className="mc-studio-card p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-sans text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
                    Next Visit Prep Packet
                  </h2>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    Questions &amp; consultation agenda
                  </p>
                </div>
              </div>
              {upcomingVisit && (
                <StatusPill tone="accent" className="capitalize text-[10.5px] px-2 py-0 shrink-0">
                  {upcomingVisit.status || 'Scheduled'}
                </StatusPill>
              )}
            </div>

            {upcomingVisit ? (
              <div className="p-3 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-1">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <span>
                    {formatShortDate(upcomingVisit.requested_date) ||
                      upcomingVisit.requested_date ||
                      'Upcoming Visit'}
                  </span>
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] line-clamp-2 pl-5">
                  {upcomingVisit.reason
                    ? cleanAppointmentReason(upcomingVisit.reason)
                    : linkedDoctor
                    ? `Consultation with ${linkedDoctor}`
                    : 'Scheduled clinical consultation'}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  No visit scheduled
                </p>
                <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  Jot down discussion questions and attach recent symptom shifts before your next appointment.
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOpenVisitPrep}
                className="min-h-[40px] px-1 rounded-md text-[12.5px] font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <span>Prepare Visit</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {appointments.length} {appointments.length === 1 ? 'visit' : 'visits'} logged
              </span>
            </div>
          </section>
        </div>
      </div>

      {/* Clinical AI Summary dialog (opened from the Clinical Health Passport header bar) */}
      {renderAiSummaryModal()}
    </div>
  );
};
