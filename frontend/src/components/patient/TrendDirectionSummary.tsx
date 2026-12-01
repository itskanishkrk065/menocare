import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';
import type { TrendBuckets } from '../../types/patientOverview';

interface TrendDirectionSummaryProps {
  trendBuckets: TrendBuckets;
  days: number;
  onSelectSymptom?: (code: string) => void;
}

export const TrendDirectionSummary: React.FC<TrendDirectionSummaryProps> = ({
  trendBuckets,
  onSelectSymptom,
}) => {
  const [showLimited, setShowLimited] = useState(false);

  const groups = [
    {
      key: 'improving',
      title: 'Improving',
      arrow: '↓',
      pillCls: 'bg-sage-soft text-sage-dark border-sage/30',
      items: trendBuckets.improving,
    },
    {
      key: 'worsening',
      title: 'Worsening',
      arrow: '↑',
      pillCls: 'bg-peach-soft text-[#9B4828] border-peach/40',
      items: trendBuckets.worsening,
    },
    {
      key: 'stable',
      title: 'Stable',
      arrow: '—',
      pillCls: 'bg-oat-light text-charcoal border-[#E2DBD0]',
      items: trendBuckets.stable,
    },
    {
      key: 'newly_reported',
      title: 'New',
      arrow: '★',
      pillCls: 'bg-teal-soft text-teal-dark border-teal/30',
      items: trendBuckets.newly_reported,
    },
  ];

  const limitedItems = [
    ...trendBuckets.previously_unassessed,
    ...trendBuckets.insufficient_data,
  ];

  return (
    <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm space-y-3 h-full">
      <div>
        <h3 className="font-serif text-base font-semibold text-charcoal">
          Improving &amp; Worsening
        </h3>
        <p className="text-[11px] text-charcoal-muted">
          Change compared with the prior period
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {groups.map((grp) => (
          <div
            key={grp.key}
            className="p-3 rounded-xl bg-ivory border border-[#E2DBD0] space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${grp.pillCls}`}
              >
                <span>{grp.title}</span>
              </span>
              <span className="text-xs font-bold text-charcoal tabular-nums">
                {grp.items.length}
              </span>
            </div>

            {grp.items.length === 0 ? (
              <p className="text-[11px] text-charcoal-muted">No symptoms</p>
            ) : (
              <ul className="space-y-1">
                {grp.items.map((item) => (
                  <li key={item.code}>
                    <button
                      type="button"
                      title={item.summary_text}
                      onClick={() => onSelectSymptom?.(item.code)}
                      className="text-left w-full text-xs font-medium text-charcoal hover:text-sage-dark flex items-center justify-between gap-1"
                    >
                      <span className="truncate">{item.name}</span>
                      <span className="shrink-0 font-bold">{grp.arrow}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {limitedItems.length > 0 && (
        <div className="pt-1 border-t border-[#E2DBD0]/60">
          <button
            type="button"
            onClick={() => setShowLimited((v) => !v)}
            className="flex items-center justify-between w-full text-[11px] font-medium text-charcoal-muted hover:text-charcoal"
          >
            <span className="inline-flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Limited history ({limitedItems.length})</span>
            </span>
            {showLimited ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showLimited && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {limitedItems.map((item) => (
                <span
                  key={item.code}
                  title={item.summary_text}
                  className="text-[11px] px-2 py-0.5 rounded-full bg-ivory border border-[#E2DBD0] text-charcoal-muted"
                >
                  {item.name} ({item.current_obs_count}d)
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
