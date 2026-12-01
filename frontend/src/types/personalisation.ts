export type HealthPriorityCode =
  | 'hot_flashes_night_sweats'
  | 'sleep'
  | 'mood_wellbeing'
  | 'anxiety_stress'
  | 'fatigue_energy'
  | 'joint_muscle'
  | 'period_cycle'
  | 'intimate_pelvic';

export type ExplanationStyle = 'concise' | 'detailed';

export type SupportedLanguage = 'en';

export type DashboardSectionKey =
  | 'current_status'
  | 'doctor_pattern'
  | 'next_steps'
  | 'symptom_trend'
  | 'health_at_a_glance'
  | 'strongest_symptoms'
  | 'patterns_and_concentration';

export type SecondarySectionKey =
  | 'symptom_trend'
  | 'health_at_a_glance'
  | 'strongest_symptoms'
  | 'patterns_and_concentration';

export const SECONDARY_SECTION_KEYS: SecondarySectionKey[] = [
  'symptom_trend',
  'health_at_a_glance',
  'strongest_symptoms',
  'patterns_and_concentration',
];

export const DEFAULT_DASHBOARD_SECTION_ORDER: DashboardSectionKey[] = [
  'current_status',
  'doctor_pattern',
  'next_steps',
  'symptom_trend',
  'health_at_a_glance',
  'strongest_symptoms',
  'patterns_and_concentration',
];

export interface PersonalisationProfile {
  patient_id: string;
  full_name: string;
  email: string;
  birth_year: number;
  straw_stage: string;
  linked_doctor_name: string | null;
  preferred_display_name: string | null;
  health_priorities: HealthPriorityCode[];
  explanation_style: ExplanationStyle;
  default_reporting_period: 7 | 30 | 60 | 90;
  dashboard_section_order: DashboardSectionKey[];
  hidden_secondary_sections: SecondarySectionKey[];
  weekly_reflections_enabled: boolean;
  language: SupportedLanguage;
  updated_at: string | null;
}

export interface PersonalisationUpdatePayload {
  preferred_display_name?: string | null;
  health_priorities?: HealthPriorityCode[];
  explanation_style?: ExplanationStyle;
  default_reporting_period?: 7 | 30 | 60 | 90;
  dashboard_section_order?: DashboardSectionKey[];
  hidden_secondary_sections?: SecondarySectionKey[];
  weekly_reflections_enabled?: boolean;
  language?: SupportedLanguage;
}

export interface PersonalGoal {
  id: string;
  title: string;
  description: string | null;
  status: 'active' | 'completed';
  review_date: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonalGoalCreatePayload {
  title: string;
  description?: string | null;
  review_date?: string | null;
}

export interface PersonalGoalUpdatePayload {
  title?: string;
  description?: string | null;
  status?: 'active' | 'completed';
  review_date?: string | null;
  clear_review_date?: boolean;
}

export const HEALTH_PRIORITY_OPTIONS: {
  code: HealthPriorityCode;
  label: string;
  description: string;
}[] = [
  {
    code: 'hot_flashes_night_sweats',
    label: 'Hot flashes and night sweats',
    description: 'Daytime warmth waves, flushing, or waking up overheated at night.',
  },
  {
    code: 'sleep',
    label: 'Sleep',
    description: 'Trouble falling asleep, staying asleep, or waking up feeling rested.',
  },
  {
    code: 'mood_wellbeing',
    label: 'Mood and emotional wellbeing',
    description: 'Mood shifts, feeling down, or changes in emotional balance.',
  },
  {
    code: 'anxiety_stress',
    label: 'Anxiety and stress',
    description: 'Feeling on edge, restless, or overwhelmed during the day.',
  },
  {
    code: 'fatigue_energy',
    label: 'Fatigue and energy',
    description: 'Low energy, daytime tiredness, or mental fatigue and brain fog.',
  },
  {
    code: 'joint_muscle',
    label: 'Joint and muscle discomfort',
    description: 'Stiffness, aches, or soreness in joints and muscles.',
  },
  {
    code: 'period_cycle',
    label: 'Period and cycle changes',
    description: 'Irregular timing, heavier or lighter bleeding, or cycle shifts.',
  },
  {
    code: 'intimate_pelvic',
    label: 'Intimate and pelvic health',
    description: 'Vaginal dryness, pelvic discomfort, or bladder changes.',
  },
];

export const SUGGESTED_PERSONAL_GOALS: {
  title: string;
  description: string;
}[] = [
  {
    title: 'Understand my sleep patterns',
    description: 'Notice whether night sweats or evening routines line up with restless nights.',
  },
  {
    title: 'Track hot flash triggers',
    description: 'Log daily check-ins for a few weeks to see what eases or worsens warmth episodes.',
  },
  {
    title: 'Follow my cycle changes',
    description: 'Keep a steady record of bleeding days and pelvic comfort over time.',
  },
  {
    title: 'Prepare for my next doctor visit',
    description: 'Review my health summary and jot down questions before my upcoming appointment.',
  },
];

export const DASHBOARD_SECTION_LABELS: Record<DashboardSectionKey, string> = {
  current_status: 'Current Health Status',
  doctor_pattern: 'Pattern in Your Health Records',
  next_steps: 'What Should You Do Next?',
  symptom_trend: 'Symptom Trend Chart',
  health_at_a_glance: 'Your Health at a Glance',
  strongest_symptoms: 'Most Reported & Easing/Stable Symptoms',
  patterns_and_concentration: 'Patterns in Your Health & Concentration',
};

// Phase 3 Types
export interface JournalEntry {
  id: string;
  title: string;
  body: string;
  entry_date: string;
  category: string | null;
  created_at: string;
  updated_at: string;
}

export interface Milestone {
  id: string;
  milestone_key: string;
  title: string;
  description: string;
  category: string;
  achieved_date: string;
  source_ref_type: string | null;
  source_ref_id: string | null;
  created_at: string;
}

export type SavedInsightType = 'observation' | 'pattern' | 'report' | 'article' | 'question';

export interface SavedInsight {
  id: string;
  item_type: SavedInsightType;
  ref_id: string;
  title: string;
  category: string | null;
  personal_note: string | null;
  is_available: boolean;
  saved_at: string;
  updated_at: string;
}

export type TimelineCategory =
  | 'tracking'
  | 'journal'
  | 'medication'
  | 'appointments'
  | 'cycle'
  | 'milestones';

export interface TimelineEventItem {
  id: string;
  event_date: string;
  event_timestamp: string | null;
  title: string;
  description: string;
  category: TimelineCategory;
  source_type: 'patient_recorded' | 'system_generated' | 'clinician_recorded';
  source_label: string;
  record_id: string | null;
  link_tab: string | null;
  priority_tags: HealthPriorityCode[];
  is_estimated: boolean;
}

export interface TimelineResponse {
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  items: TimelineEventItem[];
}

export interface WeeklyReflection {
  enabled: boolean;
  period_days: number;
  start_date: string;
  end_date: string;
  sufficient_data: boolean;
  completed_days: number;
  incomplete_days: number;
  missing_days: number;
  summary_text: string;
  most_frequent_symptoms: { name: string; reported_days: number; assessed_days: number; severity_label: string }[];
  intensity_frequency_notes: string[];
  priority_notes: string[];
  questions_for_doctor: string[];
  data_caveat: string | null;
}
