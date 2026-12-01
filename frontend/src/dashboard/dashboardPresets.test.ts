import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DASHBOARD_PRESETS,
  isComponentVisibleForRule,
  getContextualPresentationNotices,
} from './dashboardPresets.ts';

describe('dashboardPresets', () => {
  it('defines all five required presets', () => {
    const ids = DASHBOARD_PRESETS.map((p) => p.id);
    assert.deepEqual(ids, [
      'essentials',
      'symptom_focus',
      'sleep_recovery',
      'cycle_focus',
      'complete',
    ]);
  });

  it('evaluates deterministic visibility rules and protects mandatory components', () => {
    const mockCtx: any = {
      medications: [],
      appointments: [{ id: 'a1' }],
      careCompanion: { unanswered_questions_count: 2, discussed_questions_count: 0 },
      savedInsightsCount: 0,
      cycleSnapshot: null,
      history: [],
      overview: {
        period: { logged_days: 2 },
        trend_buckets: { improving: [] },
      },
    };

    const medItem: any = { instance_id: 'medication_care_plan', component_id: 'medication_care_plan', size: 'S', view: 'chart', config: {} };
    assert.equal(isComponentVisibleForRule(medItem, 'relevant', mockCtx, false).visible, false);
    assert.equal(isComponentVisibleForRule(medItem, 'hidden', mockCtx, true).visible, true);

    const apptItem: any = { instance_id: 'appointments_insights', component_id: 'appointments_insights', size: 'M', view: 'chart', config: {} };
    assert.equal(isComponentVisibleForRule(apptItem, 'relevant', mockCtx, false).visible, true);

    const notices = getContextualPresentationNotices(mockCtx);
    assert.ok(notices.length >= 1);
  });
});
