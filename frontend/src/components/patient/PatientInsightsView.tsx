import React, { useState } from 'react';
import { Check, Clock, RotateCcw, Info, Sparkles, ArrowRight } from 'lucide-react';
import type { NextActionItem } from '../../types/patientOverview';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';
import {
  BleedingDaysEvidenceStrip,
  getPatientFriendlyAlertCopy,
} from './AnomalyBanner';
import { actionIcon, filterAndFormatNextActions } from './PatientNextActionsCard';
import { WhySeeingThisButton } from './WhySeeingThisButton';
import type { InsightStatus, StoredInsightState } from '../../utils/insightsStore';

interface PatientInsightsViewProps {
  alerts: any[];
  history: any[];
  actions: NextActionItem[];
  appointments: any[];
  insightStates: Record<string, StoredInsightState>;
  onUpdateInsightStatus: (id: string, status: InsightStatus, signature: string) => void;
  onTriggerAction: (target: string) => void;
  onDiscussAlert: (alert: any) => void;
}

export const PatientInsightsView: React.FC<PatientInsightsViewProps> = ({
  alerts,
  history,
  actions,
  appointments,
  insightStates,
  onUpdateInsightStatus,
  onTriggerAction,
  onDiscussAlert,
}) => {
  const [patternFilter, setPatternFilter] = useState<'active' | 'earlier'>('active');
  const [stepFilter, setStepFilter] = useState<'active' | 'earlier'>('active');

  const formattedActions = filterAndFormatNextActions(
    actions,
    false,
    appointments
  );

  const patternItems = alerts.map((alert) => {
    const id = `pattern:${alert.condition_code || alert.id}`;
    const signature = `${alert.id}:${alert.condition_code || ''}`;
    const stored = insightStates[id];
    const status: InsightStatus = stored?.status || 'active';
    const firstNoticed = stored?.firstNoticedAt
      ? stored.firstNoticedAt.slice(0, 10)
      : (alert.created_at || '').slice(0, 10) || 'Recent';
    return { id, signature, status, firstNoticed, alert, copy: getPatientFriendlyAlertCopy(alert) };
  });

  const stepItems = formattedActions.map((act) => {
    const id = `step:${act.id}`;
    const signature = `${act.id}:${act.description}`;
    const stored = insightStates[id];
    const status: InsightStatus = stored?.status || 'active';
    const firstNoticed = stored?.firstNoticedAt ? stored.firstNoticedAt.slice(0, 10) : 'Today';
    return { id, signature, status, firstNoticed, act };
  });

  const visiblePatterns = patternItems.filter((p) =>
    patternFilter === 'active' ? p.status === 'active' : p.status !== 'active'
  );
  const visibleSteps = stepItems.filter((s) =>
    stepFilter === 'active' ? s.status === 'active' : s.status !== 'active'
  );

  return (
    <div className="space-y-6">
      <div
        className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)]"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <h2 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
          Insights &amp; Suggested Steps
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Patterns noticed in your logs and personalised next steps. Dismissed or completed items can be restored anytime.
        </p>
      </div>

      {/* Section 1: Patterns noticed */}
      <section className="space-y-3" aria-label="Patterns noticed">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            Patterns noticed
          </h3>
          <div className="inline-flex bg-[var(--card-bg)] p-0.5 rounded-xl border border-[var(--card-border)]">
            {(['active', 'earlier'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPatternFilter(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                  patternFilter === tab
                    ? 'bg-[var(--primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {visiblePatterns.length === 0 ? (
          <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
            {patternFilter === 'active'
              ? 'No active patterns noticed right now.'
              : 'No earlier or dismissed patterns.'}
          </div>
        ) : (
          <div className="space-y-3">
            {visiblePatterns.map(({ id, signature, status, firstNoticed, alert, copy }) => (
              <div
                key={id}
                className="rounded-2xl p-4 sm:p-5 border space-y-2.5"
                style={{
                  backgroundColor: OVERVIEW_COLORS.peachFill,
                  borderColor: OVERVIEW_COLORS.cardBorder,
                  borderLeftWidth: '4px',
                  borderLeftColor: OVERVIEW_COLORS.peachAccent,
                  boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Info className="w-4 h-4 mt-0.5 shrink-0" style={{ color: OVERVIEW_COLORS.blushText }} />
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                          {copy.heading}: {copy.shortTitle}
                        </h4>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          First noticed: {firstNoticed}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {copy.body}
                      </p>
                      <BleedingDaysEvidenceStrip history={history} />
                      <p className="text-xs text-[var(--text-primary)]">
                        <span className="font-semibold">What you can do:</span> {copy.nextStep}{' '}
                        <span className="text-[var(--text-secondary)]">
                          If this gets worse or you have severe pain or very heavy bleeding, contact your doctor sooner.
                        </span>
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] italic">
                        Pattern noticed in your logs — not a diagnosis.
                      </p>
                    </div>
                  </div>
                  <WhySeeingThisButton explanation={copy.whySeeing} />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {status === 'active' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onUpdateInsightStatus(id, 'dismissed', signature)}
                        className="px-3 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => onDiscussAlert(alert)}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                      >
                        <span>Discuss with my doctor</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUpdateInsightStatus(id, 'active', signature)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Suggested next steps */}
      <section className="space-y-3" aria-label="Suggested next steps">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            Suggested next steps
          </h3>
          <div className="inline-flex bg-[var(--card-bg)] p-0.5 rounded-xl border border-[var(--card-border)]">
            {(['active', 'earlier'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStepFilter(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                  stepFilter === tab
                    ? 'bg-[var(--primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {visibleSteps.length === 0 ? (
          <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
            {stepFilter === 'active'
              ? 'No active next steps right now.'
              : 'No completed or snoozed steps yet.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleSteps.map(({ id, signature, status, firstNoticed, act }) => {
              const Icon = actionIcon(act.id);
              return (
                <div
                  key={id}
                  className="rounded-2xl p-4 border flex flex-col justify-between space-y-3"
                  style={{
                    backgroundColor: OVERVIEW_COLORS.sageFill,
                    borderColor: '#C7DFCD',
                    boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4" style={{ color: OVERVIEW_COLORS.sageStrong }} />
                        <h4 className="text-sm font-bold text-[var(--text-primary)]">{act.title}</h4>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        First noticed: {firstNoticed}
                      </div>
                      <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                        {act.description}
                      </p>
                    </div>
                    <WhySeeingThisButton explanation="Suggested based on your current medications, labs, or visit status." />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onTriggerAction(act.target)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1"
                    >
                      <span>{act.action_label}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex items-center gap-1.5">
                      {status === 'active' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateInsightStatus(id, 'snoozed', signature)}
                            className="px-2.5 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1"
                          >
                            <Clock className="w-3 h-3" />
                            <span>Remind me later</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateInsightStatus(id, 'done', signature)}
                            className="px-2.5 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] font-semibold text-[#264A30] inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Mark done</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onUpdateInsightStatus(id, 'active', signature)}
                          className="px-3 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
