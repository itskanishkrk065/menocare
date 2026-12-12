import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../api/client';
import type { NextActionItem, PatientOverviewResponse } from '../../types/patientOverview';
import { getPatientFriendlyAlertCopy } from './AnomalyBanner';
import { filterAndFormatNextActions } from './PatientNextActionsCard';
import type { InsightStatus, StoredInsightState } from '../../utils/insightsStore';
import { HatchedProgressBar, SegmentedControl, StatusPill } from '../shared';

/**
 * Canonical 30-day clinical data-collection eligibility.
 * Mirrors the backend `evaluate_observation_eligibility()` payload: only unique calendar
 * days with ALL 6 core symptom codes answered count toward the required threshold.
 */
export interface DiagnosticEligibility {
  required_observation_days?: number;
  valid_observation_days?: number;
  incomplete_observation_days?: number;
  total_logged_days?: number;
  days_remaining?: number;
  remaining_observation_days?: number;
  progress_pct?: number;
  is_eligible?: boolean;
  eligibility_status?: string;
  status?: string;
  message?: string;
  valid_dates?: string[];
  incomplete_dates?: string[];
  [key: string]: unknown;
}

export interface NormalizedDiagnosticEligibility {
  requiredDays: number;
  validDays: number;
  incompleteDays: number;
  totalLoggedDays: number;
  daysRemaining: number;
  progressPct: number;
  isEligible: boolean;
  status: string;
}

const DEFAULT_REQUIRED_OBSERVATION_DAYS = 30;

function toNonNegativeInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.floor(value));
}

/**
 * Tolerantly normalizes a backend eligibility payload (canonical or legacy shape).
 * Returns `null` when no usable observation-day count is present so callers never
 * render invented progress.
 */
export function normalizeDiagnosticEligibility(
  raw: DiagnosticEligibility | null | undefined
): NormalizedDiagnosticEligibility | null {
  if (!raw || typeof raw !== 'object') return null;

  const validDays = toNonNegativeInt(raw.valid_observation_days);
  if (validDays === null) return null;

  const requiredDays =
    toNonNegativeInt(raw.required_observation_days) ?? DEFAULT_REQUIRED_OBSERVATION_DAYS;
  const safeRequired = requiredDays > 0 ? requiredDays : DEFAULT_REQUIRED_OBSERVATION_DAYS;
  const incompleteDays = toNonNegativeInt(raw.incomplete_observation_days) ?? 0;

  const rawRemaining =
    typeof raw.days_remaining === 'number'
      ? raw.days_remaining
      : typeof raw.remaining_observation_days === 'number'
      ? raw.remaining_observation_days
      : null;
  const daysRemaining =
    toNonNegativeInt(rawRemaining) ?? Math.max(0, safeRequired - validDays);

  const isEligible = typeof raw.is_eligible === 'boolean' ? raw.is_eligible : validDays >= safeRequired;
  const rawPct =
    typeof raw.progress_pct === 'number' && Number.isFinite(raw.progress_pct)
      ? raw.progress_pct
      : (validDays / safeRequired) * 100;

  return {
    requiredDays: safeRequired,
    validDays,
    incompleteDays,
    totalLoggedDays: toNonNegativeInt(raw.total_logged_days) ?? validDays + incompleteDays,
    daysRemaining,
    progressPct: Math.max(0, Math.min(100, rawPct)),
    isEligible,
    status: String(raw.eligibility_status ?? raw.status ?? (isEligible ? 'eligible' : 'insufficient_data')),
  };
}

/**
 * Reads the eligibility payload that `/analytics/patient-overview` attaches to the overview.
 * Kept tolerant because the shared overview type is owned outside this component.
 */
export function extractOverviewEligibility(
  overview?: PatientOverviewResponse | null
): DiagnosticEligibility | null {
  if (!overview || typeof overview !== 'object') return null;
  const source = overview as unknown as Record<string, unknown>;
  const candidate = source.diagnostic_eligibility ?? source.eligibility;
  return candidate && typeof candidate === 'object'
    ? (candidate as DiagnosticEligibility)
    : null;
}

export const EligibilityProgressBanner: React.FC<{
  eligibility?: DiagnosticEligibility | null;
  onAction?: () => void;
  actionLabel?: string;
  compact?: boolean;
  className?: string;
}> = ({
  eligibility,
  onAction,
  actionLabel = "Complete Today's Check-in",
  compact = false,
  className = '',
}) => {
  const data = normalizeDiagnosticEligibility(eligibility);
  if (!data) return null;

  const {
    requiredDays,
    validDays,
    incompleteDays,
    daysRemaining,
    progressPct,
    isEligible,
  } = data;
  const roundedPct = Math.round(progressPct);

  return (
    <section
      aria-label={`${requiredDays}-Day Clinical Data Collection Progress`}
      className={`${
        compact
          ? 'rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-3.5'
          : 'mc-studio-card p-4 sm:p-6 space-y-4'
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-sans text-[14.5px] sm:text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {requiredDays}-Day Clinical Data Collection Progress
            </h2>
            <StatusPill tone={isEligible ? 'positive' : 'neutral'} dot>
              {isEligible ? 'Requirement met' : 'Collecting data'}
            </StatusPill>
          </div>
          <p className="text-[12.5px] sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {isEligible
              ? `You have recorded ${validDays} complete observation day${validDays === 1 ? '' : 's'}. Diagnosis-oriented pattern screening is unlocked for your care team to review.`
              : `${validDays} of ${requiredDays} complete observation day${requiredDays === 1 ? '' : 's'} recorded. Diagnosis-oriented pattern screening unlocks once all ${requiredDays} complete days are collected.`}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <div className="font-sans text-[24px] sm:text-[28px] font-semibold tracking-[-0.025em] leading-none text-[var(--text-primary)] tabular-nums">
            {roundedPct}%
          </div>
          <div className="text-[11px] sm:text-[11.5px] text-[var(--text-muted)] mt-1 tabular-nums">
            {isEligible
              ? `${validDays} complete day${validDays === 1 ? '' : 's'}`
              : `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} to go`}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <HatchedProgressBar
          valuePct={progressPct}
          tone="primary"
          heightClassName="h-2.5"
          ariaLabel={`${requiredDays}-day clinical data collection: ${validDays} of ${requiredDays} complete observation days`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)] tabular-nums">
          <span>
            {validDays} / {requiredDays} complete days
          </span>
          {incompleteDays > 0 && (
            <span>
              {incompleteDays} incomplete day{incompleteDays === 1 ? '' : 's'} excluded
            </span>
          )}
        </div>
      </div>

      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
          <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed min-w-0">
            A complete day means all 6 core symptoms were answered in one daily check-in.
            Incomplete days stay in your history but never count toward this total. Acute
            safety red flags remain monitored from Day 1.
          </p>
          {!isEligible && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="mc-press w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{actionLabel}</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
};

interface PatientInsightsViewProps {
  alerts: any[];
  history?: any[];
  overview?: PatientOverviewResponse | null;
  actions: NextActionItem[];
  appointments: any[];
  insightStates: Record<string, StoredInsightState>;
  onUpdateInsightStatus: (id: string, status: InsightStatus, signature: string) => void;
  onTriggerAction: (target: string) => void;
  onDiscussAlert: (alert: any) => void;
  onOpenReport?: () => void;
  onOpenHistory?: () => void;
  onMessageDoctor?: () => void;
  /** 30-day clinical data-collection eligibility (falls back to `overview.diagnostic_eligibility`). */
  eligibility?: DiagnosticEligibility | null;
  /** Opens the daily check-in from the eligibility banner. */
  onStartCheckIn?: () => void;
}

export const PatientInsightsView: React.FC<PatientInsightsViewProps> = ({
  alerts,
  actions,
  appointments,
  overview,
  insightStates,
  onUpdateInsightStatus,
  onTriggerAction,
  onDiscussAlert,
  eligibility,
  onStartCheckIn,
}) => {
  const [patternFilter, setPatternFilter] = useState<'active' | 'earlier'>('active');

  const formattedActions = filterAndFormatNextActions(actions, false, appointments);

  const resolvedEligibility = eligibility ?? extractOverviewEligibility(overview);

  const startCheckIn =
    onStartCheckIn ??
    (onTriggerAction ? () => onTriggerAction('checkin') : undefined);

  const handleMarkDone = (entry: { id: string; signature: string; alert: any }) => {
    onUpdateInsightStatus(entry.id, 'done', entry.signature);
    // Persist the resolution server-side too so `is_acknowledged_by_patient` stays in sync
    const alertId = entry.alert?.id;
    const alertIdStr = alertId === null || alertId === undefined ? '' : String(alertId);
    if (alertIdStr && !alertIdStr.startsWith('temp')) {
      api.acknowledgeAlert(alertIdStr).catch(() => {});
    }
  };

  const patternItems = alerts.map((alert) => {
    const id = `pattern:${alert.condition_code || alert.id}`;
    const signature = `${alert.id}:${alert.condition_code || ''}`;
    const stored = insightStates[id];
    const status: InsightStatus =
      stored?.status ?? (alert.is_acknowledged_by_patient ? 'done' : 'active');
    const firstNoticed = stored?.firstNoticedAt
      ? stored.firstNoticedAt.slice(0, 10)
      : (alert.created_at || '').slice(0, 10) || 'Recent';
    return {
      id,
      signature,
      status,
      firstNoticed,
      alert,
      copy: getPatientFriendlyAlertCopy(alert),
    };
  });

  const activePatterns = patternItems.filter((p) => p.status === 'active');
  const earlierPatterns = patternItems.filter((p) => p.status !== 'active');
  const displayedPatterns = patternFilter === 'active' ? activePatterns : earlierPatterns;

  return (
    <div className="space-y-6 mc-stagger">
      {/* 30-Day Clinical Data Collection Progress (always visible above diagnosis-oriented screening) */}
      <EligibilityProgressBanner
        eligibility={resolvedEligibility}
        onAction={startCheckIn}
        actionLabel="Complete Today's Check-in"
      />

      {/* Compact Status Summary Strip (Header & view toggle live in PatientDashboard) */}
      <div className="flex flex-wrap items-center gap-2.5">
        <StatusPill tone={activePatterns.length > 0 ? 'caution' : 'positive'} dot>
          <span className="tabular-nums">Active Patterns: {activePatterns.length}</span>
        </StatusPill>
        <StatusPill tone="accent" dot>
          <span className="tabular-nums">Next Steps: {formattedActions.length}</span>
        </StatusPill>
      </div>

      {/* Studio Section 1: What Your Logs Show */}
      <section
        className="mc-studio-card p-4 sm:p-6 space-y-5"
        aria-label="What Your Logs Show"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
          <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            What Your Logs Show
          </h2>
          <SegmentedControl<'active' | 'earlier'>
            options={[
              { value: 'active', label: `Active (${activePatterns.length})` },
              { value: 'earlier', label: `Earlier (${earlierPatterns.length})` },
            ]}
            value={patternFilter}
            onChange={setPatternFilter}
            ariaLabel="Filter health patterns"
            size="sm"
          />
        </div>

        {displayedPatterns.length === 0 ? (
          <div className="py-8 text-center text-[13.5px] text-[var(--text-muted)]">
            {patternFilter === 'active'
              ? 'No active patterns noticed right now.'
              : 'No earlier patterns.'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {displayedPatterns.map((entry) => (
              <div
                key={entry.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        patternFilter === 'active'
                          ? 'bg-[var(--butter-strong)]'
                          : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    <h3 className="font-sans text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] first-letter:uppercase">
                      {entry.copy.shortTitle}
                    </h3>
                    <span className="text-[11.5px] font-medium text-[var(--text-muted)] tabular-nums">
                      {entry.firstNoticed}
                    </span>
                  </div>
                  <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed sm:pl-[18px]">
                    {entry.copy.body}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDiscussAlert(entry.alert)}
                    className="mc-press min-h-[40px] flex-1 sm:flex-none px-4 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Discuss with Doctor</span>
                  </button>
                  {patternFilter === 'active' ? (
                    <button
                      type="button"
                      onClick={() => handleMarkDone(entry)}
                      className="mc-press min-h-[40px] flex-1 sm:flex-none px-3.5 py-2 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Done</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateInsightStatus(entry.id, 'active', entry.signature)
                      }
                      className="mc-press min-h-[40px] flex-1 sm:flex-none px-3.5 py-2 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Studio Section 2: What We Can Do (Next Steps) */}
      <section
        className="mc-studio-card p-4 sm:p-6 space-y-5"
        aria-label="What We Can Do"
      >
        <div className="pb-4 border-b border-[var(--border-hairline)]">
          <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            What We Can Do
          </h2>
        </div>

        {formattedActions.length === 0 ? (
          <p className="text-[13.5px] text-[var(--text-muted)] py-4">
            No pending steps right now.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {formattedActions.map((act) => (
              <div
                key={act.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className="w-8 h-8 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {act.title}
                    </p>
                    {act.description && (
                      <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                        {act.description
                          .replace(/\b1 active clinical notice\(s\)/gi, '1 active clinical notice')
                          .replace(/\b(\d+) active clinical notice\(s\)/gi, '$1 active clinical notices')
                          .replace(/\b1 uploaded lab report\(s\)/gi, '1 uploaded lab report')
                          .replace(/\b(\d+) uploaded lab report\(s\)/gi, '$1 uploaded lab reports')}
                      </p>
                    )}
                  </div>
                </div>
                {act.target && (
                  <button
                    type="button"
                    onClick={() => onTriggerAction(act.target)}
                    className="mc-press min-h-[40px] self-stretch sm:self-center px-4 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                  >
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
