import React, { useEffect, useId, useState } from 'react';
import {
  X,
  CheckCircle2,
  HeartPulse,
  ArrowRight,
  ArrowLeft,
  Award,
} from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../shared';

interface MRSAssessmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted?: () => void;
}

interface MRSQuestion {
  code: string;
  domain: 'somato_vegetative' | 'psychological' | 'urogenital';
  domainTitle: string;
  title: string;
  description: string;
}

const MRS_ITEMS: MRSQuestion[] = [
  // Domain 1: Physical Symptoms
  {
    code: 'MRS_01',
    domain: 'somato_vegetative',
    domainTitle: 'Physical Symptoms',
    title: '1. Hot flashes and sweating',
    description: 'Sudden waves of heat across your face, neck, or chest, sweating episodes, or sudden chills.',
  },
  {
    code: 'MRS_02',
    domain: 'somato_vegetative',
    domainTitle: 'Physical Symptoms',
    title: '2. Heart fluttering or racing',
    description: 'Feeling your heart beating rapidly, pounding, fluttering, or skipping a beat unexpectedly.',
  },
  {
    code: 'MRS_03',
    domain: 'somato_vegetative',
    domainTitle: 'Physical Symptoms',
    title: '3. Sleep problems',
    description: 'Trouble falling asleep, waking up frequently during the night, or waking up feeling unrefreshed.',
  },
  {
    code: 'MRS_11',
    domain: 'somato_vegetative',
    domainTitle: 'Physical Symptoms',
    title: '4. Joint and muscle stiffness',
    description: 'Aching, stiffness, or discomfort in your joints (knees, fingers, shoulders) or muscle soreness.',
  },

  // Domain 2: Emotional Wellbeing
  {
    code: 'MRS_04',
    domain: 'psychological',
    domainTitle: 'Emotional Wellbeing',
    title: '5. Feeling down or sad',
    description: 'Feeling unusually low, sad, on the verge of tears, lacking motivation, or emotionally flat.',
  },
  {
    code: 'MRS_05',
    domain: 'psychological',
    domainTitle: 'Emotional Wellbeing',
    title: '6. Irritability and tension',
    description: 'Feeling unusually short-tempered, impatient, nervous, hurried, or easily frustrated.',
  },
  {
    code: 'MRS_06',
    domain: 'psychological',
    domainTitle: 'Emotional Wellbeing',
    title: '7. Anxiety and worry',
    description: 'Inner restlessness, feeling on edge, or experiencing sudden waves of worry or nervousness.',
  },
  {
    code: 'MRS_07',
    domain: 'psychological',
    domainTitle: 'Emotional Wellbeing',
    title: '8. Fatigue and brain fog',
    description: 'Feeling mentally exhausted, forgetful, physically drained, or having unusually low stamina.',
  },

  // Domain 3: Bladder & Intimate Health
  {
    code: 'MRS_08',
    domain: 'urogenital',
    domainTitle: 'Bladder & Intimate Health',
    title: '9. Changes in sexual comfort',
    description: 'Changes in sexual desire, natural lubrication, or comfort during intimacy.',
  },
  {
    code: 'MRS_09',
    domain: 'urogenital',
    domainTitle: 'Bladder & Intimate Health',
    title: '10. Bladder urgency or changes',
    description: 'Needing to pee more urgently or often, waking at night to pee, or accidental bladder leaks.',
  },
  {
    code: 'MRS_10',
    domain: 'urogenital',
    domainTitle: 'Bladder & Intimate Health',
    title: '11. Vaginal dryness or irritation',
    description: 'Feelings of vaginal dryness, stinging, burning, itching, or pain during intimacy.',
  },
];

const SEVERITY_SCALE = [
  { value: 0, label: 'None', shortLabel: 'None', desc: 'Not experienced' },
  { value: 1, label: 'Mild', shortLabel: 'Mild', desc: 'Rare or mild' },
  { value: 2, label: 'Moderate', shortLabel: 'Mod.', desc: 'Noticeable regularly' },
  { value: 3, label: 'Severe', shortLabel: 'Sev.', desc: 'Disrupts daily routine' },
  { value: 4, label: 'Very Severe', shortLabel: 'Max', desc: 'Very intense burden' },
];

const INITIAL_MRS_SCORES: Record<string, number> = {
  MRS_01: 0,
  MRS_02: 0,
  MRS_03: 0,
  MRS_04: 0,
  MRS_05: 0,
  MRS_06: 0,
  MRS_07: 0,
  MRS_08: 0,
  MRS_09: 0,
  MRS_10: 0,
  MRS_11: 0,
};

export const MRSAssessmentModal: React.FC<MRSAssessmentModalProps> = ({
  isOpen,
  onClose,
  onCompleted,
}) => {
  const toast = useToast();
  const titleId = useId();
  const [currentStep, setCurrentStep] = useState<number>(1); // 1 = Physical, 2 = Emotional, 3 = Intimate & Cycle, 4 = Review
  const [scores, setScores] = useState<Record<string, number>>(() => ({ ...INITIAL_MRS_SCORES }));
  const [cycleLengthVariationDays, setCycleLengthVariationDays] = useState<number>(0);
  const [amenorrheaDays, setAmenorrheaDays] = useState<number>(0);
  const [isBilateralOophorectomy, setIsBilateralOophorectomy] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentStep(1);
    setScores({ ...INITIAL_MRS_SCORES });
    setCycleLengthVariationDays(0);
    setAmenorrheaDays(0);
    setIsBilateralOophorectomy(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleScoreChange = (code: string, val: number) => {
    setScores((prev) => ({ ...prev, [code]: val }));
  };

  // Subscore math
  let somaticScore = 0;
  let psychScore = 0;
  let uroScore = 0;

  MRS_ITEMS.forEach((item) => {
    const val = scores[item.code] || 0;
    if (item.domain === 'somato_vegetative') somaticScore += val;
    else if (item.domain === 'psychological') psychScore += val;
    else if (item.domain === 'urogenital') uroScore += val;
  });

  const totalScore = somaticScore + psychScore + uroScore;

  const getSeverityBadge = (total: number) => {
    if (total <= 4) return { label: 'Minimal / Mild Symptoms', color: 'text-[var(--sage-text)] bg-[var(--sage-fill)] border-[var(--accent-border)]' };
    if (total <= 8) return { label: 'Mild Symptoms', color: 'text-[var(--sage-text)] bg-[var(--sage-fill)] border-[var(--accent-border)]' };
    if (total <= 16) return { label: 'Moderate Symptoms', color: 'text-[var(--butter-text)] bg-[var(--butter-fill)] border-[var(--caution-border)]' };
    return { label: 'Significant Symptoms', color: 'text-[var(--blush-text)] bg-[var(--blush-fill)] border-[var(--urgent-border)]' };
  };

  const currentQuestions = MRS_ITEMS.filter((item) => {
    if (currentStep === 1) return item.domain === 'somato_vegetative';
    if (currentStep === 2) return item.domain === 'psychological';
    if (currentStep === 3) return item.domain === 'urogenital';
    return true;
  });

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      await api.submitBaselineMRS({
        responses: scores,
        cycle_length_variation_days: Math.max(0, Math.round(Number(cycleLengthVariationDays) || 0)),
        amenorrhea_days: Math.max(0, Math.round(Number(amenorrheaDays) || 0)),
        is_bilateral_oophorectomy: isBilateralOophorectomy,
      });
      toast.success('Symptom assessment saved');
      if (onCompleted) onCompleted();
      setCurrentStep(4);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit symptom assessment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto mc-animate-fade"
      style={{ backgroundColor: 'var(--scrim-backdrop)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-[var(--card-bg)] rounded-t-3xl sm:rounded-3xl max-w-3xl w-full border-t sm:border border-[var(--border-subtle)] shadow-warm-xl overflow-hidden max-h-[92dvh] sm:max-h-[88dvh] flex flex-col overscroll-contain mc-animate-sheet sm:mc-animate-modal"
      >
        {/* Mobile Swipe / Grab Handle */}
        <div className="sm:hidden w-full pt-3 pb-1 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Header */}
        <div className="p-4 sm:p-6 bg-[var(--surface-tint)] border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id={titleId}
                className="font-sans text-[17px] sm:text-[18px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
              >
                Menopause Symptom Assessment
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-1 sm:line-clamp-none">
                Standard health assessment to understand how symptoms have affected you over the past month.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Step Navigation Ribbon */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-xs shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none overflow-touch">
            {[
              { step: 1, label: 'Physical', shortLabel: 'Physical' },
              { step: 2, label: 'Emotional', shortLabel: 'Mood' },
              { step: 3, label: 'Intimate Health', shortLabel: 'Intimate' },
              { step: 4, label: 'Summary', shortLabel: 'Summary' },
            ].map((s) => {
              const isLockedSummary = s.step === 4 && currentStep < 4;
              const isDisabled = isLockedSummary || currentStep === 4;
              return (
                <button
                  type="button"
                  key={s.step}
                  disabled={isDisabled}
                  aria-disabled={isDisabled}
                  onClick={() => {
                    if (currentStep < 4 && s.step < 4) {
                      setCurrentStep(s.step);
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-[32px] rounded-full whitespace-nowrap shrink-0 transition-colors focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                    currentStep === s.step
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] font-semibold'
                      : currentStep > s.step
                      ? 'bg-[var(--accent-soft)] text-[var(--primary)] font-medium cursor-pointer'
                      : isLockedSummary
                      ? 'text-[var(--text-muted)] bg-[var(--surface-tint)] border border-[var(--border-hairline)] opacity-60 cursor-not-allowed'
                      : 'text-[var(--text-secondary)] bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] cursor-pointer'
                  }`}
                >
                  <span className="tabular-nums">{s.step}.</span>
                  <span className="sm:hidden">{s.shortLabel}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] font-medium tabular-nums shrink-0">
            <span>Score: <strong className="text-[var(--text-primary)] font-semibold">{totalScore} / 44</strong></span>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-6 overflow-y-auto overscroll-contain flex-1">
          {currentStep <= 3 ? (
            <div className="space-y-5">
              <div className="border-b border-[var(--border-hairline)] pb-3">
                <h3 className="font-sans text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  {currentStep === 1
                    ? 'Part 1: Physical Symptoms & Discomfort'
                    : currentStep === 2
                    ? 'Part 2: Emotional Wellbeing & Energy'
                    : 'Part 3: Bladder & Intimate Health'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Rate how noticeable each symptom was over the past 30 days (0 = None to 4 = Very Severe).
                </p>
              </div>

              {/* Questions List */}
              <div className="space-y-4">
                {currentQuestions.map((q) => {
                  const currentScore = scores[q.code] || 0;
                  return (
                    <div
                      key={q.code}
                      className="p-4 bg-[var(--card-bg)] rounded-xl border border-[var(--border-subtle)] space-y-3"
                    >
                      <div>
                        <h4 className="font-sans text-sm font-semibold text-[var(--text-primary)]">{q.title}</h4>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 text-pretty">{q.description}</p>
                      </div>

                      {/* 5-Level Scale Selector */}
                      <div className="grid grid-cols-5 gap-1.5 sm:gap-2 pt-1">
                        {SEVERITY_SCALE.map((s) => {
                          const isSelected = currentScore === s.value;
                          return (
                            <button
                              type="button"
                              key={s.value}
                              aria-pressed={isSelected}
                              onClick={() => handleScoreChange(q.code, s.value)}
                              className={`px-1 py-2.5 sm:p-2.5 min-h-[52px] rounded-xl text-center border transition-colors cursor-pointer flex flex-col items-center justify-center focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                                isSelected
                                  ? 'bg-[var(--accent-soft)] border-[var(--primary)] text-[var(--primary)] font-semibold'
                                  : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
                              }`}
                            >
                              <span className="block sm:hidden text-[10.5px] leading-tight font-medium">{s.shortLabel}</span>
                              <span className="hidden sm:block text-xs leading-tight font-medium">{s.label}</span>
                              <span className="text-xs text-[var(--text-muted)] block mt-0.5 tabular-nums">
                                {s.value}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Cycle & Reproductive History Inputs (Step 3) */}
              {currentStep === 3 && (
                <div className="p-4 sm:p-5 bg-[var(--surface-tint)] rounded-2xl border border-[var(--border-subtle)] space-y-4">
                  <div>
                    <h4 className="font-sans text-sm font-semibold text-[var(--text-primary)]">
                      Cycle &amp; Reproductive Context (STRAW+10 Staging)
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Optional menstrual and surgical history used to keep your transition stage accurate.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="mrs-cycle-variation"
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                      >
                        Cycle length variation (days)
                      </label>
                      <input
                        id="mrs-cycle-variation"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={180}
                        value={cycleLengthVariationDays}
                        onChange={(e) => {
                          const val = e.target.value === '' ? 0 : Math.max(0, Math.min(180, Number(e.target.value)));
                          setCycleLengthVariationDays(Number.isFinite(val) ? val : 0);
                        }}
                        className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                      />
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        Typical difference between consecutive cycle lengths (0 if regular or no cycles).
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="mrs-amenorrhea-days"
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                      >
                        Days since last menstrual period
                      </label>
                      <input
                        id="mrs-amenorrhea-days"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={3650}
                        value={amenorrheaDays}
                        onChange={(e) => {
                          const val = e.target.value === '' ? 0 : Math.max(0, Math.min(3650, Number(e.target.value)));
                          setAmenorrheaDays(Number.isFinite(val) ? val : 0);
                        }}
                        className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                      />
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        Approximate days without a period (0 if currently cycling normally).
                      </p>
                    </div>
                  </div>

                  <label
                    htmlFor="mrs-bilateral-oophorectomy"
                    className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--card-bg)] border border-[var(--border-hairline)] cursor-pointer"
                  >
                    <input
                      id="mrs-bilateral-oophorectomy"
                      type="checkbox"
                      checked={isBilateralOophorectomy}
                      onChange={(e) => setIsBilateralOophorectomy(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)] cursor-pointer"
                    />
                    <span className="text-xs text-[var(--text-primary)] leading-snug">
                      <strong className="font-semibold block">Bilateral oophorectomy (surgical menopause)</strong>
                      <span className="text-[var(--text-secondary)]">
                        Check this only if both ovaries have been surgically removed.
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </div>
          ) : (
            /* Step 4: Summary Screen */
            <div className="space-y-6 text-center py-4">
              <div className="w-12 h-12 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center mx-auto">
                <Award className="w-6 h-6" aria-hidden="true" />
              </div>

              <div className="space-y-2">
                <h3 className="font-sans text-xl font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  Your Assessment is Complete
                </h3>
                <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto text-pretty">
                  Your answers have been securely saved to your health profile and organized for your next consultation with your doctor.
                </p>
              </div>

              {/* Domain Breakdown Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg mx-auto text-left">
                <div className="p-3.5 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)]">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Physical Symptoms</span>
                  <p className="font-sans text-2xl font-semibold tabular-nums text-[var(--primary)] mt-1">{somaticScore} / 16</p>
                </div>
                <div className="p-3.5 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)]">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Emotional Wellbeing</span>
                  <p className="font-sans text-2xl font-semibold tabular-nums text-[var(--powder-blue-strong)] mt-1">{psychScore} / 16</p>
                </div>
                <div className="p-3.5 bg-[var(--surface-tint)] rounded-xl border border-[var(--border-hairline)]">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Intimate Health</span>
                  <p className="font-sans text-2xl font-semibold tabular-nums text-[var(--blush-strong)] mt-1">{uroScore} / 12</p>
                </div>
              </div>

              {/* Composite Severity Badge */}
              <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-semibold tabular-nums ${getSeverityBadge(totalScore).color}`}>
                <span className="w-2 h-2 rounded-full bg-current" aria-hidden="true" />
                <span>Overall Symptom Score: {totalScore} / 44 ({getSeverityBadge(totalScore).label})</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div
          className="px-4 sm:px-5 pt-3.5 sm:pt-4 bg-[var(--surface-tint)] border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0"
          style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {currentStep > 1 && currentStep <= 3 ? (
            <button
              type="button"
              onClick={() => setCurrentStep(currentStep - 1)}
              className="mc-press min-h-[44px] px-4 py-2 rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Previous</span>
              <span className="hidden sm:inline">Section</span>
            </button>
          ) : (
            <div />
          )}

          {currentStep < 3 ? (
            <button
              type="button"
              onClick={() => setCurrentStep(currentStep + 1)}
              className="mc-press min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <span>Next Section</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : currentStep === 3 ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="mc-press min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              {isSubmitting ? (
                <span>Saving Assessment…</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Save Assessment</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="mc-press min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              Return to Dashboard
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
