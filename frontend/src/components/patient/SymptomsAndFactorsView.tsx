import React from 'react';
import { Heart, Wind, ClipboardCheck, Moon, Zap } from 'lucide-react';
import { BodyHotspotMap } from './BodyHotspotMap';
import { TriggerCorrelatorCard } from './TriggerCorrelatorCard';
import { PageSectionEditor } from '../../dashboard/components/PageSectionEditor';

interface SymptomsAndFactorsViewProps {
  history: any[];
  userId?: string;
  onOpenCheckIn: () => void;
  onOpenMrs?: () => void;
  onOpenBreathing?: () => void;
  onSelectSymptomForTrend: (code: string) => void;
}

/* -------------------------------------------------------------------------- */
/* Compact deterministic summaries for the optional "Sleep & Recovery" and    */
/* "Mood & Energy" page components (previously rendered as invisible boxes).  */
/* -------------------------------------------------------------------------- */

const SUMMARY_WINDOW_CHECKINS = 30;

const SLEEP_CODES = ['SL_SQ', 'CORE_SL_DIS'];
const MOOD_CODES = ['PS_MD', 'CORE_PS_MOOD', 'MD_MS'];
const ENERGY_CODES = ['PH_FT', 'CORE_PH_FAT', 'SO_FT'];

/** Reads a symptom intensity for the first matching code in either response shape. */
function getResponseIntensity(entry: any, codes: string[]): number | null {
  const resp = entry?.responses;
  if (!resp) return null;

  if (Array.isArray(resp)) {
    for (const code of codes) {
      const match = resp.find((r: any) => r?.question_code === code);
      const intensity = match?.intensity;
      if (typeof intensity === 'number' && Number.isFinite(intensity)) return intensity;
    }
    return null;
  }

  if (typeof resp === 'object') {
    for (const code of codes) {
      const intensity = resp[code]?.intensity;
      if (typeof intensity === 'number' && Number.isFinite(intensity)) return intensity;
    }
  }
  return null;
}

function summariseCodes(history: any[], codes: string[]): {
  assessed: number;
  reported: number;
  avg: number | null;
} {
  const recent = (history || []).slice(0, SUMMARY_WINDOW_CHECKINS);
  let assessed = 0;
  let reported = 0;
  let total = 0;

  for (const entry of recent) {
    const intensity = getResponseIntensity(entry, codes);
    if (intensity === null) continue;
    assessed += 1;
    total += intensity;
    if (intensity > 0) reported += 1;
  }

  return {
    assessed,
    reported,
    avg: assessed > 0 ? total / assessed : null,
  };
}

const COMPACT_CARD_CLASS =
  'bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] shadow-warm-sm space-y-4';

const CompactDomainSummaryCard: React.FC<{
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  rows: Array<{ label: string; codes: string[] }>;
  history: any[];
  onOpenCheckIn?: () => void;
}> = ({ title, description, icon: Icon, iconClass, rows, history, onOpenCheckIn }) => {
  const summaries = rows.map((row) => ({ ...row, ...summariseCodes(history, row.codes) }));
  const assessedTotal = summaries.reduce((acc, s) => acc + s.assessed, 0);

  return (
    <div className={COMPACT_CARD_CLASS}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconClass}`}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-serif font-semibold text-[var(--text-primary)] leading-snug">
              {title}
            </h3>
            <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 leading-snug">
              {description}
            </p>
          </div>
        </div>
      </div>

      {assessedTotal === 0 ? (
        <div className="rounded-xl bg-[var(--surface-tint)] border border-dashed border-[var(--border-subtle)] px-4 py-4 text-[12.5px] text-[var(--text-secondary)]">
          Not recorded yet. Answer the daily check-in questions to start seeing this pattern here.
        </div>
      ) : (
        <div className="space-y-3">
          {summaries.map((s) => (
            <div key={s.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {s.label}
                </span>
                <span className="font-sans text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                  {s.avg !== null ? s.avg.toFixed(1) : '—'}
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)]"> / 4</span>
                </span>
              </div>
              <div
                className="h-1.5 rounded-full bg-[var(--surface-secondary)] overflow-hidden"
                role="presentation"
              >
                <div
                  className="h-full rounded-full bg-[var(--primary)] mc-bar-grow-x"
                  style={{
                    width: `${s.avg !== null ? Math.max(4, Math.round((s.avg / 4) * 100)) : 0}%`,
                  }}
                />
              </div>
              <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums leading-snug">
                {s.reported} of {s.assessed} logged day{s.assessed === 1 ? '' : 's'} affected
              </p>
            </div>
          ))}
        </div>
      )}

      {onOpenCheckIn && (
        <div className="pt-3 border-t border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={onOpenCheckIn}
            className="mc-press min-h-[40px] px-4 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Log Today</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const SymptomsAndFactorsView: React.FC<SymptomsAndFactorsViewProps> = ({
  history,
  userId,
  onOpenCheckIn,
  onOpenMrs,
  onOpenBreathing,
  onSelectSymptomForTrend,
}) => {
  return (
    <PageSectionEditor
      pageId="symptoms_factors"
      pageTitle="Symptoms & Factors"
      renderComponent={(item) => {
        switch (item.component_id) {
          case 'sf_header':
            return (
              <div className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                    Check-in &amp; Symptoms
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenCheckIn}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Daily Check-in</span>
                  </button>
                  {onOpenMrs && (
                    <button
                      type="button"
                      onClick={onOpenMrs}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--page-bg)] hover:bg-[var(--sage-fill)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Heart className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      <span>MRS Assessment</span>
                    </button>
                  )}
                  {onOpenBreathing && (
                    <button
                      type="button"
                      onClick={onOpenBreathing}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--lavender-fill)] text-[var(--lavender-text)] border border-[var(--card-border)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Breathing</span>
                    </button>
                  )}
                </div>
              </div>
            );
          case 'sf_body_map':
            return (
              <BodyHotspotMap
                history={history}
                onSelectSymptom={onSelectSymptomForTrend}
                onOpenCheckIn={onOpenCheckIn}
              />
            );
          case 'sf_daily_life_factors':
            return <TriggerCorrelatorCard userId={userId} history={history} />;
          case 'sf_trends_chart':
            return (
              <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] shadow-warm-sm space-y-2">
                <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                  Recent Check-In History
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {history.length} total recorded check-ins available for factor and symptom correlation.
                </p>
              </div>
            );
          case 'sf_ranked_breakdown':
            return (
              <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] shadow-warm-sm space-y-2">
                <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                  Symptom Logging Summary
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Select any body region on the Hotspot Map to drill into detailed symptom trends.
                </p>
              </div>
            );
          case 'sleep_recovery':
            return (
              <CompactDomainSummaryCard
                title="Sleep & Recovery"
                description="How often sleep was disrupted in your recent check-ins."
                icon={Moon}
                iconClass="bg-[var(--lavender-fill)] text-[var(--lavender-text)]"
                rows={[{ label: 'Sleep disrupted', codes: SLEEP_CODES }]}
                history={history}
                onOpenCheckIn={onOpenCheckIn}
              />
            );
          case 'mood_energy':
            return (
              <CompactDomainSummaryCard
                title="Mood & Energy"
                description="Mood and daytime energy across your recent check-ins."
                icon={Zap}
                iconClass="bg-[var(--butter-fill)] text-[var(--butter-text)]"
                rows={[
                  { label: 'Mood affected', codes: MOOD_CODES },
                  { label: 'Fatigue & low energy', codes: ENERGY_CODES },
                ]}
                history={history}
                onOpenCheckIn={onOpenCheckIn}
              />
            );
          default:
            return null;
        }
      }}
    />
  );
};
