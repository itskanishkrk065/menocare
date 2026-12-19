import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdaptiveQuestion } from '../../components/patient/InteractiveCheckInModal';

/**
 * The check-in as a series of steps on a phone: every question on its own, then the note,
 * then a review. This file holds the order of the steps and how the patient moves between
 * them; the answers themselves stay in the modal.
 */

/** How long a choice stays visible before the next step slides in. */
export const AUTO_ADVANCE_MS = 350;

export type CheckInStep =
  | { kind: 'question'; question: AdaptiveQuestion; followUp: boolean; number: number }
  | { kind: 'notes' }
  | { kind: 'review' };

/** Daily questions first, then the follow-ups they triggered, then the note and the review. */
export function buildCheckInSteps(base: AdaptiveQuestion[], followUps: AdaptiveQuestion[]): CheckInStep[] {
  return [
    ...base.map((question, index) => ({ kind: 'question' as const, question, followUp: false, number: index + 1 })),
    ...followUps.map((question, index) => ({ kind: 'question' as const, question, followUp: true, number: index + 1 })),
    { kind: 'notes' as const },
    { kind: 'review' as const },
  ];
}

export function stepKey(step: CheckInStep): string {
  return step.kind === 'question' ? `question:${step.question.code}` : step.kind;
}

/** "Skip" while a step has nothing in it, "Next" once it has; null where there is nothing to press. */
export function forwardLabel(step: CheckInStep, isAnswered: (question: AdaptiveQuestion) => boolean): 'Next' | 'Skip' | null {
  if (step.kind === 'review') return null;
  if (step.kind === 'notes') return 'Next';
  return isAnswered(step.question) ? 'Next' : 'Skip';
}

/** Where a question sits in the list, so the review can send the patient back to it. */
export function stepIndexFor(steps: CheckInStep[], code: string): number {
  return steps.findIndex((step) => step.kind === 'question' && step.question.code === code);
}

/**
 * Where a session opens: the first daily question that has no answer yet, so a half-done draft
 * resumes where the patient left off, or the review when everything is already answered.
 */
export function startIndex(steps: CheckInStep[], isAnswered: (question: AdaptiveQuestion) => boolean): number {
  const firstOpen = steps.findIndex((step) => step.kind === 'question' && !step.followUp && !isAnswered(step.question));
  return firstOpen >= 0 ? firstOpen : Math.max(0, steps.length - 1);
}

export function useCheckInStepper(steps: CheckInStep[], active: boolean, isAnswered: (question: AdaptiveQuestion) => boolean) {
  const [index, setIndex] = useState(0);
  const [returnToReview, setReturnToReview] = useState(false);
  const returnRef = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const lastIndexRef = useRef(0);
  lastIndexRef.current = Math.max(0, steps.length - 1);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const isAnsweredRef = useRef(isAnswered);
  isAnsweredRef.current = isAnswered;

  const clearTimer = useCallback(() => {
    if (timer.current !== undefined) {
      window.clearTimeout(timer.current);
      timer.current = undefined;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  // Each session opens where the patient left off (see `startIndex`). A closed or reloading
  // form goes back to the start.
  useEffect(() => {
    clearTimer();
    returnRef.current = false;
    setReturnToReview(false);
    setIndex(active ? startIndex(steps, isAnswered) : 0);
    // Only the moment the steps become active matters: answers changing later must not move the patient.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const leave = useCallback(() => {
    // Back from a question opened off the review returns to the review.
    if (returnRef.current) {
      returnRef.current = false;
      setReturnToReview(false);
      setIndex(lastIndexRef.current);
      return true;
    }
    return false;
  }, []);

  const advance = useCallback(() => {
    clearTimer();
    if (!leave()) setIndex((current) => Math.min(current + 1, lastIndexRef.current));
  }, [clearTimer, leave]);

  const back = useCallback(() => {
    clearTimer();
    if (!leave()) setIndex((current) => Math.max(0, current - 1));
  }, [clearTimer, leave]);

  /** Moves on by itself a moment after a choice. A new choice, or a tap on Back, cancels it. */
  const scheduleAdvance = useCallback(() => {
    clearTimer();
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      advance();
    }, AUTO_ADVANCE_MS);
  }, [advance, clearTimer]);

  /** From the review: open one question to change it, then come straight back. */
  const editFromReview = useCallback(
    (target: number) => {
      clearTimer();
      returnRef.current = true;
      setReturnToReview(true);
      setIndex(Math.max(0, Math.min(target, lastIndexRef.current)));
    },
    [clearTimer]
  );

  /** Starts over the way a fresh open does. */
  const restart = useCallback(() => {
    clearTimer();
    returnRef.current = false;
    setReturnToReview(false);
    setIndex(startIndex(stepsRef.current, isAnsweredRef.current));
  }, [clearTimer]);

  const safeIndex = Math.min(index, lastIndexRef.current);
  const step = steps[safeIndex];

  return {
    index: safeIndex,
    step,
    atReview: step.kind === 'review',
    returnToReview,
    advance,
    back,
    scheduleAdvance,
    editFromReview,
    restart,
  };
}
