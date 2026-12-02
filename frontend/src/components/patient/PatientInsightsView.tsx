import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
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
  onMessageDoctor,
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
      {/* Clean Header with Direct Doctor Discussion */}
      <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
            Health Insights
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Clear summary of what your logs show so you can talk with your doctor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onMessageDoctor && (
            <button
              type="button"
              onClick={onMessageDoctor}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-2 shadow-warm-sm"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              <span>Discuss with Doctor</span>
            </button>
          )}
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-2"
            >
              <FileText className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Clinician Report</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Active Patterns
            </span>
            <span className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {activePatterns.length}
            </span>
          </div>
          <AlertCircle className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
        </div>

        <div className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Next Steps
            </span>
            <span className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {formattedActions.length}
            </span>
          </div>
          <Sparkles className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
        </div>
      </div>

      {/* Patterns List */}
      <section className="space-y-3" aria-label="Health Patterns">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            What Your Logs Show
          </h2>
          <div
            className="inline-flex bg-[var(--card-bg)] p-1 rounded-xl border border-[var(--card-border)]"
            role="group"
            aria-label="Filter health patterns"
          >
            {(['active', 'earlier'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPatternFilter(tab)}
                aria-pressed={patternFilter === tab}
                className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold capitalize ${
                  patternFilter === tab
                    ? 'bg-[var(--primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab} ({tab === 'active' ? activePatterns.length : earlierPatterns.length})
              </button>
            ))}
          </div>
        </div>

        {displayedPatterns.length === 0 ? (
          <div className="rounded-2xl p-6 bg-[var(--card-bg)] border border-[var(--card-border)] text-sm text-[var(--text-secondary)]">
            {patternFilter === 'active'
              ? 'No active patterns noticed right now.'
              : 'No earlier patterns.'}
          </div>
        ) : (
          <div className="space-y-3">
            {displayedPatterns.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                      {entry.copy.shortTitle}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                      {entry.firstNoticed}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)]">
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
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1"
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
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1"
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

      {/* Simple Next Steps */}
      {formattedActions.length > 0 && (
        <section className="space-y-3" aria-label="Next Steps">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            Next Steps
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {formattedActions.map((act) => (
              <div
                key={act.id}
                className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {act.title}
                  </p>
                  {act.description && (
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-1">
                      {act.description}
                    </p>
                  )}
                </div>
                {act.target && (
                  <button
                    type="button"
                    onClick={() => onTriggerAction(act.target)}
                    className="min-h-[36px] px-3 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] text-xs font-semibold shrink-0"
                  >
                    Open
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
