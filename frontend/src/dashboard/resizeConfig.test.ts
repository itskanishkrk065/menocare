import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDimensions,
  getColSpanClassForUnits,
  getEffectiveWidthUnits,
  getResizeConstraint,
  heightUnitsToPx,
  pctToWidthUnits,
  presetToWidthUnits,
  pxToHeightUnits,
  widthUnitsToPct,
} from './resizeConfig.ts';
import { getItemWidthPct, resolveFreeReflow, resolveNonOverlappingPosition } from './freeCanvasLayout.ts';
import type { DashboardLayoutItem } from './types.ts';

test('resize constraints enforce component-specific min and max boundaries', () => {
  const greeting = getResizeConstraint('greeting_today');
  assert.equal(greeting.resizable, false);

  const trends = getResizeConstraint('symptom_trends');
  assert.equal(trends.resizable, true);
  const tooSmall = clampDimensions('symptom_trends', 1, 2);
  assert.equal(tooSmall.widthUnits, trends.minWidthUnits);
  assert.equal(tooSmall.heightUnits, trends.minHeightUnits);

  const tooBig = clampDimensions('symptom_trends', 20, 99);
  assert.equal(tooBig.widthUnits, trends.maxWidthUnits);
  assert.equal(tooBig.heightUnits, trends.maxHeightUnits);
});

test('grid unit conversions and preset mappings remain deterministic', () => {
  assert.equal(presetToWidthUnits('S', 'horizontal'), 4);
  assert.equal(presetToWidthUnits('M', 'horizontal'), 6);
  assert.equal(presetToWidthUnits('L', 'horizontal'), 12);
  assert.equal(presetToWidthUnits('S', 'vertical'), 3);
  assert.equal(presetToWidthUnits('M', 'vertical'), 4);
  assert.equal(presetToWidthUnits('L', 'vertical'), 6);

  assert.equal(heightUnitsToPx(10), 200);
  assert.equal(pxToHeightUnits(200), 10);
  assert.equal(widthUnitsToPct(12), 100);
  assert.ok(widthUnitsToPct(6) > 48 && widthUnitsToPct(6) < 50);
  assert.equal(pctToWidthUnits(50), 6);
  assert.match(getColSpanClassForUnits(8), /lg:col-span-8/);
});

test('custom width_units overrides preset width while preserving backward compatibility', () => {
  const legacyItem: DashboardLayoutItem = {
    instance_id: 'sleep_recovery',
    component_id: 'sleep_recovery',
    size: 'S',
    view: 'chart',
    config: {},
  };
  assert.equal(getEffectiveWidthUnits(legacyItem), 4);
  assert.equal(getItemWidthPct(legacyItem), 32.2);

  const resizedItem: DashboardLayoutItem = {
    ...legacyItem,
    width_units: 7,
    height_units: 14,
    size_preset: 'custom',
  };
  assert.equal(getEffectiveWidthUnits(resizedItem), 7);
  assert.equal(getItemWidthPct(resizedItem), widthUnitsToPct(7));
});

test('free canvas reflow prevents overlaps when resizing and restores positions on shrink', () => {
  const items: DashboardLayoutItem[] = [
    {
      instance_id: 'a',
      component_id: 'sleep_recovery',
      size: 'M',
      width_units: 6,
      view: 'chart',
      config: {},
      x: 0,
      y: 0,
    },
    {
      instance_id: 'b',
      component_id: 'mood_energy',
      size: 'M',
      width_units: 6,
      view: 'chart',
      config: {},
      x: 0,
      y: 232,
    },
  ];

  // Expand 'a' vertically from 220px -> 320px: 'b' must move down to avoid overlap
  const expanded = resolveFreeReflow({
    items,
    measuredHeights: { a: 320, b: 220 },
    anchorHeights: { a: 220, b: 220 },
    containerWidthPx: 1120,
    gapPx: 12,
  });
  assert.ok(expanded.b.y >= 332);

  // Shrink 'a' back to 220px: 'b' returns to its exact original y = 232
  const collapsed = resolveFreeReflow({
    items,
    measuredHeights: { a: 220, b: 220 },
    anchorHeights: { a: 220, b: 220 },
    containerWidthPx: 1120,
    gapPx: 12,
  });
  assert.equal(collapsed.b.y, 232);

  // Pinned live resize keeps the resized widget at its own (x, y) and pushes accompanying neighbours down
  const pinnedReflow = resolveFreeReflow({
    items: [
      {
        instance_id: 'left',
        component_id: 'sleep_recovery',
        size: 'M',
        width_units: 6,
        view: 'chart',
        config: {},
        x: 0,
        y: 0,
      },
      {
        instance_id: 'right',
        component_id: 'mood_energy',
        size: 'M',
        width_units: 6,
        view: 'chart',
        config: {},
        x: 50,
        y: 0,
      },
    ],
    measuredHeights: { left: 220, right: 220 },
    anchorHeights: { left: 220, right: 220 },
    containerWidthPx: 1120,
    gapPx: 12,
    pinnedId: 'left',
    liveOverrides: {
      left: { leftPct: 0, topPx: 0, widthPct: 75, heightPx: 300 },
    },
  });
  assert.equal(pinnedReflow.left.x, 0);
  assert.equal(pinnedReflow.left.y, 0);
  assert.ok(pinnedReflow.right.y >= 312);
});
