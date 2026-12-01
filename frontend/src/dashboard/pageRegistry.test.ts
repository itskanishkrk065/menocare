import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultPageItems,
  PAGE_COMPONENT_CATALOG,
  reconcileSavedPageItems,
} from './pageRegistry.ts';

test('page registry provides defaults for patient and doctor pages', () => {
  const sf = getDefaultPageItems('symptoms_factors');
  assert.ok(sf.length >= 3);
  assert.equal(sf[0].component_id, 'sf_header');

  const doc = getDefaultPageItems('doctor_overview');
  assert.ok(doc.some((i) => i.component_id === 'doc_priority_triage'));
});

test('reconcileSavedPageItems restores missing or hidden required components and preserves custom sizes', () => {
  const reconciled = reconcileSavedPageItems('symptoms_factors', [
    {
      instance_id: 'sf_header',
      component_id: 'sf_header',
      visible: false,
      order: 2,
      width_units: 12,
      config: {},
    },
    {
      instance_id: 'sf_daily_life_factors',
      component_id: 'sf_daily_life_factors',
      visible: true,
      order: 0,
      width_units: 8,
      height_units: 18,
      size_preset: 'custom',
      config: {},
    },
  ]);

  const header = reconciled.find((i) => i.component_id === 'sf_header');
  assert.ok(header);
  assert.equal(header.visible, true);

  const factors = reconciled.find((i) => i.component_id === 'sf_daily_life_factors');
  assert.ok(factors);
  assert.equal(factors.width_units, 8);
  assert.equal(factors.height_units, 18);
  assert.equal(factors.size_preset, 'custom');

  // Disallowed component from another page is filtered out
  const filtered = reconcileSavedPageItems('symptoms_factors', [
    {
      instance_id: 'doc_priority_triage',
      component_id: 'doc_priority_triage',
      visible: true,
      order: 0,
      width_units: 12,
      config: {},
    },
  ]);
  assert.ok(!filtered.some((i) => i.component_id === 'doc_priority_triage'));
  assert.ok(filtered.some((i) => i.component_id === 'sf_header'));
  assert.ok(Object.keys(PAGE_COMPONENT_CATALOG).length >= 4);
});
