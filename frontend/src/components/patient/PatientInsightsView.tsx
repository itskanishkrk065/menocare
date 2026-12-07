import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  MessageSquare,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { NextActionItem, PatientOverviewResponse } from '../../types/patientOverview';
import { getPatientFriendlyAlertCopy } from './AnomalyBanner';
import { filterAndFormatNextActions } from './PatientNextActionsCard';
import type { InsightStatus, StoredInsightState } from '../../utils/insightsStore';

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
}

export const PatientInsightsView: React.FC<PatientInsightsViewProps> = ({
  alerts,
  actions,
  appointments,
  insightStates,
  onUpdateInsightStatus,
  onTriggerAction,
  onDiscussAlert,
  onOpenReport,
  onOpenHistory,
}) => {
  const [patternFilter, setPatternFilter] = useState<'active' | 'earlier'>('active');

  const formattedActions = filterAndFormatNextActions(actions, false, appointments);

  const patternItems = alerts.map((alert) => {
    const id = `pattern:${alert.condition_code || alert.id}`;
    const signature = `${alert.id}:${alert.condition_code || ''}`;
    const stored = insightStates[id];
    const status: InsightStatus = stored?.status || 'active';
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
    <div className="space-y-6">
      {/* Single Clean Top Bar: Health Insights + Health History + Clinician Report */}
      <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
            Health Insights
          </h1>
          {/* Compact Summary Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100/80 text-amber-900 border border-amber-300/80 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700/60">
              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Active Patterns: {activePatterns.length}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Next Steps: {formattedActions.length}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Health History</span>
            </button>
          )}
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clinician Report</span>
            </button>
          )}
        </div>
      </div>

      {/* Boxed Section 1: What Your Logs Show */}
      <section
        className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-4"
        aria-label="What Your Logs Show"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            What Your Logs Show
          </h2>
          <div
            className="inline-flex bg-[var(--surface-secondary)] p-1 rounded-xl border border-[var(--card-border)]"
            role="group"
            aria-label="Filter health patterns"
          >
            {(['active', 'earlier'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPatternFilter(tab)}
                aria-pressed={patternFilter === tab}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  patternFilter === tab
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab} ({tab === 'active' ? activePatterns.length : earlierPatterns.length})
              </button>
            ))}
          </div>
        </div>

        {displayedPatterns.length === 0 ? (
          <div className="rounded-xl p-5 bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-secondary)]">
            {patternFilter === 'active'
              ? 'No active patterns noticed right now.'
              : 'No earlier patterns.'}
          </div>
        ) : (
          <div className="space-y-3">
            {displayedPatterns.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-xl p-4 sm:p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  patternFilter === 'active'
                    ? 'border-amber-400/80 bg-amber-50/70 dark:bg-amber-950/25 dark:border-amber-700/70'
                    : 'border-[var(--card-border)] bg-[var(--surface-secondary)]'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      className={`font-sans text-sm sm:text-base font-bold uppercase tracking-wide ${
                        patternFilter === 'active'
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {entry.copy.shortTitle}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/80 dark:bg-black/20 text-[var(--text-secondary)] border border-amber-300/60 dark:border-amber-700/50">
                      {entry.firstNoticed}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-primary)]">
                    {entry.copy.body}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDiscussAlert(entry.alert)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Discuss with Doctor</span>
                  </button>
                  {patternFilter === 'active' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateInsightStatus(entry.id, 'done', entry.signature)
                      }
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1"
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
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1"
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

      {/* Boxed Section 2: What We Can Do (Next Steps) */}
      <section
        className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-4"
        aria-label="What We Can Do"
      >
        <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
          What We Can Do
        </h2>

        {formattedActions.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No pending steps right now.
          </p>
        ) : (
          <div
            className={
              formattedActions.length === 3
                ? 'grid grid-cols-1 md:grid-cols-3 gap-3'
                : 'grid grid-cols-1 md:grid-cols-2 gap-3'
            }
          >
            {formattedActions.map((act) => (
              <div
                key={act.id}
                className="rounded-xl p-4 bg-[var(--surface-secondary)] border border-[var(--card-border)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {act.title}
                  </p>
                  {act.description && (
                    <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                      {act.description
                        .replace(/\b1 active clinical notice\(s\)/gi, '1 active clinical notice')
                        .replace(/\b(\d+) active clinical notice\(s\)/gi, '$1 active clinical notices')
                        .replace(/\b1 uploaded lab report\(s\)/gi, '1 uploaded lab report')
                        .replace(/\b(\d+) uploaded lab report\(s\)/gi, '$1 uploaded lab reports')}
                    </p>
                  )}
                </div>
                {act.target && (
                  <button
                    type="button"
                    onClick={() => onTriggerAction(act.target)}
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold shrink-0"
                  >
                    Open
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
