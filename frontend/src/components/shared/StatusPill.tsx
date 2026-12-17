import React from 'react';

export type StatusTone = 'positive' | 'caution' | 'urgent' | 'info' | 'neutral' | 'accent';

const TONE_MAP: Record<StatusTone, { bg: string; text: string; dot: string; border: string }> = {
  positive: {
    bg: 'bg-[var(--sage-fill)]',
    text: 'text-[var(--sage-text)]',
    dot: 'bg-[var(--sage-strong)]',
    border: 'border-[var(--accent-border)]',
  },
  caution: {
    bg: 'bg-[var(--butter-fill)]',
    text: 'text-[var(--butter-text)]',
    dot: 'bg-[var(--butter-strong)]',
    border: 'border-[var(--caution-border)]',
  },
  urgent: {
    bg: 'bg-[var(--blush-fill)]',
    text: 'text-[var(--blush-text)]',
    dot: 'bg-[var(--blush-strong)]',
    border: 'border-[var(--urgent-border)]',
  },
  info: {
    bg: 'bg-[var(--powder-blue-fill)]',
    text: 'text-[var(--powder-blue-text)]',
    dot: 'bg-[var(--powder-blue-strong)]',
    border: 'border-[var(--info-border)]',
  },
  neutral: {
    bg: 'bg-[var(--surface-secondary)]',
    text: 'text-[var(--text-secondary)]',
    dot: 'bg-[var(--text-muted)]',
    border: 'border-[var(--border-hairline)]',
  },
  accent: {
    bg: 'bg-[var(--accent-soft)]',
    text: 'text-[var(--primary)]',
    dot: 'bg-[var(--primary)]',
    border: 'border-[var(--accent-border)]',
  },
};

export interface StatusPillProps {
  tone?: StatusTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function StatusPill({ tone = 'neutral', dot = false, children, className = '' }: StatusPillProps) {
  const styles = TONE_MAP[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border whitespace-nowrap ${styles.bg} ${styles.text} ${styles.border} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
}
