export type ReportingPeriodDays = 7 | 30 | 60 | 90;

export type TrendDirection =
  | 'improving'
  | 'worsening'
  | 'stable'
  | 'newly_reported'
  | 'previously_unassessed'
  | 'insufficient_data';

export interface OverviewPeriodInfo {
  days: ReportingPeriodDays;
  start_date: string;
  end_date: string;
  latest_recorded_date?: string | null;
  latest_complete_date?: string | null;
  prev_start_date: string;
  prev_end_date: string;
  logged_days: number;
  complete_days: number;
  incomplete_days: number;
  prev_logged_days: number;
  prev_complete_days: number;
  adherence_pct: number;
}

export interface OverallSummary {
  headline: string;
  detail: string;
  avg_daily_burden: number | null;
  prev_avg_daily_burden: number | null;
  burden_delta: number | null;
  scale_max: number;
  burden_tier: 'Minimal' | 'Mild' | 'Moderate' | 'High' | null;
  direction: 'improving' | 'worsening' | 'stable' | 'insufficient_data';
  complete_days_used: number;
  prev_complete_days_used: number;
  scale_explanation: string;
}

export interface MostFrequentSymptomIndicator {
  code: string;
  name: string;
  reported_days: number;
  assessed_days: number;
  frequency_pct: number;
}

export interface DaysLoggedIndicator {
  logged_days: number;
  complete_days: number;
  incomplete_days: number;
  total_days: number;
  adherence_pct: number;
}

export interface SleepIndicator {
  assessed_days: number;
  reported_days: number;
  frequency_pct: number;
  avg_severity_when_reported: number;
  avg_intensity_across_assessed: number;
  severity_label: string;
}

export interface KeyIndicators {
  most_frequent_symptom: MostFrequentSymptomIndicator | null;
  days_logged: DaysLoggedIndicator;
  sleep_disruption: SleepIndicator;
}

export interface SymptomRankingItem {
  code: string;
  name: string;
  group: 'Vasomotor' | 'Sleep' | 'Mood & Mind' | 'Physical & Other';
  domain: string;
  assessed_days: number;
  reported_days: number;
  reporting_frequency_pct: number;
  avg_severity_when_reported: number;
  avg_intensity_across_assessed: number;
  severity_label: string;
  prev_avg_intensity_across_assessed: number | null;
  prev_reporting_frequency_pct: number | null;
  direction: TrendDirection;
  delta_avg_intensity: number;
  delta_frequency_pct: number;
  current_obs_count: number;
  previous_obs_count: number;
  current_period: string;
  previous_period: string;
  classification_reason: string;
  total_intensity_points: number;
}

export interface TrendBucketItem {
  code: string;
  name: string;
  direction: TrendDirection;
  delta_avg_intensity: number;
  delta_frequency_pct: number;
  current_obs_count: number;
  previous_obs_count: number;
  current_period: string;
  previous_period: string;
  summary_text: string;
}

export interface TrendBuckets {
  improving: TrendBucketItem[];
  worsening: TrendBucketItem[];
  stable: TrendBucketItem[];
  newly_reported: TrendBucketItem[];
  previously_unassessed: TrendBucketItem[];
  insufficient_data: TrendBucketItem[];
}

export interface TimeSeriesPoint {
  date: string;
  intensity: number | null;
  sma_7: number | null;
}

export interface BurdenSeriesPoint {
  date: string;
  burden: number | null;
  sma_7: number | null;
  status?: 'complete' | 'incomplete' | 'missing';
}

export interface DistributionGroupItem {
  group: 'Vasomotor' | 'Sleep' | 'Mood & Mind' | 'Physical & Other';
  burden_points: number;
  total_burden_points: number;
  share_pct: number;
}

export interface CoOccurrenceInsight {
  title: string;
  observation: string;
  paired_days: number;
  disclaimer: string;
}

export interface DailyLifePatterns {
  sleep: SleepIndicator;
  mood: {
    assessed_days: number;
    reporting_frequency_pct: number;
    avg_severity_when_reported: number;
  };
  energy: {
    assessed_days: number;
    reporting_frequency_pct: number;
    avg_severity_when_reported: number;
  };
  medications: {
    active_count: number;
    taken_doses: number;
    confirmed_missed_doses: number;
    unrecorded_doses: number;
    expected_doses: number;
    adherence_pct: number | null;
    taken_today_count: number;
  };
  co_occurrences: CoOccurrenceInsight[];
}

export interface NextActionItem {
  id: string;
  title: string;
  description: string;
  action_label: string;
  target: string;
  priority: 'high' | 'medium' | 'low';
}

export interface CanonicalSymptomScore {
  engine_version?: string;
  score: number | null;
  scale_max: number;
  status:
    | 'ok'
    | 'building_baseline'
    | 'inconsistent_recent_data'
    | 'stale_data'
    | 'insufficient_recent_data'
    | 'no_data';
  headline: string;
  message: string;
  tier: 'Minimal' | 'Mild' | 'Moderate' | 'High' | null;
  direction: 'improving' | 'worsening' | 'stable' | 'insufficient_data';
  direction_label: string;
  direction_reason: string | null;
  delta_vs_prior_30d?: number | null;
  prior_30d_score?: number | null;
  reliability: 'high' | 'moderate' | 'low' | 'building' | 'insufficient';
  complete_days_30d: number;
  baseline_days_collected?: number;
  baseline_days_required?: number;
  days_since_last_complete: number | null;
  last_known_score?: {
    score: number;
    tier: string;
    as_of_date: string;
    complete_days: number;
    days_ago: number;
  } | null;
}

export interface ContinuityStateInfo {
  state: 'active' | 'brief_pause' | 'intermittent' | 'stale' | 'reanchored';
  state_label: string;
  gap_days: number | null;
  valid_days_30d: number;
  valid_days_60d: number;
  lifetime_complete_days: number;
  coverage_30d_pct: number;
  coverage_60d_pct: number;
  last_complete_date: string | null;
  reliability_factor: number;
  screening_gate: 'open' | 'degraded' | 'paused' | 'locked';
  gate_reason: string | null;
  reanchor_required_days?: number;
  reanchor_completed_days?: number;
  freeze_acute_spikes?: boolean;
}

export interface HistoryWindowSummary {
  window_days: ReportingPeriodDays;
  window_avg_burden: number | null;
  prev_window_avg_burden: number | null;
  complete_days: number;
  incomplete_days: number;
  logged_days: number;
  adherence_pct: number;
}

export interface CyclePrediction {
  status:
    | 'predicted'
    | 'expected_soon'
    | 'overdue'
    | 'prolonged_delay'
    | 'insufficient_cycle_data'
    | 'not_applicable_postmenopause'
    | 'not_applicable_surgical'
    | 'masked_by_hormonal_therapy';
  is_applicable: boolean;
  predicted_next_start: string | null;
  predicted_window_start: string | null;
  predicted_window_end: string | null;
  days_until_predicted_start: number | null;
  days_overdue: number;
  estimated_cycle_length_days: number | null;
  cycle_variability_days: number | null;
  estimated_period_duration_days: number | null;
  last_period_start: string | null;
  last_period_end: string | null;
  days_since_last_period: number | null;
  episodes_detected: number;
  observed_cycle_lengths: number[];
  regularity: string;
  confidence: 'high' | 'moderate' | 'low' | 'none';
  clinical_notes: string[];
  message: string;
}

export interface PatientOverviewResponse {
  metric_version: string;
  engine_version?: string;
  timezone: string;
  period: OverviewPeriodInfo;
  canonical_symptom_score?: CanonicalSymptomScore;
  continuity?: ContinuityStateInfo;
  cycle_prediction?: CyclePrediction;
  history_window_summary?: HistoryWindowSummary;
  overall_summary: OverallSummary;
  key_indicators: KeyIndicators;
  symptom_ranking: SymptomRankingItem[];
  trend_buckets: TrendBuckets;
  burden_series: BurdenSeriesPoint[];
  time_series: Record<string, TimeSeriesPoint[]>;
  distribution: DistributionGroupItem[];
  daily_life: DailyLifePatterns;
  next_actions: NextActionItem[];
  data_quality: {
    unknown_question_codes: string[];
    has_checked_in_today: boolean;
    reporting_bias_suspected?: boolean;
    reporting_bias_reason?: string | null;
    low_response_variance?: boolean;
    backfilled_days?: number;
  };
}
