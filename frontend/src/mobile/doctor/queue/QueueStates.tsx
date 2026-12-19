import React from 'react';
import { Pressable, Skeleton } from '../../controls';

/** The shape of the queue while the first load is on its way: an open tier, three rows, three folded. */
export const QueueSkeleton: React.FC = () => (
  <div className="space-y-2" role="status" aria-label="Loading the queue">
    <Skeleton className="h-[54px]" />
    <div className="space-y-2 pt-1.5" aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-[116px]" />
      ))}
    </div>
    <Skeleton className="h-[54px]" />
    <Skeleton className="h-[54px]" />
  </div>
);

/** The queue could not be loaded and nothing is on screen: say so, and offer to try again. */
export const QueueError: React.FC<{ message: string | null; onRetry: () => void }> = ({ message, onRetry }) => (
  <div className="mc-dr-list" role="alert">
    <div className="mc-dr-free">
      <span className="mc-dr-free__title">Couldn’t load the queue</span>
      <span className="mc-dr-free__sub">{message || 'The triage queue did not answer. Check the connection and try again.'}</span>
      <Pressable
        type="button"
        className="mt-2 h-11 px-5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[14px] font-semibold"
        onTap={onRetry}
      >
        Try again
      </Pressable>
    </div>
  </div>
);
