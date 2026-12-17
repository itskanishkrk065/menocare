import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveChartTimelineMeta,
  transformOverviewBurdenSeries,
} from './overviewChartTransform.ts';

test('transformOverviewBurdenSeries handles empty, null, and undefined inputs', () => {
  assert.deepEqual(transformOverviewBurdenSeries(undefined), []);
  assert.deepEqual(transformOverviewBurdenSeries(null), []);
  assert.deepEqual(transformOverviewBurdenSeries([]), []);
});

test('transformOverviewBurdenSeries preserves nulls, distinguishes incomplete vs missing, and deduplicates by date', () => {
  const input = [
    { date: '2026-12-01', burden: 10, sma_7: 4.75, status: 'complete' as const },
    { date: '2026-11-30', burden: null, sma_7: null, status: 'missing' as const },
    { date: '2026-11-29', burden: null, sma_7: 3, status: 'incomplete' as const },
    { date: '2026-11-28', burden: 99, sma_7: -5, status: 'complete' as const },
    { date: '2026-11-28', burden: 3, sma_7: 3.5, status: 'complete' as const },
    { date: 'invalid-date', burden: 5, sma_7: 5 },
  ];

  const result = transformOverviewBurdenSeries(input);
  assert.deepEqual(result, [
    { date: '2026-11-28', burden: 3, sma_7: 3.5, status: 'complete', incompleteMarker: null },
    { date: '2026-11-29', burden: null, sma_7: null, status: 'incomplete', incompleteMarker: 0 },
    { date: '2026-11-30', burden: null, sma_7: null, status: 'missing', incompleteMarker: null },
    { date: '2026-12-01', burden: 10, sma_7: 4.75, status: 'complete', incompleteMarker: null },
  ]);
});

test('transformOverviewBurdenSeries enforces period range, excludes future dates, and fills missing calendar days', () => {
  const input = [
    { date: '2026-11-28', burden: 6, sma_7: 6, status: 'complete' as const },
    { date: '2026-12-05', burden: 12, sma_7: 12, status: 'complete' as const }, // future/out-of-range
  ];
  const result = transformOverviewBurdenSeries(input, '2026-11-28', '2026-11-30');
  assert.deepEqual(result, [
    { date: '2026-11-28', burden: 6, sma_7: 6, status: 'complete', incompleteMarker: null },
    { date: '2026-11-29', burden: null, sma_7: null, status: 'missing', incompleteMarker: null },
    { date: '2026-11-30', burden: null, sma_7: null, status: 'missing', incompleteMarker: null },
  ]);

  const meta = deriveChartTimelineMeta(result, {
    start_date: '2026-11-28',
    end_date: '2026-11-30',
  });
  assert.equal(meta.latestRecordedDate, '2026-11-28');
  assert.equal(meta.latestCompleteDate, '2026-11-28');
  assert.equal(meta.hasTrailingGap, true);
  assert.equal(meta.completeCount, 1);
  assert.equal(meta.incompleteCount, 0);
});

test('transformOverviewBurdenSeries clamps out-of-range numeric values to [0, 24] without turning null into 0', () => {
  const result = transformOverviewBurdenSeries([
    { date: '2026-11-28', burden: -2, sma_7: 28 },
    { date: '2026-11-29', burden: Number.NaN, sma_7: Number.POSITIVE_INFINITY },
    { date: '2026-11-30', burden: 0, sma_7: 0 },
  ]);

  assert.deepEqual(result, [
    { date: '2026-11-28', burden: 0, sma_7: 24, status: 'complete', incompleteMarker: null },
    { date: '2026-11-29', burden: null, sma_7: null, status: 'missing', incompleteMarker: null },
    { date: '2026-11-30', burden: 0, sma_7: 0, status: 'complete', incompleteMarker: null },
  ]);
});
