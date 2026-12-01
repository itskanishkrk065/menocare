import React, { useState, useEffect, useCallback } from 'react';
import {
  Stethoscope,
  MessageCircleQuestion,
  ClipboardList,
  Pill,
  Calendar,
  Plus,
  Check,
  Edit3,
  Trash2,
  RotateCcw,
  Archive,
  Printer,
  Share2,
  Lock,
  Sparkles,
  FileCheck,
} from 'lucide-react';
import { api } from '../../api/client';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';
import { EMPTY_STATES, FEEDBACK_COPY, toFriendlyErrorMessage } from '../../utils/microcopy';
import type {
  CareCompanionOverview,
  DoctorQuestion,
  QuestionStatus,
  PrepSectionKey,
  ConsultationPrep,
  JournalEntry,
  PersonalisationProfile,
} from '../../types/personalisation';
import { HEALTH_PRIORITY_OPTIONS } from '../../types/personalisation';

interface MyCareCompanionViewProps {
  personalisation?: PersonalisationProfile | null;
  onPersonalisationUpdated?: (p: PersonalisationProfile) => void;
  onOpenCareTeam?: () => void;
  onOpenMedications?: () => void;
}

type CompanionTab = 'appointments' | 'questions' | 'prep' | 'reminders';

const SUGGESTED_QUESTIONS: { title: string; category: string }[] = [
  { title: 'Why am I waking up frequently?', category: 'sleep' },
  { title: 'Should I discuss the changes in my cycle?', category: 'period_cycle' },
  { title: 'What should I know about my recent symptom trends?', category: 'hot_flashes_night_sweats' },
  { title: 'I would like to discuss my medication.', category: 'fatigue_energy' },
  { title: 'Could we review the changes in my hot flashes?', category: 'hot_flashes_night_sweats' },
];

const PREP_SECTION_OPTIONS: { key: PrepSectionKey; label: string; hint: string }[] = [
  { key: 'patient_context', label: 'Patient & appointment context', hint: 'Name, stage, reporting window' },
  { key: 'health_concerns', label: 'My main health concerns', hint: 'Selected priorities & active goals' },
  { key: 'symptom_history', label: 'Recent symptom history', hint: 'Frequency, severity & trends' },
  { key: 'medications', label: 'Medication information', hint: 'Active medications & personal notes' },
  { key: 'cycle_history', label: 'Cycle information', hint: 'Recorded dates & clearly labeled estimates' },
  { key: 'saved_observations', label: 'Health observations', hint: 'System-noticed patterns for discussion' },
  { key: 'questions', label: 'Questions for my doctor', hint: 'Selected questions from your list' },
  { key: 'personal_notes', label: 'Personal journal notes (opt-in)', hint: 'Only notes you explicitly choose below' },
];

export const MyCareCompanionView: React.FC<MyCareCompanionViewProps> = ({
  personalisation,
  onPersonalisationUpdated,
  onOpenCareTeam,
  onOpenMedications,
}) => {
  const [subTab, setSubTab] = useState<CompanionTab>('appointments');
  const [overview, setOverview] = useState<CareCompanionOverview | null>(null);
  const [questions, setQuestions] = useState<DoctorQuestion[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [savedPreps, setSavedPreps] = useState<ConsultationPrep[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Questions state
  const [questionTab, setQuestionTab] = useState<QuestionStatus>('unanswered');
  const [newQTitle, setNewQTitle] = useState('');
  const [newQDesc, setNewQDesc] = useState('');
  const [newQCategory, setNewQCategory] = useState('');
  const [newQJournalId, setNewQJournalId] = useState('');
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [editQTitle, setEditQTitle] = useState('');
  const [editQDesc, setEditQDesc] = useState('');

  // Prep state
  const [prepApptId, setPrepApptId] = useState<string>('');
  const [prepDays, setPrepDays] = useState<7 | 30 | 60 | 90>(
    personalisation?.default_reporting_period || 30
  );
  const [prepSections, setPrepSections] = useState<PrepSectionKey[]>([
    'patient_context',
    'health_concerns',
    'symptom_history',
    'medications',
    'cycle_history',
    'saved_observations',
    'questions',
  ]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [selectedJournalIds, setSelectedJournalIds] = useState<string[]>([]);
  const [previewPayload, setPreviewPayload] = useState<ConsultationPrep['report_payload'] | null>(null);
  const [prepSaving, setPrepSaving] = useState(false);
  const [shareConfirmPrepId, setShareConfirmPrepId] = useState<string | null>(null);
  const [shareConsentChecked, setShareConsentChecked] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Reminders state
  const [apptReminders, setApptReminders] = useState(
    personalisation?.reminder_appointments_enabled ?? true
  );
  const [medReminderTime, setMedReminderTime] = useState(
    personalisation?.reminder_medication_time || ''
  );
  const [checkinReminders, setCheckinReminders] = useState(
    personalisation?.reminder_checkin_enabled ?? false
  );
  const [medPersonalNotes, setMedPersonalNotes] = useState(
    personalisation?.medication_personal_notes || ''
  );
  const [remindersSavedMsg, setRemindersSavedMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, qs, jn, preps] = await Promise.all([
        api.getCareCompanionOverview(),
        api.listDoctorQuestions(),
        api.listJournalEntries({ limit: 50 }),
        api.listConsultationPreps(),
      ]);
      setOverview(ov);
      setQuestions(qs);
      setJournalEntries(jn);
      setSavedPreps(preps);
      setSelectedQuestionIds(
        qs.filter((q) => q.status === 'unanswered').map((q) => q.id)
      );
    } catch (err: any) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Unable to load Care Companion data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQTitle.trim()) return;
    setErrorMsg(null);
    try {
      const created = await api.createDoctorQuestion({
        title: newQTitle.trim(),
        description: newQDesc.trim() || null,
        category: newQCategory || null,
        source_type: newQJournalId ? 'journal' : 'manual',
        journal_entry_id: newQJournalId || null,
      });
      setQuestions((prev) => [created, ...prev]);
      setSelectedQuestionIds((prev) => [created.id, ...prev]);
      setNewQTitle('');
      setNewQDesc('');
      setNewQCategory('');
      setNewQJournalId('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save question.');
    }
  };

  const handleQuickAddQuestion = async (title: string, category: string) => {
    try {
      const created = await api.createDoctorQuestion({
        title,
        category,
        source_type: 'manual',
      });
      setQuestions((prev) => [created, ...prev]);
      setSelectedQuestionIds((prev) => [created.id, ...prev]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not add question.');
    }
  };

  const handleUpdateQuestionStatus = async (id: string, status: QuestionStatus) => {
    try {
      const updated = await api.updateDoctorQuestion(id, { status });
      setQuestions((prev) => prev.map((q) => (q.id === id ? updated : q)));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update question.');
    }
  };

  const handleSaveEditQuestion = async (id: string) => {
    if (!editQTitle.trim()) return;
    try {
      const updated = await api.updateDoctorQuestion(id, {
        title: editQTitle.trim(),
        description: editQDesc.trim() || null,
      });
      setQuestions((prev) => prev.map((q) => (q.id === id ? updated : q)));
      setEditingQId(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save question changes.');
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    try {
      await api.deleteDoctorQuestion(id);
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      setSelectedQuestionIds((prev) => prev.filter((qid) => qid !== id));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete question.');
    }
  };

  const handlePreviewPrep = async () => {
    setErrorMsg(null);
    try {
      const payload = await api.previewConsultationPrep({
        appointment_id: prepApptId || null,
        reporting_period_days: prepDays,
        included_sections: prepSections,
        selected_question_ids: selectedQuestionIds,
        selected_journal_ids: prepSections.includes('personal_notes') ? selectedJournalIds : [],
      });
      setPreviewPayload(payload);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not generate report preview.');
    }
  };

  const handleSavePrep = async () => {
    setPrepSaving(true);
    setErrorMsg(null);
    try {
      const saved = await api.saveConsultationPrep({
        appointment_id: prepApptId || null,
        reporting_period_days: prepDays,
        included_sections: prepSections,
        selected_question_ids: selectedQuestionIds,
        selected_journal_ids: prepSections.includes('personal_notes') ? selectedJournalIds : [],
      });
      setSavedPreps((prev) => [saved, ...prev]);
      setPreviewPayload(saved.report_payload);
      setShareFeedback(FEEDBACK_COPY.prepReady);
      setTimeout(() => setShareFeedback(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save preparation report.');
    } finally {
      setPrepSaving(false);
    }
  };

  const handleConfirmShare = async () => {
    if (!shareConfirmPrepId || !shareConsentChecked) return;
    setErrorMsg(null);
    try {
      const updated = await api.shareConsultationPrep(shareConfirmPrepId, true);
      setSavedPreps((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setShareConfirmPrepId(null);
      setShareConsentChecked(false);
      setShareFeedback('Summary shared with your linked clinician.');
      setTimeout(() => setShareFeedback(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not share report.');
    }
  };

  const handleSaveReminders = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRemindersSavedMsg(null);
    try {
      const updated = await api.updatePersonalisation({
        reminder_appointments_enabled: apptReminders,
        reminder_medication_time: medReminderTime.trim() || null,
        reminder_checkin_enabled: checkinReminders,
        medication_personal_notes: medPersonalNotes.trim() || null,
      });
      onPersonalisationUpdated?.(updated);
      setRemindersSavedMsg('Preferences saved');
      setTimeout(() => setRemindersSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save reminder preferences.');
    }
  };

  const upcomingAppts = (overview?.appointments || []).filter(
    (a) => a.status !== 'completed' && a.status !== 'cancelled'
  );
  const pastAppts = (overview?.appointments || []).filter(
    (a) => a.status === 'completed'
  );
  const visibleQuestions = questions.filter((q) => q.status === questionTab);
  const unansweredCount = questions.filter((q) => q.status === 'unanswered').length;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div
        className="rounded-2xl p-5 border border-[var(--card-border)] flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{
          background: 'var(--status-improving-bg)',
          boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
        }}
      >
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
            My Care Companion
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Organise your questions, prepare calmly for doctor visits, and review your care follow-ups in one place.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)] shrink-0">
          <Lock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>Nothing is shared with a doctor unless you choose to share it</span>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-xs font-medium"
          style={{
            backgroundColor: OVERVIEW_COLORS.blushFill,
            borderColor: '#EBC2B7',
            color: OVERVIEW_COLORS.blushText,
          }}
        >
          {errorMsg}
        </div>
      )}

      {shareFeedback && (
        <div className="p-3.5 rounded-xl border border-[#C7DFCD] bg-[#E4EFE6] text-xs font-semibold text-[#264A30] flex items-center gap-2">
          <Check className="w-4 h-4" aria-hidden="true" />
          <span>{shareFeedback}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Care Companion sections">
        {(
          [
            { id: 'appointments', label: 'Visits & Follow-up', icon: Calendar },
            { id: 'questions', label: `Questions (${unansweredCount})`, icon: MessageCircleQuestion },
            { id: 'prep', label: 'Prepare for Visit', icon: ClipboardList },
            { id: 'reminders', label: 'Meds & Reminders', icon: Pill },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-[var(--primary)] text-white border-sage-dark'
                  : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. VISITS & FOLLOW-UP */}
      {subTab === 'appointments' && (
        <div className="space-y-4">
          <section className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Stethoscope className="w-5 h-5 text-[var(--primary)]" aria-hidden="true" />
                <div>
                  <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                    Upcoming Appointments
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {overview?.linked_doctor
                      ? `Linked with Dr. ${overview.linked_doctor.name}${overview.linked_doctor.clinic_name ? ` · ${overview.linked_doctor.clinic_name}` : ''}`
                      : 'No clinician linked yet'}
                  </p>
                </div>
              </div>
              {onOpenCareTeam && (
                <button
                  type="button"
                  onClick={onOpenCareTeam}
                  className="h-10 px-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  Open Care Team &amp; Booking
                </button>
              )}
            </div>

            {loading ? (
              <div className="h-24 rounded-xl bg-[var(--surface-secondary)] animate-pulse" />
            ) : upcomingAppts.length === 0 ? (
              <div className="p-5 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] space-y-2">
                <p className="text-sm text-[var(--text-primary)] font-medium">
                  You have no upcoming appointments recorded.
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  You can still prepare your questions and summary report anytime, or request a visit in Care &amp; Labs.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingAppts.map((appt) => (
                  <div
                    key={appt.id}
                    className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          Dr. {appt.doctor_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#E4EFE6] text-[#264A30] text-[11px] font-semibold capitalize">
                          {appt.status}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {appt.requested_date ? `Date: ${appt.requested_date}` : 'Date pending confirmation'} · {appt.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPrepApptId(appt.id);
                        setSubTab('prep');
                      }}
                      className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold shrink-0"
                    >
                      Prepare for this visit
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Past consultations & clinical reports */}
          <section className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-3">
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Previous Consultations &amp; Reports
            </h2>
            {pastAppts.length === 0 && (overview?.recent_reports || []).length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Completed visits and generated clinical reports will appear here for reference.
              </p>
            ) : (
              <div className="space-y-2">
                {pastAppts.map((appt) => (
                  <div key={appt.id} className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">Dr. {appt.doctor_name}</span>{' '}
                    · {appt.requested_date || appt.created_at.slice(0, 10)} · {appt.reason}
                  </div>
                ))}
                {(overview?.recent_reports || []).map((rep) => (
                  <div key={rep.id} className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex items-center justify-between text-xs">
                    <span>
                      Clinical summary report ({rep.start_date} to {rep.end_date})
                    </span>
                    <span className="text-[var(--text-secondary)]">Created {rep.created_at.slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 2. QUESTIONS FOR MY DOCTOR */}
      {subTab === 'questions' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddQuestion}
            className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-3"
          >
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Add a Question for Your Doctor
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <label htmlFor="q-title" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Question
                </label>
                <input
                  id="q-title"
                  type="text"
                  required
                  maxLength={200}
                  placeholder="e.g. Should we review how night sweats affect my sleep?"
                  value={newQTitle}
                  onChange={(e) => setNewQTitle(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="q-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Health area (optional)
                </label>
                <select
                  id="q-cat"
                  value={newQCategory}
                  onChange={(e) => setNewQCategory(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">General</option>
                  {HEALTH_PRIORITY_OPTIONS.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label htmlFor="q-journal" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Link journal note (optional)
                </label>
                <select
                  id="q-journal"
                  value={newQJournalId}
                  onChange={(e) => setNewQJournalId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">None</option>
                  {journalEntries.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.entry_date}: {j.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="q-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Extra context (optional)
              </label>
              <input
                id="q-desc"
                type="text"
                maxLength={2000}
                placeholder="Any details you want to remember when asking"
                value={newQDesc}
                onChange={(e) => setNewQDesc(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Question</span>
              </button>
            </div>
          </form>

          {/* Suggested Questions */}
          <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Optional suggested questions</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((sq) => (
                <button
                  key={sq.title}
                  type="button"
                  onClick={() => handleQuickAddQuestion(sq.title, sq.category)}
                  className="px-3 py-1.5 rounded-full bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                  <span>{sq.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Question List */}
          <div className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(['unanswered', 'discussed', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setQuestionTab(st)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border capitalize ${
                    questionTab === st
                      ? 'bg-[#E4EFE6] text-[#264A30] border-[#78A684]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--card-border)]'
                  }`}
                >
                  {st} ({questions.filter((q) => q.status === st).length})
                </button>
              ))}
            </div>

            {visibleQuestions.length === 0 ? (
              <div className="p-5 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-xs text-[var(--text-secondary)] text-center">
                {questionTab === 'unanswered'
                  ? EMPTY_STATES.doctorQuestions
                  : `No ${questionTab} questions right now.`}
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2"
                  >
                    {editingQId === q.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editQTitle}
                          onChange={(e) => setEditQTitle(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-sm"
                        />
                        <input
                          type="text"
                          value={editQDesc}
                          onChange={(e) => setEditQDesc(e.target.value)}
                          placeholder="Optional details"
                          className="w-full h-10 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingQId(null)}
                            className="px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditQuestion(q.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="text-sm font-semibold text-[var(--text-primary)]">
                            {q.title}
                          </div>
                          {q.description && (
                            <p className="text-xs text-[var(--text-secondary)]">{q.description}</p>
                          )}
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            Source: {q.source_type} · Added {q.created_at.slice(0, 10)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {q.status === 'unanswered' ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateQuestionStatus(q.id, 'discussed')}
                              className="h-9 px-3 rounded-xl bg-[#E4EFE6] text-[#264A30] border border-[#C7DFCD] text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Mark discussed</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUpdateQuestionStatus(q.id, 'unanswered')}
                              className="h-9 px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Reopen</span>
                            </button>
                          )}
                          {q.status !== 'archived' && (
                            <button
                              type="button"
                              aria-label={`Archive question ${q.title}`}
                              onClick={() => handleUpdateQuestionStatus(q.id, 'archived')}
                              className="h-9 w-9 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)]"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit question ${q.title}`}
                            onClick={() => {
                              setEditingQId(q.id);
                              setEditQTitle(q.title);
                              setEditQDesc(q.description || '');
                            }}
                            className="h-9 w-9 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete question ${q.title}`}
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="h-9 w-9 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-error"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. PREPARE FOR MY APPOINTMENT */}
      {subTab === 'prep' && (
        <div className="space-y-4">
          <div className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-5">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Prepare Your Consultation Summary
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose which sections, questions, and optional private notes to include. Preview before saving or sharing.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prep-appt" className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                  Appointment (optional)
                </label>
                <select
                  id="prep-appt"
                  value={prepApptId}
                  onChange={(e) => setPrepApptId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">General consultation preparation</option>
                  {upcomingAppts.map((a) => (
                    <option key={a.id} value={a.id}>
                      Dr. {a.doctor_name} ({a.requested_date || 'Date pending'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="prep-days" className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                  Reporting window
                </label>
                <select
                  id="prep-days"
                  value={prepDays}
                  onChange={(e) => setPrepDays(Number(e.target.value) as 7 | 30 | 60 | 90)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={60}>Last 60 days</option>
                  <option value={90}>Last 90 days</option>
                </select>
              </div>
            </div>

            {/* Section checklist */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--text-primary)] block">
                Sections to include
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PREP_SECTION_OPTIONS.map((opt) => {
                  const checked = prepSections.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setPrepSections((prev) =>
                            prev.includes(opt.key)
                              ? prev.filter((k) => k !== opt.key)
                              : [...prev, opt.key]
                          )
                        }
                        className="mt-0.5 rounded border-[var(--card-border)] text-[var(--primary)]"
                      />
                      <div>
                        <span className="text-xs font-semibold text-[var(--text-primary)] block">
                          {opt.label}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)]">{opt.hint}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Explicit Journal opt-in */}
            {prepSections.includes('personal_notes') && (
              <div className="space-y-2 p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-xs font-semibold text-[var(--text-primary)] block">
                  Select private journal notes to include (none selected by default)
                </span>
                {journalEntries.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">You have no journal notes yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {journalEntries.map((j) => (
                      <label key={j.id} className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedJournalIds.includes(j.id)}
                          onChange={() =>
                            setSelectedJournalIds((prev) =>
                              prev.includes(j.id) ? prev.filter((id) => id !== j.id) : [...prev, j.id]
                            )
                          }
                        />
                        <span>{j.entry_date}: {j.title}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handlePreviewPrep}
                className="h-11 px-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                Preview Report
              </button>
              <button
                type="button"
                disabled={prepSaving}
                onClick={handleSavePrep}
                className="h-11 px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--accent-dark)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileCheck className="w-4 h-4" aria-hidden="true" />
                <span>{prepSaving ? 'Saving...' : 'Save Preparation Report'}</span>
              </button>
              {previewPayload && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-11 px-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print / Save PDF</span>
                </button>
              )}
            </div>
          </div>

          {/* Preview */}
          {previewPayload && (
            <div className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
                <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                  Consultation Preparation Preview ({previewPayload.reporting_period_days}-day window)
                </h3>
                <span className="text-xs text-[var(--text-secondary)]">Private preview</span>
              </div>
              {Object.entries(previewPayload.sections).map(([secKey, secVal]) => (
                <div key={secKey} className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] capitalize">
                      {secKey.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]">
                      {secVal.source_type === 'system_generated' ? 'System observation' : 'Patient-reported'}
                    </span>
                  </div>
                  <pre className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap font-sans">
                    {JSON.stringify(secVal, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {/* Saved Preps + Explicit Share */}
          {savedPreps.length > 0 && (
            <div className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-3">
              <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                Saved Preparation Reports
              </h3>
              {savedPreps.map((prep) => (
                <div
                  key={prep.id}
                  className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {prep.reporting_period_days}-day consultation summary
                    </span>{' '}
                    · Saved {prep.created_at.slice(0, 10)} ·{' '}
                    <span className="text-[var(--text-secondary)]">
                      {prep.shared_with_doctor ? `Shared ${prep.shared_at?.slice(0, 10)}` : 'Private'}
                    </span>
                  </div>
                  {!prep.shared_with_doctor && overview?.linked_doctor && (
                    <button
                      type="button"
                      onClick={() => {
                        setShareConfirmPrepId(prep.id);
                        setShareConsentChecked(false);
                      }}
                      className="h-9 px-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Share with Dr. {overview.linked_doctor.name}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Explicit Share Confirmation Dialog */}
          {shareConfirmPrepId && (
            <div className="fixed inset-0 z-50 bg-charcoal/50 flex items-center justify-center p-4">
              <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] max-w-md w-full space-y-4 shadow-xl">
                <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                  Confirm Sharing with Your Clinician
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Only the sections and optional notes you selected in this preparation report will be shared with your linked clinician.
                </p>
                <label className="flex items-start gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareConsentChecked}
                    onChange={(e) => setShareConsentChecked(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I have reviewed this preparation report and consent to share it with my clinician.</span>
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShareConfirmPrepId(null)}
                    className="h-10 px-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!shareConsentChecked}
                    onClick={handleConfirmShare}
                    className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Confirm &amp; Share
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. MEDS & REMINDERS */}
      {subTab === 'reminders' && (
        <div className="space-y-4">
          <div className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Your Medications
              </h2>
              {onOpenMedications && (
                <button
                  type="button"
                  onClick={onOpenMedications}
                  className="text-xs font-semibold text-[var(--primary)] hover:underline"
                >
                  Manage in Calendar &amp; Meds
                </button>
              )}
            </div>
            {(overview?.active_medications || []).length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                {EMPTY_STATES.medications}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {overview!.active_medications.map((m) => (
                  <div key={m.id} className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs">
                    <div className="font-semibold text-[var(--text-primary)]">{m.name}</div>
                    <div className="text-[var(--text-secondary)]">
                      {m.dosage} · {m.frequency}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveReminders}
            className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
          >
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Gentle Reminder Preferences
            </h2>
            <div className="space-y-2.5">
              <label className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={apptReminders}
                  onChange={(e) => setApptReminders(e.target.checked)}
                />
                <span>Remind me about upcoming appointments</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkinReminders}
                  onChange={(e) => setCheckinReminders(e.target.checked)}
                />
                <span>Gentle daily check-in reminder</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="med-rem-time" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Preferred medication reminder time (optional)
                </label>
                <input
                  id="med-rem-time"
                  type="time"
                  value={medReminderTime}
                  onChange={(e) => setMedReminderTime(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm"
                />
              </div>
              <div>
                <label htmlFor="med-notes" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Personal medication notes (private)
                </label>
                <input
                  id="med-notes"
                  type="text"
                  maxLength={2000}
                  placeholder="e.g. Take after breakfast"
                  value={medPersonalNotes}
                  onChange={(e) => setMedPersonalNotes(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold"
              >
                Save Reminder Preferences
              </button>
              {remindersSavedMsg && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {remindersSavedMsg}
                </span>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
