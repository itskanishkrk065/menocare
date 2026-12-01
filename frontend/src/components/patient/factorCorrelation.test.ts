import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFactorPatterns,
  countRecentHabitDays,
  type DailyFactorLogsByDate,
} from './factorCorrelation.ts';

describe('factorCorrelation', () => {
  it('returns empty array when history is empty or sparse', () => {
    assert.deepEqual(computeFactorPatterns([], {}), []);
    assert.deepEqual(
      computeFactorPatterns([{ assessment_date: '2026-12-01', responses: {} }], {}),
      []
    );
  });

  it('computes observed symptom averages on factor vs non-factor days without fabricating', () => {
    const history = [
      { assessment_date: '2026-11-28', responses: { SL_SQ: { intensity: 3 } } },
      { assessment_date: '2026-11-29', responses: { SL_SQ: { intensity: 2 } } },
      { assessment_date: '2026-11-30', responses: { SL_SQ: { intensity: 1 } } },
      { assessment_date: '2026-12-01', responses: { SL_SQ: { intensity: 0 } } },
    ];
    const logs: DailyFactorLogsByDate = {
      '2026-11-28': { triggers: ['caffeine_late'], habits: ['hydration'] },
      '2026-11-29': { triggers: ['caffeine_late'], habits: [] },
      '2026-11-30': { triggers: [], habits: ['hydration'] },
      '2026-12-01': { triggers: [], habits: ['movement'] },
    };

    const patterns = computeFactorPatterns(history, logs);
    assert.equal(patterns.length, 1);
    assert.equal(patterns[0].factorId, 'caffeine_late');
    assert.equal(patterns[0].avgWithFactor, 2.5);
    assert.equal(patterns[0].avgWithoutFactor, 0.5);
    assert.equal(patterns[0].daysWithFactor, 2);

    assert.equal(countRecentHabitDays(logs, '2026-12-01', 7), 3);
  });
});
