import React, { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Info, RotateCcw } from 'lucide-react';
import type { PatientOverviewResponse } from '../../../types/patientOverview';
import type { InsightStatus } from '../../../utils/insightsStore';
import type { PatientFriendlyAlertCopy } from '../AnomalyBanner';
import { InsightVisualisation } from './InsightVisualisation';
import { AnimatedAccordion } from '../../shared';

export interface PatternInsightEntry {
  id: string;
  signature: string;
  status: InsightStatus;
  firstNoticed: string;
  alert: any;
  copy: PatientFriendlyAlertCopy;
}

interface InsightCardProps {
  entry: PatternInsightEntry;
  history: any[];
  overview: PatientOverviewResponse | null;
  onUpdateStatus: (id: string, status: InsightStatus, signature: string) => void;
  onDiscussAlert: (alert: any) => void;
}

export function getInsightCategory(conditionCode: string): string {
  const code = conditionCode.toUpperCase();
  if (code === 'RED_PMB') return 'Check-up Notice';
  if (code === 'FUNCTIONAL_OVARIAN_CYST' || code === 'PCOD_PCOS' || code === 'UTERINE_FIBROIDS') {
    return 'Cycle & Pelvic';
  }
  if (code === 'THYROID_HYPO' || code === 'IRON_DEFICIENCY_ANEMIA') {
    return 'Energy & Labs';
  }
  return 'Symptom Pattern';
}

export const InsightCard: React.FC<InsightCardProps> = ({
  entry,
  history,
  overview,
  onUpdateStatus,
  onDiscussAlert,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { id, signature, status, firstNoticed, alert, copy } = entry;
  const code = String(alert?.condition_code || '');
  const category = getInsightCategory(code);

  const borderAccent = copy.isUrgent ? 'border-l-[#C25D48]' : 'border-l-[#E8A778]';

  return (
    <article
      className={`rounded-2xl p-5 sm:p-6 bg-[var(--card-bg)] border border-[var(--card-border)] border-l-4 ${borderAccent} space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--peach-fill)] text-[var(--blush-text)] font-semibold">
              {category}
            </span>
            <span className="text-[var(--text-secondary)] tabular-nums">
              Noticed {firstNoticed}
            </span>
          </div>
          <h3 className="font-serif text-[18px] sm:text-[20px] font-semibold text-[var(--text-primary)] capitalize">
            {copy.shortTitle}
          </h3>
          <p className="text-base text-[var(--text-secondary)] leading-relaxed">
            {copy.body}
          </p>
        </div>
      </div>

      <InsightVisualisation
        conditionCode={code}
        history={history}
        overview={overview}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setDetailsOpen((v) => !v)}
          aria-expanded={detailsOpen}
          className="min-h-[40px] px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
        >
          <Info className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <span>Details</span>
          {detailsOpen ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {status === 'active' ? (
            <>
              <button
                type="button"
                onClick={() => onUpdateStatus(id, 'dismissed', signature)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => onDiscussAlert(alert)}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <span>Discuss with my doctor</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onUpdateStatus(id, 'active', signature)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Restore</span>
            </button>
          )}
        </div>
      </div>

      <AnimatedAccordion isOpen={detailsOpen}>
        <div className="p-4 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2 text-sm text-[var(--text-secondary)]">
          <p className="text-[var(--text-primary)]">{copy.whySeeing}</p>
          <p>
            <strong className="text-[var(--text-primary)]">Next step:</strong> {copy.nextStep}
          </p>
          <p>This pattern is from your records — not a diagnosis or proof of cause.</p>
        </div>
      </AnimatedAccordion>
    </article>
  );
};
