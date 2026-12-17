import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdaptiveDimensions,
  classifyContentDensity,
  computeRowCapacity,
  getFallbackDimensions,
} from './contentAdaptation.ts';
import type { DashboardLayoutItem } from './types.ts';

test('classifyContentDensity distinguishes compact, standard, and expanded dimensions', () => {
  assert.equal(classifyContentDensity(260, 180), 'compact');
  assert.equal(classifyContentDensity(380, 220), 'standard');
  assert.equal(classifyContentDensity(600, 220), 'expanded');
  assert.equal(classifyContentDensity(360, 340), 'expanded');
});

test('computeRowCapacity reveals more rows as height increases and respects bounds', () => {
  const shortRows = computeRowCapacity({
    heightPx: 220,
    headerReservePx: 136,
    rowHeightPx: 42,
    minRows: 2,
    maxRows: 8,
  });
  const tallRows = computeRowCapacity({
    heightPx: 420,
    headerReservePx: 136,
    rowHeightPx: 42,
    minRows: 2,
    maxRows: 8,
  });
  assert.equal(shortRows, 2);
  assert.equal(tallRows, 6);
  assert.ok(tallRows > shortRows);
});

test('buildAdaptiveDimensions and getFallbackDimensions derive flags consistently', () => {
  const item: DashboardLayoutItem = {
    instance_id: 'todays_checkin',
    component_id: 'todays_checkin',
    size: 'S',
    width_units: 4,
    height_units: 20,
    size_preset: 'custom',
    view: 'chart',
    config: {},
  };
  const fallback = getFallbackDimensions(item);
  assert.equal(fallback.widthUnits, 4);
  assert.equal(fallback.heightPx, 400);
  assert.equal(fallback.isTall, true);
  assert.equal(fallback.density, 'expanded');

  const narrow = buildAdaptiveDimensions(280, 180, item);
  assert.equal(narrow.isNarrow, true);
  assert.equal(narrow.isWide, false);
  assert.equal(narrow.density, 'compact');
});
