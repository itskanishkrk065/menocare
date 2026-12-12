import React, { useMemo, useState } from 'react';
import {
  FileText,
  Download,
  Stethoscope,
  Activity,
  Loader2,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../api/client';
import { ModalShell, useToast } from '../shared';
import {
  EligibilityProgressBanner,
  extractOverviewEligibility,
  type DiagnosticEligibility,
} from './PatientInsightsView';
import { formatStageLabel } from './MyMenoCareView';

interface ReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: any;
  history?: any[];
  patientName?: string;
  strawStage?: string;
  latestMrs?: number | null;
  linkedDoctorName?: string | null;
  selectedDays?: number;
  overview?: any;
  /** 30-day clinical data-collection eligibility (falls back to `overview.diagnostic_eligibility`). */
  eligibility?: DiagnosticEligibility | null;
}

function formatMrsBand(score: number): string {
  if (score <= 4) return 'Minimal Burden';
  if (score <= 8) return 'Mild Burden';
  if (score <= 16) return 'Moderate Burden';
  return 'Significant Burden';
}

function trendLabel(direction?: string | null): string {
  switch (String(direction || '').toLowerCase()) {
    case 'improving':
    case 'decreasing':
      return 'Easing';
    case 'worsening':
    case 'increasing':
      return 'Higher';
    case 'stable':
      return 'Steady';
    case 'newly_reported':
      return 'New';
    default:
      return 'Tracking';
  }
}

function roundPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Minimal shape of an `overview.symptom_ranking` item used by this preview. */
interface RankedSymptomLike {
  name?: string;
  code?: string;
  reported_days?: number;
  assessed_days?: number;
  avg_intensity_across_assessed?: number;
  severity_label?: string;
  direction?: string;
}

/** Never prepends "Dr." when the title is already present (even if repeated). */
function formatClinicianName(raw?: string | null): string | null {
  if (!raw || !String(raw).trim()) return null;
  const cleaned = String(raw).trim().replace(/^(?:dr\.?\s+)+/i, '').trim();
  return cleaned ? `Dr. ${cleaned}` : null;
}

/**
 * Read-only consultation dossier preview.
 *
 * Deliberately NEVER calls `POST /reports/generate` on open: the preview is composed
 * live from the already-loaded `overview` + `eligibility` props, so opening the modal
 * creates zero duplicate `ClinicalReport` rows. The only network call is the explicit,
 * authenticated PDF download.
 */
export const ReportPreviewModal: React.FC<ReportPreviewModalProps> = ({
  isOpen,
  onClose,
  profile,
  history = [],
  patientName,
  strawStage,
  latestMrs,
  linkedDoctorName,
  selectedDays = 30,
  overview,
  eligibility,
}) => {
  const toast = useToast();
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const evaluationDays = selectedDays || 30;

  const handleDownload = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      await api.downloadClinicalPdfBlob(evaluationDays);
      toast.success(
        'Clinical PDF downloaded',
        `Saved your ${evaluationDays}-day consultation dossier.`
      );
    } catch (err: any) {
      toast.error(
        'Download failed',
        err?.message || 'Unable to download the clinical PDF right now.'
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const resolvedEligibility = eligibility ?? extractOverviewEligibility(overview);

  const formattedDate = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const resolvedPatientName = patientName || profile?.full_name || null;
  const resolvedDoctorName =
    linkedDoctorName ?? profile?.linked_doctor_name ?? profile?.doctor_name ?? null;
  const rawStage = strawStage || profile?.straw_stage || null;
  const stageName = rawStage ? formatStageLabel(rawStage) : 'Stage not yet recorded';

  const loggedDays =
    typeof overview?.period?.logged_days === 'number'
      ? overview.period.logged_days
      : history.length;

  const adherencePct = useMemo(() => {
    const fromOverview = overview?.period?.adherence_pct;
    if (typeof fromOverview === 'number' && Number.isFinite(fromOverview)) {
      return roundPct(fromOverview);
    }
    if (loggedDays <= 0) return 0;
    return roundPct((loggedDays / Math.max(1, evaluationDays)) * 100);
  }, [overview, loggedDays, evaluationDays]);

  const hasMrsScore = typeof latestMrs === 'number' && Number.isFinite(latestMrs);
  const clinicianName = formatClinicianName(resolvedDoctorName);

  const narrative = useMemo(() => {
    const headline = overview?.overall_summary?.headline;
    const detail = overview?.overall_summary?.detail;
    if (headline && detail) return `${headline} ${detail}`;
    if (detail) return detail;
    if (headline) return headline;
    if (loggedDays > 0) {
      return `Compiled from ${loggedDays} logged day${loggedDays === 1 ? '' : 's'} within the last ${evaluationDays} days (${adherencePct}% window coverage).`;
    }
    return `No daily check-ins have been recorded in the last ${evaluationDays} days yet. Log daily check-ins to populate longitudinal clinical observations.`;
  }, [overview, loggedDays, evaluationDays, adherencePct]);

  const symptomCards = useMemo(() => {
    const ranked: RankedSymptomLike[] = Array.isArray(overview?.symptom_ranking)
      ? overview.symptom_ranking.filter(
          (s: RankedSymptomLike) => (s.reported_days ?? 0) > 0 || (s.assessed_days ?? 0) > 0
        )
      : [];
    return ranked.slice(0, 3).map((s) => {
      const avg =
        typeof s.avg_intensity_across_assessed === 'number'
          ? s.avg_intensity_across_assessed.toFixed(1)
          : '0.0';
      return {
        key: `rank-${s.code || s.name}`,
        title: s.name || s.code,
        headline: `${avg} / 4 avg`,
        detail: `${s.reported_days ?? 0}/${s.assessed_days ?? 0} days reported · ${trendLabel(s.direction)}${
          s.severity_label ? ` · ${s.severity_label}` : ''
        }`,
      };
    });
  }, [overview]);

  const discussionPoints = useMemo(() => {
    const points: string[] = [];
    points.push(
      `Check-ins recorded on ${loggedDays} of ${evaluationDays} days (${adherencePct}% coverage).`
    );

    const burden = overview?.overall_summary?.avg_daily_burden;
    const scaleMax = overview?.overall_summary?.scale_max ?? 24;
    if (typeof burden === 'number' && Number.isFinite(burden)) {
      const tier = overview?.overall_summary?.burden_tier;
      points.push(
        `Average daily symptom burden ${burden.toFixed(1)} / ${scaleMax}${tier ? ` (${tier})` : ''}.`
      );
    }

    // Most frequently reported = highest number of reported days (not the burden ranking)
    const reportable: RankedSymptomLike[] = Array.isArray(overview?.symptom_ranking)
      ? overview.symptom_ranking.filter((s: RankedSymptomLike) => (s.reported_days ?? 0) > 0)
      : [];
    const mostReported = reportable.reduce<RankedSymptomLike | null>((best, s) => {
      if (!best) return s;
      return (s.reported_days ?? 0) > (best.reported_days ?? 0) ? s : best;
    }, null);
    if (mostReported) {
      const avg =
        typeof mostReported.avg_intensity_across_assessed === 'number'
          ? mostReported.avg_intensity_across_assessed.toFixed(1)
          : '0.0';
      points.push(
        `Most frequently reported: ${mostReported.name} — on ${mostReported.reported_days} of ${mostReported.assessed_days ?? mostReported.reported_days} logged days, ${avg}/4 on average.`
      );
    }

    const direction = String(overview?.overall_summary?.direction || '').toLowerCase();
    if (direction === 'improving' || direction === 'worsening' || direction === 'stable') {
      points.push(
        `Overall symptom direction across this window: ${direction === 'improving' ? 'easing' : direction === 'worsening' ? 'higher than before' : 'about the same'}.`
      );
    }
    return points;
  }, [overview, loggedDays, evaluationDays, adherencePct]);

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      maxWidthClassName="max-w-3xl"
      icon={<FileText className="w-4 h-4" aria-hidden="true" />}
      title={
        <span className="inline-flex items-center gap-2 flex-wrap">
          <span>Your Doctor Consultation Dossier</span>
          <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] hidden sm:inline-block">
            {evaluationDays}-Day Summary
          </span>
        </span>
      }
      subtitle={`Formatted clinical summary prepared for ${clinicianName || 'your healthcare provider'}.`}
      bodyClassName="p-4 sm:p-8 bg-[var(--surface-panel)]"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-[11.5px] sm:text-xs text-[var(--text-secondary)] leading-relaxed">
            Preview is built live from your recorded data — nothing is stored or shared
            until you download it.
          </span>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto sm:ml-auto shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="mc-press min-h-[44px] flex-1 sm:flex-none px-4 py-2 rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              Close Preview
            </button>
            <button
              type="button"
              disabled={isDownloadingPdf}
              onClick={handleDownload}
              className="mc-press min-h-[44px] flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold shadow-warm-xs inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              {isDownloadingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Preparing PDF…</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Official PDF</span>
                </>
              )}
            </button>
          </div>
        </div>
      }
    >
      <div className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-8 border border-[var(--border-subtle)] shadow-warm-sm space-y-5 sm:space-y-6 max-w-2xl mx-auto">
        {/* Paper Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h3 className="font-serif text-lg sm:text-xl font-bold text-[var(--text-primary)]">
              MENOCARE CLINICAL HEALTH DOSSIER
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
              Previewed: {formattedDate} · {evaluationDays}-Day Evaluation Window
              {resolvedPatientName ? ` · ${resolvedPatientName}` : ''}
            </p>
          </div>
          <div className="sm:text-right">
            <span className="text-xs font-semibold text-[var(--primary)] block">
              Patient Health Telemetry
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              MRS &amp; STRAW+10 Validated
            </span>
          </div>
        </div>

        {/* Patient & Clinic Meta Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)] text-xs">
          <div>
            <span className="text-[var(--text-muted)] block text-[10px] uppercase font-bold tracking-wider">
              Transition Stage
            </span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block break-words">
              {stageName}
            </span>
          </div>

          <div>
            <span className="text-[var(--text-muted)] block text-[10px] uppercase font-bold tracking-wider">
              Symptom Score (MRS)
            </span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block tabular-nums">
              {hasMrsScore ? `${latestMrs} / 44 Composite` : 'Not assessed'}
            </span>
            <span className="text-[10px] text-[var(--primary)] font-medium">
              {hasMrsScore ? formatMrsBand(latestMrs) : 'Complete MRS assessment to baseline'}
            </span>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <span className="text-[var(--text-muted)] block text-[10px] uppercase font-bold tracking-wider">
              Logged Check-ins
            </span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block tabular-nums">
              {loggedDays} {loggedDays === 1 ? 'Daily Entry' : 'Daily Entries'}
            </span>
            <span className="text-[10px] text-[var(--primary)] font-medium tabular-nums">
              {loggedDays > 0
                ? `${adherencePct}% coverage (${evaluationDays}d window)`
                : 'No entries logged yet'}
            </span>
          </div>
        </div>

        {/* 30-Day Clinical Data Collection status (deterministic, from the overview payload) */}
        <EligibilityProgressBanner eligibility={resolvedEligibility} compact />

        {/* Recorded Clinical Overview */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Symptom Trajectory &amp; Clinical Observations</span>
            </h4>
            <span className="text-[10.5px] font-medium text-[var(--text-muted)] inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              <span>Recorded data only</span>
            </span>
          </div>

          <div className="p-4 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)]">
            <p className="text-xs text-[var(--text-primary)] leading-relaxed">{narrative}</p>
          </div>
        </div>

        {/* Real Primary Symptom Breakdown */}
        {symptomCards.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {symptomCards.map((card) => (
              <div
                key={card.key}
                className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-tint)] space-y-1"
              >
                <span className="text-[11px] font-semibold text-[var(--text-secondary)] block truncate">
                  {card.title}
                </span>
                <span className="font-serif text-base font-bold text-[var(--primary)] block">
                  {card.headline}
                </span>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                  {card.detail}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-tint)] text-xs text-[var(--text-secondary)] text-center">
            No symptoms have been recorded in this {evaluationDays}-day window yet.
          </div>
        )}

        {/* Clinician Discussion Callout */}
        <div className="p-4 rounded-xl bg-[var(--accent-wash)] border border-[var(--accent-border)] text-xs space-y-2">
          <span className="font-semibold text-[var(--primary)] flex items-center gap-1.5">
            <Stethoscope className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>Prepared for Consultation Discussion</span>
          </span>
          <ul className="space-y-1.5 text-[var(--text-secondary)] text-[11px] leading-relaxed">
            {discussionPoints.map((point, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
          <p className="text-[var(--text-secondary)] text-[11px] leading-relaxed">
            Compiled from your recorded {evaluationDays}-day symptom entries for review with{' '}
            {clinicianName || 'your healthcare provider'}. Observations only — not a diagnosis.
          </p>
        </div>
      </div>
    </ModalShell>
  );
};
