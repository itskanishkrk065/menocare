import React, { useState } from 'react';
import type { NextActionItem, PatientOverviewResponse } from '../../types/patientOverview';
import { getPatientFriendlyAlertCopy } from './AnomalyBanner';
import { filterAndFormatNextActions } from './PatientNextActionsCard';
import type { InsightStatus, StoredInsightState } from '../../utils/insightsStore';
import { InsightsPageHeader } from './insights/InsightsPageHeader';
import { InsightsOverview } from './insights/InsightsOverview';
import { InsightCard, type PatternInsightEntry } from './insights/InsightCard';
import { PreviousInsightsList } from './insights/PreviousInsightsList';
import { NextStepsSection, type StepInsightEntry } from './insights/NextStepsSection';

interface PatientInsightsViewProps {
  alerts: any[];
  history: any[];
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
  history,
  overview = null,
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
  const [stepFilter, setStepFilter] = useState<'active' | 'earlier'>('active');

  const formattedActions = filterAndFormatNextActions(actions, false, appointments);

  const patternItems: PatternInsightEntry[] = alerts.map((alert) => {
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

  const stepItems: StepInsightEntry[] = formattedActions.map((act) => {
    const id = `step:${act.id}`;
    const signature = `${act.id}:${act.description}`;
    const stored = insightStates[id];
    const status: InsightStatus = stored?.status || 'active';
    const firstNoticed = stored?.firstNoticedAt ? stored.firstNoticedAt.slice(0, 10) : 'Today';
    return { id, signature, status, firstNoticed, act };
  });

  const activePatterns = patternItems.filter((p) => p.status === 'active');
  const earlierPatterns = patternItems.filter((p) => p.status !== 'active');
  const activeSteps = stepItems.filter((s) => s.status === 'active');
  const earlierSteps = stepItems.filter((s) => s.status !== 'active');

  const latestPattern = activePatterns[0] || patternItems[0] || null;

  return (
    <div className="space-y-8">
      <InsightsPageHeader
        activePatternsCount={activePatterns.length}
        activeStepsCount={activeSteps.length}
        earlierCount={earlierPatterns.length + earlierSteps.length}
        onOpenReport={onOpenReport}
        onMessageDoctor={onMessageDoctor}
      />

      <InsightsOverview
        activePatternsCount={activePatterns.length}
        activeStepsCount={activeSteps.length}
        latestTitle={latestPattern ? latestPattern.copy.shortTitle : null}
        latestDate={latestPattern ? latestPattern.firstNoticed : null}
      />

      {/* Section 1: Patterns in your health */}
      <section className="space-y-4" aria-label="Patterns in your health">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-[22px] sm:text-2xl font-semibold text-[var(--text-primary)]">
            Patterns in your health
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
                className={`min-h-[36px] px-3.5 rounded-lg text-sm font-semibold capitalize ${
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

        {patternFilter === 'active' ? (
          activePatterns.length === 0 ? (
            <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] text-base text-[var(--text-secondary)]">
              No active patterns noticed right now.
            </div>
          ) : (
            <div className="space-y-4">
              {activePatterns.map((entry) => (
                <InsightCard
                  key={entry.id}
                  entry={entry}
                  history={history}
                  overview={overview}
                  onUpdateStatus={onUpdateInsightStatus}
                  onDiscussAlert={onDiscussAlert}
                />
              ))}
            </div>
          )
        ) : (
          <PreviousInsightsList
            entries={earlierPatterns}
            onRestore={onUpdateInsightStatus}
            onDiscussAlert={onDiscussAlert}
          />
        )}
      </section>

      {/* Section 2: Suggested next steps */}
      <NextStepsSection
        steps={stepItems}
        filter={stepFilter}
        onFilterChange={setStepFilter}
        onTriggerAction={onTriggerAction}
        onUpdateStatus={onUpdateInsightStatus}
      />
    </div>
  );
};
