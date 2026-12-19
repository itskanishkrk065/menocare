import React, { lazy, Suspense } from 'react';
import type { PatientMobileShellProps } from './PatientMobileShell';
import type { TodayScreenProps } from './patient/TodayScreen';
import type { CareScreenProps, CycleScreenProps, InsightsScreenProps } from './contracts';

/**
 * The patient portal's phone frame and screens, loaded only on a phone.
 *
 * A desktop never renders them, so it never downloads them. They arrive together, in one piece,
 * the first time the portal is opened on a phone.
 */

const Shell = lazy(() => import('./PatientMobileShell').then((module) => ({ default: module.PatientMobileShell })));
const Today = lazy(() => import('./patient/TodayScreen').then((module) => ({ default: module.TodayScreen })));
const Cycle = lazy(() => import('./patient/CycleScreen').then((module) => ({ default: module.CycleScreen })));
const Care = lazy(() => import('./patient/CareScreen').then((module) => ({ default: module.CareScreen })));
const Insights = lazy(() => import('./patient/InsightsScreen').then((module) => ({ default: module.InsightsScreen })));

/** A quiet placeholder while a screen's code arrives, shaped like the screen it becomes. */
const ScreenPlaceholder: React.FC = () => (
  <div className="mc-mob-tabpage" aria-hidden="true">
    <div className="mc-mob-section pt-6 space-y-4">
      <div className="rounded-2xl bg-[var(--surface-secondary, #eff2f0)] animate-pulse h-8 w-3/5" />
      <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--mc-studio-border, rgba(27,36,34,0.08))] animate-pulse h-44" />
      <div className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--mc-studio-border, rgba(27,36,34,0.08))] animate-pulse h-28" />
    </div>
  </div>
);

export const TodayScreen: React.FC<TodayScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Today {...props} />
  </Suspense>
);
export const CycleScreen: React.FC<CycleScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Cycle {...props} />
  </Suspense>
);
export const CareScreen: React.FC<CareScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Care {...props} />
  </Suspense>
);
export const InsightsScreen: React.FC<InsightsScreenProps> = (props) => (
  <Suspense fallback={<ScreenPlaceholder />}>
    <Insights {...props} />
  </Suspense>
);

/** The frame itself. Nothing is shown for the moment its code takes to arrive. */
export const PatientMobileShell: React.FC<PatientMobileShellProps> = function PatientMobileShell(props) {
  return (
    <Suspense fallback={null}>
      <Shell {...props} />
    </Suspense>
  );
};
