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

interface RankedSymptomBreakdownProps {
  ranking: SymptomRankingItem[];
  days: number;
  selectedSymptomCode?: string;
  onSelectSymptom?: (code: string) => void;
  className?: string;
}

function directionBadge(dir: TrendDirection) {
  switch (dir) {
    case 'improving':
      return { label: 'Improving', arrow: '↓', icon: TrendingDown, cls: 'text-sage-dark bg-sage-soft border-sage/30' };
    case 'worsening':
      return { label: 'Worsening', arrow: '↑', icon: TrendingUp, cls: 'text-[#9B4828] bg-peach-soft border-peach/40' };
    case 'newly_reported':
      return { label: 'New this period', arrow: '★', icon: Sparkles, cls: 'text-teal-dark bg-teal-soft border-teal/30' };
    case 'stable':
      return { label: 'Stable', arrow: '—', icon: Minus, cls: 'text-charcoal bg-oat-light border-[#E2DBD0]' };
    default:
      return { label: 'Limited data', arrow: '·', icon: HelpCircle, cls: 'text-charcoal-muted bg-oat-light border-[#E2DBD0]' };
  }
}

export const RankedSymptomBreakdown: React.FC<RankedSymptomBreakdownProps> = ({
  ranking,
  days,
  selectedSymptomCode,
  onSelectSymptom,
  className = '',
}) => {
  const [showAll, setShowAll] = useState(false);

  const assessedItems = ranking.filter((r) => r.assessed_days > 0);
  const visibleItems = showAll ? assessedItems : assessedItems.slice(0, 5);

  return (
    <div
      className={`bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm space-y-3 h-full ${className}`}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-serif text-base font-semibold text-charcoal">
            Most Affecting Symptoms
          </h3>
          <p className="text-[11px] text-charcoal-muted">
            Top symptoms by average intensity ({days}d)
          </p>
        </div>

        {assessedItems.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sage-dark hover:underline"
          >
            <span>{showAll ? 'Top 5' : `Explore All (${assessedItems.length})`}</span>
            {showAll ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {assessedItems.length === 0 ? (
        <div className="py-8 text-center text-xs text-charcoal-muted">
          No symptoms recorded in this period.
        </div>
      ) : (
        <div className="space-y-2">
          {visibleItems.map((item, idx) => {
            const barPct = Math.min(100, Math.round((item.avg_intensity_across_assessed / 4.0) * 100));
            const meta = directionBadge(item.direction);
            const isSelected = selectedSymptomCode === item.code;

            return (
              <button
                key={item.code}
                type="button"
                onClick={() => onSelectSymptom?.(item.code)}
                className={`w-full text-left p-2.5 rounded-xl border transition-all space-y-1.5 ${
                  isSelected
                    ? 'bg-ivory border-sage-dark'
                    : 'bg-ivory/80 border-[#E2DBD0] hover:border-sage/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-bold text-sage-dark w-4 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="text-xs font-semibold text-charcoal truncate">
                      {item.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-charcoal-muted tabular-nums">
                      {item.reporting_frequency_pct}% · {item.avg_severity_when_reported > 0 ? `${item.avg_severity_when_reported}/4` : '0/4'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${meta.cls}`}
                    >
                      <span>{meta.arrow}</span>
                      <span className="hidden sm:inline">{meta.label}</span>
                    </span>
                  </div>
                </div>

                <div className="w-full h-1.5 bg-oat-light rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      item.direction === 'worsening'
                        ? 'bg-peach'
                        : item.direction === 'improving'
                        ? 'bg-sage-dark'
                        : 'bg-[#527772]'
                    }`}
                    style={{ width: `${barPct}%` }}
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
