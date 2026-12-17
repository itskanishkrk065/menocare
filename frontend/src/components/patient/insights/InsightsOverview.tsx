import React from 'react';
import { Sparkles } from 'lucide-react';

interface InsightsOverviewProps {
  activePatternsCount: number;
  activeStepsCount: number;
  latestTitle: string | null;
  latestDate: string | null;
}

export const InsightsOverview: React.FC<InsightsOverviewProps> = ({
  activePatternsCount,
  activeStepsCount,
  latestTitle,
  latestDate,
}) => {
  if (activePatternsCount === 0 && activeStepsCount === 0) {
    return (
      <section
        aria-label="Insights overview"
        className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-start gap-3"
      >
        <Sparkles className="w-5 h-5 text-[var(--primary)] mt-0.5 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            All caught up
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            No active patterns or pending steps right now. Earlier observations remain available below.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Insights overview"
      className="grid grid-cols-1 sm:grid-cols-3 gap-3"
    >
      <div className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-1">
        <div className="text-sm font-medium text-[var(--text-secondary)]">Active observations</div>
        <div className="font-serif text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
          {activePatternsCount}
        </div>
      </div>

      <div className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-1">
        <div className="text-sm font-medium text-[var(--text-secondary)]">Actions to review</div>
        <div className="font-serif text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
          {activeStepsCount}
        </div>
      </div>

      <div className="rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-1">
        <div className="text-sm font-medium text-[var(--text-secondary)]">Latest insight</div>
        <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
          {latestTitle || 'No active pattern'}
        </div>
        {latestDate && (
          <div className="text-sm text-[var(--text-secondary)] tabular-nums">{latestDate}</div>
        )}
      </div>
    </section>
  );
};
