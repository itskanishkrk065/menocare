import React, { lazy, Suspense } from 'react';
import type { DoctorWidgetRenderer as Renderer } from './DoctorWidgets';

/**
 * The dashboard widgets, loaded when the overview is first shown.
 *
 * They bring the charting library. A doctor who goes straight to the queue or to messages, or a
 * phone that opens on its own Today screen, no longer waits for them.
 */

const Widgets = lazy(() =>
  import('./DoctorWidgets').then((module) => ({ default: module.DoctorWidgetRenderer }))
);

const Placeholder: React.FC = () => (
  <div aria-hidden="true" className="min-h-[180px] rounded-2xl bg-[var(--surface-secondary, #eff2f0)] animate-pulse" />
);

export const DoctorWidgetRenderer: React.FC<React.ComponentProps<typeof Renderer>> = (props) => (
  <Suspense fallback={<Placeholder />}>
    <Widgets {...props} />
  </Suspense>
);
