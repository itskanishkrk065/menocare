import React, { useState } from 'react';
import {
  TrendingDown,
  TrendingUp,
  Minus,
  Sparkles,
  HelpCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { SymptomRankingItem, TrendDirection } from '../../types/patientOverview';
import {
  OVERVIEW_COLORS,
  SYMPTOM_GROUP_COLORS,
  scoreToSeverity,
} from '../../theme/overviewTokens';

interface RankedSymptomBreakdownProps {
  ranking: SymptomRankingItem[];
  days: number;
  selectedSymptomCode?: string;
  onSelectSymptom?: (code: string) => void;
  initialVisibleCount?: number;
  className?: string;
}

function directionBadge(dir: TrendDirection) {
  switch (dir) {
    case 'improving':
      return { label: 'Easing', icon: TrendingDown, bg: OVERVIEW_COLORS.sageFill, fg: OVERVIEW_COLORS.sageText, border: '#C7DFCD' };
    case 'worsening':
      return { label: 'More severe', icon: TrendingUp, bg: OVERVIEW_COLORS.blushFill, fg: OVERVIEW_COLORS.blushText, border: '#EBC2B7' };
    case 'newly_reported':
      return { label: 'New this period', icon: Sparkles, bg: OVERVIEW_COLORS.powderBlueFill, fg: OVERVIEW_COLORS.powderBlueText, border: '#C1D9E6' };
    case 'stable':
      return { label: 'About the same', icon: Minus, bg: OVERVIEW_COLORS.sandFill, fg: OVERVIEW_COLORS.textPrimary, border: OVERVIEW_COLORS.cardBorder };
    default:
      return { label: 'Not enough info', icon: HelpCircle, bg: OVERVIEW_COLORS.sandFill, fg: OVERVIEW_COLORS.textSecondary, border: OVERVIEW_COLORS.cardBorder };
  }
}

export const RankedSymptomBreakdown: React.FC<RankedSymptomBreakdownProps> = ({
  ranking,
  days,
  selectedSymptomCode,
  onSelectSymptom,
  initialVisibleCount = 5,
  className = '',
}) => {
  const [showAll, setShowAll] = useState(false);

  // Exclude symptoms with fewer than 3 assessed days from the top ranking
  // (low-data items remain visible under "symptoms need more data")
  const eligibleItems = [...ranking]
    .filter((r) => r.assessed_days >= 3)
    .sort(
      (a, b) =>
        b.avg_intensity_across_assessed - a.avg_intensity_across_assessed ||
        b.reporting_frequency_pct - a.reporting_frequency_pct
    );
  const visibleItems = showAll ? eligibleItems : eligibleItems.slice(0, initialVisibleCount);

  return (
    <div
      className={`bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-3 ${className}`}
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            Your Strongest Symptoms
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Ranked by average intensity (at least 3 days checked, {days}d)
          </p>
        </div>

        {eligibleItems.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
          >
            <span>{showAll ? 'Top 5' : `Explore All (${eligibleItems.length})`}</span>
            {showAll ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {eligibleItems.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
          No symptoms with at least 3 assessed days in this period yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleItems.map((item, idx) => {
            const barPct = Math.min(100, Math.round((item.avg_intensity_across_assessed / 4.0) * 100));
            const meta = directionBadge(item.direction);
            const DirIcon = meta.icon;
            const isSelected = selectedSymptomCode === item.code;
            const grpColor = SYMPTOM_GROUP_COLORS[item.group] || SYMPTOM_GROUP_COLORS['Physical & Other'];
            const sevMeta = scoreToSeverity(item.avg_intensity_across_assessed, 4);

            const reportedLabel =
              item.assessed_days === 1
                ? 'Reported once'
                : `Reported ${item.reported_days} of ${item.assessed_days} assessed days`;

            return (
              <button
                key={item.code}
                type="button"
                onClick={() => onSelectSymptom?.(item.code)}
                className={`w-full text-left p-2.5 rounded-xl border transition-all space-y-1.5 ${
                  isSelected
                    ? 'bg-[var(--page-bg)] border-[var(--primary)]'
                    : 'bg-[var(--page-bg)]/55 border-[var(--card-border)] hover:border-[var(--primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--primary)] w-4 shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] pl-6 mt-0.5">
                      {reportedLabel} · {sevMeta.label} ({item.avg_intensity_across_assessed}/4)
                    </div>
                  </div>

                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0"
                    style={{ backgroundColor: meta.bg, color: meta.fg, borderColor: meta.border }}
                  >
                    <DirIcon className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </span>
                </div>

                <div className="w-full h-1.5 bg-[var(--card-border)]/70 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${barPct}%`, backgroundColor: grpColor.strong }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
