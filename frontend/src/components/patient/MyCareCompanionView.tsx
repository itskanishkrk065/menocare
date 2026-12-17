import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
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
  ClipboardCheck,
  FileCheck,
} from 'lucide-react';
import { api } from '../../api/client';
import { CalmBreathPacer, ModalShell, PageTransitionContainer, SegmentedControl, StatusPill, TOGGLE_SPRING } from '../shared';
import { cleanAppointmentReason } from '../shared/calendar/AppointmentCard';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';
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

const PRIORITY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  HEALTH_PRIORITY_OPTIONS.map((o) => [o.code, o.label])
);

export function formatDoctorDisplayName(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'Your clinician';
  const withoutPrefix = cleaned.replace(/^(?:dr\.?\s+)+/i, '').trim();
  return withoutPrefix ? `Dr. ${withoutPrefix}` : 'Your clinician';
}

function formatPrepKeyLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatPrepScalar(value: unknown, key?: string): string {
  if (value === null || value === undefined || value === '') return 'Not recorded';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (key === 'reporting_period_days' || key === 'days') return `${value} days`;
    if (key && key.includes('pct')) return `${Math.round(value)}%`;
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }
  const str = String(value);
  if (key === 'straw_stage' || key === 'direction' || key === 'status' || key === 'category') {
    return PRIORITY_LABEL_MAP[str] || formatPrepKeyLabel(str);
  }
  return PRIORITY_LABEL_MAP[str] || str;
}

function renderPrepObjectItem(item: Record<string, any>, idx: number): React.ReactNode {
  const primaryTitle =
    item.title || item.name || item.condition_name || item.label || item.date;
  const secondaryBody =
    item.description ||
    item.explanation ||
    item.body ||
    (item.reason ? cleanAppointmentReason(item.reason) : undefined);
  const dateStamp = item.entry_date || item.created_at || item.review_date;
  const hiddenKeys = new Set([
    'id',
    'source_type',
    'title',
    'name',
    'condition_name',
    'label',
    'description',
    'explanation',
    'body',
    'reason',
  ]);
  const metaEntries = Object.entries(item).filter(
    ([k, v]) => !hiddenKeys.has(k) && v !== null && v !== undefined && v !== '' && typeof v !== 'object'
  );

  return (
    <li
      key={item.id || idx}
      className="p-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-1.5"
    >
      {primaryTitle && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {formatPrepScalar(primaryTitle)}
          </span>
          {dateStamp && (
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {String(dateStamp).slice(0, 10)}
            </span>
          )}
        </div>
      )}
      {secondaryBody && (
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          {String(secondaryBody)}
        </p>
      )}
      {metaEntries.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
          {metaEntries
            .filter(([k]) => !['entry_date', 'created_at', 'review_date'].includes(k) || !primaryTitle)
            .map(([k, v]) => (
              <span key={k} className="tabular-nums">
                <span className="text-[var(--text-muted)]">{formatPrepKeyLabel(k)}: </span>
                <span className="font-medium text-[var(--text-primary)]">
                  {formatPrepScalar(v, k)}
                </span>
              </span>
            ))}
        </div>
      )}
    </li>
  );
}

function renderPrepSectionContent(secVal: Record<string, any>): React.ReactNode {
  if (!secVal || typeof secVal !== 'object') {
    return <p className="text-xs text-[var(--text-secondary)]">{formatPrepScalar(secVal)}</p>;
  }

  const noteText = typeof secVal.note === 'string' ? secVal.note : null;
  const entries = Object.entries(secVal).filter(
    ([k, v]) => k !== 'source_type' && k !== 'note' && k !== 'id' && v !== null && v !== undefined && v !== ''
  );

  const scalarEntries = entries.filter(([, v]) => typeof v !== 'object');
  const complexEntries = entries.filter(([, v]) => typeof v === 'object');

  if (!noteText && scalarEntries.length === 0 && complexEntries.length === 0) {
    return (
      <p className="text-xs text-[var(--text-secondary)]">
        No records available for this section in the selected window.
      </p>
    );
  }

  return (
    <div className="space-y-3 pt-1">
      {noteText && (
        <p className="text-[11.5px] text-[var(--text-secondary)] italic leading-relaxed">
          {noteText}
        </p>
      )}

      {scalarEntries.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {scalarEntries.map(([k, v]) => (
            <div
              key={k}
              className="px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)]"
            >
              <dt className="text-[10.5px] font-medium text-[var(--text-muted)]">
                {formatPrepKeyLabel(k)}
              </dt>
              <dd className="text-xs font-semibold text-[var(--text-primary)] tabular-nums mt-0.5 break-words">
                {formatPrepScalar(v, k)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {complexEntries.map(([k, v]) => {
        if (Array.isArray(v)) {
          if (v.length === 0) {
            return (
              <div key={k} className="space-y-1">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {formatPrepKeyLabel(k)}
                </div>
                <p className="text-xs text-[var(--text-muted)]">None recorded in this period.</p>
              </div>
            );
          }
          const isPrimitiveList = v.every((el) => typeof el !== 'object' || el === null);
          if (isPrimitiveList) {
            return (
              <div key={k} className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {formatPrepKeyLabel(k)}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {v.map((el, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-primary)]"
                    >
                      {formatPrepScalar(el)}
                    </span>
                  ))}
                </div>
              </div>
            );
          }
          return (
            <div key={k} className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                {formatPrepKeyLabel(k)} ({v.length})
              </div>
              <ul className="space-y-2">
                {v.map((el, i) =>
                  el && typeof el === 'object' ? (
                    renderPrepObjectItem(el as Record<string, any>, i)
                  ) : (
                    <li
                      key={i}
                      className="p-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                    >
                      {formatPrepScalar(el)}
                    </li>
                  )
                )}
              </ul>
            </div>
          );
        }

        const nestedEntries = Object.entries(v as Record<string, any>).filter(
          ([nk, nv]) =>
            nk !== 'id' &&
            nk !== 'source_type' &&
            nv !== null &&
            nv !== undefined &&
            nv !== '' &&
            typeof nv !== 'object'
        );
        if (nestedEntries.length === 0) return null;
        return (
          <div key={k} className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
              {formatPrepKeyLabel(k)}
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {nestedEntries.map(([nk, nv]) => (
                <div
                  key={nk}
                  className="px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)]"
                >
                  <dt className="text-[10.5px] font-medium text-[var(--text-muted)]">
                    {formatPrepKeyLabel(nk)}
                  </dt>
                  <dd className="text-xs font-semibold text-[var(--text-primary)] tabular-nums mt-0.5 break-words">
                    {formatPrepScalar(nv, nk)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
    </div>
  );
}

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
  const [shareError, setShareError] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);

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

  // True once the patient edits a field here; blocks a later `personalisation` update
  // (e.g. a sidebar toggle elsewhere in the dashboard) from clobbering unsaved input.
  const remindersDirtyRef = useRef(false);
  const prepDaysDirtyRef = useRef(false);

  // Sync reminder & prep defaults when personalisation arrives or updates asynchronously
  useEffect(() => {
    if (!personalisation) return;
    if (!prepDaysDirtyRef.current) {
      setPrepDays(personalisation.default_reporting_period || 30);
    }
    if (!remindersDirtyRef.current) {
      setApptReminders(personalisation.reminder_appointments_enabled ?? true);
      setMedReminderTime(personalisation.reminder_medication_time || '');
      setCheckinReminders(personalisation.reminder_checkin_enabled ?? false);
      setMedPersonalNotes(personalisation.medication_personal_notes || '');
    }
  }, [personalisation]);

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
      if (status === 'archived') {
        // Archived questions are no longer offered in Visit Prep
        setSelectedQuestionIds((prev) => prev.filter((qid) => qid !== id));
      }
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
    if (!shareConfirmPrepId || !shareConsentChecked || isSharing) return;
    setShareError(null);
    setIsSharing(true);
    try {
      const updated = await api.shareConsultationPrep(shareConfirmPrepId, true);
      setSavedPreps((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setShareConfirmPrepId(null);
      setShareConsentChecked(false);
      setShareError(null);
      setShareFeedback('Summary shared with your linked clinician.');
      setTimeout(() => setShareFeedback(null), 4000);
    } catch (err: any) {
      setShareError(toFriendlyErrorMessage(err, 'Could not share report.'));
    } finally {
      setIsSharing(false);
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
      remindersDirtyRef.current = false;
      onPersonalisationUpdated?.(updated);
      setRemindersSavedMsg('Preferences saved');
      setTimeout(() => setRemindersSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save reminder preferences.');
    }
  };

  const todayIso = getLocalTodayISO();
  const upcomingAppts = (overview?.appointments || []).filter((a) => {
    const st = String(a.status || '').toLowerCase();
    if (st === 'completed' || st === 'cancelled') return false;
    if (a.requested_date && String(a.requested_date).slice(0, 10) < todayIso) {
      return false;
    }
    return true;
  });
  const pastAppts = (overview?.appointments || []).filter((a) => {
    const st = String(a.status || '').toLowerCase();
    if (st === 'completed') return true;
    if (
      st !== 'cancelled' &&
      a.requested_date &&
      String(a.requested_date).slice(0, 10) < todayIso
    ) {
      return true;
    }
    return false;
  });
  const visibleQuestions = questions.filter((q) => q.status === questionTab);
  const unansweredCount = questions.filter((q) => q.status === 'unanswered').length;

  return (
    <div className="space-y-6 pb-8 mc-stagger">
      {/* Sub-navigation & Privacy Note (Open-Canvas Bar) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Care Companion sections"
        >
          {(
            [
              { id: 'appointments', label: 'Visits & Follow-up', icon: Calendar },
              {
                id: 'questions',
                label: `Questions (${unansweredCount})`,
                icon: MessageCircleQuestion,
              },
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
                className={`relative mc-press min-h-[40px] px-4 py-2 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  active
                    ? 'text-[var(--text-on-accent)]'
                    : 'bg-[var(--card-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                }`}
                style={
                  active ? undefined : { border: '1px solid var(--mc-studio-border)' }
                }
              >
                {active && (
                  <motion.span
                    layoutId="care-companion-subtab-pill"
                    transition={TOGGLE_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--primary)] shadow-warm-xs"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)] shrink-0">
          <Lock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>Nothing is shared unless you choose to</span>
        </span>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl text-[13px] font-medium bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)]"
        >
          {errorMsg}
        </div>
      )}

      {shareFeedback && (
        <div className="p-4 rounded-2xl bg-[var(--sage-fill)] border border-[var(--accent-border)] text-[13px] font-semibold text-[var(--sage-text)] flex items-center gap-2">
          <Check className="w-4 h-4" aria-hidden="true" />
          <span>{shareFeedback}</span>
        </div>
      )}

      <PageTransitionContainer pageKey={subTab}>

      {/* 1. VISITS & FOLLOW-UP */}
      {subTab === 'appointments' && (
        <div className="space-y-6">
          <section className="mc-studio-card p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                    Upcoming Appointments
                  </h2>
                  <p className="text-[12.5px] text-[var(--text-secondary)]">
                    {overview?.linked_doctor
                      ? `Linked with ${formatDoctorDisplayName(overview.linked_doctor.name)}${overview.linked_doctor.clinic_name ? ` · ${overview.linked_doctor.clinic_name}` : ''}`
                      : 'No clinician linked yet'}
                  </p>
                </div>
              </div>
              {onOpenCareTeam && (
                <button
                  type="button"
                  onClick={onOpenCareTeam}
                  className="mc-press min-h-[40px] px-4 py-2 rounded-full bg-[var(--surface-secondary)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  Open Care Team &amp; Booking
                </button>
              )}
            </div>

            {loading ? (
              <div className="h-24 rounded-2xl bg-[var(--surface-tint)] animate-pulse" />
            ) : upcomingAppts.length === 0 ? (
              <div className="py-6 space-y-1.5">
                <p className="text-[14px] text-[var(--text-primary)] font-medium">
                  No upcoming appointments recorded.
                </p>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  You can still prepare your questions and summary report anytime, or request a visit in Visits &amp; Chat.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {upcomingAppts.map((appt) => (
                  <div
                    key={appt.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {formatDoctorDisplayName(appt.doctor_name)}
                        </span>
                        <StatusPill tone="accent" className="capitalize">
                          {appt.status}
                        </StatusPill>
                      </div>
                      <div className="text-[12.5px] text-[var(--text-secondary)]">
                        {appt.requested_date
                          ? `Date: ${appt.requested_date}`
                          : 'Date pending confirmation'}{' '}
                        · {cleanAppointmentReason(appt.reason)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPrepApptId(appt.id);
                        setSubTab('prep');
                      }}
                      className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold shrink-0 transition-colors cursor-pointer"
                    >
                      Prepare for visit
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Past consultations & clinical reports */}
          <section className="mc-studio-card p-4 sm:p-6 space-y-4">
            <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Previous Consultations &amp; Reports
            </h2>
            {pastAppts.length === 0 && (overview?.recent_reports || []).length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">
                Completed visits and generated clinical reports will appear here for reference.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {pastAppts.map((appt) => (
                  <div
                    key={appt.id}
                    className="py-3 first:pt-0 last:pb-0 text-[13px] text-[var(--text-secondary)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">
                      {formatDoctorDisplayName(appt.doctor_name)}
                    </span>{' '}
                    · {appt.requested_date || appt.created_at.slice(0, 10)} · {cleanAppointmentReason(appt.reason)}
                  </div>
                ))}
                {(overview?.recent_reports || []).map((rep) => (
                  <div
                    key={rep.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                  >
                    <span className="font-medium text-[var(--text-primary)]">
                      Clinical summary report ({rep.start_date} to {rep.end_date})
                    </span>
                    <span className="text-[var(--text-muted)] tabular-nums">
                      Created {rep.created_at.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 2. QUESTIONS FOR MY DOCTOR */}
      {subTab === 'questions' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddQuestion}
            className="mc-studio-card p-4 sm:p-6 space-y-4"
          >
            <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Add a Question
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <div className="md:col-span-6">
                <label
                  htmlFor="q-title"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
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
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13.5px] text-[var(--text-primary)] transition-colors"
                />
              </div>
              <div className="md:col-span-3">
                <label
                  htmlFor="q-cat"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Health area
                </label>
                <select
                  id="q-cat"
                  value={newQCategory}
                  onChange={(e) => setNewQCategory(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13px] text-[var(--text-primary)] transition-colors"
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
                <label
                  htmlFor="q-journal"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Link journal note
                </label>
                <select
                  id="q-journal"
                  value={newQJournalId}
                  onChange={(e) => setNewQJournalId(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13px] text-[var(--text-primary)] transition-colors"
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
              <label
                htmlFor="q-desc"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Extra context (optional)
              </label>
              <input
                id="q-desc"
                type="text"
                maxLength={2000}
                placeholder="Any details you want to remember when asking"
                value={newQDesc}
                onChange={(e) => setNewQDesc(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13.5px] text-[var(--text-primary)] transition-colors"
              />
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="mc-press h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Question</span>
              </button>
            </div>
          </form>

          {/* Suggested Questions */}
          <div className="mc-studio-card p-4 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
              <ClipboardCheck className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Suggested Questions</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((sq) => (
                <button
                  key={sq.title}
                  type="button"
                  onClick={() => handleQuickAddQuestion(sq.title, sq.category)}
                  className="mc-press min-h-[40px] px-3.5 py-2 rounded-full bg-[var(--surface-tint)] text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 text-left transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <span>{sq.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Question List */}
          <div className="mc-studio-card p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Your Question List
              </h2>
              <SegmentedControl<QuestionStatus>
                ariaLabel="Filter questions by status"
                size="sm"
                value={questionTab}
                onChange={setQuestionTab}
                options={(['unanswered', 'discussed', 'archived'] as const).map((st) => ({
                  value: st,
                  label: st.charAt(0).toUpperCase() + st.slice(1),
                  badge: questions.filter((q) => q.status === st).length,
                }))}
              />
            </div>

            {visibleQuestions.length === 0 ? (
              <div className="py-8 text-[13px] text-[var(--text-muted)] text-center">
                {questionTab === 'unanswered'
                  ? EMPTY_STATES.doctorQuestions
                  : `No ${questionTab} questions right now.`}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {visibleQuestions.map((q) => (
                  <div key={q.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    {editingQId === q.id ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={editQTitle}
                          onChange={(e) => setEditQTitle(e.target.value)}
                          className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                        />
                        <input
                          type="text"
                          value={editQDesc}
                          onChange={(e) => setEditQDesc(e.target.value)}
                          placeholder="Optional details"
                          className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingQId(null)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditQuestion(q.id)}
                            className="mc-press min-h-[40px] px-4 py-1.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {q.title}
                          </div>
                          {q.description && (
                            <p className="text-[12.5px] text-[var(--text-secondary)]">
                              {q.description}
                            </p>
                          )}
                          <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                            Source: {q.source_type} · Added {q.created_at.slice(0, 10)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {q.status === 'unanswered' ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateQuestionStatus(q.id, 'discussed')}
                              className="mc-press min-h-[40px] px-3.5 py-2 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Mark discussed</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUpdateQuestionStatus(q.id, 'unanswered')}
                              className="mc-press min-h-[40px] px-3.5 py-2 rounded-full bg-[var(--surface-secondary)] text-[var(--text-primary)] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                              className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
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
                            className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete question ${q.title}`}
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--surface-tint)] hover:bg-[var(--blush-fill)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--status-error)] cursor-pointer"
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
        <div className="space-y-6">
          <div className="mc-studio-card p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  Consultation Summary Builder
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                  Choose sections, questions, and optional private notes to include. Preview before saving or sharing.
                </p>
              </div>
              <CalmBreathPacer />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="prep-appt"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Appointment (optional)
                </label>
                <select
                  id="prep-appt"
                  value={prepApptId}
                  onChange={(e) => setPrepApptId(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13px] text-[var(--text-primary)]"
                >
                  <option value="">General consultation preparation</option>
                  {upcomingAppts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatDoctorDisplayName(a.doctor_name)} ({a.requested_date || 'Date pending'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="prep-days"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Reporting window
                </label>
                <select
                  id="prep-days"
                  value={prepDays}
                  onChange={(e) => {
                    prepDaysDirtyRef.current = true;
                    setPrepDays(Number(e.target.value) as 7 | 30 | 60 | 90);
                  }}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13px] text-[var(--text-primary)]"
                >
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={60}>Last 60 days</option>
                  <option value={90}>Last 90 days</option>
                </select>
              </div>
            </div>

            {/* Section checklist */}
            <div className="space-y-2.5">
              <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                Sections to include
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PREP_SECTION_OPTIONS.map((opt) => {
                  const checked = prepSections.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-2.5 p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                        checked
                          ? 'bg-[var(--accent-wash)] border-[var(--accent-border)]'
                          : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] hover:bg-[var(--surface-secondary)]'
                      }`}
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
                        <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                          {opt.label}
                        </span>
                        <span className="text-[11.5px] text-[var(--text-secondary)]">
                          {opt.hint}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Explicit Questions selection */}
            {prepSections.includes('questions') && (() => {
              const selectableQuestions = questions.filter((q) => q.status !== 'archived');
              const allSelected =
                selectableQuestions.length > 0 &&
                selectableQuestions.every((q) => selectedQuestionIds.includes(q.id));
              return (
                <div className="space-y-2.5 p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Questions for your doctor ({selectedQuestionIds.length} selected)
                    </span>
                    {selectableQuestions.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedQuestionIds(
                            allSelected ? [] : selectableQuestions.map((q) => q.id)
                          )
                        }
                        className="min-h-[36px] px-2 rounded-lg text-[11.5px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                      >
                        {allSelected ? 'Clear all' : 'Select all'}
                      </button>
                    )}
                  </div>
                  {selectableQuestions.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      You have no active questions yet. Add questions in the Questions tab to include them.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {selectableQuestions.map((q) => {
                        const checked = selectedQuestionIds.includes(q.id);
                        return (
                          <label
                            key={q.id}
                            className="flex items-start gap-2.5 min-h-[40px] py-1.5 text-[12.5px] text-[var(--text-primary)] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedQuestionIds((prev) =>
                                  prev.includes(q.id)
                                    ? prev.filter((id) => id !== q.id)
                                    : [...prev, q.id]
                                )
                              }
                              className="mt-0.5 rounded border-[var(--border-subtle)] text-[var(--primary)]"
                            />
                            <span className="min-w-0">
                              <span className="font-medium text-[var(--text-primary)] block">
                                {q.title}
                              </span>
                              {q.status === 'discussed' && (
                                <span className="text-[11px] text-[var(--text-muted)]">
                                  Previously discussed
                                </span>
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Explicit Journal opt-in */}
            {prepSections.includes('personal_notes') && (
              <div className="space-y-2.5 p-4 rounded-2xl bg-[var(--surface-tint)]">
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                  Select private journal notes to include (none selected by default)
                </span>
                {journalEntries.length === 0 ? (
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    You have no journal notes yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {journalEntries.map((j) => (
                      <label
                        key={j.id}
                        className="flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedJournalIds.includes(j.id)}
                          onChange={() =>
                            setSelectedJournalIds((prev) =>
                              prev.includes(j.id)
                                ? prev.filter((id) => id !== j.id)
                                : [...prev, j.id]
                            )
                          }
                        />
                        <span>
                          {j.entry_date}: {j.title}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handlePreviewPrep}
                className="mc-press h-10 px-4 rounded-full bg-[var(--surface-secondary)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                Preview Report
              </button>
              <button
                type="button"
                disabled={prepSaving}
                onClick={handleSavePrep}
                className="mc-press h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <FileCheck className="w-4 h-4" aria-hidden="true" />
                <span>{prepSaving ? 'Saving…' : 'Save Preparation Report'}</span>
              </button>
              {previewPayload && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="mc-press h-10 px-4 rounded-full bg-[var(--surface-secondary)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print / Save PDF</span>
                </button>
              )}
            </div>
          </div>

          {/* Preview (formatted Visit Prep preview kept intact) */}
          {previewPayload && (
            <div className="mc-studio-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
                <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                  Consultation Preparation Preview ({previewPayload.reporting_period_days}-day window)
                </h3>
                <StatusPill tone="neutral">Private preview</StatusPill>
              </div>
              {Object.entries(previewPayload.sections).map(([secKey, secVal]) => (
                <div
                  key={secKey}
                  className="p-4 rounded-2xl bg-[var(--surface-tint)] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                      {formatPrepKeyLabel(secKey)}
                    </span>
                    <StatusPill
                      tone={secVal.source_type === 'system_generated' ? 'info' : 'accent'}
                    >
                      {secVal.source_type === 'system_generated'
                        ? 'System observation'
                        : 'Patient-reported'}
                    </StatusPill>
                  </div>
                  {renderPrepSectionContent(secVal)}
                </div>
              ))}
            </div>
          )}

          {/* Saved Preps + Explicit Share */}
          {savedPreps.length > 0 && (
            <div className="mc-studio-card p-6 space-y-4">
              <h3 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Saved Preparation Reports
              </h3>
              <div className="divide-y divide-[var(--border-hairline)]">
                {savedPreps.map((prep) => (
                  <div
                    key={prep.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="text-[13px]">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {prep.reporting_period_days}-day consultation summary
                      </span>{' '}
                      · Saved {prep.created_at.slice(0, 10)} ·{' '}
                      <span className="text-[var(--text-secondary)]">
                        {prep.shared_with_doctor
                          ? `Shared ${prep.shared_at?.slice(0, 10)}`
                          : 'Private'}
                      </span>
                    </div>
                    {!prep.shared_with_doctor && overview?.linked_doctor && (
                      <button
                        type="button"
                        onClick={() => {
                          setShareConfirmPrepId(prep.id);
                          setShareConsentChecked(false);
                          setShareError(null);
                        }}
                        className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Share with {formatDoctorDisplayName(overview.linked_doctor.name)}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Explicit Share Confirmation Dialog (Shared ModalShell) */}
          <ModalShell
            open={Boolean(shareConfirmPrepId)}
            onClose={() => {
              setShareConfirmPrepId(null);
              setShareConsentChecked(false);
              setShareError(null);
            }}
            title="Confirm Sharing with Your Clinician"
            subtitle="Only the sections and optional notes you selected will be shared."
            icon={<Share2 className="w-4 h-4" aria-hidden="true" />}
            maxWidthClassName="max-w-md"
            footer={
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShareConfirmPrepId(null);
                    setShareConsentChecked(false);
                    setShareError(null);
                  }}
                  className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[12.5px] font-semibold text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!shareConsentChecked || isSharing}
                  onClick={handleConfirmShare}
                  className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold disabled:opacity-40 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  {isSharing ? 'Sharing…' : 'Confirm & Share'}
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              {shareError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl text-[12.5px] font-medium bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)]"
                >
                  {shareError}
                </div>
              )}
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Only the sections and optional notes you selected in this preparation report will be shared with your linked clinician.
              </p>
              <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] text-[12.5px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareConsentChecked}
                  onChange={(e) => setShareConsentChecked(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--border-subtle)] text-[var(--primary)]"
                />
                <span>
                  I have reviewed this preparation report and consent to share it with my clinician.
                </span>
              </label>
            </div>
          </ModalShell>
        </div>
      )}

      {/* 4. MEDS & REMINDERS */}
      {subTab === 'reminders' && (
        <div className="space-y-6">
          {/* If-Then Implementation Intention Habit Anchor */}
          <div className="mc-studio-card p-4 sm:p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Daily Habit Anchor (If-Then Cue)
                </h3>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Pair your medication &amp; check-in with an existing daily routine so it becomes automatic.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                'After morning coffee',
                'With breakfast',
                'After brushing teeth',
                'Before bed',
              ].map((cue) => {
                const savedCue =
                  typeof window !== 'undefined' ? localStorage.getItem('menocare_habit_cue') : null;
                const active = savedCue === cue;
                return (
                  <button
                    key={cue}
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.setItem('menocare_habit_cue', cue);
                      } catch {
                        // ignore
                      }
                      setRemindersSavedMsg(`Anchored: "${cue}"`);
                      window.setTimeout(() => setRemindersSavedMsg(null), 2200);
                    }}
                    className={`mc-press px-3 py-1.5 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                        : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cue}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mc-studio-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Your Medications
              </h2>
              {onOpenMedications && (
                <button
                  type="button"
                  onClick={onOpenMedications}
                  className="min-h-[36px] text-[12.5px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                >
                  Manage in Calendar &amp; Meds
                </button>
              )}
            </div>
            {(overview?.active_medications || []).length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">
                {EMPTY_STATES.medications}
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {overview!.active_medications.map((m) => (
                  <div
                    key={m.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-[13px]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{m.name}</span>
                    <span className="text-[var(--text-secondary)]">
                      {m.dosage} · {m.frequency}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveReminders}
            className="mc-studio-card p-4 sm:p-6 space-y-5"
          >
            <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Reminder Preferences
            </h2>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2.5 min-h-[40px] text-[13px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={apptReminders}
                  onChange={(e) => {
                    remindersDirtyRef.current = true;
                    setApptReminders(e.target.checked);
                  }}
                />
                <span>Remind me about upcoming appointments</span>
              </label>
              <label className="flex items-center gap-2.5 min-h-[40px] text-[13px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkinReminders}
                  onChange={(e) => {
                    remindersDirtyRef.current = true;
                    setCheckinReminders(e.target.checked);
                  }}
                />
                <span>Gentle daily check-in reminder</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="med-rem-time"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Preferred medication reminder time (optional)
                </label>
                <input
                  id="med-rem-time"
                  type="time"
                  value={medReminderTime}
                  onChange={(e) => {
                    remindersDirtyRef.current = true;
                    setMedReminderTime(e.target.value);
                  }}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="med-notes"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Personal medication notes (private)
                </label>
                <input
                  id="med-notes"
                  type="text"
                  maxLength={2000}
                  placeholder="e.g. Take after breakfast"
                  value={medPersonalNotes}
                  onChange={(e) => {
                    remindersDirtyRef.current = true;
                    setMedPersonalNotes(e.target.value);
                  }}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                className="mc-press h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold transition-colors cursor-pointer"
              >
                Save Preferences
              </button>
              {remindersSavedMsg && (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--primary)]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {remindersSavedMsg}
                </span>
              )}
            </div>
          </form>
        </div>
      )}
      </PageTransitionContainer>
    </div>
  );
};
