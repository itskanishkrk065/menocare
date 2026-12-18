/**
 * Shapes returned by the unified clinical engine and its companion endpoints.
 * They describe what the backend sends; they add nothing to it.
 */

export type FeedbackOutcome = 'confirmed' | 'ruled_out' | 'not_applicable' | 'false_alarm';

export type ConditionStatus =
  | 'safety_flag'
  | 'confirmed_by_test'
  | 'ruled_out_for_now'
  | 'not_tested'
  | 'indeterminate'
  | 'screening_pattern'
  | 'possible_pattern'
  | 'below_threshold'
  | 'not_screened'
  | 'not_applicable';

export interface ConditionEvidence {
  code: string;
  name: string;
  kind: 'test_defined' | 'symptom_pattern';
  status: ConditionStatus | string;
  status_reason: string | null;
  data_adequacy: string;
  p: number;
  band_low: number;
  band_high: number;
  prior_p: number;
  prior_basis: string;
  prior_logit: number;
  symptom_logit: number;
  objective_logit: number;
  lab_logit: number;
  posterior_logit: number;
  symptom_points: number;
  objective_points: number;
  r: number;
  testing_recommended: boolean;
  legacy_criteria: string[];
  confounder_notes: string[];
  recommended_workup: string;
  fitted_p?: number | null;
}

export interface RedFlag {
  code: string;
  title: string;
  severity: string;
  evidence: string;
  recommended_action: string;
  sources: string[];
}

export interface StageEstimate {
  data_stage: string | null;
  stage_label: string | null;
  confidence: 'none' | 'low' | 'moderate' | 'high' | string;
  applicability: string;
  basis: string[];
  notes: string[];
  reported_stage: string | null;
  agreement: 'agree' | 'adjacent' | 'disagree' | 'not_estimable' | string;
  periods_stopped: boolean | null;
  poi_suspected: boolean;
  fsh: { values: Array<{ value: number; date: string }>; elevated_on_two_occasions: boolean };
  evidence: {
    episodes_detected: number;
    cycle_intervals: number[];
    largest_consecutive_difference_days: number;
    amenorrhea_days: number;
    skips_of_60_days_or_more: number;
  };
}

export interface FeedbackConditionBlock {
  reviews: number;
  outcomes: Record<string, number>;
  confirmed_rate: number | null;
  confirmed_rate_interval?: [number, number] | null;
  model_recalibration?: { calibration_intercept: number; calibration_slope: number; n: number };
}

export interface FeedbackSummary {
  reviews: number;
  outcomes: Record<string, number>;
  by_condition: Record<string, FeedbackConditionBlock>;
  note?: string;
}

export interface UnifiedState {
  schema_version: string;
  engine_version: string;
  patient_id?: string;
  as_of: string;
  probability_status: string;
  degraded: boolean;
  stage_errors: Record<string, string>;
  reliability: {
    r: number;
    reliability_score: number;
    legacy_multiplier: number;
    factors: { coverage: number; flare_only: number; backfill: number; straight_lining: number };
    gate: 'open' | 'degraded' | 'paused' | 'locked' | string;
    gate_reason: string | null;
    legacy_continuity_gate?: string;
    gate_count_days: number;
    gate_required_days: number;
    continuity_state: string;
    reporting_bias_suspected: boolean;
    straight_lining_detected: boolean;
  };
  eligibility: Record<string, unknown>;
  tier_a: RedFlag[];
  conditions: ConditionEvidence[];
  stage: StageEstimate;
  feedback: FeedbackSummary;
  patient_summary: { key: string; headline: string; message: string };
  triage_evidence: Record<string, unknown>;
  alert_reconciliation: { open_alerts_considered: number; recommended_resolutions: Array<Record<string, unknown>> };
}

export interface ForecastSymptom {
  name: string;
  mean_by_day: number[];
  mean_week: number;
  interval_low: number | null;
  interval_high: number | null;
  flare_chance_7d: number | null;
  logged_days_30d: number;
  beats_naive: boolean;
  confidence: 'low' | 'moderate' | 'high';
}

export interface Forecast {
  horizon_days: number;
  as_of: string;
  headline: string;
  message: string;
  symptoms: Record<string, ForecastSymptom>;
  most_likely_flare: string | null;
}

export interface FeedbackRequest {
  patient_id: string;
  condition_code: string;
  outcome: FeedbackOutcome;
  alert_id?: string | null;
  notes?: string;
}
