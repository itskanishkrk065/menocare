import React from 'react';
import { FileText, MessageSquare } from 'lucide-react';

interface InsightsPageHeaderProps {
  activePatternsCount: number;
  activeStepsCount: number;
  earlierCount: number;
  onOpenReport?: () => void;
  onMessageDoctor?: () => void;
}

export const InsightsPageHeader: React.FC<InsightsPageHeaderProps> = ({
  activePatternsCount,
  activeStepsCount,
  earlierCount,
  onOpenReport,
  onMessageDoctor,
}) => {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-[var(--card-border)]">
      <div className="space-y-1.5">
        <h1 className="font-serif text-[30px] sm:text-[34px] leading-tight font-semibold text-[var(--text-primary)] tracking-tight">
          Your Health Insights
        </h1>
        <p className="text-base text-[var(--text-secondary)]">
          Patterns and changes from your health records.
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-sm text-[var(--text-secondary)]">
          <span>
            <strong className="text-[var(--text-primary)]">{activePatternsCount}</strong> active{' '}
            {activePatternsCount === 1 ? 'observation' : 'observations'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[var(--text-primary)]">{activeStepsCount}</strong>{' '}
            {activeStepsCount === 1 ? 'step' : 'steps'} to review
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[var(--text-primary)]">{earlierCount}</strong> earlier
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {onOpenReport && (
          <button
            type="button"
            onClick={onOpenReport}
            className="min-h-[42px] px-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--sage-fill)] inline-flex items-center gap-2 transition-colors"
          >
            <FileText className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>Preview Report</span>
          </button>
        )}
        {onMessageDoctor && (
          <button
            type="button"
            onClick={onMessageDoctor}
            className="min-h-[42px] px-3.5 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-95"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span>Message Doctor</span>
          </button>
        )}
      </div>
    </header>
  );
};
