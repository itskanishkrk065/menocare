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

export interface PatientOverviewResponse {
  metric_version: string;
  timezone: string;
  period: OverviewPeriodInfo;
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
  };
}
