import { useEffect, useState } from 'react';

/**
 * Phones, held in one hand, get the mobile layout: portrait up to 767 px wide, and landscape
 * phones, which are wider than they are tall. Tablets and desktops keep the desktop layout.
 */
const PHONE_QUERY = '(max-width: 767px), (max-height: 500px) and (pointer: coarse)';

export function readIsMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(PHONE_QUERY).matches;
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(readIsMobile);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(PHONE_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    onChange({ matches: query.matches } as MediaQueryListEvent);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}
