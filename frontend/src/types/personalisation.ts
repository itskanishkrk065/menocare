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

export type AppearanceMode = 'light' | 'dark' | 'system';
export type AccentPalette =
  | 'sage'
  | 'blush'
  | 'lavender'
  | 'teal'
  | 'terracotta'
  | 'olive'
  | 'espresso'
  | 'indigo';
export type TextScale = 'standard' | 'large' | 'xlarge';
export type DisplayDensity = 'comfortable' | 'compact';
export type MotionPreference = 'standard' | 'reduced';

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

export type DashboardPresetId = 'essentials' | 'symptom_focus' | 'sleep_recovery' | 'cycle_focus' | 'complete';
export type ComponentVisibilityRule = 'always' | 'relevant' | 'collapsed' | 'hidden';
export type FontFamilyPreference = 'default' | 'sans' | 'dyslexia';
export type LineSpacingPreference = 'standard' | 'relaxed';
export type ReadingWidthPreference = 'standard' | 'narrow';
export type AdaptiveDensityLevel = 'simple' | 'more' | 'detailed';

export interface ExperienceSettings {
  version: number;
  active_preset: DashboardPresetId;
  visibility_rules: Record<string, ComponentVisibilityRule>;
  context_aware_enabled: boolean;
  font_family: FontFamilyPreference;
  line_spacing: LineSpacingPreference;
  reading_width: ReadingWidthPreference;
  focus_reading_mode: boolean;
  high_contrast: boolean;
  reduced_color_intensity: boolean;
  colorblind_palette: boolean;
  larger_chart_labels: boolean;
  clearer_focus_borders: boolean;
  larger_controls: boolean;
  simplify_experience: boolean;
  follow_up_reminders: boolean;
  app_updates: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  reminder_frequency: 'daily' | 'weekly' | 'as_needed';
  reminder_channel: 'in_app' | 'email' | 'both';
  preferred_symptoms: string[];
  preferred_chart_view: 'chart' | 'summary' | 'both';
  show_comparisons: boolean;
  adaptive_density: AdaptiveDensityLevel;
  share_notes_in_reports: boolean;
  default_report_sections: string[];
  onboarding_setup_status?: 'pending' | 'completed' | 'skipped';
  nav_layout?: 'horizontal' | 'vertical';
  sidebar_mode?: 'expanded' | 'compact' | 'collapsible';
  sidebar_collapsed?: boolean;
  layout_size?: 'small' | 'medium' | 'large';
  pinned_tabs: string[];
  hidden_tabs: string[];
  preferred_topics: string[];
}

export const DEFAULT_EXPERIENCE_SETTINGS: ExperienceSettings = {
  version: 1,
  active_preset: 'complete',
  visibility_rules: {},
  context_aware_enabled: true,
  font_family: 'default',
  layout_size: 'medium',
  line_spacing: 'standard',
  reading_width: 'standard',
  focus_reading_mode: false,
  high_contrast: false,
  reduced_color_intensity: false,
  colorblind_palette: false,
  larger_chart_labels: false,
  clearer_focus_borders: false,
  larger_controls: false,
  simplify_experience: false,
  follow_up_reminders: true,
  app_updates: true,
  quiet_hours_start: null,
  quiet_hours_end: null,
  reminder_frequency: 'daily',
  reminder_channel: 'in_app',
  preferred_symptoms: [],
  preferred_chart_view: 'chart',
  show_comparisons: true,
  adaptive_density: 'more',
  share_notes_in_reports: false,
  default_report_sections: ['summary', 'trends', 'observations', 'medications', 'cycle', 'questions'],
  onboarding_setup_status: 'completed',
  nav_layout: 'horizontal',
  sidebar_mode: 'expanded',
  sidebar_collapsed: false,
  pinned_tabs: [],
  hidden_tabs: [],
  preferred_topics: [],
};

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
  reminder_appointments_enabled: boolean;
  reminder_medication_time: string | null;
  reminder_checkin_enabled: boolean;
  medication_personal_notes: string | null;
  appearance_mode: AppearanceMode;
  accent_palette: AccentPalette;
  text_scale: TextScale;
  display_density: DisplayDensity;
  motion_preference: MotionPreference;
  experience_settings?: ExperienceSettings;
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
  reminder_appointments_enabled?: boolean;
  reminder_medication_time?: string | null;
  reminder_checkin_enabled?: boolean;
  medication_personal_notes?: string | null;
  appearance_mode?: AppearanceMode;
  accent_palette?: AccentPalette;
  text_scale?: TextScale;
  display_density?: DisplayDensity;
  motion_preference?: MotionPreference;
  experience_settings?: ExperienceSettings;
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

// Phase 4 Types
export type QuestionStatus = 'unanswered' | 'discussed' | 'archived';
export type QuestionSourceType = 'manual' | 'observation' | 'insight' | 'journal' | 'trend' | 'goal';

export interface DoctorQuestion {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  status: QuestionStatus;
  source_type: QuestionSourceType;
  source_ref_id: string | null;
  journal_entry_id: string | null;
  appointment_id: string | null;
  discussed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PrepSectionKey =
  | 'patient_context'
  | 'health_concerns'
  | 'symptom_history'
  | 'medications'
  | 'cycle_history'
  | 'saved_observations'
  | 'questions'
  | 'personal_notes';

export interface ConsultationPrep {
  id: string;
  appointment_id: string | null;
  reporting_period_days: number;
  included_sections: PrepSectionKey[];
  selected_question_ids: string[];
  selected_journal_ids: string[];
  report_payload: {
    reporting_period_days: number;
    generated_at: string;
    sections: Record<string, any>;
  };
  shared_with_doctor: boolean;
  shared_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CareCompanionOverview {
  linked_doctor: {
    id: string;
    name: string;
    specialty: string;
    clinic_name: string | null;
  } | null;
  appointments: {
    id: string;
    doctor_id: string;
    doctor_name: string;
    requested_date: string | null;
    reason: string;
    status: string;
    created_at: string;
  }[];
  unanswered_questions_count: number;
  discussed_questions_count: number;
  active_medications: {
    id: string;
    name: string;
    dosage: string;
    frequency: string;
    category: string;
    instructions: string | null;
  }[];
  recent_reports: {
    id: string;
    start_date: string;
    end_date: string;
    created_at: string;
  }[];
}
