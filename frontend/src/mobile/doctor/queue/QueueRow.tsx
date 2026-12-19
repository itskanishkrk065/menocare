import React from 'react';
import { Check, MoreHorizontal, PenLine } from 'lucide-react';
import { Pill, SwipeRow, type SwipeAction } from '../../controls';
import {
  engineOpinion,
  formatScore,
  isOverridden,
  isResolved,
  reasonTexts,
  statusSpec,
  tierSpecOf,
  type QueueItem,
} from '../format';

export interface QueueRowActions {
  /** Opens the patient's record. */
  onOpen: () => void;
  /** Asks first, then resolves. */
  onResolve: () => void;
  onChangeTier: () => void;
  /** The sheet that lists the same actions for people who do not swipe. */
  onMore: () => void;
}

/**
 * One task in the queue, built to be read in a glance: the tier's colour, who, how high, and
 * why now. Drag left for Resolve and Change tier; both are also behind the end button.
 */
export const QueueRow: React.FC<{ item: QueueItem; name: string; actions: QueueRowActions }> = ({ item, name, actions }) => {
  const tier = tierSpecOf(item.priority_tier);
  const resolved = isResolved(item);
  const reasons = reasonTexts(item);
  const status = statusSpec(item.status);
  const overridden = isOverridden(item);
  const engine = engineOpinion(item);
  const extra = Math.max(0, reasons.length - 2);
  const score = formatScore(item.priority_score);

  const swipe: SwipeAction[] = [
    { key: 'tier', label: 'Change tier', icon: PenLine, tone: 'primary', onClick: actions.onChangeTier },
  ];
  if (!resolved) {
    // A long swipe opens the same confirmation; nothing is resolved by the swipe itself.
    swipe.push({ key: 'resolve', label: 'Resolve', icon: Check, tone: 'success', onClick: actions.onResolve, fullSwipe: true });
  }

  return (
    <SwipeRow actions={swipe}>
      <div
        className="mc-dr-row mc-dr-qrow"
        role="listitem"
        data-resolved={resolved ? 'true' : undefined}
        style={{ '--mc-dr-band': tier?.color ?? 'var(--border-strong, rgba(27, 36, 34, 0.2))' } as React.CSSProperties}
      >
        <span className="mc-dr-band" aria-hidden="true" />
        <button type="button" className="mc-dr-row__main mc-dr-qrow__main" onClick={actions.onOpen} aria-label={`Open ${name}`}>
          <span className="mc-dr-row__head">
            <span className="mc-dr-row__name mc-dr-qrow__name">{name}</span>
            <span className="mc-dr-qrow__score" aria-label={`priority score ${score}`}>{score}</span>
          </span>
          <span className="mc-dr-qrow__why">{reasons[0] ?? 'No reason given'}</span>
          <span className="mc-dr-qrow__more">
            <span className="mc-dr-qrow__more-text">
              {reasons[1] ? `${reasons[1]}${extra > 0 ? ` · +${extra} more` : ''}` : ''}
            </span>
            <Pill tone={status.tone}>{status.label}</Pill>
          </span>
          {overridden || engine ? (
            <span className="mc-dr-qrow__pills">
              {overridden ? (
                <Pill tone="lavender">
                  <PenLine className="w-3 h-3" aria-hidden="true" />
                  Overridden
                </Pill>
              ) : null}
              {engine ? (
                <span className="mc-dr-qrow__engine" title={engine.changes.join(' ') || undefined}>
                  {engine.text}
                </span>
              ) : null}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className="mc-mob-iconbtn"
          aria-label={`Actions for ${name}`}
          aria-haspopup="dialog"
          onClick={actions.onMore}
        >
          <MoreHorizontal className="w-[22px] h-[22px]" aria-hidden="true" />
        </button>
      </div>
    </SwipeRow>
  );
};
