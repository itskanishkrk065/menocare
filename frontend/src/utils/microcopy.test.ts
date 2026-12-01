import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getContextualGreeting,
  getSecondaryGreeting,
  pickCheckInAcknowledgement,
  buildReturnContextMessage,
  toFriendlyErrorMessage,
  EMPTY_STATES,
} from './microcopy.ts';

test('getContextualGreeting respects time of day and ignores placeholder names', () => {
  assert.equal(getContextualGreeting('Maya', 9), 'Good morning, Maya.');
  assert.equal(getContextualGreeting('Maya', 14), 'Good afternoon, Maya.');
  assert.equal(getContextualGreeting('Maya', 20), 'Good evening, Maya.');
  assert.equal(getContextualGreeting('test patient', 9), 'Good morning.');
  assert.equal(getContextualGreeting(null, 20), 'Good evening.');
});

test('getSecondaryGreeting and pickCheckInAcknowledgement never use guilt language', () => {
  const s1 = getSecondaryGreeting(false, 1);
  const s2 = getSecondaryGreeting(true, 2);
  const ack = pickCheckInAcknowledgement(0);
  for (const text of [s1, s2, ack, ...Object.values(EMPTY_STATES)]) {
    const lower = text.toLowerCase();
    assert.ok(!lower.includes('forgot'));
    assert.ok(!lower.includes('failed'));
    assert.ok(!lower.includes('streak'));
  }
});

test('buildReturnContextMessage uses real dates/counts without fabrication', () => {
  assert.equal(
    buildReturnContextMessage({ upcomingAppointmentDate: '2026-12-10', unansweredQuestionsCount: 2 }),
    'You have an upcoming visit on 2026-12-10.'
  );
  assert.equal(
    buildReturnContextMessage({ unansweredQuestionsCount: 2 }),
    'You have 2 unanswered questions saved for your next consultation.'
  );
  assert.equal(
    buildReturnContextMessage({ latestRecordedDate: '2026-11-30', todayIso: '2026-12-01' }),
    'Welcome back. Your last recorded check-in was on 2026-12-01.'.replace('2026-12-01', '2026-11-30')
  );
  assert.equal(buildReturnContextMessage({}), null);
});

test('toFriendlyErrorMessage hides raw server 500 errors', () => {
  assert.equal(
    toFriendlyErrorMessage(new Error('Request failed with status 500'), 'Custom fallback'),
    'Custom fallback'
  );
  assert.equal(
    toFriendlyErrorMessage(new Error('You can select up to 3 priorities.')),
    'You can select up to 3 priorities.'
  );
});
