import React from 'react';
import { Heart, Wind, ClipboardCheck } from 'lucide-react';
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
                    Symptoms &amp; Factors
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Track body areas, daily triggers, and supportive habits.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenCheckIn}
                    className="h-9 px-3 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Daily Check-in</span>
                  </button>
                  {onOpenMrs && (
                    <button
                      type="button"
                      onClick={onOpenMrs}
                      className="h-9 px-3 rounded-xl bg-[var(--page-bg)] hover:bg-[var(--sage-fill)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Heart className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      <span>MRS Assessment</span>
                    </button>
                  )}
                  {onOpenBreathing && (
                    <button
                      type="button"
                      onClick={onOpenBreathing}
                      className="h-9 px-3 rounded-xl bg-[var(--lavender-fill)] text-[var(--lavender-text)] border border-[var(--card-border)] text-xs font-medium inline-flex items-center gap-1.5"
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
          default:
            return null;
        }
      }}
    />
  );
};
