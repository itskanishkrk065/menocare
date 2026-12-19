import React from 'react';

/** "in 3 days", "today", "2 days ago" for a YYYY-MM-DD date. */
export function relativeDay(iso: string | null | undefined, todayIso: string): string | null {
  if (!iso) return null;
  const target = new Date(`${String(iso).slice(0, 10)}T00:00:00`).getTime();
  const today = new Date(`${todayIso}T00:00:00`).getTime();
  if (!Number.isFinite(target) || !Number.isFinite(today)) return null;
  const days = Math.round((target - today) / (24 * 60 * 60 * 1000));
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}

export function longDate(iso: string): string {
  const date = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(iso);
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(date);
}

/** "twice_weekly" reads as "twice weekly"; other text is left alone. */
export function humanize(text: string): string {
  return String(text).replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter);
}

/**
 * A plain wrapper. Screens arrive already visible: a person opening the app is in the middle of
 * something and should not wait for an entrance.
 */
export const Rise: React.FC<{ children: React.ReactNode; delay?: number; className?: string }> = ({ children, className = '' }) => (
  <div className={className}>{children}</div>
);
