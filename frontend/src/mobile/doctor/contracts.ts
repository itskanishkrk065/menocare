/** The four places along the bottom of the doctor portal. The queue is only on the phone. */
export type DoctorMobileTab = 'overview' | 'queue' | 'patients' | 'consultations' | 'messages';

/**
 * What each phone screen of the doctor portal receives. The portal already loads the data and
 * owns every action; a screen only lays it out for a phone.
 */

export interface DoctorHomeScreenProps {
  doctorName: string | null;
  clinicName: string | null;
  overviewData: any | null;
  alerts: any[];
  patients: any[];
  appointments: any[];
  isLoading: boolean;
  onSelectPatient: (patientId: string) => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onNavigate: (tab: 'overview' | 'patients' | 'consultations' | 'messages' | 'diagnostics' | 'settings') => void;
  /** Opens the queue, the raised middle button of the tab bar. */
  onOpenQueue: () => void;
  onOpenScheduleModal: (patientId: string) => void;
  onRefresh: () => Promise<unknown> | unknown;
}

export interface DoctorQueueScreenProps {
  /** Changes whenever the portal refreshes its data; the queue reloads with it. */
  refreshKey: unknown;
  /** The portal's patient list, for names when the queue is loading. */
  patients: any[];
  onSelectPatient: (patientId: string) => void;
  /**
   * Optional. Shows the Patients panel, which a patient's record opens over (see DoctorMobileShell).
   * Without it the record only opens when the Patients tab is already the one underneath.
   */
  onNavigate?: (tab: 'patients') => void;
}

export interface DoctorPatientsScreenProps {
  patients: any[];
  alerts: any[];
  appointments: any[];
  isLoading: boolean;
  onSelectPatient: (patientId: string) => void;
  onOpenScheduleModal: (patientId: string) => void;
  onRefresh: () => Promise<unknown> | unknown;
}
