import React from 'react';
import { CalendarPlus } from 'lucide-react';
import { MonogramAvatar } from '../../../components/shared/studio/StudioPrimitives';
import { Pill, SwipeRow } from '../../controls';
import { ageOf, plural, stageLabel } from '../format';

/** The band down the side of a row: the same two colours the desktop directory uses for its flags. */
const BAND = {
  urgent: 'var(--blush-strong, #C96A55)',
  attention: 'var(--butter-strong, #C99635)',
} as const;

/**
 * One patient of the panel. The row opens the record. Drag left to schedule a visit; the calendar
 * at the end does the same without a swipe.
 */
export const PatientRow: React.FC<{
  patient: any;
  /** Observations of this patient the doctor has not reviewed. */
  openAlerts: number;
  onOpen: () => void;
  onSchedule: () => void;
}> = ({ patient, openAlerts, onOpen, onSchedule }) => {
  const name = String(patient?.full_name ?? '').trim() || 'Patient';
  const age = ageOf(patient);
  const highPriority = Boolean(patient?.has_high_priority_alerts);
  const band = highPriority ? BAND.urgent : openAlerts > 0 ? BAND.attention : 'transparent';
  const meta = [age !== null ? `${age} yrs` : '', patient?.straw_stage ? stageLabel(patient.straw_stage) : ''].filter(Boolean).join(' · ');

  return (
    <SwipeRow
      actions={[
        // A long swipe only opens the scheduling form, which asks for everything before it saves.
        { key: 'schedule', label: 'Schedule', icon: CalendarPlus, tone: 'primary', onClick: onSchedule, fullSwipe: true },
      ]}
    >
      <div className="mc-dr-row" role="listitem" style={{ '--mc-dr-band': band } as React.CSSProperties}>
        <span className="mc-dr-band" aria-hidden="true" />
        <button
          type="button"
          className="mc-dr-prow"
          onClick={onOpen}
          aria-label={openAlerts > 0 ? `Open ${name}, ${plural(openAlerts, 'open observation')}` : `Open ${name}`}
        >
          <MonogramAvatar name={name} size="md" />
          <span className="mc-dr-prow__text">
            <span className="mc-dr-prow__name">{name}</span>
            {meta ? <span className="mc-dr-prow__meta">{meta}</span> : null}
          </span>
        </button>
        {openAlerts > 0 ? (
          <Pill tone={highPriority ? 'blush' : 'sand'}>{plural(openAlerts, 'alert')}</Pill>
        ) : null}
        <button type="button" className="mc-dr-round" aria-label={`Schedule a visit for ${name}`} aria-haspopup="dialog" onClick={onSchedule}>
          <CalendarPlus aria-hidden="true" />
        </button>
      </div>
    </SwipeRow>
  );
};
