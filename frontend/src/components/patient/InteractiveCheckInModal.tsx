import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  ClipboardCheck,
  Calendar,
  Pencil,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { api } from '../../api/client';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';
import { motion } from 'framer-motion';
import { SymptomVoiceTextInput } from './SymptomVoiceTextInput';
import {
  AnimatedAccordion,
  AnimatedCheckmark,
  AnimatedOverlay,
  BotanicalGoalCelebration,
  NumberOdometer,
  TOGGLE_SPRING,
  useMotionReduced,
} from '../shared';
import { useIsMobile } from '../../mobile/useIsMobile';
import { CheckInPhoneSteps } from '../../mobile/patient/CheckInSteps';
import { buildCheckInSteps, forwardLabel, useCheckInStepper, type CheckInStep } from '../../mobile/patient/CheckInStepper';
import {
  nextBleedingAnswer,
  nextChoiceAnswer,
  nextLikertAnswer,
  nextTextAnswer,
  steppedFrequencyAnswer,
} from '../../mobile/patient/checkInAnswers';
import { PrimaryButton, SecondaryButton } from '../../mobile/patient/ui';

const LIKERT_SEVERITY_STYLES: Record<
  number,
  { pillBg: string; pillBorder: string; pillText: string; trackColor: string; cardBorder: string }
> = {
  0: {
    pillBg: 'var(--accent-soft)',
    pillBorder: 'var(--accent-border)',
    pillText: 'var(--primary)',
    trackColor: 'var(--primary)',
    cardBorder: 'var(--primary)',
  },
  1: {
    pillBg: 'var(--sage-fill)',
    pillBorder: 'var(--accent-border)',
    pillText: 'var(--sage-text)',
    trackColor: 'var(--sage-strong)',
    cardBorder: 'var(--sage-strong)',
  },
  2: {
    pillBg: 'var(--butter-fill)',
    pillBorder: 'var(--caution-border)',
    pillText: 'var(--butter-text)',
    trackColor: 'var(--butter-strong)',
    cardBorder: 'var(--butter-strong)',
  },
  3: {
    pillBg: 'var(--peach-fill)',
    pillBorder: 'var(--urgent-border)',
    pillText: 'var(--blush-text)',
    trackColor: 'var(--peach-accent)',
    cardBorder: 'var(--peach-accent)',
  },
  4: {
    pillBg: 'var(--blush-fill)',
    pillBorder: 'var(--urgent-border)',
    pillText: 'var(--blush-text)',
    trackColor: 'var(--blush-strong)',
    cardBorder: 'var(--blush-strong)',
  },
};

interface InteractiveCheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newAlerts?: any[]) => void;
}

/** One question of the adaptive session, as the session API sends it (also read by the phone steps). */
export interface AdaptiveQuestion {
  code: string;
  category: 'core' | 'rotating' | 'adaptive';
  domain?: string;
  name: string;
  prompt_text: string;
  input_type: 'likert_0_4' | 'categorical_bleeding' | 'text' | 'single_choice' | 'boolean';
  requires_frequency?: boolean;
  frequency_label?: string;
  options?: string[];
  is_required?: boolean;
}

const LIKERT_OPTIONS = [
  { level: 0, label: 'None', shortLabel: 'None' },
  { level: 1, label: 'Mild', shortLabel: 'Mild' },
  { level: 2, label: 'Moderate', shortLabel: 'Mod.' },
  { level: 3, label: 'Severe', shortLabel: 'Sev.' },
  { level: 4, label: 'Very Severe', shortLabel: 'Max' },
];

const BLEEDING_OPTIONS: { value: 'none' | 'spotting' | 'light' | 'normal' | 'heavy'; label: string; shortLabel: string }[] = [
  { value: 'none', label: 'None', shortLabel: 'None' },
  { value: 'spotting', label: 'Spotting', shortLabel: 'Spot' },
  { value: 'light', label: 'Light', shortLabel: 'Light' },
  { value: 'normal', label: 'Moderate', shortLabel: 'Mod.' },
  { value: 'heavy', label: 'Heavy', shortLabel: 'Heavy' },
];

/**
 * Internal key the adaptive-session API reads from `final_answers` to resolve the optional
 * session-level note. Sending it (even when empty) makes "Update Check-In" honour a note the
 * patient cleared instead of falling back to an older saved draft note.
 */
const SESSION_NOTES_KEY = '_additional_notes';

/** The step list while the questions are not shown as steps (desktop, or nothing loaded yet). */
const NO_STEPS: CheckInStep[] = [{ kind: 'review' }];

export const InteractiveCheckInModal: React.FC<InteractiveCheckInModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [assessmentDate, setAssessmentDate] = useState<string>('');
  const [questions, setQuestions] = useState<AdaptiveQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [isCompletedSession, setIsCompletedSession] = useState<boolean>(false);
  // Explicit opt-in switch that turns a completed check-in back into an editable update form
  const [isEditingCompleted, setIsEditingCompleted] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
  const [hasPendingDraftSaves, setHasPendingDraftSaves] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showCelebration, setShowCelebration] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<string | null>(null);
  const [additionalNotes, setAdditionalNotes] = useState<string>('');
  const reduced = useMotionReduced();
  // On a phone the form becomes steps, one question at a time (see mobile/patient/CheckInSteps).
  const isPhone = useIsMobile();

  const openedAtRef = useRef<number>(Date.now());
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // Latest-value refs so serialized draft saves always persist the newest answers/notes
  const answersRef = useRef<Record<string, any>>({});
  const notesRef = useRef<string>('');
  const sessionIdRef = useRef<string | null>(null);
  const sessionCompletedRef = useRef<boolean>(false);
  const loadSeqRef = useRef<number>(0);

  // Serialized draft-save queue (one request in flight; newer changes coalesce into a re-save)
  const draftInFlightRef = useRef<boolean>(false);
  const draftDirtyRef = useRef<boolean>(false);
  const draftFlushPromiseRef = useRef<Promise<boolean>>(Promise.resolve(true));
  // Notes value last persisted to (or loaded from) the server — drives the debounced notes save
  const syncedNotesRef = useRef<string>('');

  sessionIdRef.current = sessionId;
  sessionCompletedRef.current = isCompletedSession;

  const isReadOnly = isCompletedSession && !isEditingCompleted;
  const isEditable = !isLoading && !isReadOnly && !isSubmitting;

  // Lock body scroll and dismiss the modal with the Escape key (dialog semantics)
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  const loadSession = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setError(null);
    setDraftStatus(null);
    setIsEditingCompleted(false);
    setIsLoading(true);
    setQuestions([]);
    setAnswers({});
    answersRef.current = {};
    openedAtRef.current = Date.now();

    try {
      // Always ask for the patient's local calendar day so non-UTC midnight check-ins
      // match the same "today" the overview uses for has_checked_in_today.
      const res = await api.getDailyAdaptiveSession(getLocalTodayISO());
      if (seq !== loadSeqRef.current) return;
      setSessionId(res.session_id);
      sessionIdRef.current = res.session_id;
      setAssessmentDate(res.assessment_date);
      setQuestions(res.questions || []);
      setAnswers(res.answers || {});
      answersRef.current = res.answers || {};
      const completed = Boolean(res.is_completed) || res.status === 'completed';
      setIsCompletedSession(completed);
      sessionCompletedRef.current = completed;
      const savedNotes = typeof res.additional_notes === 'string' ? res.additional_notes : '';
      setAdditionalNotes(savedNotes);
      notesRef.current = savedNotes;
      syncedNotesRef.current = savedNotes;
    } catch (err: any) {
      if (seq !== loadSeqRef.current) return;
      setError(err?.message || 'Unable to load today’s 13-question check-in.');
    } finally {
      if (seq === loadSeqRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    (async () => {
      // If a draft save from the previous open is still in flight, let it settle first so the
      // fresh load never shows answers older than what the patient last tapped.
      if (draftInFlightRef.current) {
        draftDirtyRef.current = false;
        await draftFlushPromiseRef.current.catch(() => true);
      }
      if (cancelled) return;
      setHasPendingDraftSaves(false);
      setIsSubmitting(false);
      setIsSavingDraft(false);
      void loadSession();
    })();

    return () => {
      // Ignore any late response from this open
      cancelled = true;
      loadSeqRef.current += 1;
    };
  }, [isOpen, loadSession]);

  /**
   * Runs the serialized draft flush. Only one request is ever in flight; if the patient
   * taps again while it is running the change is flagged and re-saved afterwards, so rapid
   * Likert taps can never overwrite newer answers out of order.
   */
  const runDraftFlush = useCallback(async (): Promise<boolean> => {
    const sid = sessionIdRef.current;
    if (!sid) return false;
    draftInFlightRef.current = true;
    setHasPendingDraftSaves(true);
    let ok = true;

    try {
      do {
        draftDirtyRef.current = false;
        const notesAtFlush = notesRef.current;
        try {
          // Full snapshot of the newest answers + the session-level note (sent as its own field
          // so an emptied note also clears the stored draft note).
          const res = await api.saveAdaptiveDraft(sid, answersRef.current, notesAtFlush);
          syncedNotesRef.current = notesAtFlush;
          if (Array.isArray(res?.questions)) {
            // Adaptive follow-ups are recalculated server-side from the latest answers
            setQuestions(res.questions);
          }
        } catch {
          // Non-blocking background draft sync; the newest state is re-sent on the next change
          ok = false;
        }
      } while (draftDirtyRef.current);
    } finally {
      draftInFlightRef.current = false;
      setHasPendingDraftSaves(false);
    }
    return ok;
  }, []);

  const queueDraftSave = useCallback((): Promise<boolean> => {
    // Completed sessions reject draft writes; edits are sent as one update on submit instead
    if (!sessionIdRef.current || sessionCompletedRef.current) return Promise.resolve(true);
    if (draftInFlightRef.current) {
      draftDirtyRef.current = true;
      return draftFlushPromiseRef.current;
    }
    const flushPromise = runDraftFlush();
    draftFlushPromiseRef.current = flushPromise;
    return flushPromise;
  }, [runDraftFlush]);

  // Debounced draft save for the free-text note so it survives an accidental dismiss just like
  // Likert taps do (answer changes queue their own save inside `updateAnswer`).
  useEffect(() => {
    if (!isOpen || !isEditable || isCompletedSession) return;
    if (notesRef.current === syncedNotesRef.current) return;
    const timer = setTimeout(() => {
      void queueDraftSave();
    }, 600);
    return () => clearTimeout(timer);
  }, [additionalNotes, isOpen, isEditable, isCompletedSession, queueDraftSave]);

  const coreQuestions = useMemo(
    () => questions.filter((q) => q.category === 'core'),
    [questions]
  );
  const rotatingQuestions = useMemo(
    () => questions.filter((q) => q.category === 'rotating'),
    [questions]
  );
  const adaptiveQuestions = useMemo(
    () => questions.filter((q) => q.category === 'adaptive'),
    [questions]
  );

  const baseQuestions = useMemo(
    () => [...coreQuestions, ...rotatingQuestions],
    [coreQuestions, rotatingQuestions]
  );

  const isQuestionAnswered = useCallback(
    (q: AdaptiveQuestion) => {
      const a = answers[q.code];
      if (a === undefined || a === null) return false;
      if (q.input_type === 'categorical_bleeding') {
        return typeof a === 'object' && Boolean(a.bleeding_status);
      }
      if (q.input_type === 'single_choice' || q.input_type === 'boolean' || q.input_type === 'text') {
        const txt = typeof a === 'object' ? a.text_response : a;
        return typeof txt === 'string' && txt.trim().length > 0;
      }
      return typeof a === 'object' ? a.intensity !== undefined && a.intensity !== null : true;
    },
    [answers]
  );

  const answeredBaseCount = useMemo(() => {
    return baseQuestions.filter((q) => isQuestionAnswered(q)).length;
  }, [baseQuestions, isQuestionAnswered]);

  const totalBaseCount = baseQuestions.length || 13;
  const allBaseAnswered = baseQuestions.length === 13 && answeredBaseCount === 13;

  const phoneSteps = useMemo<CheckInStep[]>(
    () => (isPhone ? buildCheckInSteps(baseQuestions, adaptiveQuestions) : NO_STEPS),
    [isPhone, baseQuestions, adaptiveQuestions]
  );
  const stepper = useCheckInStepper(
    phoneSteps,
    isPhone && isOpen && questions.length > 0 && !isLoading && !isReadOnly,
    isQuestionAnswered
  );
  const phoneAtReview = stepper.atReview || isReadOnly;

  const updateAnswer = (code: string, value: any, syncDraft: boolean = true) => {
    if (!isEditable) return;
    const nextAnswers = { ...answersRef.current, [code]: value };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    setError(null);
    setDraftStatus(null);

    if (syncDraft) {
      void queueDraftSave();
    }
  };

  const updateNotes = (next: string) => {
    notesRef.current = next;
    setAdditionalNotes(next);
  };

  const handleStartEditing = () => {
    setIsEditingCompleted(true);
    setError(null);
    setDraftStatus(null);
    openedAtRef.current = Date.now();
    stepper.restart();
    bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Confirmed symptoms from the voice/text describer are appended to the note, once. */
  const handleSymptomsConfirmed = (confirmed: any[]) => {
    if (isReadOnly) return;
    if (!Array.isArray(confirmed) || confirmed.length === 0) return;
    const labels = Array.from(
      new Set(
        confirmed
          .map((item: any) =>
            typeof item === 'string'
              ? item.trim()
              : String(item?.category_name || item?.name || item?.label || item?.category_code || '').trim()
          )
          .filter(Boolean)
      )
    );
    if (labels.length === 0) return;
    const summaryLine = `Confirmed symptoms: ${labels.join(', ')}`;
    updateNotes((() => {
      const trimmed = notesRef.current.trim();
      if (!trimmed) return summaryLine;
      if (trimmed.includes(summaryLine)) return notesRef.current;
      return `${trimmed}\n${summaryLine}`;
    })());
  };

  const handleDiscardEditing = () => {
    // Reload the saved session so partially edited answers never linger
    void loadSession();
  };

  const handleSaveDraftAndClose = async () => {
    if (!sessionId || !isEditable) {
      onClose();
      return;
    }
    setIsSavingDraft(true);
    setError(null);
    try {
      const ok = await queueDraftSave();
      if (!ok) {
        setError('Could not save your progress right now. Please try again.');
        return;
      }
      setDraftStatus('Progress saved. You can resume anytime today.');
      setTimeout(() => onClose(), 450);
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId || !isEditable) return;

    if (!allBaseAnswered) {
      setError(
        `Please answer all 13 base questions before submitting (${answeredBaseCount} of ${totalBaseCount} completed).`
      );
      // On a phone the review is a long list: go straight to the first question without an answer.
      if (isPhone) {
        const firstOpen = phoneSteps.findIndex(
          (step) => step.kind === 'question' && !step.followUp && !isQuestionAnswered(step.question)
        );
        if (firstOpen >= 0) stepper.editFromReview(firstOpen);
      }
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const elapsedSeconds = Math.max(
      10,
      Math.min(3600, Math.round((Date.now() - openedAtRef.current) / 1000))
    );

    try {
      // Let an in-flight draft write finish first so it can never land after the completed session
      if (draftInFlightRef.current) {
        draftDirtyRef.current = false;
        await draftFlushPromiseRef.current.catch(() => true);
      }

      const res = await api.completeAdaptiveSession(
        sessionId,
        { ...answersRef.current, [SESSION_NOTES_KEY]: notesRef.current },
        elapsedSeconds,
        notesRef.current.trim() || undefined
      );
      onSuccess(res?.new_alerts_triggered || []);
      setShowCelebration(true);
      window.setTimeout(() => {
        setShowCelebration(false);
        onClose();
      }, reduced ? 120 : 1250);
    } catch (err: any) {
      setError(err?.message || 'Failed to complete daily check-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderQuestionCard = (q: AdaptiveQuestion, idx: number, badgeText: string) => {
    const ans = answers[q.code];
    const isAnswered = isQuestionAnswered(q);
    const likertLevel: number | null =
      q.input_type === 'likert_0_4'
        ? ans && typeof ans === 'object' && typeof ans.intensity === 'number'
          ? ans.intensity
          : typeof ans === 'number'
          ? ans
          : null
        : null;
    const sevStyle = likertLevel !== null ? LIKERT_SEVERITY_STYLES[likertLevel] ?? LIKERT_SEVERITY_STYLES[0] : null;

    return (
      <motion.div
        key={q.code}
        layout={!reduced}
        className="p-3.5 sm:p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border transition-colors ${
                  isAnswered
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                    : 'bg-[var(--accent-soft)] text-[var(--primary)] border-[var(--accent-border)]'
                }`}
              >
                {isAnswered && <AnimatedCheckmark size={10} />}
                <span>
                  {badgeText} {idx + 1}
                </span>
              </span>
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">{q.name}</h4>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{q.prompt_text}</p>
          </div>
        </div>

        {/* 1. Likert 0-4 */}
        {q.input_type === 'likert_0_4' && (
          <div className="space-y-2">
            <div className="grid grid-cols-5 gap-1.5">
              {LIKERT_OPTIONS.map((opt) => {
                const selected = likertLevel === opt.level;
                const levelStyle = LIKERT_SEVERITY_STYLES[opt.level] ?? LIKERT_SEVERITY_STYLES[0];
                return (
                  <motion.button
                    key={opt.level}
                    type="button"
                    disabled={!isEditable}
                    aria-pressed={selected}
                    whileTap={!isEditable || reduced ? undefined : { scale: 0.94 }}
                    onClick={() => {
                      updateAnswer(q.code, nextLikertAnswer(ans, opt.level));
                    }}
                    className={`relative px-1 py-2.5 min-h-[48px] rounded-xl border text-center flex flex-col items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:cursor-default ${
                      selected
                        ? 'border-transparent font-semibold'
                        : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[var(--accent-border)]'
                    }`}
                    style={selected ? { color: levelStyle.pillText } : undefined}
                  >
                    {selected && (
                      <motion.span
                        layoutId={`likert-${q.code}`}
                        transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl border shadow-warm-sm"
                        style={{
                          backgroundColor: levelStyle.pillBg,
                          borderColor: levelStyle.pillBorder,
                        }}
                      />
                    )}
                    <span className="relative z-10 text-xs font-bold tabular-nums">{opt.level}</span>
                    <span className="relative z-10 text-[10.5px] sm:text-[11px] leading-tight break-words">
                      <span className="sm:hidden">{opt.shortLabel}</span>
                      <span className="hidden sm:inline">{opt.label}</span>
                    </span>
                  </motion.button>
                );
              })}
            </div>

            <AnimatedAccordion
              isOpen={Boolean(
                q.requires_frequency &&
                  typeof ans === 'object' &&
                  ans !== null &&
                  (ans?.intensity ?? 0) > 0
              )}
            >
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-[var(--text-secondary)]">
                <span>{q.frequency_label || 'Episodes today'}:</span>
                <div className="flex items-center gap-2">
                  <motion.button
                    type="button"
                    disabled={!isEditable}
                    whileTap={!isEditable || reduced ? undefined : { scale: 0.9 }}
                    aria-label={`Decrease ${q.frequency_label || 'episodes'}`}
                    onClick={() =>
                      updateAnswer(q.code, steppedFrequencyAnswer(ans, -1))
                    }
                    className="min-w-[36px] min-h-[36px] sm:min-w-[30px] sm:min-h-[30px] rounded-lg bg-[var(--card-bg)] border border-[var(--border-subtle)] font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-default"
                  >
                    −
                  </motion.button>
                  <span className="min-w-[28px] text-center font-semibold text-[var(--text-primary)] tabular-nums">
                    <NumberOdometer value={ans?.frequency_count || 0} />
                  </span>
                  <motion.button
                    type="button"
                    disabled={!isEditable}
                    whileTap={!isEditable || reduced ? undefined : { scale: 0.9 }}
                    aria-label={`Increase ${q.frequency_label || 'episodes'}`}
                    onClick={() =>
                      updateAnswer(q.code, steppedFrequencyAnswer(ans, 1))
                    }
                    className="min-w-[36px] min-h-[36px] sm:min-w-[30px] sm:min-h-[30px] rounded-lg bg-[var(--card-bg)] border border-[var(--border-subtle)] font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-default"
                  >
                    +
                  </motion.button>
                </div>
              </div>
            </AnimatedAccordion>
          </div>
        )}

        {/* 2. Categorical Bleeding Status */}
        {q.input_type === 'categorical_bleeding' && (
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={q.name}>
            {BLEEDING_OPTIONS.map((opt) => {
              const selected =
                typeof ans === 'object' && ans !== null && ans?.bleeding_status === opt.value;
              return (
                <motion.button
                  key={opt.value}
                  type="button"
                  disabled={!isEditable}
                  aria-pressed={selected}
                  whileTap={!isEditable || reduced ? undefined : { scale: 0.94 }}
                  onClick={() => {
                    updateAnswer(q.code, nextBleedingAnswer(opt.value));
                  }}
                  className={`relative px-1 py-2.5 min-h-[48px] rounded-xl border text-[10.5px] sm:text-xs leading-tight font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:cursor-default ${
                    selected
                      ? 'text-[var(--text-on-accent)] border-transparent font-semibold'
                      : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`bleeding-${q.code}`}
                      transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl bg-[var(--primary)] border border-[var(--primary)] shadow-warm-sm"
                    />
                  )}
                  <span className="relative z-10 sm:hidden">{opt.shortLabel}</span>
                  <span className="relative z-10 hidden sm:inline">{opt.label}</span>
                </motion.button>
              );
            })}
          </div>
        )}

        {/* 3. Adaptive Single Choice */}
        {q.input_type === 'single_choice' && q.options && (
          <div className="flex flex-wrap gap-2">
            {q.options.map((opt) => {
              const selected =
                typeof ans === 'object' && ans !== null
                  ? ans?.text_response === opt
                  : ans === opt;
              return (
                <motion.button
                  key={opt}
                  type="button"
                  disabled={!isEditable}
                  aria-pressed={selected}
                  whileTap={!isEditable || reduced ? undefined : { scale: 0.95 }}
                  onClick={() =>
                    updateAnswer(q.code, nextChoiceAnswer(opt), false)
                  }
                  className={`relative min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${
                    selected
                      ? 'text-[var(--text-on-accent)] border-transparent font-semibold'
                      : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`choice-${q.code}`}
                      transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl bg-[var(--primary)] border border-[var(--primary)] shadow-warm-sm"
                    />
                  )}
                  <span className="relative z-10">{opt}</span>
                </motion.button>
              );
            })}
          </div>
        )}

        {/* 4. Adaptive Boolean */}
        {q.input_type === 'boolean' && (
          <div className="flex gap-2">
            {['Yes', 'No'].map((opt) => {
              const selected =
                typeof ans === 'object' && ans !== null
                  ? ans?.text_response === opt
                  : ans === opt;
              return (
                <motion.button
                  key={opt}
                  type="button"
                  disabled={!isEditable}
                  aria-pressed={selected}
                  whileTap={!isEditable || reduced ? undefined : { scale: 0.95 }}
                  onClick={() =>
                    updateAnswer(q.code, nextChoiceAnswer(opt), false)
                  }
                  className={`relative min-h-[40px] px-5 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${
                    selected
                      ? 'text-[var(--text-on-accent)] border-transparent font-semibold'
                      : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`bool-${q.code}`}
                      transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl bg-[var(--primary)] border border-[var(--primary)] shadow-warm-sm"
                    />
                  )}
                  <span className="relative z-10">{opt}</span>
                </motion.button>
              );
            })}
          </div>
        )}

        {/* 5. Adaptive Free Text */}
        {q.input_type === 'text' && (
          <input
            type="text"
            disabled={!isEditable}
            value={typeof ans === 'object' && ans !== null ? ans?.text_response || '' : ans || ''}
            onChange={(e) =>
              updateAnswer(q.code, nextTextAnswer(e.target.value), false)
            }
            placeholder={isReadOnly ? 'Not provided' : 'Describe briefly...'}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:cursor-default"
          />
        )}
    </motion.div>
    );
  };

  const footerSecondaryButton = (() => {
    if (isReadOnly) {
      return (
        <button
          key="close"
          type="button"
          onClick={onClose}
          className="mc-press min-h-[44px] flex-none px-4 py-2.5 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] whitespace-nowrap"
        >
          <span>Close</span>
        </button>
      );
    }
    if (isCompletedSession) {
      return (
        <button
          key="discard"
          type="button"
          disabled={isSubmitting}
          onClick={handleDiscardEditing}
          className="mc-press min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] whitespace-nowrap"
        >
          <span className="sm:hidden">Discard</span>
          <span className="hidden sm:inline">Discard Changes</span>
        </button>
      );
    }
    return (
      <button
        key="save"
        type="button"
        disabled={isSavingDraft || isSubmitting}
        onClick={handleSaveDraftAndClose}
        className="mc-press min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] whitespace-nowrap"
      >
        {isSavingDraft ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span className="sm:hidden">{isSavingDraft ? 'Saving…' : 'Save & Exit'}</span>
        <span className="hidden sm:inline">{isSavingDraft ? 'Saving…' : 'Save & Resume Later'}</span>
      </button>
    );
  })();

  const footerPrimaryButton = isReadOnly ? (
    <button
      key="edit"
      type="button"
      onClick={handleStartEditing}
      className="mc-press min-h-[44px] flex-1 sm:flex-none px-4 sm:px-5 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold shadow-warm-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] whitespace-nowrap"
    >
      <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Edit Today&apos;s Answers</span>
    </button>
  ) : (
    <button
      key="submit"
      type="submit"
      disabled={isSubmitting || isLoading}
      className={`mc-press min-h-[44px] flex-1 sm:flex-none px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors tabular-nums focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
        allBaseAnswered
          ? 'bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] shadow-warm-sm cursor-pointer'
          : 'bg-[var(--surface-secondary)] text-[var(--text-muted)] border border-[var(--border-hairline)] cursor-not-allowed'
      }`}
    >
      {isSubmitting ? (
        <>
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          <span>Saving…</span>
        </>
      ) : (
        <>
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="sm:hidden">
            {isCompletedSession ? `Update (${answeredBaseCount}/${totalBaseCount})` : `Complete (${answeredBaseCount}/${totalBaseCount})`}
          </span>
          <span className="hidden sm:inline">
            {isCompletedSession
              ? `Update Check-In (${answeredBaseCount}/${totalBaseCount})`
              : `Complete Check-In (${answeredBaseCount}/${totalBaseCount})`}
          </span>
        </>
      )}
    </button>
  );

  return (
    <AnimatedOverlay
      open={isOpen}
      onClose={onClose}
      variant="modal"
      zIndexClassName="z-[70]"
      backdropClassName="backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      ariaLabelledBy="daily-checkin-modal-title"
      panelClassName="bg-[var(--card-bg)] rounded-t-3xl sm:rounded-3xl max-w-3xl w-full border-t sm:border border-[var(--border-subtle)] shadow-warm-xl overflow-hidden max-h-[92dvh] sm:max-h-[88dvh] flex flex-col overscroll-contain"
    >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <div className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 sm:p-5 bg-[var(--surface-tint)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="daily-checkin-modal-title"
                className="font-sans text-lg sm:text-xl font-semibold text-[var(--text-primary)] tracking-[-0.01em]"
              >
                Daily Check-In
              </h2>
              {assessmentDate && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)] bg-[var(--card-bg)] px-2 py-0.5 rounded-full border border-[var(--border-subtle)] tabular-nums">
                  <Calendar className="w-3 h-3" aria-hidden="true" />
                  <span>{assessmentDate}</span>
                </span>
              )}
              {isCompletedSession && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] bg-[var(--accent-soft)] px-2.5 py-0.5 rounded-full border border-[var(--accent-border)]">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  <span>{isEditingCompleted ? 'Updating' : 'Completed'}</span>
                </span>
              )}
            </div>
            {/* On a phone each step shows its own progress line */}
            {!isLoading && !isPhone && (
              <div className="space-y-1.5 pt-0.5">
                <p className="text-xs font-semibold text-[var(--primary)] tabular-nums inline-flex items-center gap-1.5 flex-wrap">
                  {answeredBaseCount === totalBaseCount && totalBaseCount > 0 && (
                    <AnimatedCheckmark size={14} />
                  )}
                  <span>
                    Daily check-in: <NumberOdometer value={answeredBaseCount} /> of {totalBaseCount} base questions completed
                    {adaptiveQuestions.length > 0
                      ? ` (+ ${adaptiveQuestions.length} follow-up)`
                      : ''}
                    {hasPendingDraftSaves
                      ? ' · Saving progress…'
                      : totalBaseCount > 0
                      ? answeredBaseCount === totalBaseCount
                        ? ' · All set to save'
                        : answeredBaseCount >= Math.max(totalBaseCount - 2, 1)
                        ? ' · Almost done'
                        : answeredBaseCount >= Math.ceil(totalBaseCount / 2)
                        ? ' · Halfway there'
                        : answeredBaseCount > 0
                        ? ' · Steady start'
                        : ' · Quick 1-min check-in'
                      : ''}
                  </span>
                </p>
                <div className="h-1.5 w-full max-w-xs rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300 ease-out"
                    style={{
                      width: `${totalBaseCount > 0 ? Math.min(100, Math.round((answeredBaseCount / totalBaseCount) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily check-in"
            className="min-w-[40px] min-h-[40px] -mr-1 p-2 rounded-full hover:bg-[var(--surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Form Container: Scrollable Body + Pinned Footer */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div
            ref={bodyRef}
            className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5 sm:space-y-6"
          >
            {showCelebration ? (
              <BotanicalGoalCelebration
                size="hero"
                title={isCompletedSession ? 'Check-in updated' : 'Check-in saved'}
                subtitle="Your symptom trajectory and clinical summary have been updated."
              />
            ) : isLoading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" aria-hidden="true" />
                <span>Loading your 13-question daily assignment…</span>
              </div>
            ) : questions.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] flex items-center gap-2 text-xs text-[var(--blush-text)]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void loadSession()}
                  className="mc-press min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-2 shadow-warm-sm transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Try again</span>
                </button>
              </div>
            ) : (
              <>
                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] flex items-center gap-2 text-xs text-[var(--blush-text)]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {draftStatus && (
                  <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--primary)] font-medium">
                    {draftStatus}
                  </div>
                )}

                {/* Completed-session notice: read-only summary or explicit update mode.
                    On a phone it sits on the review step only, so a question keeps the whole screen. */}
                {isCompletedSession && (!isPhone || phoneAtReview) && (
                  <div
                    role="status"
                    className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isEditingCompleted
                        ? 'bg-[var(--accent-wash)] border-[var(--accent-border)]'
                        : 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 text-xs text-[var(--text-primary)] min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] flex items-center justify-center shrink-0 mt-0.5">
                        <AnimatedCheckmark size={12} />
                      </span>
                      <span className="leading-relaxed">
                        {isEditingCompleted ? (
                          <>
                            <strong>Updating today&apos;s answers.</strong> Your changes are saved when you tap
                            &ldquo;Update&rdquo; below.
                          </>
                        ) : (
                          <>
                            <strong>Today&apos;s check-in is saved.</strong> This is a read-only summary of your
                            answers — tap &ldquo;Edit Today&apos;s Answers&rdquo; to change anything.
                          </>
                        )}
                      </span>
                    </div>
                    {isEditingCompleted && (
                      <button
                        type="button"
                        onClick={handleDiscardEditing}
                        disabled={isSubmitting}
                        className="min-h-[36px] self-start sm:self-auto px-3 py-1.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        Cancel editing
                      </button>
                    )}
                  </div>
                )}

                {isPhone ? (
                  <CheckInPhoneSteps
                    /* A saved check-in opens on its summary; the steps start once the patient chooses to edit. */
                    step={isReadOnly ? NO_STEPS[0] : stepper.step}
                    index={stepper.index}
                    steps={phoneSteps}
                    baseCount={baseQuestions.length}
                    followUpCount={adaptiveQuestions.length}
                    answeredBaseCount={answeredBaseCount}
                    totalBaseCount={totalBaseCount}
                    answers={answers}
                    isEditable={isEditable}
                    isReadOnly={isReadOnly}
                    returnToReview={stepper.returnToReview}
                    onScheduleAdvance={stepper.scheduleAdvance}
                    onEditFromReview={stepper.editFromReview}
                    onAnswer={updateAnswer}
                    isQuestionAnswered={isQuestionAnswered}
                    additionalNotes={additionalNotes}
                    onNotesChange={updateNotes}
                    onSymptomsConfirmed={handleSymptomsConfirmed}
                    options={{ likert: LIKERT_OPTIONS, bleeding: BLEEDING_OPTIONS, severity: LIKERT_SEVERITY_STYLES }}
                  />
                ) : (
                <>
                {/* Section 1: 7 Fixed Core Questions */}
                <section className="space-y-3" aria-label="Daily Core Questions">
                  <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                    <div>
                      <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                        1. Daily Core Questions ({coreQuestions.length})
                      </h3>
                      <p className="text-[11.5px] text-[var(--text-secondary)]">
                        Asked every day to track your core symptom levels and cycle status.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {coreQuestions.map((q, idx) => renderQuestionCard(q, idx, 'Core'))}
                  </div>
                </section>

                {/* Section 2: 6 Today's Rotating Questions */}
                <section className="space-y-3" aria-label="Today's Rotating Questions">
                  <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                    <div>
                      <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                        2. Today&apos;s Rotating Questions ({rotatingQuestions.length})
                      </h3>
                      <p className="text-[11.5px] text-[var(--text-secondary)]">
                        Assigned from your cycle rotation so all symptom areas are covered fairly over time.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {rotatingQuestions.map((q, idx) =>
                      renderQuestionCard(q, idx, 'Rotating')
                    )}
                  </div>
                </section>

                {/* Section 3: Additive Adaptive Follow-Ups & Additional Symptoms */}
                <AnimatedAccordion isOpen={adaptiveQuestions.length > 0}>
                  <section className="space-y-3" aria-label="Follow-up Questions">
                    <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] pb-2">
                      <ClipboardCheck className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <div>
                        <h3 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                          3. Adaptive Follow-Up Questions ({adaptiveQuestions.length})
                        </h3>
                        <p className="text-[11.5px] text-[var(--text-secondary)]">
                          Triggered by your ratings above for extra clinical context.
                        </p>
                      </div>
                    </div>
                    <div className="space-y-3">
                      {adaptiveQuestions.map((q, idx) =>
                        renderQuestionCard(q, idx, 'Follow-up')
                      )}
                    </div>
                  </section>
                </AnimatedAccordion>

                {/* Optional Free-Text / Voice Additional Symptoms */}
                <section className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                  <h3 className="font-sans text-[14px] font-semibold text-[var(--text-primary)]">
                    Additional Symptoms or Notes (Optional)
                  </h3>
                  {/* Hidden while viewing a completed read-only summary; reappears when editing */}
                  {!isReadOnly && (
                    <SymptomVoiceTextInput
                      disabled={isReadOnly}
                      onConfirmed={handleSymptomsConfirmed}
                    />
                  )}
                  <textarea
                    disabled={isReadOnly}
                    value={additionalNotes}
                    onChange={(e) => updateNotes(e.target.value)}
                    rows={2}
                    placeholder={
                      isReadOnly
                        ? 'No additional notes were added for this check-in.'
                        : 'Optional notes for your doctor...'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:cursor-default"
                  />
                </section>
                </>
                )}
              </>
            )}
          </div>

          {/* Pinned Footer Actions — single compact flex row on mobile */}
          {!isLoading && (
            <div
              className="px-4 sm:px-6 pt-2.5 sm:pt-3.5 bg-[var(--surface-tint)] border-t border-[var(--border-hairline)] flex flex-row items-center justify-between gap-2 shrink-0"
              style={{ paddingBottom: 'calc(0.625rem + env(safe-area-inset-bottom, 0px))' }}
            >
              {isPhone && !phoneAtReview ? (
                /* One question at a time: Back (or Save & Exit on the first) and Next, or Skip while empty. */
                <>
                  {stepper.index === 0 ? (
                    footerSecondaryButton
                  ) : (
                    <SecondaryButton onClick={stepper.back} aria-label={stepper.returnToReview ? 'Back to the review' : 'Back to the previous question'}>
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      Back
                    </SecondaryButton>
                  )}
                  {forwardLabel(stepper.step, isQuestionAnswered) === 'Skip' ? (
                    <SecondaryButton className="flex-1" onClick={stepper.advance}>
                      Skip
                    </SecondaryButton>
                  ) : (
                    <PrimaryButton className="flex-1" onClick={stepper.advance}>
                      Next
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </PrimaryButton>
                  )}
                </>
              ) : (
                <>
                  {footerSecondaryButton}
                  {footerPrimaryButton}
                </>
              )}
            </div>
          )}
        </form>
    </AnimatedOverlay>
  );
};
