import React from 'react';
import { ArrowRight, Check, Clock, RotateCcw } from 'lucide-react';
import type { NextActionItem } from '../../../types/patientOverview';
import type { InsightStatus } from '../../../utils/insightsStore';
import { actionIcon } from '../PatientNextActionsCard';

export interface StepInsightEntry {
  id: string;
  signature: string;
  status: InsightStatus;
  firstNoticed: string;
  act: NextActionItem;
}

interface NextStepsSectionProps {
  steps: StepInsightEntry[];
  filter: 'active' | 'earlier';
  onFilterChange: (f: 'active' | 'earlier') => void;
  onTriggerAction: (target: string) => void;
  onUpdateStatus: (id: string, status: InsightStatus, signature: string) => void;
}

function getActionCategory(target: string): string {
  if (target === 'medications') return 'Medications';
  if (target === 'telehealth' || target === 'appointments') return 'Care Visit';
  if (target === 'report') return 'Clinical Report';
  if (target === 'labs') return 'Lab Records';
  if (target === 'checkin') return 'Daily Check-in';
  return 'Personal Care';
}

export const NextStepsSection: React.FC<NextStepsSectionProps> = ({
  steps,
  filter,
  onFilterChange,
  onTriggerAction,
  onUpdateStatus,
}) => {
  const visible = steps.filter((s) =>
    filter === 'active' ? s.status === 'active' : s.status !== 'active'
  );

  return (
    <section className="space-y-4" aria-label="Suggested next steps">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-[22px] sm:text-2xl font-semibold text-[var(--text-primary)]">
          Suggested next steps
        </h2>
        <div
          className="inline-flex bg-[var(--card-bg)] p-1 rounded-xl border border-[var(--card-border)]"
          role="group"
          aria-label="Filter next steps"
        >
          {(['active', 'earlier'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onFilterChange(tab)}
              aria-pressed={filter === tab}
              className={`min-h-[36px] px-3.5 rounded-lg text-sm font-semibold capitalize ${
                filter === tab
                  ? 'bg-[var(--primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] text-base text-[var(--text-secondary)]">
          {filter === 'active'
            ? 'No active next steps right now.'
            : 'No completed or snoozed steps yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map(({ id, signature, status, firstNoticed, act }) => {
            const Icon = actionIcon(act.id);
            const category = getActionCategory(act.target);
            const isPrimary = act.priority === 'high';

            return (
              <article
                key={id}
                className={`rounded-2xl p-5 border flex flex-col justify-between space-y-4 ${
                  isPrimary
                    ? 'bg-[var(--sage-fill)] border-[#78A684]/50'
                    : 'bg-[var(--card-bg)] border-[var(--card-border)]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--sage-text)]">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span>{category}</span>
                    </span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {status === 'active' ? firstNoticed : `${status} · ${firstNoticed}`}
                    </span>
                  </div>
                  <h3 className="font-serif text-[18px] sm:text-[20px] font-semibold text-[var(--text-primary)]">
                    {act.title}
                  </h3>
                  <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                    {act.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onTriggerAction(act.target)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>{act.action_label}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-2">
                    {status === 'active' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(id, 'snoozed', signature)}
                          className="min-h-[40px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-sm font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5"
                        >
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remind me later</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(id, 'done', signature)}
                          className="min-h-[40px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-sm font-semibold text-[var(--sage-text)] inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mark done</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(id, 'active', signature)}
                        className="min-h-[40px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
