import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getStatusMetrics,
  getCheckInMetrics,
  getDistributionMetrics,
  getSleepMetrics,
  getHotFlashMetrics,
  getCycleMetrics,
  getTrendMetrics,
  getMyWeekMetrics,
  getGoodDaysMetrics,
  getMyWinsMetrics,
} from './dashboardMetrics.ts';
import { DASHBOARD_STRINGS } from './dashboardStrings.ts';
import type { DashboardRuntimeContext } from './types.ts';

const MOCK_CTX: DashboardRuntimeContext = {
  overview: {
    metric_version: '2.0.0',
    timezone: 'UTC',
    period: {
      days: 30,
      start_date: '2026-11-02',
      end_date: '2026-12-01',
      latest_recorded_date: '2026-12-01',
      latest_complete_date: '2026-12-01',
      prev_start_date: '2026-10-03',
      prev_end_date: '2026-11-01',
      logged_days: 19,
      complete_days: 19,
      incomplete_days: 0,
      prev_logged_days: 20,
      prev_complete_days: 20,
      adherence_pct: 63.3,
    },
    overall_summary: {
      headline: "You're doing better",
      detail: '',
      avg_daily_burden: 6.8,
      prev_avg_daily_burden: 9.9,
      burden_delta: -3.1,
      scale_max: 24,
      burden_tier: 'Mild',
      direction: 'improving',
      complete_days_used: 19,
      prev_complete_days_used: 20,
      scale_explanation: '',
    },
    key_indicators: {
      most_frequent_symptom: null,
      days_logged: { logged_days: 19, complete_days: 19, incomplete_days: 0, total_days: 30, adherence_pct: 63.3 },
      sleep_disruption: { assessed_days: 19, reported_days: 14, frequency_pct: 73.7, avg_severity_when_reported: 2.1, avg_intensity_across_assessed: 1.5, severity_label: 'Moderate' },
    },
    symptom_ranking: [
      {
        code: 'VM_HF',
        name: 'Hot Flashes',
        group: 'Vasomotor',
        domain: 'vasomotor',
        assessed_days: 19,
        reported_days: 12,
        reporting_frequency_pct: 63.2,
        avg_severity_when_reported: 2.0,
        avg_intensity_across_assessed: 1.3,
        severity_label: 'Moderate',
        prev_avg_intensity_across_assessed: 2.0,
        prev_reporting_frequency_pct: 70,
        direction: 'improving',
        delta_avg_intensity: -0.7,
        delta_frequency_pct: -6.8,
        current_obs_count: 19,
        previous_obs_count: 20,
        current_period: '30d',
        previous_period: '30d',
        classification_reason: '',
        total_intensity_points: 24,
      },
      {
        code: 'SL_SQ',
        name: 'Sleep Disruption',
        group: 'Sleep',
        domain: 'sleep',
        assessed_days: 19,
        reported_days: 14,
        reporting_frequency_pct: 73.7,
        avg_severity_when_reported: 2.1,
        avg_intensity_across_assessed: 1.5,
        severity_label: 'Moderate',
        prev_avg_intensity_across_assessed: 2.2,
        prev_reporting_frequency_pct: 80,
        direction: 'improving',
        delta_avg_intensity: -0.7,
        delta_frequency_pct: -6.3,
        current_obs_count: 19,
        previous_obs_count: 20,
        current_period: '30d',
        previous_period: '30d',
        classification_reason: '',
        total_intensity_points: 29,
      },
    ],
    trend_buckets: { improving: [], worsening: [], stable: [], newly_reported: [], previously_unassessed: [], insufficient_data: [] },
    burden_series: [{ date: '2026-12-01', burden: 6.0, sma_7: 6.5, status: 'complete' }],
    time_series: {
      VM_HF: [{ date: '2026-12-01', intensity: 2, sma_7: 1.5 }],
      SL_SQ: [{ date: '2026-12-01', intensity: 2, sma_7: 1.8 }],
    },
    distribution: [
      { group: 'Vasomotor', burden_points: 24, total_burden_points: 53, share_pct: 45.3 },
      { group: 'Sleep', burden_points: 29, total_burden_points: 53, share_pct: 54.7 },
    ],
    daily_life: {
      sleep: { assessed_days: 19, reported_days: 14, frequency_pct: 73.7, avg_severity_when_reported: 2.1, avg_intensity_across_assessed: 1.5, severity_label: 'Moderate' },
      mood: { assessed_days: 19, reporting_frequency_pct: 50, avg_severity_when_reported: 1.5 },
      energy: { assessed_days: 19, reporting_frequency_pct: 60, avg_severity_when_reported: 1.8 },
      medications: { active_count: 1, taken_doses: 15, confirmed_missed_doses: 1, unrecorded_doses: 0, expected_doses: 16, adherence_pct: 93.8, taken_today_count: 1 },
      co_occurrences: [],
    },
    next_actions: [],
    data_quality: { unknown_question_codes: [], has_checked_in_today: true },
  },
  history: [
    { date: '2026-12-01', hot_flashes: 3, bleeding: { status: 'light' } },
  ],
  alerts: [],
  appointments: [],
  goals: [],
  medications: [],
  careCompanion: { unanswered_questions_count: 2, discussed_questions_count: 1 },
  savedInsightsCount: 1,
  personalisation: null,
  selectedDays: 30,
  isOverviewLoading: false,
  displayName: 'Maya',
  greetingHeadline: 'Good evening, Maya.',
  returnContextLine: '',
  todayStatus: 'completed',
  hasCompletedCheckInToday: true,
  cycleSnapshot: { lastDate: '2026-12-01', daysSince: 0 },
  hotFlashesToday: 3,
  profile: null,
  patternCollapsed: false,
  nextStepsCollapsed: false,
  isNewPattern: false,
  onTogglePatternCollapse: () => {},
  onToggleNextStepsCollapse: () => {},
  onSelectDays: () => {},
  onOpenCheckIn: () => {},
  onQuickHotFlash: () => {},
  onOpenTab: () => {},
  onDrillDownTrend: () => {},
  onAppointmentBooked: () => {},
  onNextActionTrigger: () => {},
  onRefreshMedications: () => {},
};

test('shared metric selectors produce identical deterministic numbers for Chart and Summary views', () => {
  const status = getStatusMetrics(MOCK_CTX);
  assert.equal(status.score, 6.8);
  assert.equal(status.delta, -3.1);
  assert.equal(status.completeDays, 19);

  const checkin = getCheckInMetrics(MOCK_CTX);
  assert.equal(checkin.doneToday, true);
  assert.equal(checkin.answered, 13);
  assert.equal(checkin.total, 13);

  const dist = getDistributionMetrics(MOCK_CTX);
  assert.equal(dist.totalPoints, 53);
  assert.equal(dist.items[0].group, 'Sleep');

  const sleep = getSleepMetrics(MOCK_CTX);
  assert.equal(sleep.reportedDays, 14);
  assert.equal(sleep.assessedDays, 19);

  const hf = getHotFlashMetrics(MOCK_CTX);
  assert.equal(hf.totalEvents, 3);
  assert.equal(hf.hasEventRecords, true);

  const cycle = getCycleMetrics(MOCK_CTX);
  assert.equal(cycle.latestDate, '2026-12-01');
  assert.equal(cycle.daysAgo, 0);

  const trend = getTrendMetrics(MOCK_CTX, { symptom_code: 'VM_HF' });
  assert.equal(trend.latestValue, 2);
  assert.equal(trend.maxScale, 4);

  const week = getMyWeekMetrics(MOCK_CTX);
  assert.equal(week.days.length, 7);
  assert.equal(week.totalDays, 7);

  const goodDays = getGoodDaysMetrics(MOCK_CTX);
  assert.equal(goodDays.dots.length, 30);

  const wins = getMyWinsMetrics(MOCK_CTX);
  assert.equal(wins.wins.length, 0);
});

test('plain-language copy strings avoid banned jargon and stay within title word limits', () => {
  const banned = ['burden', 'assessed days', 'co-occurrence', 'vasomotor'];
  for (const [id, copy] of Object.entries(DASHBOARD_STRINGS.components)) {
    const titleWords = copy.title.trim().split(/\s+/).length;
    assert.ok(titleWords <= 4, `${id} title too long: ${copy.title}`);
    const blob = `${copy.title} ${copy.description} ${copy.emptyState}`.toLowerCase();
    for (const word of banned) {
      assert.ok(!blob.includes(word), `${id} contains jargon '${word}'`);
    }
  }
});
