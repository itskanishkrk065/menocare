import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, Link2 } from 'lucide-react';
import type {
  TrendBuckets,
  TrendBucketItem,
  CoOccurrenceInsight,
} from '../../types/patientOverview';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';

interface TrendDirectionSummaryProps {
  trendBuckets: TrendBuckets;
  days: number;
  coOccurrences?: CoOccurrenceInsight[];
  onSelectSymptom?: (code: string) => void;
}

function getNumericDeltaDisplay(item: TrendBucketItem, bucketKey: string): string {
  const d = item.delta_avg_intensity;
  if (bucketKey === 'improving') {
    return `${d <= 0 ? d.toFixed(1) : `-${d.toFixed(1)}`} ↘`;
  }
  if (bucketKey === 'worsening') {
    return `+${Math.abs(d).toFixed(1)} ↗`;
  }
  if (bucketKey === 'stable') {
    if (Math.abs(d) < 0.05) return '±0.0';
    return `${d > 0 ? '+' : ''}${d.toFixed(1)}`;
  }
  if (bucketKey === 'newly_reported') return 'New';
  return '—';
}

function parseCoOccurrenceBars(observation: string): { withVal: number; withoutVal: number } | null {
  const matches = observation.match(/(\d+(?:\.\d+)?)\/4/g);
  if (!matches || matches.length < 2) return null;
  const withVal = parseFloat(matches[0].replace('/4', ''));
  const withoutVal = parseFloat(matches[1].replace('/4', ''));
  if (!Number.isFinite(withVal) || !Number.isFinite(withoutVal)) return null;
  return { withVal, withoutVal };
}

export const TrendDirectionSummary: React.FC<TrendDirectionSummaryProps> = ({
  trendBuckets,
  coOccurrences = [],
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
      className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-3 self-start"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div>
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          Easing, Stable &amp; Worsening
        </h3>
        <p className="text-[11px] text-[var(--text-secondary)]">
          Change compared with your prior period
        </p>
      </div>

      {trendBuckets.worsening.length === 0 && (
        <div className="px-3 py-2 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
          Nothing is showing a worsening trend in this period.
        </div>
      )}

      <div className={`grid gap-2.5 items-start ${activeGroups.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {activeGroups.map((grp) => (
          <div
            key={grp.key}
            className="p-3 rounded-xl border space-y-1.5"
            style={{ backgroundColor: grp.cardBg, borderColor: grp.cardBorder }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold"
                style={{ backgroundColor: grp.pillBg, color: grp.pillFg }}
              >
                {grp.title}
              </span>
              <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
                {grp.items.length}
              </span>
            </div>

            {grp.items.length === 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)]">None in this period</p>
            ) : (
              <ul className="space-y-1">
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
                        {getNumericDeltaDisplay(item, grp.key)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {/* Symptoms occurring together placed directly under Easing/Stable to fill the right column */}
      {coOccurrences.length > 0 && (
        <div className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Link2 className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Symptoms occurring together</span>
          </div>
          {coOccurrences.map((co, idx) => {
            const bars = parseCoOccurrenceBars(co.observation);
            return (
              <div key={idx} className="space-y-1.5">
                {bars && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--text-primary)] font-medium">
                        <span>With night sweats</span>
                        <span className="tabular-nums font-semibold">{bars.withVal}/4</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--card-border)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, (bars.withVal / 4) * 100)}%`,
                            backgroundColor: OVERVIEW_COLORS.lavenderStrong,
                          }}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--text-secondary)] font-medium">
                        <span>Without</span>
                        <span className="tabular-nums font-semibold">{bars.withoutVal}/4</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--card-border)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, (bars.withoutVal / 4) * 100)}%`,
                            backgroundColor: OVERVIEW_COLORS.sageStrong,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                  Sleep was more disrupted on days with night sweats —{' '}
                  <span className="italic">not proof of causation.</span>
                </p>
              </div>
            );
          })}
        </div>
      )}

      {limitedItems.length > 0 && (
        <div className="pt-1.5 border-t border-[var(--card-border)]">
          <button
            type="button"
            aria-expanded={showLimited}
            onClick={() => setShowLimited((v) => !v)}
            className="flex items-center justify-between w-full text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{limitedItems.length} symptoms need more data</span>
            </span>
            {showLimited ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showLimited && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {limitedItems.map((item) => (
                <span
                  key={item.code}
                  title={item.summary_text}
                  className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--page-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]"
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
