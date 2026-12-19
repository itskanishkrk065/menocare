import type { CyclePrediction, PatientOverviewResponse, ReportingPeriodDays } from '../types/patientOverview';

/**
 * What each phone screen of the patient portal receives.
 *
 * The portal already loads the data and owns every action; a screen only lays it out for a
 * phone. Nothing here fetches on its own except where noted, so the phone and the desktop can
 * never disagree about the patient's state.
 */

export interface CycleScreenProps {
  /** Which half of the tab is showing; the portal remembers it as the `calendar` or `medications` tab. */
  segment: 'calendar' | 'medications';
  onSegmentChange: (next: 'calendar' | 'medications') => void;
  cyclePrediction: CyclePrediction | null | undefined;
  /** The last recorded bleeding day and how many days ago it was. */
  cycleSnapshot: { lastDate: string; daysSince: number } | null;
  /** Check-in history; each entry has a `date` and a `bleeding` status. */
  history: any[];
  stageLabel: string | null;
  medications: any[];
  /** Reloads medications after a change made on this screen. */
  onMedicationsChanged: () => void;
  onRefresh: () => Promise<unknown> | unknown;
  /** True while the overview (which carries the cycle prediction) is loading. */
  isLoading?: boolean;
  /** Opens today's check-in from a calendar day that has nothing logged. */
  onOpenCheckIn?: () => void;
}

export interface CareScreenProps {
  appointments: any[];
  nextAppointment: any | null;
  doctorName: string | null;
  messages: any[];
  unansweredQuestionsCount: number;
  onOpenChat: () => void;
  onOpenTelehealth: () => void;
  onOpenLabUpload: () => void;
  onOpenMrs: () => void;
  onOpenBreathing: () => void;
  /** Opens a section that is shown as a page: lab results, or the Care Companion. */
  onOpenSection: (tab: 'labs' | 'care_companion') => void;
  onRefresh: () => Promise<unknown> | unknown;
  /** Opens Settings, where a patient links their clinician (used by the empty states). */
  onOpenSettings?: () => void;
  /** The medication list, when the portal hands it over. Without it the screen asks for the same list itself. */
  medications?: any[];
  /** The lab reports, when the portal hands them over. Without them the screen asks for the same reports itself. */
  labReports?: any[];
  /** Opens the medications list (the medications segment). Without it the list opens in a sheet on a phone. */
  onOpenMedications?: () => void;
}

export interface InsightsScreenProps {
  overview: PatientOverviewResponse | null;
  isLoading: boolean;
  error: string | null;
  /** The screening payload: patterns, eligibility and next steps. */
  differential: any | null;
  selectedDays: ReportingPeriodDays;
  /** Locally remembered decisions on insights (done, dismissed, discussed), keyed by insight id. */
  insightStates: Record<string, any>;
  /** A dismissed alert is not shown again while its signature is unchanged. */
  dismissedAlertSig: string | null;
  onDrillDownTrend: (code: string) => void;
  onUpdateInsightStatus: (id: string, status: any, signature: string) => void;
  onDiscuss: () => void;
  onOpenJourney: () => void;
  onOpenReports: () => void;
  onRefresh: () => Promise<unknown> | unknown;
  /** The open clinical alerts, shown as the patterns to review. */
  alerts?: any[];
  /** Used, as on desktop, to word the "prepare your visit" next step. */
  appointments?: any[];
  /** Opens what a next step points at (medications, labs, the Care Companion, a visit, the check-in). */
  onTriggerAction?: (target: string) => void;
  /** Opens today's check-in from the eligibility line. */
  onStartCheckIn?: () => void;
  /** Remembers a dismissed pattern notice until the alerts behind it change. */
  onDismissAlertSig?: (signature: string) => void;
  /** Changes the period the trends are read over (30, 60 or 90 days). Without it the period is shown but cannot be changed here. */
  onSelectDays?: (days: ReportingPeriodDays) => void;
}
