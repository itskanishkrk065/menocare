import React from 'react';
import { BodyHotspotMap } from './BodyHotspotMap';
import { TriggerCorrelatorCard } from './TriggerCorrelatorCard';

interface SymptomsAndFactorsViewProps {
  history: any[];
  userId?: string;
  onOpenCheckIn: () => void;
  onSelectSymptomForTrend: (code: string) => void;
}

export const SymptomsAndFactorsView: React.FC<SymptomsAndFactorsViewProps> = ({
  history,
  userId,
  onOpenCheckIn,
  onSelectSymptomForTrend,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-xl font-semibold text-charcoal">
          Symptoms &amp; Factors
        </h2>
        <p className="text-xs text-charcoal-muted mt-0.5">
          Review where you have logged symptoms and manage the daily lifestyle factors you want to observe alongside them.
        </p>
      </div>

      <BodyHotspotMap
        history={history}
        onSelectSymptom={onSelectSymptomForTrend}
        onOpenCheckIn={onOpenCheckIn}
      />

      <TriggerCorrelatorCard userId={userId} />
    </div>
  );
};
