import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { QueueGroup } from '../format';

const hintOf = (group: QueueGroup): string => {
  if (group.items.length === 0) return 'none';
  if (group.waiting === 0) return 'all resolved';
  if (group.resolved > 0) return `${group.waiting} waiting · ${group.resolved} resolved`;
  return '';
};

/**
 * One tier of the queue: a header with the tier's colour, name and count, and, when open, its
 * rows. A tier with nobody in it is listed and not tappable, so the shape of the queue is seen
 * at a glance.
 */
export const TierGroup: React.FC<{
  group: QueueGroup;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ group, open, onToggle, children }) => {
  const empty = group.items.length === 0;
  const shown = open && !empty;
  const label = group.tier ? group.tier.label : 'Other';
  return (
    <section aria-label={`${label} tier, ${group.items.length}`}>
      <button
        type="button"
        className="mc-dr-tier"
        data-open={shown ? 'true' : undefined}
        data-empty={empty ? 'true' : undefined}
        data-tone={group.key === 'urgent_clinical' ? 'urgent' : undefined}
        style={{ '--mc-dr-band': group.tier?.color ?? 'var(--border-strong, rgba(27, 36, 34, 0.2))' } as React.CSSProperties}
        aria-expanded={shown}
        disabled={empty}
        onClick={onToggle}
      >
        <span className="mc-dr-tier__band" aria-hidden="true" />
        <span className="mc-dr-tier__label">{label}</span>
        <span className="mc-dr-tier__hint">{hintOf(group)}</span>
        <span className="mc-dr-tier__count">{group.items.length}</span>
        {empty ? null : <ChevronDown className="mc-dr-tier__chev" aria-hidden="true" />}
      </button>
      {shown ? (
        <div className="mc-dr-list mt-1.5" role="list" aria-label={`${label} tier`}>
          {children}
        </div>
      ) : null}
    </section>
  );
};
