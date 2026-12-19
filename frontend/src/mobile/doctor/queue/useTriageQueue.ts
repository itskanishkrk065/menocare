import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client';
import { isQueueTier, type QueueItem, type QueueTier } from '../format';

export type QueueLoadState = 'loading' | 'ready' | 'error';

export interface TriageQueue {
  items: QueueItem[];
  /** `loading` only when there is nothing to show yet; a refresh keeps the list on screen. */
  state: QueueLoadState;
  /** The last error: in place of the list, or above it when only a refresh failed. */
  error: string | null;
  refreshing: boolean;
  updatedAt: number | null;
  /** Loads the queue again. Resolves to what the server answered, or to null if that was dropped or failed. */
  reload: (silent?: boolean) => Promise<QueueItem[] | null>;
  /** Changes one task on the spot, so the list answers before the reload lands. */
  patch: (taskId: string, changes: Partial<QueueItem>) => void;
}

const FALLBACK_ERROR = 'Could not load the queue. Please try again.';

/** The queue is the one thing a phone screen loads itself: nothing else in the portal does. */
export function useTriageQueue(refreshKey: unknown): TriageQueue {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [state, setState] = useState<QueueLoadState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  // Only the newest request may write; one that lands after a newer one started is dropped.
  const seq = useRef(0);

  const load = useCallback(async (silent: boolean): Promise<QueueItem[] | null> => {
    const id = ++seq.current;
    if (silent) setRefreshing(true);
    else setState('loading');
    setError(null);
    try {
      const data = await api.getTriageQueue();
      if (id !== seq.current) return null;
      const next = Array.isArray(data) ? (data as QueueItem[]) : [];
      setItems(next);
      setState('ready');
      setUpdatedAt(Date.now());
      return next;
    } catch (err: any) {
      if (id !== seq.current) return null;
      setError(err?.message || FALLBACK_ERROR);
      // A failed refresh leaves whatever is already on screen.
      setState((current) => (silent && current === 'ready' ? 'ready' : 'error'));
      return null;
    } finally {
      if (id === seq.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    return () => {
      seq.current += 1;
    };
  }, [load]);

  // The portal refreshed its data (or finished loading it): the queue follows, without a blank list.
  const lastKey = useRef(refreshKey);
  useEffect(() => {
    if (lastKey.current === refreshKey) return;
    lastKey.current = refreshKey;
    void load(true);
  }, [refreshKey, load]);

  const patch = useCallback((taskId: string, changes: Partial<QueueItem>) => {
    setItems((current) => current.map((item) => (item.task_id === taskId ? { ...item, ...changes } : item)));
  }, []);

  return { items, state, error, refreshing, updatedAt, reload: (silent = false) => load(silent), patch };
}

function messageOf(err: any, fallback: string): string {
  return String(err?.message || fallback).trim();
}

/** The changes a doctor can make to a task. Each is asked for twice before it is sent. */
export const queueActions = {
  resolve: async (taskId: string): Promise<void> => {
    try {
      await api.updateTaskStatus(taskId, 'resolved');
    } catch (err: any) {
      throw new Error(messageOf(err, 'Could not resolve the task.'));
    }
  },
  setStatus: async (taskId: string, status: string): Promise<void> => {
    try {
      await api.updateTaskStatus(taskId, status);
    } catch (err: any) {
      throw new Error(messageOf(err, 'Could not update the task.'));
    }
  },
  /** `tier` is spelled as the API requires; `isQueueTier` is the guard before this is called. */
  override: async (taskId: string, tier: QueueTier, note: string): Promise<void> => {
    if (!isQueueTier(tier)) throw new Error('That tier is not one the queue accepts.');
    try {
      await api.overrideTaskPriority(taskId, tier, note);
    } catch (err: any) {
      throw new Error(messageOf(err, 'Could not change the tier.'));
    }
  },
};
