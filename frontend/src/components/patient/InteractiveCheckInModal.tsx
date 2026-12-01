import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Sparkles,
  Calendar,
} from 'lucide-react';
import { api } from '../../api/client';
import { SymptomVoiceTextInput } from './SymptomVoiceTextInput';

interface InteractiveCheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newAlerts?: any[]) => void;
}

interface AdaptiveQuestion {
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
  { level: 0, label: 'None' },
  { level: 1, label: 'Mild' },
  { level: 2, label: 'Moderate' },
  { level: 3, label: 'Severe' },
  { level: 4, label: 'Very Severe' },
];

const BLEEDING_OPTIONS: { value: 'none' | 'spotting' | 'light' | 'normal' | 'heavy'; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'spotting', label: 'Spotting' },
  { value: 'light', label: 'Light' },
  { value: 'normal', label: 'Moderate' },
  { value: 'heavy', label: 'Heavy' },
];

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

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<string | null>(null);
  const [additionalNotes, setAdditionalNotes] = useState<string>('');

  const openedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    openedAtRef.current = Date.now();
    setError(null);
    setDraftStatus(null);
    setIsLoading(true);

    api
      .getDailyAdaptiveSession()
      .then((res) => {
        if (cancelled) return;
        setSessionId(res.session_id);
        setAssessmentDate(res.assessment_date);
        setQuestions(res.questions || []);
        setAnswers(res.answers || {});
        setIsCompletedSession(Boolean(res.is_completed));
      })
      .catch((err: any) => {
        if (cancelled) return;
        setError(err?.message || 'Unable to load today’s 13-question check-in.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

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

  const answeredBaseCount = useMemo(() => {
    return baseQuestions.filter((q) => {
      const a = answers[q.code];
      if (a === undefined || a === null) return false;
      if (q.input_type === 'categorical_bleeding') {
        return typeof a === 'object' && Boolean(a.bleeding_status);
      }
      return typeof a === 'object' ? a.intensity !== undefined && a.intensity !== null : true;
    }).length;
  }, [baseQuestions, answers]);

  const totalBaseCount = baseQuestions.length || 13;
  const allBaseAnswered = baseQuestions.length === 13 && answeredBaseCount === 13;

  const updateAnswer = async (code: string, value: any, syncDraft: boolean = true) => {
    if (isCompletedSession) return;
    const nextAnswers = { ...answers, [code]: value };
    setAnswers(nextAnswers);
    setError(null);

    if (syncDraft && sessionId) {
      try {
        const res = await api.saveSessionDraft(sessionId, nextAnswers);
        if (res?.questions) {
          setQuestions(res.questions);
        }
      } catch {
        // Non-blocking background draft sync
      }
    }
  };

  const handleSaveDraftAndClose = async () => {
    if (!sessionId || isCompletedSession) {
      onClose();
      return;
    }
    setIsSavingDraft(true);
    try {
      await api.saveSessionDraft(sessionId, answers);
      setDraftStatus('Progress saved. You can resume anytime today.');
      setTimeout(() => onClose(), 500);
    } catch (err: any) {
      setError(err?.message || 'Could not save draft.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;

    if (!allBaseAnswered) {
      setError(
        `Please answer all 13 base questions before submitting (${answeredBaseCount} of ${totalBaseCount} completed).`
      );
      return;
    }

    setIsSubmitting(true);
    setError(null);
    const elapsedSeconds = Math.max(
      10,
      Math.min(3600, Math.round((Date.now() - openedAtRef.current) / 1000))
    );

    try {
      await api.completeAdaptiveSession(sessionId, answers, elapsedSeconds);
      onSuccess([]);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to complete daily check-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const renderQuestionCard = (q: AdaptiveQuestion, idx: number, badgeText: string) => {
    const ans = answers[q.code];

    return (
      <div
        key={q.code}
        className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)]">
                {badgeText} {idx + 1}
              </span>
              <h4 className="text-sm font-semibold text-charcoal">{q.name}</h4>
            </div>
            <p className="text-xs text-charcoal-muted mt-1">{q.prompt_text}</p>
          </div>
        </div>

        {/* 1. Likert 0-4 */}
        {q.input_type === 'likert_0_4' && (
          <div className="space-y-2">
            <div className="grid grid-cols-5 gap-1.5">
              {LIKERT_OPTIONS.map((opt) => {
                const selected =
                  ans && typeof ans === 'object'
                    ? ans.intensity === opt.level
                    : ans === opt.level;
                return (
                  <button
                    key={opt.level}
                    type="button"
                    disabled={isCompletedSession}
                    onClick={() =>
                      updateAnswer(q.code, {
                        ...(typeof ans === 'object' ? ans : {}),
                        intensity: opt.level,
                        frequency_count:
                          typeof ans === 'object' && ans.frequency_count !== undefined
                            ? ans.frequency_count
                            : opt.level > 0
                            ? 1
                            : 0,
                      })
                    }
                    className={`py-2 px-1 rounded-xl border text-center transition-all ${
                      selected
                        ? 'bg-[var(--primary)] text-white border-sage-dark font-semibold shadow-warm-sm'
                        : 'bg-cream text-charcoal border-[var(--card-border)] hover:border-[var(--accent-border)]'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.level}</div>
                    <div className="text-[10px] leading-tight">{opt.label}</div>
                  </button>
                );
              })}
            </div>

            {q.requires_frequency &&
              typeof ans === 'object' &&
              (ans?.intensity ?? 0) > 0 && (
                <div className="flex items-center justify-between pt-1 text-xs text-charcoal-muted">
                  <span>{q.frequency_label || 'Episodes today'}:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isCompletedSession}
                      onClick={() =>
                        updateAnswer(q.code, {
                          ...ans,
                          frequency_count: Math.max(0, (ans.frequency_count || 0) - 1),
                        })
                      }
                      className="w-7 h-7 rounded-lg bg-cream border border-[var(--card-border)] font-bold text-charcoal"
                    >
                      −
                    </button>
                    <span className="w-6 text-center font-semibold text-charcoal tabular-nums">
                      {ans.frequency_count || 0}
                    </span>
                    <button
                      type="button"
                      disabled={isCompletedSession}
                      onClick={() =>
                        updateAnswer(q.code, {
                          ...ans,
                          frequency_count: (ans.frequency_count || 0) + 1,
                        })
                      }
                      className="w-7 h-7 rounded-lg bg-cream border border-[var(--card-border)] font-bold text-charcoal"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
          </div>
        )}

        {/* 2. Categorical Bleeding Status */}
        {q.input_type === 'categorical_bleeding' && (
          <div className="grid grid-cols-5 gap-1.5">
            {BLEEDING_OPTIONS.map((opt) => {
              const selected =
                typeof ans === 'object' && ans?.bleeding_status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isCompletedSession}
                  onClick={() =>
                    updateAnswer(q.code, {
                      bleeding_status: opt.value,
                      intensity: 0,
                    })
                  }
                  className={`py-2 px-1 rounded-xl border text-xs font-medium transition-all ${
                    selected
                      ? 'bg-peach text-white border-peach font-semibold shadow-warm-sm'
                      : 'bg-cream text-charcoal border-[var(--card-border)] hover:border-[var(--peach-accent)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* 3. Adaptive Single Choice */}
        {q.input_type === 'single_choice' && q.options && (
          <div className="flex flex-wrap gap-2">
            {q.options.map((opt) => {
              const selected =
                typeof ans === 'object' ? ans?.text_response === opt : ans === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={isCompletedSession}
                  onClick={() =>
                    updateAnswer(q.code, { text_response: opt, intensity: 0 }, false)
                  }
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium ${
                    selected
                      ? 'bg-teal text-white border-teal font-semibold'
                      : 'bg-cream text-charcoal border-[var(--card-border)]'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        )}

        {/* 4. Adaptive Boolean */}
        {q.input_type === 'boolean' && (
          <div className="flex gap-2">
            {['Yes', 'No'].map((opt) => {
              const selected =
                typeof ans === 'object' ? ans?.text_response === opt : ans === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={isCompletedSession}
                  onClick={() =>
                    updateAnswer(q.code, { text_response: opt, intensity: 0 }, false)
                  }
                  className={`px-4 py-1.5 rounded-xl border text-xs font-medium ${
                    selected
                      ? 'bg-teal text-white border-teal font-semibold'
                      : 'bg-cream text-charcoal border-[var(--card-border)]'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        )}

        {/* 5. Adaptive Free Text */}
        {q.input_type === 'text' && (
          <input
            type="text"
            disabled={isCompletedSession}
            value={typeof ans === 'object' ? ans?.text_response || '' : ans || ''}
            onChange={(e) =>
              updateAnswer(q.code, { text_response: e.target.value, intensity: 0 }, false)
            }
            placeholder="Describe briefly..."
            className="w-full px-3 py-2 rounded-xl bg-cream border border-[var(--card-border)] text-xs text-charcoal focus:outline-none focus:border-sage-dark"
          />
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] bg-charcoal/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-cream rounded-t-[28px] sm:rounded-[24px] max-w-3xl w-full border-t sm:border border-[var(--card-border)] shadow-warm-lg overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-[var(--surface-secondary)] border-b border-[var(--card-border)] flex items-center justify-between shrink-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-charcoal">
                Daily Check-In
              </h2>
              {assessmentDate && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-charcoal-muted bg-cream px-2 py-0.5 rounded-full border border-[var(--card-border)]">
                  <Calendar className="w-3 h-3" />
                  <span>{assessmentDate}</span>
                </span>
              )}
              {isCompletedSession && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] bg-[var(--accent-soft)] px-2.5 py-0.5 rounded-full border border-[var(--accent-border)]">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Completed</span>
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-[var(--primary)]">
              Daily check-in: {answeredBaseCount} of {totalBaseCount} base questions completed
              {adaptiveQuestions.length > 0
                ? ` (+ ${adaptiveQuestions.length} follow-up)`
                : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily check-in"
            className="p-2 rounded-xl hover:bg-[var(--surface-hover)] text-charcoal-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-charcoal-muted">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
              <span>Loading your 13-question daily assignment...</span>
            </div>
          ) : (
            <>
              {error && (
                <div className="p-3 rounded-xl bg-[var(--peach-fill)] border border-[var(--peach-accent)] flex items-center gap-2 text-xs text-charcoal">
                  <AlertCircle className="w-4 h-4 text-peach shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {draftStatus && (
                <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--primary)] font-medium">
                  {draftStatus}
                </div>
              )}

              {/* Section 1: 7 Fixed Core Questions */}
              <section className="space-y-3" aria-label="Daily Core Questions">
                <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-2">
                  <div>
                    <h3 className="font-serif text-base font-semibold text-charcoal">
                      1. Daily Core Questions ({coreQuestions.length})
                    </h3>
                    <p className="text-[11px] text-charcoal-muted">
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
                <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-2">
                  <div>
                    <h3 className="font-serif text-base font-semibold text-charcoal">
                      2. Today&apos;s Rotating Questions ({rotatingQuestions.length})
                    </h3>
                    <p className="text-[11px] text-charcoal-muted">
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
              {adaptiveQuestions.length > 0 && (
                <section className="space-y-3" aria-label="Follow-up Questions">
                  <div className="flex items-center gap-2 border-b border-[var(--card-border)] pb-2">
                    <Sparkles className="w-4 h-4 text-teal" />
                    <div>
                      <h3 className="font-serif text-base font-semibold text-charcoal">
                        3. Adaptive Follow-Up Questions ({adaptiveQuestions.length})
                      </h3>
                      <p className="text-[11px] text-charcoal-muted">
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
              )}

              {/* Optional Free-Text / Voice Additional Symptoms */}
              <section className="space-y-2 pt-2 border-t border-[var(--card-border)]">
                <h3 className="font-serif text-sm font-semibold text-charcoal">
                  Additional Symptoms or Notes (Optional)
                </h3>
                <SymptomVoiceTextInput
                  onConfirmed={() => {}}
                />
                <textarea
                  disabled={isCompletedSession}
                  value={additionalNotes}
                  onChange={(e) => setAdditionalNotes(e.target.value)}
                  rows={2}
                  placeholder="Optional notes for your doctor..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-charcoal focus:outline-none focus:border-sage-dark"
                />
              </section>
            </>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-[var(--card-border)] flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={isSavingDraft || isSubmitting}
              onClick={handleSaveDraftAndClose}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-charcoal border border-[var(--card-border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isCompletedSession ? 'Close' : 'Save & Resume Later'}</span>
            </button>

            {!isCompletedSession && (
              <button
                type="submit"
                disabled={isSubmitting || isLoading}
                className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  allBaseAnswered
                    ? 'bg-[var(--primary)] hover:bg-[var(--accent-dark)] text-white shadow-warm-sm'
                    : 'bg-[var(--surface-secondary)] text-charcoal-muted cursor-not-allowed'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Complete Check-In ({answeredBaseCount}/{totalBaseCount})
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
