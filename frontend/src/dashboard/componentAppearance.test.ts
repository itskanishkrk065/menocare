import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COMPONENT_APPEARANCE,
  getAppearanceContainerStyle,
  getCustomColorContrastWarning,
  isDefaultAppearance,
  isValidHexColor,
  normalizeAppearanceConfig,
} from './componentAppearance.ts';

test('normalizeAppearanceConfig handles defaults and invalid inputs safely', () => {
  assert.deepEqual(normalizeAppearanceConfig(null), DEFAULT_COMPONENT_APPEARANCE);
  assert.equal(isDefaultAppearance(DEFAULT_COMPONENT_APPEARANCE), true);

  const partial = normalizeAppearanceConfig({
    highlight: true,
    borderWidth: 'thick',
    borderStyle: 'dashed',
    borderColorMode: 'accent',
  });
  assert.equal(partial.highlight, true);
  assert.equal(partial.borderWidth, 'thick');
  assert.equal(partial.borderStyle, 'dashed');
  assert.equal(partial.cornerRadius, 'lg');
  assert.equal(isDefaultAppearance(partial), false);
});

test('getAppearanceContainerStyle produces theme-aware styles without altering dimensions', () => {
  assert.deepEqual(getAppearanceContainerStyle(DEFAULT_COMPONENT_APPEARANCE), {});

  const styled = getAppearanceContainerStyle({
    highlight: true,
    borderWidth: 'medium',
    borderStyle: 'dotted',
    borderColorMode: 'custom',
    customBorderColor: '#713747',
    cornerRadius: 'xl',
    shadow: 'prominent',
    emphasis: 'prominent',
  });
  assert.equal(styled.borderWidth, '2px');
  assert.equal(styled.borderStyle, 'dotted');
  assert.equal(styled.borderColor, '#713747');
  assert.equal(styled.borderRadius, '1.5rem');
  assert.ok(String(styled.boxShadow).includes('#713747'));
});

test('custom hex validation and contrast warnings flag extremes', () => {
  assert.equal(isValidHexColor('#4D6B53'), true);
  assert.equal(isValidHexColor('not-a-hex'), false);
  assert.equal(getCustomColorContrastWarning('#4D6B53'), null);
  assert.ok(getCustomColorContrastWarning('#FFFFFF'));
  assert.ok(getCustomColorContrastWarning('#050505'));
});
