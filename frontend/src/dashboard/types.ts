import type React from 'react';
import type { PatientOverviewResponse, ReportingPeriodDays } from '../types/patientOverview';
import type { PersonalGoal, PersonalisationProfile } from '../types/personalisation';
import type { ComponentAppearanceConfig } from './componentAppearance';

export type DashboardComponentSize = 'S' | 'M' | 'L';
export type DashboardComponentOrientation = 'horizontal' | 'vertical';
export type DashboardComponentView = 'chart' | 'summary';
export type DashboardComponentCategory =
  | 'overview'
  | 'analytics'
  | 'care'
  | 'practice_overview'
  | 'patient_population'
  | 'clinical_intelligence'
  | 'patient_engagement'
  | 'practice_operations';

export interface DashboardComponentConfig {
  period?: ReportingPeriodDays;
  symptom_code?: string | null;
  show_comparison?: boolean;
  detail_level?: 'concise' | 'detailed';
  show_appointments?: boolean;
  show_insights?: boolean;
  show_questions?: boolean;
  appearance?: Partial<ComponentAppearanceConfig>;
}

export interface DashboardLayoutItem {
  instance_id: string;
  component_id: string;
  orientation?: DashboardComponentOrientation;
  size: DashboardComponentSize;
  width_units?: number;
  height_units?: number;
  size_preset?: DashboardComponentSize | 'custom';
  view: DashboardComponentView;
  config: DashboardComponentConfig;
  x?: number;
  y?: number;
}

export interface DashboardLayout {
  version: number;
  layout_mode?: 'grid' | 'free';
  items: DashboardLayoutItem[];
}

export interface DashboardRuntimeContext {
  overview: PatientOverviewResponse;
  history: any[];
  alerts: any[];
  appointments: any[];
  goals: PersonalGoal[];
  medications: any[];
  careCompanion: {
    unanswered_questions_count: number;
    discussed_questions_count: number;
  } | null;
  savedInsightsCount: number;
  personalisation: PersonalisationProfile | null;
  selectedDays: ReportingPeriodDays;
  isOverviewLoading: boolean;
  displayName: string;
  greetingHeadline: string;
  returnContextLine: string;
  todayStatus: 'completed' | 'incomplete' | 'not_started';
  hasCompletedCheckInToday: boolean;
  cycleSnapshot: { lastDate: string; daysSince: number } | null;
  hotFlashesToday: number;
  profile: any;
  patternCollapsed: boolean;
  nextStepsCollapsed: boolean;
  isNewPattern: boolean;
  onTogglePatternCollapse: () => void;
  onToggleNextStepsCollapse: () => void;
  onSelectDays: (days: ReportingPeriodDays) => void;
  onOpenCheckIn: () => void;
  onQuickHotFlash: () => void;
  onOpenTab: (tab: string) => void;
  onDrillDownTrend: (code?: string) => void;
  onAppointmentBooked: () => void;
  onNextActionTrigger: (target: string) => void;
  onRefreshMedications: () => void;
}

export interface DashboardRegistryEntry {
  id: string;
  name: string;
  description: string;
  category: DashboardComponentCategory;
  supportedSizes: DashboardComponentSize[];
  defaultSize: DashboardComponentSize;
  supportedOrientations?: DashboardComponentOrientation[];
  defaultOrientation?: DashboardComponentOrientation;
  required: boolean;
  multiInstance: boolean;
  hideFromLibrary?: boolean;
  defaultConfig: DashboardComponentConfig;
  supportedViews: DashboardComponentView[];
  defaultView: DashboardComponentView;
  wordBudget: { S: number; M: number; L: number };
  dataDependencies: string[];
  emptyState: string;
  isAvailable: (ctx: DashboardRuntimeContext) => { available: boolean; reason?: string };
  getAccessibleSummary: (ctx: DashboardRuntimeContext, config: DashboardComponentConfig) => string;
  render: (
    ctx: DashboardRuntimeContext,
    item: DashboardLayoutItem,
    view: DashboardComponentView
  ) => React.ReactNode;
}
