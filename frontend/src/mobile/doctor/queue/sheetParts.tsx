import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { MonogramAvatar } from '../../../components/shared/studio/StudioPrimitives';
import { useMobileChrome } from '../../MobileRoot';
import { formatScore, hasEmergencyRedFlag, statusSpec, tierLabel, tierSpecOf, type QueueItem } from '../format';

export const bandStyle = (color: string | undefined): React.CSSProperties =>
  ({ '--mc-dr-band': color ?? 'var(--border-strong, rgba(27, 36, 34, 0.2))' }) as React.CSSProperties;

export const errorText = (err: unknown, fallback: string): string => String((err as any)?.message || fallback).trim();

/* ---------------------------------------------------------------------------------------------- */
/* Pieces every queue sheet is built from                                                         */
/* ---------------------------------------------------------------------------------------------- */

/**
 * Who the sheet is about, with the tier's colour beside the name. Compact leaves the name out,
 * for the sheet whose title already is the name.
 */
export const SheetSubject: React.FC<{ item: QueueItem; name: string; compact?: boolean }> = ({ item, name, compact = false }) => (
  <div className="mc-dr-sheet__subject">
    <span className="mc-dr-choice__band" style={bandStyle(tierSpecOf(item.priority_tier)?.color)} aria-hidden="true" />
    {compact ? null : <MonogramAvatar name={name} size="md" />}
    <span className="mc-dr-sheet__text">
      {compact ? null : <span className="mc-dr-sheet__name">{name}</span>}
      <span className="mc-dr-sheet__meta">
        {tierLabel(item.priority_tier)} · score {formatScore(item.priority_score)} · {statusSpec(item.status).label}
      </span>
    </span>
  </div>
);

/**
 * The queue never lets a resolved task or a Routine override hide an unreviewed emergency red
 * flag: it brings the task back. Said before the doctor acts, so the action is not a surprise.
 */
export const RedFlagNotice: React.FC<{ item: QueueItem; action: 'resolve' | 'routine' }> = ({ item, action }) =>
  hasEmergencyRedFlag(item) ? (
    <div className="mc-dr-bar" data-tone="caution" role="note">
      <AlertTriangle aria-hidden="true" />
      <span className="mc-dr-bar__text">
        {action === 'resolve'
          ? 'An unreviewed emergency red flag is on this task. The queue will bring it back as Urgent until the flag is reviewed in the chart.'
          : 'An unreviewed emergency red flag is on this task. The queue does not hold Routine while it is there: the task returns to Urgent. Attention or Follow-up can be set.'}
      </span>
    </div>
  ) : null;

export const SheetError: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <p className="mc-dr-fielderror" role="alert">
      {message}
    </p>
  ) : null;

export const TwoButtons: React.FC<{
  busy: boolean;
  confirmLabel: string;
  confirmBusyLabel: string;
  confirmDisabled: boolean;
  confirmVariant?: 'primary' | 'confirm';
  onConfirm: () => void;
}> = ({ busy, confirmLabel, confirmBusyLabel, confirmDisabled, confirmVariant = 'primary', onConfirm }) => {
  const { closeSheet } = useMobileChrome();
  return (
    <div className="mc-dr-actions">
      <button type="button" className="mc-dr-btn" data-variant="quiet" disabled={busy} onClick={() => closeSheet()}>
        Cancel
      </button>
      <button
        type="button"
        className="mc-dr-btn"
        data-variant={confirmVariant}
        disabled={busy || confirmDisabled}
        aria-busy={busy}
        onClick={onConfirm}
      >
        {busy ? confirmBusyLabel : confirmLabel}
      </button>
    </div>
  );
};
