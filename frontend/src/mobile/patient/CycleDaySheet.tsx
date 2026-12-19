import React, { useMemo } from 'react';
import { CalendarX } from 'lucide-react';
import { useMobileChrome } from '../MobileRoot';
import { FactList, PrimaryButton, SecondaryButton, type Fact } from './ui';
import { summarizeDay } from './cycleDay';

/**
 * What one day holds, opened from the calendar. Everything here is read from the check-in
 * record itself; nothing is inferred.
 */
export const CycleDaySheet: React.FC<{
  iso: string;
  record: any | null;
  isToday: boolean;
  onOpenCheckIn?: () => void;
}> = ({ iso, record, isToday, onOpenCheckIn }) => {
  const { closeSheet } = useMobileChrome();
  const day = useMemo(() => summarizeDay(record), [record]);

  if (!day.hasRecord) {
    return (
      <div>
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] px-5 py-7 text-center">
          <CalendarX className="w-7 h-7 mx-auto text-[var(--text-muted)]" aria-hidden="true" />
          <h3 className="text-[16px] font-semibold text-[var(--text-primary)] mt-3 mb-1">Nothing logged on this day</h3>
          <p className="text-[14px] leading-snug text-[var(--text-secondary)] m-0">
            A daily check-in puts your symptoms and bleeding on this calendar.
          </p>
        </div>
        {isToday && onOpenCheckIn ? (
          <PrimaryButton className="w-full mt-4" onClick={() => closeSheet(onOpenCheckIn)}>
            Start today’s check-in
          </PrimaryButton>
        ) : null}
      </div>
    );
  }

  const cycle: Fact[] = [{ label: 'Bleeding', value: day.bleeding ?? 'None' }];
  if (day.pelvicPain !== null) cycle.push({ label: 'Pelvic pain or cramps', value: `${day.pelvicPain} / 4` });

  return (
    <div>
      <FactList rows={cycle} />

      <h3 className="mc-mob-eyebrow mt-5 mb-1 px-1">Logged symptoms</h3>
      {day.symptoms.length > 0 ? (
        <FactList rows={day.symptoms.map((symptom) => ({ label: symptom.label, value: symptom.value }))} />
      ) : (
        <p className="text-[14px] text-[var(--text-secondary)] m-0 py-2">No symptom ratings on this day.</p>
      )}

      {isToday && onOpenCheckIn ? (
        <SecondaryButton className="w-full mt-4" onClick={() => closeSheet(onOpenCheckIn)}>
          Update today’s check-in
        </SecondaryButton>
      ) : null}
    </div>
  );
};
