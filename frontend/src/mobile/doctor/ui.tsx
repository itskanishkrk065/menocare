import React from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * Small pieces shared by the doctor's phone screens. Everything here is layout: none of it
 * fetches, and none of it writes clinical text.
 */

/** An eyebrow title with, on the right, a link whose hit area is a full 44pt high. */
export const SectionHead: React.FC<{
  title: string;
  count?: number | null;
  /** The count is drawn in the soft urgent tone (for the tier that owns red). */
  countUrgent?: boolean;
  action?: React.ReactNode;
}> = ({ title, count, countUrgent = false, action }) => (
  <div className="mc-dr-sechead">
    <h2 className="mc-dr-sechead__title">
      {title}
      {count != null && count > 0 ? (
        <span className="mc-dr-sechead__count" data-tone={countUrgent ? 'urgent' : undefined} aria-label={`${count}`}>
          {count}
        </span>
      ) : null}
    </h2>
    {action}
  </div>
);

/** A text link for the right of a section title. */
export const SectionLink: React.FC<{
  label: string;
  onPress: () => void;
  /** An arrow when the link leaves for another screen. */
  arrow?: boolean;
}> = ({ label, onPress, arrow = false }) => (
  <button type="button" className="mc-dr-link" onClick={onPress}>
    {label}
    {arrow ? <ChevronRight aria-hidden="true" /> : null}
  </button>
);

/**
 * Opens a patient's record from a tab other than Patients.
 *
 * The record is a page over the Patients tab (see DoctorMobileShell), so the panel is shown first:
 * it is what the frame needs underneath the record and where the back button lands.
 */
export function openPatientOverPanel(
  patientId: string,
  onNavigate: ((tab: 'patients') => void) | undefined,
  onSelectPatient: (patientId: string) => void
): void {
  if (!patientId) return;
  onNavigate?.('patients');
  onSelectPatient(patientId);
}
