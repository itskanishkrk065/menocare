import React, { lazy, Suspense } from 'react';
import type { DoctorMobileShellProps } from './DoctorMobileShell';
import type { DoctorHomeScreenProps, DoctorPatientsScreenProps, DoctorQueueScreenProps } from './contracts';

/**
 * The doctor portal's phone frame and screens, loaded only on a phone.
 *
 * A desktop never renders them, so it never downloads them. They arrive together, in one piece,
 * the first time the portal is opened on a phone.
 */

const Shell = lazy(() => import('./DoctorMobileShell').then((module) => ({ default: module.DoctorMobileShell })));
const Home = lazy(() => import('./HomeScreen').then((module) => ({ default: module.HomeScreen })));
const Queue = lazy(() => import('./QueueScreen').then((module) => ({ default: module.QueueScreen })));
const Patients = lazy(() => import('./PatientsScreen').then((module) => ({ default: module.PatientsScreen })));

const ScreenPlaceholder: React.FC = () => (
  <div className="mc-mob-tabpage" aria-hidden="true">
    <div className="mc-mob-section pt-6 space-y-4">
      <div className="rounded-2xl bg-[var(--surface-secondary, #eff2f0)] animate-pulse h-8 w-3/5" />
      <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--mc-studio-border, rgba(27,36,34,0.08))] animate-pulse h-44" />
      <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--mc-studio-border, rgba(27,36,34,0.08))] animate-pulse h-28" />
    </div>
  </div>
);

export const HomeScreen: React.FC<DoctorHomeScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Home {...props} />
  </Suspense>
);
export const QueueScreen: React.FC<DoctorQueueScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Queue {...props} />
  </Suspense>
);
export const PatientsScreen: React.FC<DoctorPatientsScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Patients {...props} />
  </Suspense>
);

/** The frame itself. Nothing is shown for the moment its code takes to arrive. */
export const DoctorMobileShell: React.FC<DoctorMobileShellProps> = function DoctorMobileShell(props) {
  return (
    <Suspense fallback={null}>
      <Shell {...props} />
    </Suspense>
  );
};
