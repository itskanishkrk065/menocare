import React, { lazy, Suspense } from 'react';
import type { SymptomTrendsChart as TrendsChart } from '../../patient/SymptomTrendsChart';
import type { SymptomDistributionDonut as DonutChart } from '../../patient/SymptomDistributionDonut';
import type { OverviewBurdenChart as BurdenChart } from '../../patient/OverviewBurdenChart';

/**
 * The chart components, loaded when a chart is first shown.
 *
 * They bring the charting library (about 160 KB compressed). A phone that opens on a screen with
 * no chart, or a desktop that goes straight to messages, no longer waits for it. Import these
 * instead of the components themselves wherever a chart is not the first thing on screen.
 */

const Trends = lazy(() =>
  import('../../patient/SymptomTrendsChart').then((module) => ({ default: module.SymptomTrendsChart }))
);
const Donut = lazy(() =>
  import('../../patient/SymptomDistributionDonut').then((module) => ({ default: module.SymptomDistributionDonut }))
);
const Burden = lazy(() =>
  import('../../patient/OverviewBurdenChart').then((module) => ({ default: module.OverviewBurdenChart }))
);

/** A quiet placeholder the size of a chart, so nothing jumps when the chart arrives. */
const ChartPlaceholder: React.FC<{ height?: number }> = ({ height = 220 }) => (
  <div
    aria-hidden="true"
    className="rounded-2xl bg-[var(--surface-secondary, #eff2f0)] animate-pulse"
    style={{ height, minHeight: 120 }}
  />
);

type TrendsProps = React.ComponentProps<typeof TrendsChart>;
type DonutProps = React.ComponentProps<typeof DonutChart>;
type BurdenProps = React.ComponentProps<typeof BurdenChart>;

export const SymptomTrendsChart: React.FC<TrendsProps> = (props) => (
  <Suspense fallback={<ChartPlaceholder height={240} />}>
    <Trends {...props} />
  </Suspense>
);

export const SymptomDistributionDonut: React.FC<DonutProps> = (props) => (
  <Suspense fallback={<ChartPlaceholder height={200} />}>
    <Donut {...props} />
  </Suspense>
);

export const OverviewBurdenChart: React.FC<BurdenProps> = (props) => (
  <Suspense fallback={<ChartPlaceholder height={200} />}>
    <Burden {...props} />
  </Suspense>
);
