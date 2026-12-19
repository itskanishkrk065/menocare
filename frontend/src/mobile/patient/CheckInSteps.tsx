import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, ChevronDown, ChevronRight, ChevronUp, Minus, Plus } from 'lucide-react';
import { AnimatedAccordion, NumberOdometer, useMotionReduced } from '../../components/shared';
import { SymptomVoiceTextInput } from '../../components/patient/SymptomVoiceTextInput';
import type { AdaptiveQuestion } from '../../components/patient/InteractiveCheckInModal';
import { useHaptics } from '../controls';
import { FIELD_CONTROL_CLASS } from './ui';
import { nextBleedingAnswer, nextChoiceAnswer, nextLikertAnswer, nextTextAnswer, steppedFrequencyAnswer } from './checkInAnswers';
import { stepIndexFor, stepKey, type CheckInStep } from './CheckInStepper';
import '../mobile-patient.css';

/** The option lists and severity colours of the desktop form, passed in so both stay identical. */
export interface CheckInOptionPack {
  likert: { level: number; label: string }[];
  bleeding: { value: string; label: string }[];
  severity: Record<number, { pillBg: string; pillBorder: string; pillText: string }>;
}

export interface CheckInPhoneStepsProps {
  step: CheckInStep;
  index: number;
  steps: CheckInStep[];
  baseCount: number;
  followUpCount: number;
  answeredBaseCount: number;
  totalBaseCount: number;
  answers: Record<string, any>;
  isEditable: boolean;
  isReadOnly: boolean;
  /** True while a question opened from the review is showing; Back and Next then return to it. */
  returnToReview: boolean;
  onScheduleAdvance: () => void;
  onEditFromReview: (index: number) => void;
  /** The modal's own `updateAnswer`. */
  onAnswer: (code: string, value: any, syncDraft?: boolean) => void;
  isQuestionAnswered: (question: AdaptiveQuestion) => boolean;
  additionalNotes: string;
  onNotesChange: (next: string) => void;
  onSymptomsConfirmed: (confirmed: any[]) => void;
  options: CheckInOptionPack;
}

const TITLE_ID = 'mc-checkin-step-title';

function likertLevel(answer: any): number | null {
  if (answer && typeof answer === 'object') return typeof answer.intensity === 'number' ? answer.intensity : null;
  return typeof answer === 'number' ? answer : null;
}

/** What a patient chose, in words, for the review list. */
export function describeAnswer(question: AdaptiveQuestion, answer: any, options: CheckInOptionPack): string {
  if (question.input_type === 'likert_0_4') {
    const level = likertLevel(answer);
    if (level === null) return 'Not answered';
    const label = options.likert.find((option) => option.level === level)?.label ?? String(level);
    const count = answer && typeof answer === 'object' ? answer.frequency_count ?? answer.frequency : undefined;
    return question.requires_frequency && level > 0 && typeof count === 'number'
      ? `${label} · ${question.frequency_label || 'Episodes'}: ${count}`
      : label;
  }
  if (question.input_type === 'categorical_bleeding') {
    const status = answer && typeof answer === 'object' ? answer.bleeding_status : typeof answer === 'string' ? answer : null;
    if (!status) return 'Not answered';
    return options.bleeding.find((option) => option.value === status)?.label ?? status;
  }
  const text = answer && typeof answer === 'object' ? answer.text_response : answer;
  return typeof text === 'string' && text.trim() ? text.trim() : 'Not answered';
}

/* ---------------------------------------------------------------------------------------------- */
/* Small pieces                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

const ProgressLine: React.FC<{ left: string; right?: string; value: number; label: string }> = ({ left, right, value, label }) => {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">{left}</span>
        {right ? <span className="text-[13px] font-medium text-[var(--text-secondary)]">{right}</span> : null}
      </div>
      <div className="mc-mob-ck-track mt-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        <div className="mc-mob-ck-track__fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

const ChoiceButton: React.FC<{
  leading?: React.ReactNode;
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  className?: string;
  style?: React.CSSProperties;
}> = ({ leading, label, selected, disabled, onPress, className = '', style }) => (
  <button
    type="button"
    className={`mc-mob-ck-choice ${className}`}
    style={style}
    aria-pressed={selected}
    data-selected={selected}
    disabled={disabled}
    onClick={() => {
      if (disabled) return;
      onPress();
    }}
  >
    {leading !== undefined && leading !== null ? <span className="mc-mob-ck-choice__level">{leading}</span> : null}
    <span className="flex-1 min-w-0">{label}</span>
    <Check className="mc-mob-ck-choice__check w-5 h-5" strokeWidth={3} aria-hidden="true" />
  </button>
);

const FILLED = { background: 'var(--primary)', borderColor: 'var(--primary)', color: 'var(--text-on-accent)' } as const;

/* ---------------------------------------------------------------------------------------------- */
/* One question                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

const QuestionStep: React.FC<CheckInPhoneStepsProps & { step: Extract<CheckInStep, { kind: 'question' }> }> = (props) => {
  const { step, answers, isEditable, isQuestionAnswered, options } = props;
  const vibrate = useHaptics();
  const q = step.question;
  const ans = answers[q.code];
  const level = q.input_type === 'likert_0_4' ? likertLevel(ans) : null;
  // A rating above none on a counted symptom waits for the number of episodes.
  const waitsForCount = q.input_type === 'likert_0_4' && Boolean(q.requires_frequency) && (level ?? 0) > 0;

  /** Records a choice and, unless the answer has a follow-up of its own, moves on by itself. */
  const choose = (value: any, autoAdvance = true, syncDraft = true) => {
    if (!isEditable) return;
    vibrate('light');
    props.onAnswer(q.code, value, syncDraft);
    if (autoAdvance) props.onScheduleAdvance();
  };

  return (
    <div>
      <ProgressLine
        left={step.followUp ? `Follow-up ${step.number} of ${props.followUpCount}` : `${step.number} of ${props.baseCount}`}
        right={step.followUp ? 'Optional' : 'Daily questions'}
        value={step.followUp ? 1 : step.number / Math.max(1, props.baseCount)}
        label={step.followUp ? `Follow-up ${step.number} of ${props.followUpCount}` : `Question ${step.number} of ${props.baseCount}`}
      />

      <h3 className="text-[15px] font-semibold text-[var(--primary)] m-0 mt-5">{q.name}</h3>
      <p id={TITLE_ID} className="font-serif text-[25px] leading-[1.22] font-medium text-[var(--text-primary)] m-0 mt-1">
        {q.prompt_text}
      </p>

      {q.input_type === 'likert_0_4' ? (
        <div className="mt-5 space-y-2" role="group" aria-label={q.name}>
          {options.likert.map((option) => {
            const selected = level === option.level;
            const severity = options.severity[option.level] ?? options.severity[0];
            return (
              <ChoiceButton
                key={option.level}
                leading={option.level}
                label={option.label}
                selected={selected}
                disabled={!isEditable}
                onPress={() => choose(nextLikertAnswer(ans, option.level), !(q.requires_frequency && option.level > 0))}
                className="mc-mob-ck-choice--likert"
                style={selected ? { background: severity.pillBg, borderColor: severity.pillBorder, color: severity.pillText } : undefined}
              />
            );
          })}
        </div>
      ) : null}

      {waitsForCount ? (
        <div className="mc-mob-ck-freq mt-4" role="group" aria-label={q.frequency_label || 'Episodes today'}>
          <span className="text-[15px] font-semibold text-[var(--text-primary)]">{q.frequency_label || 'Episodes today'}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="mc-mob-ck-stepbtn"
              disabled={!isEditable}
              aria-label={`Decrease ${q.frequency_label || 'episodes'}`}
              onClick={() => {
                vibrate('light');
                props.onAnswer(q.code, steppedFrequencyAnswer(ans, -1));
              }}
            >
              <Minus className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="min-w-[40px] text-center text-[22px] font-semibold tabular-nums text-[var(--text-primary)]">
              <NumberOdometer value={ans?.frequency_count || 0} />
            </span>
            <button
              type="button"
              className="mc-mob-ck-stepbtn"
              disabled={!isEditable}
              aria-label={`Increase ${q.frequency_label || 'episodes'}`}
              onClick={() => {
                vibrate('light');
                props.onAnswer(q.code, steppedFrequencyAnswer(ans, 1));
              }}
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
      {waitsForCount ? (
        <p className="text-[13px] text-[var(--text-secondary)] mt-3 mb-0">Change the number if you need to, then tap Next.</p>
      ) : null}

      {q.input_type === 'categorical_bleeding' ? (
        <div className="mt-5 space-y-2" role="group" aria-label={q.name}>
          {options.bleeding.map((option) => (
            <ChoiceButton
              key={option.value}
              label={option.label}
              selected={ans?.bleeding_status === option.value}
              disabled={!isEditable}
              onPress={() => choose(nextBleedingAnswer(option.value))}
              style={ans?.bleeding_status === option.value ? FILLED : undefined}
            />
          ))}
        </div>
      ) : null}

      {q.input_type === 'single_choice' && q.options ? (
        <div className="mt-5 space-y-2" role="group" aria-label={q.name}>
          {q.options.map((option) => (
            <ChoiceButton
              key={option}
              label={option}
              selected={ans?.text_response === option}
              disabled={!isEditable}
              onPress={() => choose(nextChoiceAnswer(option), true, false)}
              style={ans?.text_response === option ? FILLED : undefined}
            />
          ))}
        </div>
      ) : null}

      {q.input_type === 'boolean' ? (
        <div className="mt-5 grid grid-cols-2 gap-2.5" role="group" aria-label={q.name}>
          {['Yes', 'No'].map((option) => (
            <ChoiceButton
              key={option}
              label={option}
              selected={ans?.text_response === option}
              disabled={!isEditable}
              onPress={() => choose(nextChoiceAnswer(option), true, false)}
              className="justify-center"
              style={ans?.text_response === option ? FILLED : undefined}
            />
          ))}
        </div>
      ) : null}

      {q.input_type === 'text' ? (
        <div className="mt-5">
          <input
            type="text"
            className={`${FIELD_CONTROL_CLASS} text-[17px]`}
            disabled={!isEditable}
            aria-labelledby={TITLE_ID}
            value={ans && typeof ans === 'object' ? ans.text_response || '' : typeof ans === 'string' ? ans : ''}
            onChange={(event) => {
              if (!isEditable) return;
              props.onAnswer(q.code, nextTextAnswer(event.target.value), false);
            }}
            placeholder="Describe briefly…"
          />
          <p className="text-[13px] text-[var(--text-secondary)] mt-3 mb-0">Tap Next when you have written it, or Skip to leave it blank.</p>
        </div>
      ) : null}
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* The note                                                                                        */
/* ---------------------------------------------------------------------------------------------- */

const NotesStep: React.FC<CheckInPhoneStepsProps> = (props) => {
  const [voiceOpen, setVoiceOpen] = useState(false);
  return (
    <div>
      <ProgressLine left="Almost done" right="Optional" value={1} label="Optional note" />
      <h3 id={TITLE_ID} className="font-serif text-[25px] leading-[1.22] font-medium text-[var(--text-primary)] m-0 mt-5">
        Anything else to note?
      </h3>
      <p className="text-[14px] leading-snug text-[var(--text-secondary)] mt-2 mb-0">In your own words, for your doctor. You can leave this blank.</p>

      {!props.isReadOnly ? (
        <div className="mt-4">
          <button
            type="button"
            className="w-full min-h-[44px] flex items-center justify-between gap-3 text-[14px] font-semibold text-[var(--text-primary)]"
            aria-expanded={voiceOpen}
            onClick={() => setVoiceOpen((value) => !value)}
          >
            <span>Describe symptoms in your own words</span>
            {voiceOpen ? <ChevronUp className="w-[18px] h-[18px]" aria-hidden="true" /> : <ChevronDown className="w-[18px] h-[18px]" aria-hidden="true" />}
          </button>
          <AnimatedAccordion isOpen={voiceOpen}>
            <div className="pt-2 pb-1">
              <SymptomVoiceTextInput disabled={!props.isEditable} onConfirmed={props.onSymptomsConfirmed} />
            </div>
          </AnimatedAccordion>
        </div>
      ) : null}

      <label htmlFor="mc-checkin-notes" className="block text-[13px] font-semibold text-[var(--text-secondary)] mt-5 mb-1.5">
        Note for your doctor
      </label>
      <textarea
        id="mc-checkin-notes"
        rows={5}
        disabled={props.isReadOnly}
        value={props.additionalNotes}
        onChange={(event) => props.onNotesChange(event.target.value)}
        placeholder={props.isReadOnly ? 'No additional notes were added for this check-in.' : 'Optional notes for your doctor...'}
        className={`${FIELD_CONTROL_CLASS} text-[17px] leading-snug resize-none`}
      />
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Review                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

const ReviewRow: React.FC<{
  name: string;
  value: string;
  unanswered: boolean;
  optional?: boolean;
  editable: boolean;
  onPress: () => void;
}> = ({ name, value, unanswered, optional, editable, onPress }) => {
  const body = (
    <>
      <span className="mc-mob-row__text">
        <span className="mc-mob-row__title">{name}</span>
        {unanswered ? <span className="mc-mob-row__subtitle">{optional ? 'Optional · not answered' : 'Needs an answer'}</span> : null}
      </span>
      <span
        className={`ml-auto max-w-[52%] text-right text-[14px] leading-snug ${unanswered && !optional ? 'font-semibold text-[var(--blush-text)]' : 'text-[var(--text-secondary)]'}`}
      >
        {value}
      </span>
      {editable ? <ChevronRight className="w-[18px] h-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : null}
    </>
  );
  const classes = 'mc-mob-row gap-3 py-3';
  if (!editable) return <div className={classes}>{body}</div>;
  return (
    <button type="button" className={`${classes} mc-mob-row--tap`} onClick={onPress}>
      {body}
    </button>
  );
};

const ReviewStep: React.FC<CheckInPhoneStepsProps> = (props) => {
  const vibrate = useHaptics();
  const { steps, answers, isQuestionAnswered, options } = props;
  const base = useMemo(() => steps.filter((step): step is Extract<CheckInStep, { kind: 'question' }> => step.kind === 'question' && !step.followUp), [steps]);
  const followUps = useMemo(() => steps.filter((step): step is Extract<CheckInStep, { kind: 'question' }> => step.kind === 'question' && step.followUp), [steps]);

  const open = (code: string) => {
    vibrate('light');
    props.onEditFromReview(stepIndexFor(steps, code));
  };

  return (
    <div>
      <ProgressLine
        left={`${props.answeredBaseCount} of ${props.totalBaseCount} answered`}
        right="Review"
        value={props.totalBaseCount > 0 ? props.answeredBaseCount / props.totalBaseCount : 0}
        label={`${props.answeredBaseCount} of ${props.totalBaseCount} questions answered`}
      />
      <h3 id={TITLE_ID} className="font-serif text-[25px] leading-[1.22] font-medium text-[var(--text-primary)] m-0 mt-5">
        Check your answers
      </h3>
      <p className="text-[14px] leading-snug text-[var(--text-secondary)] mt-1.5 mb-0">
        {props.isReadOnly ? 'This is what you saved today.' : props.returnToReview ? 'Change the answer, or go back, to return here.' : 'Tap anything you want to change.'}
      </p>

      <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)] mt-4">
        {base.map((step) => {
          const answered = isQuestionAnswered(step.question);
          return (
            <ReviewRow
              key={step.question.code}
              name={step.question.name}
              value={describeAnswer(step.question, answers[step.question.code], options)}
              unanswered={!answered}
              editable={!props.isReadOnly}
              onPress={() => open(step.question.code)}
            />
          );
        })}
      </div>

      {followUps.length > 0 ? (
        <>
          <h4 className="text-[13px] font-semibold text-[var(--text-muted)] mt-5 mb-2 px-1">Follow-ups</h4>
          <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)]">
            {followUps.map((step) => (
              <ReviewRow
                key={step.question.code}
                name={step.question.name}
                value={describeAnswer(step.question, answers[step.question.code], options)}
                unanswered={!isQuestionAnswered(step.question)}
                optional
                editable={!props.isReadOnly}
                onPress={() => open(step.question.code)}
              />
            ))}
          </div>
        </>
      ) : null}

      <h4 className="text-[13px] font-semibold text-[var(--text-muted)] mt-5 mb-2 px-1">Note</h4>
      <div className="mc-mob-card overflow-hidden">
        <ReviewRow
          name="Anything else to note"
          value={props.additionalNotes.trim() ? props.additionalNotes.trim() : 'Not added'}
          unanswered={false}
          editable={!props.isReadOnly}
          onPress={() => {
            vibrate('light');
            props.onEditFromReview(steps.length - 2);
          }}
        />
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* The step container                                                                              */
/* ---------------------------------------------------------------------------------------------- */

/**
 * One step of the check-in on a phone. It holds no answers of its own: every choice goes
 * straight to the modal's `updateAnswer`, and the modal decides when the next step comes.
 */
export const CheckInPhoneSteps: React.FC<CheckInPhoneStepsProps> = (props) => {
  const reduced = useMotionReduced();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const seenIndex = useRef(props.index);
  const direction = props.index >= seenIndex.current ? 1 : -1;
  seenIndex.current = props.index;
  const key = stepKey(props.step);

  // Each new step starts at the top and takes focus, so a screen reader reads the question.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    rootRef.current?.scrollIntoView({ block: 'start' });
  }, [key]);

  return (
    <div ref={rootRef} tabIndex={-1} className="mc-mob-ck outline-none" role="group" aria-labelledby={TITLE_ID}>
      <motion.div
        key={key}
        initial={reduced ? { opacity: 0.6 } : { opacity: 0.5, x: direction * 18 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: reduced ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        {props.step.kind === 'question' ? (
          <QuestionStep {...props} step={props.step} />
        ) : props.step.kind === 'notes' ? (
          <NotesStep {...props} />
        ) : (
          <ReviewStep {...props} />
        )}
      </motion.div>
    </div>
  );
};
