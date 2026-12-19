import React, { useEffect, useRef, useState } from 'react';
import { SegmentedControl } from '../controls';
import { TabPage } from '../TabPage';
import { PatientMoreButton } from '../PatientMobileShell';
import type { CycleScreenProps } from '../contracts';
import { CycleCalendar } from './CycleCalendar';
import { CyclePredictionCard } from './CyclePredictionCard';
import { CycleMedications } from './CycleMedications';
import '../mobile-patient.css';

/**
 * The Cycle tab: a calendar of bleeding and check-ins with the period prediction, and the
 * day's medications. The portal remembers which half is showing.
 */
export const CycleScreen: React.FC<CycleScreenProps> = ({
  segment,
  onSegmentChange,
  cyclePrediction,
  cycleSnapshot,
  history,
  stageLabel,
  medications,
  onMedicationsChanged,
  onRefresh,
  isLoading,
  onOpenCheckIn,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), index: now.getMonth() };
  });

  // Each half starts at its top.
  useEffect(() => {
    rootRef.current?.closest('.mc-mob-scroll')?.scrollTo({ top: 0 });
  }, [segment]);

  const sinceBleeding = cycleSnapshot
    ? cycleSnapshot.daysSince === 0
      ? 'Bleeding logged today'
      : `${cycleSnapshot.daysSince} ${cycleSnapshot.daysSince === 1 ? 'day' : 'days'} since bleeding`
    : 'No bleeding logged yet';

  return (
    <TabPage
      title="Cycle"
      largeTitle={segment === 'calendar' ? 'Your cycle' : 'Medications'}
      subtitle={segment === 'calendar' ? sinceBleeding : 'Mark each dose as you take it'}
      onRefresh={onRefresh}
      right={<PatientMoreButton />}
    >
      <div ref={rootRef}>
        <div className="mc-mob-pt-segbar">
          <SegmentedControl
            label="Cycle sections"
            value={segment}
            onChange={(id) => onSegmentChange(id === 'medications' ? 'medications' : 'calendar')}
            options={[
              { id: 'calendar', label: 'Calendar' },
              { id: 'medications', label: 'Medications' },
            ]}
          />
        </div>

        <div className="mc-mob-section space-y-4">
          {segment === 'calendar' ? (
            <>
              <CycleCalendar
                year={month.year}
                month={month.index}
                onMonthChange={(year, index) => setMonth({ year, index })}
                history={history || []}
                cyclePrediction={cyclePrediction}
                onOpenCheckIn={onOpenCheckIn}
              />
              <CyclePredictionCard
                cyclePrediction={cyclePrediction}
                cycleSnapshot={cycleSnapshot ?? null}
                stageLabel={stageLabel}
                isLoading={isLoading}
              />
            </>
          ) : (
            <CycleMedications medications={medications || []} onChange={onMedicationsChanged} />
          )}
        </div>
      </div>
    </TabPage>
  );
};
