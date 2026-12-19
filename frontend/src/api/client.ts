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

import { API_BASE } from './config';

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

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

/**
 * Central 401 handling for authenticated endpoints.
 *
 * - `/auth/login` and `/auth/register` are public: a 401 there is simply bad credentials.
 * - Otherwise the stored session is cleared and `menocare:session-expired` is dispatched so the
 *   shell can return to LoginPage.
 * - A response made with an older token never signs out a session that has since been replaced.
 *
 * Returns `true` when the session this request relied on is no longer valid.
 */
function handleUnauthorizedResponse(endpoint: string, requestToken: string | null): boolean {
  const isPublicAuthEndpoint =
    endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register');
  if (isPublicAuthEndpoint || !requestToken) return false;

  const currentToken = getAuthToken();
  if (currentToken && currentToken !== requestToken) return false;

  if (currentToken === requestToken) {
    clearAuthToken();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('menocare:session-expired'));
    }
  }
  return true;
}

async function parseErrorDetail(response: Response): Promise<{ detail: string | null; body: any }> {
  const rawText = await response.text().catch(() => '');
  if (!rawText.trim()) {
    return { detail: null, body: {} };
  }
  try {
    const errorBody = JSON.parse(rawText);
    const detail =
      typeof errorBody?.detail === 'string'
        ? errorBody.detail
        : typeof errorBody?.error?.message === 'string'
        ? errorBody.error.message
        : Array.isArray(errorBody?.detail)
        ? errorBody.detail.map((e: any) => e?.msg || JSON.stringify(e)).join('; ')
        : null;
    return { detail, body: errorBody };
  } catch {
    return { detail: null, body: {} };
  }
}

export class ApiError extends Error {
  status: number;
  response: { data: any };

  constructor(message: string, status: number, data: any = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.response = { data };
  }
}

// Requests already on their way, by endpoint. Several parts of a page often ask for the same
// thing at the same moment (two panels that both need the clinical state, a card and its chart);
// one trip serves all of them instead of the server doing the same work twice.
const inFlightGets = new Map<string, Promise<unknown>>();

export function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const isGet = (options.method || 'GET').toUpperCase() === 'GET';
  if (!isGet || options.signal) return performRequest<T>(endpoint, options);
  const pending = inFlightGets.get(endpoint) as Promise<T> | undefined;
  if (pending) return pending;
  const request = performRequest<T>(endpoint, options).finally(() => inFlightGets.delete(endpoint));
  inFlightGets.set(endpoint, request);
  return request;
}

async function performRequest<T>(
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

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new Error('Network error: unable to reach the MenoCare server. Please try again.');
  }

  if (!response.ok) {
    const sessionExpired =
      response.status === 401 && handleUnauthorizedResponse(endpoint, token);
    const { detail, body } = await parseErrorDetail(response);
    throw new ApiError(
      sessionExpired
        ? SESSION_EXPIRED_MESSAGE
        : detail || `Request failed with status ${response.status}`,
      response.status,
      body
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const rawText = await response.text();
  if (!rawText.trim()) {
    return undefined as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('Server returned an unexpected non-JSON response.');
  }
}

/**
 * Saves partial adaptive-session answers plus the optional free-text note, letting the backend
 * recalculate adaptive follow-ups. Omitting `additionalNotes` preserves any note already stored.
 */
function saveAdaptiveSessionDraft(sessionId: string, answers: any, additionalNotes?: string) {
  return apiRequest<any>(`/adaptive/session/${sessionId}/draft`, {
    method: 'POST',
    body: JSON.stringify({
      answers,
      ...(additionalNotes !== undefined ? { additional_notes: additionalNotes } : {}),
    }),
  });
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
  unlinkDoctor: () => apiRequest<any>('/patients/unlink-doctor', { method: 'DELETE' }),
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
  downloadClinicalPdfBlob: async (days: number = 30, patientId?: string): Promise<void> => {
    const token = getAuthToken();
    const qs = new URLSearchParams({ days: String(days) });
    if (patientId) qs.set('patient_id', patientId);
    const endpoint = `/reports/download-pdf?${qs.toString()}`;
    const response = await fetch(`${API_BASE}${endpoint}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      const sessionExpired =
        response.status === 401 && handleUnauthorizedResponse(endpoint, token);
      const errorBody = await response.json().catch(() => ({}));
      const detail = typeof errorBody.detail === 'string' ? errorBody.detail : null;
      throw new Error(
        sessionExpired
          ? SESSION_EXPIRED_MESSAGE
          : detail || `Failed to download clinical report (${response.status})`
      );
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `MenoCare_Clinical_Report_${days}d.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  },
  /** @deprecated Disabled insecure query-string ?token= helper. Use api.downloadClinicalPdfBlob instead. */
  downloadPdfUrl: (_days: number = 30, _patientId?: string): string => {
    console.warn(
      '[MenoCare] api.downloadPdfUrl is deprecated and disabled. Use api.downloadClinicalPdfBlob instead.'
    );
    throw new Error(
      'downloadPdfUrl is disabled because query-string auth tokens are not supported. Use api.downloadClinicalPdfBlob instead.'
    );
  },

  // Medications & Adherence
  listMedications: (patientId?: string) =>
    apiRequest<any[]>(`/medications/${patientId ? `?patient_id=${patientId}` : ''}`),
  createMedication: (data: any) =>
    apiRequest<any>('/medications/', { method: 'POST', body: JSON.stringify(data) }),
  toggleMedication: (medicationId: string) =>
    apiRequest<any>(`/medications/${medicationId}/toggle`, { method: 'POST' }),
  deleteMedication: (medicationId: string) =>
    apiRequest<any>(`/medications/${medicationId}`, { method: 'DELETE' }),
  getAdherenceStats: (patientId?: string) =>
    apiRequest<any>(`/medications/adherence${patientId ? `?patient_id=${patientId}` : ''}`),

  // Clinical Messaging
  getMessages: (patientId?: string) =>
    apiRequest<any[]>(`/messages/${patientId ? `?patient_id=${patientId}` : ''}`),
  sendMessage: (data: { message_text: string; patient_id?: string }) =>
    apiRequest<any>('/messages/', { method: 'POST', body: JSON.stringify(data) }),
  getMessageThreads: () =>
    apiRequest<any[]>('/messages/threads'),
  markMessagesRead: (patientId?: string) =>
    apiRequest<{ status: string; patient_id: string }>('/messages/read', {
      method: 'POST',
      body: JSON.stringify(patientId ? { patient_id: patientId } : {}),
    }),
  updateMessageThread: (
    patientId: string,
    payload: { is_pinned?: boolean; is_archived?: boolean; is_muted?: boolean; marked_unread?: boolean }
  ) =>
    apiRequest<any>(`/messages/threads/${patientId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  sendMessageWithAttachment: (patientId: string | null | undefined, messageText: string, file: File) => {
    const form = new FormData();
    if (patientId) form.append('patient_id', patientId);
    form.append('message_text', messageText);
    form.append('file', file);
    return apiRequest<any>('/messages/upload', {
      method: 'POST',
      body: form,
    });
  },
  fetchMessageAttachmentBlob: async (attachmentId: string): Promise<string> => {
    const token = getAuthToken();
    const endpoint = `/messages/attachments/${attachmentId}`;
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const sessionExpired = res.status === 401 && handleUnauthorizedResponse(endpoint, token);
      throw new Error(sessionExpired ? SESSION_EXPIRED_MESSAGE : 'Failed to load attachment');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  // Clinical Decision Support & HRT Advisor
  evaluateHrtAdvisor: (data: any) =>
    apiRequest<any>('/doctors/hrt-advisor', { method: 'POST', body: JSON.stringify(data) }),

  // Adaptive Assessments Engine
  getAdaptiveQuestionBank: () =>
    apiRequest<any>('/adaptive/questions/bank'),
  /** Pass `getLocalTodayISO()` as `targetDate` so the session follows the device's calendar day. */
  getDailyAdaptiveSession: (targetDate?: string) => {
    const qs = targetDate ? `?target_date=${encodeURIComponent(targetDate)}` : '';
    return apiRequest<any>(`/adaptive/session/daily${qs}`);
  },
  saveSessionDraft: saveAdaptiveSessionDraft,
  /** Alias of `saveSessionDraft`. */
  saveAdaptiveDraft: saveAdaptiveSessionDraft,
  completeAdaptiveSession: (
    sessionId: string,
    finalAnswers: any,
    timeToCompleteSeconds: number = 60,
    additionalNotes?: string
  ) =>
    apiRequest<any>(`/adaptive/session/${sessionId}/complete`, {
      method: 'POST',
      body: JSON.stringify({
        final_answers: finalAnswers,
        time_to_complete_seconds: timeToCompleteSeconds,
        ...(additionalNotes ? { additional_notes: additionalNotes } : {}),
      }),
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

  // Unified clinical engine (state, stage, forecast, question ranking, clinician feedback)
  getUnifiedState: (patientId?: string, clientDate?: string) => {
    const params = new URLSearchParams();
    if (patientId) params.set('patient_id', patientId);
    if (clientDate) params.set('client_date', clientDate);
    const query = params.toString();
    return apiRequest<any>(`/analytics/unified-state${query ? `?${query}` : ''}`);
  },
  getStageEstimate: (patientId?: string, clientDate?: string) => {
    const params = new URLSearchParams();
    if (patientId) params.set('patient_id', patientId);
    if (clientDate) params.set('client_date', clientDate);
    const query = params.toString();
    return apiRequest<any>(`/analytics/stage${query ? `?${query}` : ''}`);
  },
  getSymptomForecast: (horizonDays: number = 7, patientId?: string, clientDate?: string) => {
    const params = new URLSearchParams({ horizon_days: String(horizonDays) });
    if (patientId) params.set('patient_id', patientId);
    if (clientDate) params.set('client_date', clientDate);
    return apiRequest<any>(`/analytics/forecast?${params.toString()}`);
  },
  getQuestionPlan: (patientId?: string, clientDate?: string) => {
    const params = new URLSearchParams();
    if (patientId) params.set('patient_id', patientId);
    if (clientDate) params.set('client_date', clientDate);
    const query = params.toString();
    return apiRequest<any>(`/analytics/question-plan${query ? `?${query}` : ''}`);
  },
  submitFeedback: (payload: import('../types/clinicalState').FeedbackRequest) =>
    apiRequest<any>('/triage/feedback', { method: 'POST', body: JSON.stringify(payload) }),
  getFeedback: (patientId?: string) =>
    apiRequest<any>(`/triage/feedback${patientId ? `?patient_id=${patientId}` : ''}`),
};
