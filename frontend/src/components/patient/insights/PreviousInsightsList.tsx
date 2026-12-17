import React, { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { InsightStatus } from '../../../utils/insightsStore';
import { getInsightCategory, type PatternInsightEntry } from './InsightCard';

interface PreviousInsightsListProps {
  entries: PatternInsightEntry[];
  onRestore: (id: string, status: InsightStatus, signature: string) => void;
  onDiscussAlert: (alert: any) => void;
}

export const PreviousInsightsList: React.FC<PreviousInsightsListProps> = ({
  entries,
  onRestore,
  onDiscussAlert,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] text-base text-[var(--text-secondary)]">
        No earlier or dismissed patterns yet.
      </div>
    );
  }

  const sorted = [...entries].sort((a, b) =>
    b.firstNoticed.localeCompare(a.firstNoticed)
  );

  return (
    <div className="space-y-3">
      {sorted.map((item) => {
        const isOpen = expandedId === item.id;
        const category = getInsightCategory(String(item.alert?.condition_code || ''));
        return (
          <article
            key={item.id}
            className="rounded-2xl p-4 sm:p-5 bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">{category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{item.firstNoticed}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{item.status}</span>
                </div>
                <h3 className="font-serif text-[18px] sm:text-[20px] font-semibold text-[var(--text-primary)] capitalize">
                  {item.copy.shortTitle}
                </h3>
                <p className="text-sm text-[var(--text-secondary)]">{item.copy.body}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : item.id)}
                  aria-expanded={isOpen}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <span>{isOpen ? 'Hide' : 'View'}</span>
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => onRestore(item.id, 'active', item.signature)}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Restore</span>
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2 text-sm text-[var(--text-secondary)]">
                <p className="text-[var(--text-primary)]">{item.copy.whySeeing}</p>
                <p>
                  <strong className="text-[var(--text-primary)]">Next step:</strong> {item.copy.nextStep}
                </p>
                <button
                  type="button"
                  onClick={() => onDiscussAlert(item.alert)}
                  className="text-sm font-semibold text-[var(--primary)] hover:underline"
                >
                  Discuss with my doctor
                </button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
};
