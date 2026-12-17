import type { DashboardComponentSize } from '../dashboard/types';

export type DoctorWidgetGroup =
  | 'Practice Overview'
  | 'Patient Population'
  | 'Clinical Attention'
  | 'Patient Progress'
  | 'Menopause Clinical Insights'
  | 'Practice Operations';

export interface DoctorWidgetMeta {
  id: string;
  title: string;
  group: DoctorWidgetGroup;
  defaultSize: DashboardComponentSize;
  supportedSizes: DashboardComponentSize[];
  dataSource: string;
  denominator: string;
}

export interface DoctorLayoutItem {
  instance_id: string;
  component_id: string;
  size_preset: DashboardComponentSize;
  width_units: number;
  order: number;
  visible: boolean;
}

export const SIZE_TO_UNITS: Record<DashboardComponentSize, number> = {
  S: 4,
  M: 6,
  L: 12,
};

export const DOCTOR_WIDGET_GROUPS: DoctorWidgetGroup[] = [
  'Practice Overview',
  'Patient Population',
  'Clinical Attention',
  'Patient Progress',
  'Menopause Clinical Insights',
  'Practice Operations',
];

export const DOCTOR_WIDGET_REGISTRY: Record<string, DoctorWidgetMeta> = {
  doc_kpi_total_patients: {
    id: 'doc_kpi_total_patients',
    title: 'Total Patients',
    group: 'Practice Overview',
    defaultSize: 'S',
    supportedSizes: ['S', 'M', 'L'],
    dataSource: 'Linked active patient cohort',
    denominator: 'Active linked patients',
  },
  doc_kpi_attention: {
    id: 'doc_kpi_attention',
    title: 'Patients Needing Attention',
    group: 'Practice Overview',
    defaultSize: 'S',
    supportedSizes: ['S', 'M', 'L'],
    dataSource: 'Unreviewed clinical observations',
    denominator: 'Unique patients with active observations',
  },
  doc_kpi_upcoming_visits: {
    id: 'doc_kpi_upcoming_visits',
    title: 'Upcoming Appointments',
    group: 'Practice Overview',
    defaultSize: 'S',
    supportedSizes: ['S', 'M', 'L'],
    dataSource: 'Consultation schedule',
    denominator: 'Scheduled visits today or later',
  },
  doc_kpi_followups: {
    id: 'doc_kpi_followups',
    title: 'Pending Follow-ups',
    group: 'Practice Overview',
    defaultSize: 'S',
    supportedSizes: ['S', 'M', 'L'],
    dataSource: 'Follow-up tasks',
    denominator: 'Scheduled follow-up items',
  },
  doc_quick_metrics: {
    id: 'doc_quick_metrics',
    title: 'Practice Snapshot',
    group: 'Practice Overview',
    defaultSize: 'L',
    supportedSizes: ['M', 'L'],
    dataSource: 'GET /doctors/widgets-data',
    denominator: 'Active linked patients & clinic records',
  },
  doc_clinical_status: {
    id: 'doc_clinical_status',
    title: 'Clinical Status Distribution',
    group: 'Patient Population',
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    dataSource: 'anomaly_alerts + assessments',
    denominator: 'Unique linked patients (highest active priority)',
  },
  doc_stage_distribution: {
    id: 'doc_stage_distribution',
    title: 'Menopausal Stage Distribution',
    group: 'Patient Population',
    defaultSize: 'M',
    supportedSizes: ['S', 'M'],
    dataSource: 'patient_profiles.straw_stage',
    denominator: 'Unique linked patients',
  },
  doc_age_distribution: {
    id: 'doc_age_distribution',
    title: 'Patient Age Distribution',
    group: 'Patient Population',
    defaultSize: 'M',
    supportedSizes: ['S', 'M'],
    dataSource: 'patient_profiles.birth_year',
    denominator: 'Unique linked patients',
  },
  doc_patient_growth: {
    id: 'doc_patient_growth',
    title: 'Patient Growth',
    group: 'Patient Population',
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    dataSource: 'patient_doctor_access.linked_at',
    denominator: 'Monthly linked patients',
  },
  doc_clinical_queue: {
    id: 'doc_clinical_queue',
    title: 'Clinical Review Queue',
    group: 'Clinical Attention',
    defaultSize: 'L',
    supportedSizes: ['M', 'L'],
    dataSource: 'anomaly_alerts',
    denominator: 'Screening observations',
  },
  doc_review_status: {
    id: 'doc_review_status',
    title: 'Clinical Review Status',
    group: 'Clinical Attention',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'anomaly_alerts',
    denominator: 'Total clinical observations',
  },
  doc_patients_attention: {
    id: 'doc_patients_attention',
    title: 'Patients Requiring Attention',
    group: 'Clinical Attention',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'anomaly_alerts (deduplicated by patient)',
    denominator: 'Unique patients with active observations',
  },
  doc_followup_status: {
    id: 'doc_followup_status',
    title: 'Follow-up Status',
    group: 'Clinical Attention',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'Backend follow-up schema check',
    denominator: 'Recorded follow-up tasks',
  },
  doc_lab_review_status: {
    id: 'doc_lab_review_status',
    title: 'Laboratory Review Status',
    group: 'Clinical Attention',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'lab_reports.status',
    denominator: 'Uploaded lab reports',
  },
  doc_checkin_participation: {
    id: 'doc_checkin_participation',
    title: 'Check-in Participation',
    group: 'Patient Progress',
    defaultSize: 'M',
    supportedSizes: ['S', 'M'],
    dataSource: 'assessments',
    denominator: 'Unique linked patients in window',
  },
  doc_engagement_trend: {
    id: 'doc_engagement_trend',
    title: 'Patient Engagement Over Time',
    group: 'Patient Progress',
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    dataSource: 'assessments',
    denominator: 'Unique patients logging per day',
  },
  doc_medication_adherence: {
    id: 'doc_medication_adherence',
    title: 'Medication Adherence',
    group: 'Patient Progress',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'medication_logs (≥3 logs required)',
    denominator: 'Unique linked patients',
  },
  doc_symptom_progress: {
    id: 'doc_symptom_progress',
    title: 'Patient-Reported Symptom Progress',
    group: 'Patient Progress',
    defaultSize: 'M',
    supportedSizes: ['S', 'M'],
    dataSource: 'responses (first half vs second half of window)',
    denominator: 'Unique linked patients',
  },
  doc_biomarker_monitoring: {
    id: 'doc_biomarker_monitoring',
    title: 'Biomarker Monitoring',
    group: 'Menopause Clinical Insights',
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    dataSource: 'lab_analytes (FSH, Estradiol, Hemoglobin, Ferritin)',
    denominator: 'Recorded lab measurements',
  },
  doc_bleeding_patterns: {
    id: 'doc_bleeding_patterns',
    title: 'Menstrual & Bleeding Patterns',
    group: 'Menopause Clinical Insights',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'bleeding_records',
    denominator: 'Reported bleeding events',
  },
  doc_symptom_severity_profile: {
    id: 'doc_symptom_severity_profile',
    title: 'Symptom Severity Profile',
    group: 'Menopause Clinical Insights',
    defaultSize: 'M',
    supportedSizes: ['M', 'L'],
    dataSource: 'responses.intensity (0–4)',
    denominator: 'Recorded responses in window',
  },
  doc_symptom_heatmap: {
    id: 'doc_symptom_heatmap',
    title: 'Symptom Pattern Heatmap',
    group: 'Menopause Clinical Insights',
    defaultSize: 'L',
    supportedSizes: ['M', 'L'],
    dataSource: 'responses (last 14 active days)',
    denominator: 'Daily mean intensity per symptom',
  },
  doc_upcoming_appointments: {
    id: 'doc_upcoming_appointments',
    title: 'Upcoming Appointments',
    group: 'Practice Operations',
    defaultSize: 'M',
    supportedSizes: ['S', 'M', 'L'],
    dataSource: 'appointment_requests',
    denominator: 'Appointments ≥ local today',
  },
  doc_appointment_distribution: {
    id: 'doc_appointment_distribution',
    title: 'Appointment Distribution',
    group: 'Practice Operations',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'appointment_requests',
    denominator: 'All practice appointments',
  },
  doc_consultation_activity: {
    id: 'doc_consultation_activity',
    title: 'Consultation Activity',
    group: 'Practice Operations',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'appointment_requests (completed)',
    denominator: 'Completed visits (7d / 30d / 90d)',
  },
  doc_outstanding_workload: {
    id: 'doc_outstanding_workload',
    title: 'Outstanding Clinical Workload',
    group: 'Practice Operations',
    defaultSize: 'S',
    supportedSizes: ['S', 'M'],
    dataSource: 'alerts + labs + unread messages',
    denominator: 'Pending action items',
  },
  doc_recent_activity: {
    id: 'doc_recent_activity',
    title: 'Recent Patient Activity',
    group: 'Practice Operations',
    defaultSize: 'L',
    supportedSizes: ['M', 'L'],
    dataSource: 'GET /doctors/feed (non-alert events)',
    denominator: 'Chronological patient events',
  },
};

export const DEFAULT_DOCTOR_LAYOUT: DoctorLayoutItem[] = [
  { instance_id: 'w-quick-metrics', component_id: 'doc_quick_metrics', size_preset: 'L', width_units: 12, order: 0, visible: true },
  { instance_id: 'w-clinical-status', component_id: 'doc_clinical_status', size_preset: 'M', width_units: 6, order: 1, visible: true },
  { instance_id: 'w-stage-dist', component_id: 'doc_stage_distribution', size_preset: 'M', width_units: 6, order: 2, visible: true },
  { instance_id: 'w-clinical-queue', component_id: 'doc_clinical_queue', size_preset: 'M', width_units: 6, order: 3, visible: true },
  { instance_id: 'w-upcoming-appts', component_id: 'doc_upcoming_appointments', size_preset: 'M', width_units: 6, order: 4, visible: true },
  { instance_id: 'w-checkin-part', component_id: 'doc_checkin_participation', size_preset: 'M', width_units: 6, order: 5, visible: true },
  { instance_id: 'w-recent-activity', component_id: 'doc_recent_activity', size_preset: 'M', width_units: 6, order: 6, visible: true },
];
