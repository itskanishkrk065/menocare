import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client';

export type CareListState<T> = { status: 'ready'; items: T[] } | { status: 'loading' } | { status: 'error' };

export const fetchMedications = () => api.listMedications();
export const fetchLabReports = () => api.listLabReports();

/**
 * One of the two lists the Care tab shows that the portal has not handed it yet: medications and
 * lab reports. What the portal passes is used as it is, so the phone and the desktop can never
 * disagree. Otherwise the screen asks for the list itself, the way the labs card does, each time
 * the tab opens (the client merges identical requests already on their way). A failed load says
 * so; it never shows numbers that were not received.
 */
export function useCareList<T>(
  supplied: T[] | undefined,
  fetcher: () => Promise<T[]>,
  refreshKey: number
): { state: CareListState<T>; reload: () => Promise<void> } {
  const [state, setState] = useState<CareListState<T>>(() =>
    supplied ? { status: 'ready', items: supplied } : { status: 'loading' }
  );
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    setState((current) => (current.status === 'error' ? { status: 'loading' } : current));
    try {
      const items = await fetcher();
      if (id === seq.current) setState({ status: 'ready', items: Array.isArray(items) ? items : [] });
    } catch {
      if (id === seq.current) setState({ status: 'error' });
    }
  }, [fetcher]);

  useEffect(() => {
    if (supplied) {
      seq.current += 1;
      setState({ status: 'ready', items: supplied });
      return;
    }
    void load();
  }, [supplied, load, refreshKey]);

  return { state, reload: load };
}
