import React from 'react';
import { ChevronRight, Check, PenLine, RotateCcw, Sparkles, UserRound } from 'lucide-react';
import { useHaptics } from '../../controls';
import { useMobileChrome } from '../../MobileRoot';
import { engineOpinion, isOverridden, isResolved, reasonTexts, tierLabel, type QueueItem } from '../format';
import { SheetSubject } from './sheetParts';

/** Every reason the engine gave, in its own words, numbered. */
const Reasons: React.FC<{ item: QueueItem }> = ({ item }) => {
  const reasons = reasonTexts(item);
  const engine = engineOpinion(item);
  return (
    <>
      <p className="mc-dr-sheet__label">Why now</p>
      <ol className="mc-dr-reasons">
        {reasons.length === 0 ? (
          <li>
            <span className="mc-dr-reasons__n" aria-hidden="true">–</span>
            <span>No reason given</span>
          </li>
        ) : (
          reasons.map((text, index) => (
            <li key={`${index}:${text}`}>
              <span className="mc-dr-reasons__n" aria-hidden="true">{index + 1}</span>
              <span>{text}</span>
            </li>
          ))
        )}
      </ol>
      {engine ? (
        <div className="mc-dr-bar">
          <Sparkles aria-hidden="true" />
          <span className="mc-dr-bar__text">
            {engine.text}
            {engine.changes.map((change) => (
              <span key={change} className="block mt-1">{change}</span>
            ))}
          </span>
        </div>
      ) : null}
    </>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* The sheet behind the row's end button: everything about the task, and its actions              */
/* ---------------------------------------------------------------------------------------------- */

export const QueueItemSheet: React.FC<{
  item: QueueItem;
  name: string;
  onChangeTier: () => void;
  onResolve: () => void;
  onReopen: () => void;
  /** Closes the sheet first, then opens the patient's record. */
  onOpenPatient: () => void;
}> = ({ item, name, onChangeTier, onResolve, onReopen, onOpenPatient }) => {
  const { closeSheet } = useMobileChrome();
  const vibrate = useHaptics();
  const resolved = isResolved(item);
  const overridden = isOverridden(item);
  const note = String(item.override_notes ?? '').trim();
  const go = (next: () => void) => () => {
    vibrate('light');
    next();
  };

  return (
    <div className="mc-dr-sheet">
      <SheetSubject item={item} name={name} compact />
      <Reasons item={item} />
      {overridden ? (
        <div className="space-y-1">
          <p className="mc-dr-sheet__label">Override note</p>
          <p className="mc-dr-sheet__copy">{note || 'No note was recorded with the override.'}</p>
        </div>
      ) : null}
      <div className="mc-dr-choices" aria-label="Actions">
        <button type="button" className="mc-dr-act" onClick={() => closeSheet(onOpenPatient)}>
          <span className="mc-dr-act__icon">
            <UserRound aria-hidden="true" />
          </span>
          <span className="mc-dr-act__text">
            <span className="mc-dr-act__title">Open chart</span>
            <span className="mc-dr-act__sub">Review the observations and notes</span>
          </span>
          <ChevronRight className="mc-dr-act__chev" aria-hidden="true" />
        </button>
        <button type="button" className="mc-dr-act" onClick={go(onChangeTier)}>
          <span className="mc-dr-act__icon">
            <PenLine aria-hidden="true" />
          </span>
          <span className="mc-dr-act__text">
            <span className="mc-dr-act__title">Change tier</span>
            <span className="mc-dr-act__sub">Now {tierLabel(item.priority_tier)}. Asks for a note</span>
          </span>
          <ChevronRight className="mc-dr-act__chev" aria-hidden="true" />
        </button>
        {resolved ? (
          <button type="button" className="mc-dr-act" onClick={go(onReopen)}>
            <span className="mc-dr-act__icon">
              <RotateCcw aria-hidden="true" />
            </span>
            <span className="mc-dr-act__text">
              <span className="mc-dr-act__title">Reopen</span>
              <span className="mc-dr-act__sub">Back to the waiting list as pending</span>
            </span>
            <ChevronRight className="mc-dr-act__chev" aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="mc-dr-act" onClick={go(onResolve)}>
            <span className="mc-dr-act__icon">
              <Check aria-hidden="true" />
            </span>
            <span className="mc-dr-act__text">
              <span className="mc-dr-act__title">Resolve</span>
              <span className="mc-dr-act__sub">Takes the task out of the waiting list</span>
            </span>
            <ChevronRight className="mc-dr-act__chev" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
