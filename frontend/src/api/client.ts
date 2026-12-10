/**
 * Typed API Client for MenoCare platform.
 */
import type { PatientOverviewResponse, ReportingPeriodDays } from '../types/patientOverview';
import type {
  PersonalisationProfile,
  PersonalisationUpdatePayload,
  PersonalGoal,
  PersonalGoalCreatePayload,
  PersonalGoalUpdatePayload,
  JournalEntry,
  Milestone,
  SavedInsight,
  SavedInsightType,
  TimelineResponse,
  WeeklyReflection,
  DoctorQuestion,
  QuestionStatus,
  QuestionSourceType,
  PrepSectionKey,
  ConsultationPrep,
  CareCompanionOverview,
} from '../types/personalisation';

const RAW_BASE = (((import.meta as any).env?.VITE_API_URL as string) || '').replace(/\/$/, '');
const API_BASE = RAW_BASE ? `${RAW_BASE}/api/v1` : '/api/v1';

export function getAuthToken(): string | null {
  return localStorage.getItem('menocare_token');
}

export function setAuthToken(token: string) {
  localStorage.setItem('menocare_token', token);
}

export function clearAuthToken() {
  localStorage.removeItem('menocare_token');
  localStorage.removeItem('menocare_user');
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const detail =
      typeof errorBody.detail === 'string'
        ? errorBody.detail
        : Array.isArray(errorBody.detail)
        ? errorBody.detail.map((e: any) => e?.msg || JSON.stringify(e)).join('; ')
        : null;
    throw new Error(detail || `Request failed with status ${response.status}`);
  }

  return response.json();
}

export const api = {
  // Auth
  register: (data: any) => apiRequest<any>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: (data: any) => apiRequest<any>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  getMe: () => apiRequest<any>('/auth/me'),

  // Patient
  getPatientProfile: () => apiRequest<any>('/patients/profile'),
  linkDoctor: (practice_code: string) =>
    apiRequest<any>('/patients/link-doctor', { method: 'POST', body: JSON.stringify({ practice_code }) }),
  getPersonalisation: () => apiRequest<PersonalisationProfile>('/patients/personalisation'),
  updatePersonalisation: (data: PersonalisationUpdatePayload) =>
    apiRequest<PersonalisationProfile>('/patients/personalisation', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  listPersonalGoals: () => apiRequest<PersonalGoal[]>('/patients/goals'),
  createPersonalGoal: (data: PersonalGoalCreatePayload) =>
    apiRequest<PersonalGoal>('/patients/goals', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updatePersonalGoal: (goalId: string, data: PersonalGoalUpdatePayload) =>
    apiRequest<PersonalGoal>(`/patients/goals/${goalId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deletePersonalGoal: (goalId: string) =>
    apiRequest<{ success: boolean; id: string }>(`/patients/goals/${goalId}`, {
      method: 'DELETE',
    }),

  // Phase 3: Health Journey, Journal, Milestones, Saved Insights & Reflection
  getTimeline: (params?: {
    category?: string;
    priority?: string;
    start_date?: string;
    end_date?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.priority) qs.set('priority', params.priority);
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<TimelineResponse>(`/journey/timeline${suffix}`);
  },
  listJournalEntries: (params?: { q?: string; category?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.category) qs.set('category', params.category);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<JournalEntry[]>(`/journey/journal${suffix}`);
  },
  createJournalEntry: (data: { title: string; body: string; entry_date: string; category?: string | null }) =>
    apiRequest<JournalEntry>('/journey/journal', { method: 'POST', body: JSON.stringify(data) }),
  updateJournalEntry: (
    entryId: string,
    data: { title?: string; body?: string; entry_date?: string; category?: string | null }
  ) =>
    apiRequest<JournalEntry>(`/journey/journal/${entryId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteJournalEntry: (entryId: string) =>
    apiRequest<{ success: boolean; id: string }>(`/journey/journal/${entryId}`, { method: 'DELETE' }),
  listMilestones: () => apiRequest<Milestone[]>('/journey/milestones'),
  listSavedInsights: (itemType?: SavedInsightType) =>
    apiRequest<SavedInsight[]>(`/journey/saved-insights${itemType ? `?item_type=${itemType}` : ''}`),
  saveInsightBookmark: (data: {
    item_type: SavedInsightType;
    ref_id: string;
    title: string;
    category?: string | null;
    personal_note?: string | null;
  }) => apiRequest<SavedInsight>('/journey/saved-insights', { method: 'POST', body: JSON.stringify(data) }),
  updateSavedInsightNote: (bookmarkId: string, personal_note: string | null) =>
    apiRequest<SavedInsight>(`/journey/saved-insights/${bookmarkId}`, {
      method: 'PATCH',
      body: JSON.stringify({ personal_note }),
    }),
  deleteSavedInsight: (bookmarkId: string) =>
    apiRequest<{ success: boolean; id: string }>(`/journey/saved-insights/${bookmarkId}`, {
      method: 'DELETE',
    }),
  getWeeklyReflection: (days: number = 7) =>
    apiRequest<WeeklyReflection>(`/journey/reflection?days=${days}`),

  // Phase 4: Care Companion, Questions for Doctor & Consultation Prep
  getCareCompanionOverview: () =>
    apiRequest<CareCompanionOverview>('/care-companion/overview'),
  listDoctorQuestions: (params?: { status?: QuestionStatus; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.category) qs.set('category', params.category);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<DoctorQuestion[]>(`/care-companion/questions${suffix}`);
  },
  createDoctorQuestion: (data: {
    title: string;
    description?: string | null;
    category?: string | null;
    source_type?: QuestionSourceType;
    source_ref_id?: string | null;
    journal_entry_id?: string | null;
    appointment_id?: string | null;
  }) =>
    apiRequest<DoctorQuestion>('/care-companion/questions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateDoctorQuestion: (
    questionId: string,
    data: {
      title?: string;
      description?: string | null;
      category?: string | null;
      status?: QuestionStatus;
      appointment_id?: string | null;
    }
  ) =>
    apiRequest<DoctorQuestion>(`/care-companion/questions/${questionId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteDoctorQuestion: (questionId: string) =>
    apiRequest<{ success: boolean; id: string }>(`/care-companion/questions/${questionId}`, {
      method: 'DELETE',
    }),
  previewConsultationPrep: (data: {
    appointment_id?: string | null;
    reporting_period_days: 7 | 30 | 60 | 90;
    included_sections: PrepSectionKey[];
    selected_question_ids: string[];
    selected_journal_ids: string[];
  }) =>
    apiRequest<ConsultationPrep['report_payload']>('/care-companion/prep/preview', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listConsultationPreps: () =>
    apiRequest<ConsultationPrep[]>('/care-companion/prep'),
  saveConsultationPrep: (data: {
    appointment_id?: string | null;
    reporting_period_days: 7 | 30 | 60 | 90;
    included_sections: PrepSectionKey[];
    selected_question_ids: string[];
    selected_journal_ids: string[];
  }) =>
    apiRequest<ConsultationPrep>('/care-companion/prep', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  shareConsultationPrep: (prepId: string, confirm_share: boolean) =>
    apiRequest<ConsultationPrep>(`/care-companion/prep/${prepId}/share`, {
      method: 'POST',
      body: JSON.stringify({ confirm_share }),
    }),

  // Phase 7: Modular Dashboard Layout Persistence
  getDashboardLayout: () => apiRequest<any>('/patients/dashboard-layout'),
  saveDashboardLayout: (layout: any) =>
    apiRequest<any>('/patients/dashboard-layout', {
      method: 'PUT',
      body: JSON.stringify(layout),
    }),
  resetDashboardLayout: () =>
    apiRequest<any>('/patients/dashboard-layout/reset', {
      method: 'POST',
    }),

  // Doctor
  getDoctorProfile: () => apiRequest<any>('/doctors/profile'),
  updateDoctorProfile: (data: {
    full_name: string;
    specialty?: string | null;
    license_number?: string | null;
    clinic_name?: string | null;
    clinic_phone?: string | null;
    clinic_address?: string | null;
  }) => apiRequest<any>('/doctors/profile', { method: 'PUT', body: JSON.stringify(data) }),
  getPracticeCode: () => apiRequest<any>('/doctors/practice-code'),
  listAuthorizedPatients: () => apiRequest<any[]>('/doctors/patients'),
  getDoctorOverview: () => apiRequest<any>('/doctors/overview'),
  getDoctorAnalytics: (days: number = 30) => apiRequest<any>(`/doctors/analytics?days=${days}`),
  getDoctorWidgetsData: (days: number = 30) => apiRequest<any>(`/doctors/widgets-data?days=${days}`),
  getPageLayout: (pageId: string) => apiRequest<any>(`/page-layouts/${pageId}`),
  savePageLayout: (pageId: string, payload: any) =>
    apiRequest<any>(`/page-layouts/${pageId}`, { method: 'PUT', body: JSON.stringify(payload) }),
  resetPageLayout: (pageId: string) =>
    apiRequest<any>(`/page-layouts/${pageId}/reset`, { method: 'POST' }),
  doctorCreateAppointment: (data: any) =>
    apiRequest<any>('/doctors/appointments', { method: 'POST', body: JSON.stringify(data) }),
  updateAppointmentStatus: (id: string, data: any) =>
    apiRequest<any>(`/doctors/appointments/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  listPatientNotes: (patientId: string) =>
    apiRequest<any[]>(`/doctors/patients/${patientId}/notes`),
  createPatientNote: (patientId: string, data: any) =>
    apiRequest<any>(`/doctors/patients/${patientId}/notes`, { method: 'POST', body: JSON.stringify(data) }),
  getPatientTimeline: (patientId: string) =>
    apiRequest<any[]>(`/doctors/patients/${patientId}/timeline`),
  getClinicFeed: () =>
    apiRequest<any[]>('/doctors/feed'),

  // Assessments
  getSentinelQuestions: () => apiRequest<any[]>('/assessments/questions/sentinel'),
  getMRSQuestions: () => apiRequest<any[]>('/assessments/questions/mrs'),
  submitDailyCheckIn: (data: any) =>
    apiRequest<any>('/assessments/daily', { method: 'POST', body: JSON.stringify(data) }),
  submitBaselineMRS: (data: any) =>
    apiRequest<any>('/assessments/baseline-mrs', { method: 'POST', body: JSON.stringify(data) }),
  getCheckInHistory: () => apiRequest<any[]>('/assessments/history'),

  // Local Labs
  uploadLabReport: (formData: FormData) =>
    apiRequest<any>('/labs/upload', { method: 'POST', body: formData }),
  listLabReports: (patientId?: string) =>
    apiRequest<any[]>(`/labs/reports${patientId ? `?patient_id=${patientId}` : ''}`),
  verifyLabReport: (reportId: string, analytes: any[]) =>
    apiRequest<any>(`/labs/reports/${reportId}/verify`, { method: 'PUT', body: JSON.stringify({ analytes }) }),

  // Alerts & Appointments
  listAlerts: () => apiRequest<any[]>('/alerts/'),
  acknowledgeAlert: (alertId: string) =>
    apiRequest<any>(`/alerts/${alertId}/acknowledge`, { method: 'POST' }),
  requestAppointment: (data: { alert_id?: string; requested_date?: string; reason: string }) =>
    apiRequest<any>('/alerts/appointments', { method: 'POST', body: JSON.stringify(data) }),
  listAppointments: () => apiRequest<any[]>('/alerts/appointments'),

  // Analytics
  getPatientOverview: (
    days: ReportingPeriodDays = 30,
    options?: { signal?: AbortSignal; tz?: string; clientDate?: string; patientId?: string }
  ): Promise<PatientOverviewResponse> => {
    const params = new URLSearchParams({ days: String(days) });
    const tz = options?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) params.set('tz', tz);
    if (options?.clientDate) params.set('client_date', options.clientDate);
    if (options?.patientId) params.set('patient_id', options.patientId);
    return apiRequest<PatientOverviewResponse>(`/analytics/patient-overview?${params.toString()}`, {
      signal: options?.signal,
    });
  },
  getCharts: (
    days: number = 30,
    patientId?: string,
    options?: { tz?: string; clientDate?: string }
  ) => {
    const params = new URLSearchParams({ days: String(days) });
    if (patientId) params.set('patient_id', patientId);
    const tz = options?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) params.set('tz', tz);
    if (options?.clientDate) params.set('client_date', options.clientDate);
    return apiRequest<any>(`/analytics/charts?${params.toString()}`);
  },
  getDifferential: (patientId?: string) =>
    apiRequest<any>(`/analytics/differential${patientId ? `?patient_id=${patientId}` : ''}`),

  // Reports & PDF
  generateSummary: (days: number = 30, patientId?: string) =>
    apiRequest<any>(`/reports/generate?days=${days}${patientId ? `&patient_id=${patientId}` : ''}`, { method: 'POST' }),
  downloadPdfUrl: (days: number = 30, patientId?: string) => {
    const token = getAuthToken();
    return `${API_BASE}/reports/download-pdf?days=${days}${patientId ? `&patient_id=${patientId}` : ''}&token=${token}`;
  },

  // Medications & Adherence
  listMedications: (patientId?: string) =>
    apiRequest<any[]>(`/medications/${patientId ? `?patient_id=${patientId}` : ''}`),
  createMedication: (data: any) =>
    apiRequest<any>('/medications/', { method: 'POST', body: JSON.stringify(data) }),
  toggleMedication: (medicationId: string) =>
    apiRequest<any>(`/medications/${medicationId}/toggle`, { method: 'POST' }),
  getAdherenceStats: (patientId?: string) =>
    apiRequest<any>(`/medications/adherence${patientId ? `?patient_id=${patientId}` : ''}`),

  // Clinical Messaging
  getMessages: (patientId?: string) =>
    apiRequest<any[]>(`/messages/${patientId ? `?patient_id=${patientId}` : ''}`),
  sendMessage: (data: { message_text: string; patient_id?: string }) =>
    apiRequest<any>('/messages/', { method: 'POST', body: JSON.stringify(data) }),
  getMessageThreads: () =>
    apiRequest<any[]>('/messages/threads'),
  markMessagesRead: (patientId: string) =>
    apiRequest<{ status: string; patient_id: string }>('/messages/read', {
      method: 'POST',
      body: JSON.stringify({ patient_id: patientId }),
    }),
  updateMessageThread: (
    patientId: string,
    payload: { is_pinned?: boolean; is_archived?: boolean; is_muted?: boolean; marked_unread?: boolean }
  ) =>
    apiRequest<any>(`/messages/threads/${patientId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  sendMessageWithAttachment: (patientId: string, messageText: string, file: File) => {
    const form = new FormData();
    form.append('patient_id', patientId);
    form.append('message_text', messageText);
    form.append('file', file);
    return apiRequest<any>('/messages/upload', {
      method: 'POST',
      body: form,
    });
  },
  fetchMessageAttachmentBlob: async (attachmentId: string): Promise<string> => {
    const token = getAuthToken();
    const res = await fetch(`${API_BASE}/messages/attachments/${attachmentId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to load attachment');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  // Clinical Decision Support & HRT Advisor
  evaluateHrtAdvisor: (data: any) =>
    apiRequest<any>('/doctors/hrt-advisor', { method: 'POST', body: JSON.stringify(data) }),

  // Adaptive Assessments Engine
  getAdaptiveQuestionBank: () =>
    apiRequest<any>('/adaptive/questions/bank'),
  getDailyAdaptiveSession: (targetDate?: string) =>
    apiRequest<any>(`/adaptive/session/daily${targetDate ? `?target_date=${targetDate}` : ''}`),
  saveSessionDraft: (sessionId: string, answers: any) =>
    apiRequest<any>(`/adaptive/session/${sessionId}/draft`, { method: 'POST', body: JSON.stringify({ answers }) }),
  completeAdaptiveSession: (sessionId: string, finalAnswers: any, timeToCompleteSeconds: number = 60) =>
    apiRequest<any>(`/adaptive/session/${sessionId}/complete`, {
      method: 'POST',
      body: JSON.stringify({ final_answers: finalAnswers, time_to_complete_seconds: timeToCompleteSeconds }),
    }),
  getRotationStatus: () =>
    apiRequest<any>('/adaptive/rotation/status'),

  // Intelligent Symptom Intake
  getSymptomTaxonomy: () =>
    apiRequest<any>('/symptoms/taxonomy'),
  classifySymptoms: (data: { text: string; input_method?: string; reviewed_transcript?: string; assessment_id?: string }) =>
    apiRequest<any>('/symptoms/classify', { method: 'POST', body: JSON.stringify(data) }),
  confirmSymptoms: (extractionId: string, data: { confirmed_codes: string[]; rejected_codes: string[]; added_codes: string[] }) =>
    apiRequest<any>(`/symptoms/${extractionId}/confirm`, { method: 'POST', body: JSON.stringify(data) }),
  getSymptomHistory: () =>
    apiRequest<any[]>('/symptoms/history'),

  // Clinical Trend Anomalies
  listPatientAnomalies: (patientId: string, statusFilter?: string) =>
    apiRequest<any[]>(`/anomalies/patient/${patientId}${statusFilter ? `?status_filter=${statusFilter}` : ''}`),
  triggerAnomalyScan: (patientId: string) =>
    apiRequest<any>(`/anomalies/scan/${patientId}`, { method: 'POST' }),
  acknowledgeAnomaly: (anomalyId: string, feedback?: string) =>
    apiRequest<any>(`/anomalies/${anomalyId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ clinician_feedback: feedback }),
    }),
  dismissAnomaly: (anomalyId: string, feedback?: string) =>
    apiRequest<any>(`/anomalies/${anomalyId}/dismiss`, {
      method: 'POST',
      body: JSON.stringify({ clinician_feedback: feedback }),
    }),

  // Doctor Triage & Prioritisation
  getTriageQueue: (tierFilter?: string) =>
    apiRequest<any[]>(`/triage/queue${tierFilter ? `?tier_filter=${tierFilter}` : ''}`),
  overrideTaskPriority: (taskId: string, overrideTier: string, overrideNotes: string) =>
    apiRequest<any>(`/triage/task/${taskId}/override`, {
      method: 'POST',
      body: JSON.stringify({ override_tier: overrideTier, override_notes: overrideNotes }),
    }),
  updateTaskStatus: (taskId: string, newStatus: string) =>
    apiRequest<any>(`/triage/task/${taskId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: newStatus }),
    }),
};
