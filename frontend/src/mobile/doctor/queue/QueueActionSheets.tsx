import React, { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { useHaptics } from '../../controls';
import { useMobileChrome } from '../../MobileRoot';
import { TIERS, tierKeyOf, type QueueItem, type QueueTier } from '../format';
import { queueActions } from './useTriageQueue';
import { bandStyle, errorText, RedFlagNotice, SheetError, SheetSubject, TwoButtons } from './sheetParts';

/** The API keeps a note of 3 to 1000 characters with a tier change. */
const NOTE_MIN = 3;
const NOTE_MAX = 1000;

/* ---------------------------------------------------------------------------------------------- */
/* Resolve and reopen: one question, two buttons                                                   */
/* ---------------------------------------------------------------------------------------------- */

export const ResolveSheet: React.FC<{
  item: QueueItem;
  name: string;
  /** The task is resolved; `previousStatus` is what Undo goes back to. */
  onResolved: (previousStatus: string) => void;
}> = ({ item, name, onResolved }) => {
  const { closeSheet } = useMobileChrome();
  const vibrate = useHaptics();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taskId = String(item.task_id ?? '');
  const previousStatus = String(item.status ?? 'pending').trim().toLowerCase() || 'pending';

  const confirm = async () => {
    if (busy || !taskId) return;
    setBusy(true);
    setError(null);
    try {
      await queueActions.resolve(taskId);
      closeSheet();
      onResolved(previousStatus);
    } catch (err) {
      vibrate('warning');
      setError(errorText(err, 'Could not resolve the task. Please try again.'));
      setBusy(false);
    }
  };

  return (
    <div className="mc-dr-sheet">
      <SheetSubject item={item} name={name} />
      <p className="mc-dr-sheet__copy">
        Mark this task for {name} as resolved? It leaves the waiting list and stays in the queue as resolved.
      </p>
      <RedFlagNotice item={item} action="resolve" />
      <SheetError message={error} />
      <TwoButtons
        busy={busy}
        confirmLabel="Resolve"
        confirmBusyLabel="Resolving…"
        confirmDisabled={!taskId}
        confirmVariant="confirm"
        onConfirm={confirm}
      />
    </div>
  );
};

export const ReopenSheet: React.FC<{
  item: QueueItem;
  name: string;
  onReopened: () => void;
}> = ({ item, name, onReopened }) => {
  const { closeSheet } = useMobileChrome();
  const vibrate = useHaptics();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taskId = String(item.task_id ?? '');

  const confirm = async () => {
    if (busy || !taskId) return;
    setBusy(true);
    setError(null);
    try {
      await queueActions.setStatus(taskId, 'pending');
      closeSheet();
      onReopened();
    } catch (err) {
      vibrate('warning');
      setError(errorText(err, 'Could not reopen the task. Please try again.'));
      setBusy(false);
    }
  };

  return (
    <div className="mc-dr-sheet">
      <SheetSubject item={item} name={name} />
      <p className="mc-dr-sheet__copy">Reopen this task? It goes back to the waiting list as pending.</p>
      <SheetError message={error} />
      <TwoButtons
        busy={busy}
        confirmLabel="Reopen"
        confirmBusyLabel="Reopening…"
        confirmDisabled={!taskId}
        onConfirm={confirm}
      />
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Change tier: a tier to pick and a note to keep                                                  */
/* ---------------------------------------------------------------------------------------------- */

export const TierSheet: React.FC<{
  item: QueueItem;
  name: string;
  onChanged: (tier: QueueTier, note: string) => void;
}> = ({ item, name, onChanged }) => {
  const { closeSheet } = useMobileChrome();
  const vibrate = useHaptics();
  const noteId = useId();
  const taskId = String(item.task_id ?? '');
  const current = tierKeyOf(item.priority_tier);
  // The tier in use is selected to start, so "Change" waits for a different one.
  const [choice, setChoice] = useState<QueueTier | null>(current);
  const [note, setNote] = useState('');
  const [noteFocused, setNoteFocused] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = note.trim();
  const changed = choice !== null && choice !== current;
  const noteReady = trimmed.length >= NOTE_MIN;
  const chosen = choice ? TIERS.find((tier) => tier.id === choice) : undefined;
  const canSave = changed && noteReady && !busy;

  const problem = !changed ? 'Choose a tier other than the one in use.' : !noteReady ? `A note of at least ${NOTE_MIN} letters is kept with the change.` : null;

  const confirm = async () => {
    if (!canSave || !choice || !taskId) {
      setAttempted(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await queueActions.override(taskId, choice, trimmed);
      closeSheet();
      onChanged(choice, trimmed);
    } catch (err) {
      vibrate('warning');
      setError(errorText(err, 'Could not change the tier. Please try again.'));
      setBusy(false);
    }
  };

  return (
    <div className="mc-dr-sheet">
      <SheetSubject item={item} name={name} />
      <p className="mc-dr-sheet__copy">Move {name} to another tier. The change is kept with the task, with your note.</p>

      <div className="mc-dr-choices" role="radiogroup" aria-label="Tier">
        {TIERS.map((tier) => {
          const selected = choice === tier.id;
          return (
            <button
              key={tier.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className="mc-dr-choice"
              data-selected={selected}
              style={bandStyle(tier.color)}
              onClick={() => {
                vibrate('light');
                setChoice(tier.id);
              }}
            >
              <span className="mc-dr-choice__band" aria-hidden="true" />
              <span className="mc-dr-choice__text">{tier.label}</span>
              {tier.id === current ? <span className="mc-dr-choice__hint">In use</span> : null}
              <Check className="mc-dr-choice__check" aria-hidden="true" style={{ visibility: selected ? 'visible' : 'hidden' }} />
            </button>
          );
        })}
      </div>

      {choice === 'routine' ? <RedFlagNotice item={item} action="routine" /> : null}

      <div>
        <div className="mc-dr-sheet__noterow">
          <label className="mc-dr-sheet__label" htmlFor={noteId}>
            Note for the record
          </label>
          {/* Phones have no key that closes the keyboard on a multi-line field; this does. */}
          {noteFocused ? (
            <button
              type="button"
              className="mc-dr-sheet__done"
              onClick={(event) => {
                event.currentTarget.parentElement?.querySelector('textarea')?.blur();
              }}
            >
              Done
            </button>
          ) : null}
        </div>
        <textarea
          id={noteId}
          className="mc-dr-note"
          value={note}
          maxLength={NOTE_MAX}
          rows={3}
          placeholder="Why the tier changes"
          aria-invalid={attempted && !noteReady}
          aria-describedby={attempted && problem ? `${noteId}-problem` : undefined}
          onFocus={() => setNoteFocused(true)}
          onBlur={() => setNoteFocused(false)}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

      {attempted && problem ? (
        <p className="mc-dr-fielderror" id={`${noteId}-problem`} role="alert">
          {problem}
        </p>
      ) : null}
      <SheetError message={error} />

      <TwoButtons
        busy={busy}
        confirmLabel={chosen && changed ? `Change to ${chosen.label}` : 'Change tier'}
        confirmBusyLabel="Saving…"
        confirmDisabled={!taskId}
        onConfirm={confirm}
      />
    </div>
  );
};
