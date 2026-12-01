import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';
import type { TrendBuckets, TrendBucketItem } from '../../types/patientOverview';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';

interface TrendDirectionSummaryProps {
  trendBuckets: TrendBuckets;
  days: number;
  onSelectSymptom?: (code: string) => void;
}

function getSpecificDeltaDisplay(item: TrendBucketItem, bucketKey: string): string {
  const freqShift = Math.abs(item.delta_frequency_pct);
  const sevShift = Math.abs(item.delta_avg_intensity);

  if (bucketKey === 'improving') {
    if (freqShift >= 15 && sevShift < 0.35) return 'Less frequent';
    const d = item.delta_avg_intensity;
    return `${d <= 0 ? d.toFixed(1) : `-${d.toFixed(1)}`} ↘`;
  }
  if (bucketKey === 'worsening') {
    if (freqShift >= 15 && sevShift < 0.35) return 'More frequent';
    const d = item.delta_avg_intensity;
    return `+${Math.abs(d).toFixed(1)} ↗`;
  }
  if (bucketKey === 'stable') return 'About the same';
  if (bucketKey === 'newly_reported') return 'New this period';
  return 'Not enough info';
}

export const TrendDirectionSummary: React.FC<TrendDirectionSummaryProps> = ({
  trendBuckets,
  onSelectSymptom,
}) => {
  const [showLimited, setShowLimited] = useState(false);

  const activeGroups = [
    {
      key: 'improving',
      title: 'Easing',
      cardBg: OVERVIEW_COLORS.sageFill,
      cardBorder: '#C7DFCD',
      pillBg: OVERVIEW_COLORS.cardBg,
      pillFg: OVERVIEW_COLORS.sageText,
      items: trendBuckets.improving,
    },
    {
      key: 'worsening',
      title: 'More severe or frequent',
      cardBg: OVERVIEW_COLORS.blushFill,
      cardBorder: '#EBC2B7',
      pillBg: OVERVIEW_COLORS.cardBg,
      pillFg: OVERVIEW_COLORS.blushText,
      items: trendBuckets.worsening,
    },
    {
      key: 'stable',
      title: 'About the same',
      cardBg: OVERVIEW_COLORS.sandFill,
      cardBorder: OVERVIEW_COLORS.cardBorder,
      pillBg: OVERVIEW_COLORS.cardBg,
      pillFg: OVERVIEW_COLORS.textPrimary,
      items: trendBuckets.stable,
    },
    {
      key: 'newly_reported',
      title: 'New this period',
      cardBg: OVERVIEW_COLORS.powderBlueFill,
      cardBorder: '#C1D9E6',
      pillBg: OVERVIEW_COLORS.cardBg,
      pillFg: OVERVIEW_COLORS.powderBlueText,
      items: trendBuckets.newly_reported,
    },
  ].filter((grp) => grp.items.length > 0 || grp.key === 'improving' || grp.key === 'stable');

  const limitedItems = [
    ...trendBuckets.previously_unassessed,
    ...trendBuckets.insufficient_data,
  ];

  return (
    <div
      className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] space-y-4 self-start"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div>
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          Easing, Stable &amp; Worsening
        </h3>
        <p className="text-xs text-[var(--text-secondary)]">
          Change compared with your prior period
        </p>
      </div>

      {trendBuckets.worsening.length === 0 && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
          Nothing is showing a worsening trend in this period.
        </div>
      )}

      <div className={`grid gap-3 items-start ${activeGroups.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {activeGroups.map((grp) => (
          <div
            key={grp.key}
            className="p-3.5 rounded-xl border space-y-2"
            style={{ backgroundColor: grp.cardBg, borderColor: grp.cardBorder }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                style={{ backgroundColor: grp.pillBg, color: grp.pillFg }}
              >
                {grp.title}
              </span>
              <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
                {grp.items.length}
              </span>
            </div>

            {grp.items.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">None in this period</p>
            ) : (
              <ul className="space-y-1.5">
                {grp.items.map((item) => (
                  <li key={item.code}>
                    <button
                      type="button"
                      title={item.summary_text}
                      onClick={() => onSelectSymptom?.(item.code)}
                      className="text-left w-full text-xs font-medium text-[var(--text-primary)] hover:underline flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{item.name}</span>
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                        {getSpecificDeltaDisplay(item, grp.key)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {limitedItems.length > 0 && (
        <div className="pt-2 border-t border-[var(--card-border)]">
          <button
            type="button"
            aria-expanded={showLimited}
            onClick={() => setShowLimited((v) => !v)}
            className="flex items-center justify-between w-full text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{limitedItems.length} symptoms need more data</span>
            </span>
            {showLimited ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showLimited && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {limitedItems.map((item) => (
                <span
                  key={item.code}
                  title={item.summary_text}
                  className="text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--page-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]"
                >
                  {item.name} ({item.current_obs_count} {item.current_obs_count === 1 ? 'day' : 'days'})
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
