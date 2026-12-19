import React from 'react';
import { AlertTriangle, Check, ChevronRight, Clock, Info, MessageSquare, RotateCcw, X } from 'lucide-react';
import type { InsightStatus } from '../../utils/insightsStore';
import { actionIcon } from '../../components/patient/PatientNextActionsCard';
import { Button, Chip, IconLabelButton, strings } from '../kit';
import { STATUS_LABEL, tidyStepText, type PatternEntry, type StepEntry } from './insightsModel';
import { sentenceCase } from './ui';

/**
 * Patterns and next steps, as compact cards: a name, a way into the explanation, and the
 * actions the desktop has (done, dismissed, discuss with the doctor). The explanation itself
 * lives in `PatternDetail` and `StepDetail`, opened in a sheet or inline.
 */

const S = strings.insights;

const EARLIER_TONE: Record<InsightStatus, 'neutral' | 'mild'> = { active: 'mild', done: 'neutral', snoozed: 'neutral', dismissed: 'neutral' };

const ICON_BADGE = (tint: string, ink: string): React.CSSProperties => ({ background: tint, color: ink });

/* ---------------------------------------------------------------------------------------------- */
/* Patterns                                                                                        */
/* ---------------------------------------------------------------------------------------------- */

export const PatternCard: React.FC<{
  entry: PatternEntry;
  onWhy: () => void;
  onDiscuss: () => void;
  onStatus: (status: InsightStatus) => void;
}> = ({ entry, onWhy, onDiscuss, onStatus }) => (
  <div
    className="mc-mob-card p-3"
    style={{ background: entry.urgent ? 'var(--mc-kit-blush-fill)' : 'var(--card-bg)', borderColor: 'transparent' }}
    role="group"
    aria-label={entry.name}
  >
    <button type="button" className="flex items-center gap-3 w-full text-left" onClick={onWhy} aria-label={`${entry.name}. ${S.why}`}>
      <span
        className="w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0"
        style={ICON_BADGE(entry.urgent ? 'var(--mc-kit-blush-fill)' : 'var(--mc-kit-sand-fill)', entry.urgent ? 'var(--mc-kit-blush-ink)' : 'var(--mc-kit-sand-ink)')}
        aria-hidden="true"
      >
        <AlertTriangle className="w-[20px] h-[20px]" strokeWidth={2.4} />
      </span>
      <span className="flex-1 min-w-0 text-[16px] font-semibold leading-snug text-[var(--text-primary)]">{sentenceCase(entry.name)}</span>
      <ChevronRight className="w-[18px] h-[18px] text-[var(--text-muted)] shrink-0" aria-hidden="true" />
    </button>
    <div className="flex flex-wrap items-center gap-2 mt-2 pl-[52px]">
      <Button variant="secondary" icon={MessageSquare} onClick={onDiscuss}>
        {S.discuss}
      </Button>
      <IconLabelButton icon={Check} label={S.done} onClick={() => onStatus('done')} />
      <IconLabelButton icon={X} label={S.dismiss} onClick={() => onStatus('dismissed')} />
    </div>
  </div>
);

export const PatternDetail: React.FC<{
  entry: PatternEntry;
  onDiscuss: () => void;
  onStatus: (status: InsightStatus) => void;
  /** Runs after an action, so a sheet can close or an inline panel can fold away. */
  onAfter?: () => void;
}> = ({ entry, onDiscuss, onStatus, onAfter }) => (
  <div className="mc-kit-stack">
    <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{entry.copy.body}</p>
    <div>
      <div className="text-[14px] font-semibold text-[var(--text-secondary)]">{S.sheet.whatThisMeans}</div>
      <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0 mt-1">{entry.copy.whySeeing}</p>
    </div>
    <div>
      <div className="text-[14px] font-semibold text-[var(--text-secondary)]">{S.sheet.whatToDo}</div>
      <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0 mt-1">{entry.copy.nextStep}</p>
    </div>
    <span className="mc-kit-secondary">{S.sheet.notDiagnosis}</span>
    <Button
      block
      icon={MessageSquare}
      onClick={() => {
        onDiscuss();
        onAfter?.();
      }}
    >
      {S.discuss}
    </Button>
    <div className="grid grid-cols-2 gap-2">
      <Button
        block
        variant="secondary"
        icon={Check}
        onClick={() => {
          onStatus('done');
          onAfter?.();
        }}
      >
        {S.done}
      </Button>
      <Button
        block
        variant="quiet"
        icon={X}
        onClick={() => {
          onStatus('dismissed');
          onAfter?.();
        }}
      >
        {S.dismiss}
      </Button>
    </div>
  </div>
);

/* ---------------------------------------------------------------------------------------------- */
/* Next steps                                                                                      */
/* ---------------------------------------------------------------------------------------------- */

/** One step as a row: its icon, what to do, a way into the details, and the action on a tap. */
export const StepRow: React.FC<{ step: StepEntry; onOpen: () => void; onWhy: () => void; canTrigger: boolean }> = ({
  step,
  onOpen,
  onWhy,
  canTrigger,
}) => {
  const Icon = actionIcon(step.act.id);
  return (
    <div className="flex items-center gap-3 px-3 py-2" role="group" aria-label={step.act.title}>
      <span className="w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0" style={ICON_BADGE('var(--mc-kit-sand-fill)', 'var(--mc-kit-sand-ink)')} aria-hidden="true">
        <Icon className="w-[20px] h-[20px]" strokeWidth={2.4} />
      </span>
      <button
        type="button"
        className="flex-1 min-w-0 text-left text-[16px] font-semibold leading-snug text-[var(--text-primary)] py-2"
        onClick={canTrigger ? onOpen : onWhy}
      >
        {step.act.title}
      </button>
      <IconLabelButton icon={Info} label={S.why} onClick={onWhy} />
      {canTrigger ? <ChevronRight className="w-[18px] h-[18px] text-[var(--text-muted)] shrink-0" aria-hidden="true" /> : null}
    </div>
  );
};

export const StepDetail: React.FC<{
  step: StepEntry;
  onTrigger: () => void;
  canTrigger: boolean;
  onStatus: (status: InsightStatus) => void;
  onAfter?: () => void;
}> = ({ step, onTrigger, canTrigger, onStatus, onAfter }) => (
  <div className="mc-kit-stack">
    <p className="text-[16px] leading-relaxed text-[var(--text-primary)] m-0">{tidyStepText(step.act.description)}</p>
    {canTrigger ? (
      <Button
        block
        onClick={() => {
          onTrigger();
          onAfter?.();
        }}
      >
        {step.act.action_label}
      </Button>
    ) : null}
    <div className="grid grid-cols-2 gap-2">
      <Button
        block
        variant="secondary"
        icon={Check}
        onClick={() => {
          onStatus('done');
          onAfter?.();
        }}
      >
        {S.done}
      </Button>
      <Button
        block
        variant="quiet"
        icon={Clock}
        onClick={() => {
          onStatus('snoozed');
          onAfter?.();
        }}
      >
        {S.later}
      </Button>
    </div>
  </div>
);

/* ---------------------------------------------------------------------------------------------- */
/* Earlier patterns and steps                                                                      */
/* ---------------------------------------------------------------------------------------------- */

/** What was set aside earlier, each with its way back. */
export const EarlierDetail: React.FC<{
  patterns: PatternEntry[];
  steps: StepEntry[];
  onPatternStatus: (entry: PatternEntry, status: InsightStatus) => void;
  onStepStatus: (step: StepEntry, status: InsightStatus) => void;
}> = ({ patterns, steps, onPatternStatus, onStepStatus }) => (
  <div className="mc-kit-stack">
    {patterns.length === 0 && steps.length === 0 ? <span className="mc-kit-secondary">{S.allClear}</span> : null}
    {patterns.map((entry) => (
      <div key={entry.id} className="mc-kit-row" style={{ cursor: 'default' }}>
        <span className="mc-kit-row__text">
          <span className="mc-kit-row__title" style={{ whiteSpace: 'normal' }}>
            {sentenceCase(entry.name)}
          </span>
          <span className="mc-kit-row__sub">
            <Chip tone={EARLIER_TONE[entry.status]}>{STATUS_LABEL[entry.status]}</Chip>
          </span>
        </span>
        <IconLabelButton icon={RotateCcw} label={S.restore} onClick={() => onPatternStatus(entry, 'active')} />
      </div>
    ))}
    {steps.map((step) => (
      <div key={step.id} className="mc-kit-row" style={{ cursor: 'default' }}>
        <span className="mc-kit-row__text">
          <span className="mc-kit-row__title" style={{ whiteSpace: 'normal' }}>
            {step.act.title}
          </span>
          <span className="mc-kit-row__sub">
            <Chip tone={EARLIER_TONE[step.status]}>{STATUS_LABEL[step.status]}</Chip>
          </span>
        </span>
        <IconLabelButton icon={RotateCcw} label={S.restore} onClick={() => onStepStatus(step, 'active')} />
      </div>
    ))}
  </div>
);
