import React, { lazy, Suspense } from 'react';
import { useIsMobile } from '../../mobile/useIsMobile';

/** The frame's own "More" menu. It is loaded only where a phone shows it. */
const DoctorMoreButton = lazy(() =>
  import('../../mobile/doctor/DoctorMobileShell').then((module) => ({ default: module.DoctorMoreButton }))
);

/**
 * The "More" menu (Labs, profile, settings, sign out) for a section the phone frame shows inside
 * itself without a bar of its own, such as the schedule and the messages. The frame offers no
 * `TabPage` there, so the section puts the menu in its own header.
 *
 * A desktop never renders it, so a desktop never loads the menu.
 */
export const PhoneMoreButton: React.FC = () => {
  const isMobile = useIsMobile();
  if (!isMobile) return null;
  return (
    <Suspense fallback={null}>
      <DoctorMoreButton />
    </Suspense>
  );
};
