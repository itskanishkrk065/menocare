import React from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { Pressable, type PressableProps } from '../controls';

/**
 * Small building blocks shared by the patient screens. They keep to the frame's shapes: a
 * 44pt pill button, a 20pt card, Figtree for interface text.
 */

const BUTTON_BASE =
  'min-h-[44px] px-5 py-2.5 rounded-full text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 text-center';

export const PrimaryButton: React.FC<PressableProps> = ({ className = '', children, ...rest }) => (
  <Pressable type="button" className={`${BUTTON_BASE} bg-[var(--primary)] text-[var(--text-on-accent)] ${className}`} {...rest}>
    {children}
  </Pressable>
);

export const SecondaryButton: React.FC<PressableProps> = ({ className = '', children, ...rest }) => (
  <Pressable
    type="button"
    className={`${BUTTON_BASE} bg-[var(--card-bg)] text-[var(--text-primary)] border border-[var(--mc-studio-border, rgba(27,36,34,0.1))] ${className}`}
    {...rest}
  >
    {children}
  </Pressable>
);

/** For removing something; still a quiet colour until the patient confirms. */
export const DangerButton: React.FC<PressableProps> = ({ className = '', children, ...rest }) => (
  <Pressable
    type="button"
    className={`${BUTTON_BASE} bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[var(--urgent-border)] ${className}`}
    {...rest}
  >
    {children}
  </Pressable>
);

/* ---------------------------------------------------------------------------------------------- */
/* Forms                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

export const FIELD_CONTROL_CLASS =
  'w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:opacity-60';

export const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="block text-[13px] font-semibold text-[var(--text-secondary)] mb-1.5">
      {label}
    </label>
    {children}
    {hint ? <p className="text-[12px] leading-snug text-[var(--text-muted)] mt-1.5 mb-0">{hint}</p> : null}
  </div>
);

/** A native select (it opens the phone's own picker) with the frame's closed-control look. */
export const SelectField: React.FC<React.ComponentProps<'select'>> = ({ className = '', children, ...rest }) => (
  <div className="relative">
    <select className={`${FIELD_CONTROL_CLASS} appearance-none pr-10 ${className}`} {...rest}>
      {children}
    </select>
    <ChevronDown
      className="w-[18px] h-[18px] absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
      aria-hidden="true"
    />
  </div>
);

/* ---------------------------------------------------------------------------------------------- */
/* Words                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

/** "twice_weekly" as "Twice weekly". */
export function sentenceCase(text: string): string {
  const words = String(text).replace(/_/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : words;
}

/** "2026-11-20" as "Nov 20". */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(iso);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

/* ---------------------------------------------------------------------------------------------- */
/* States and facts                                                                                */
/* ---------------------------------------------------------------------------------------------- */

export const ErrorCard: React.FC<{ title: string; message: string; onRetry: () => void }> = ({ title, message, onRetry }) => (
  <div className="mc-mob-card p-6 text-center">
    <AlertTriangle className="w-6 h-6 mx-auto text-[var(--status-warning)]" aria-hidden="true" />
    <h3 className="font-serif text-[20px] font-medium mt-2 mb-1 text-[var(--text-primary)]">{title}</h3>
    <p className="text-[14px] leading-snug text-[var(--text-secondary)] m-0">{message}</p>
    <PrimaryButton className="mt-4" onClick={onRetry}>
      Try again
    </PrimaryButton>
  </div>
);

export interface Fact {
  label: string;
  value: React.ReactNode;
}

/** Label and value rows, as in a summary sheet. */
export const FactList: React.FC<{ rows: Fact[]; className?: string }> = ({ rows, className = '' }) => (
  <dl className={`divide-y divide-[var(--border-hairline)] m-0 ${className}`}>
    {rows.map((row) => (
      <div key={row.label} className="flex items-start justify-between gap-4 py-3">
        <dt className="text-[14px] text-[var(--text-secondary)] m-0">{row.label}</dt>
        <dd className="text-[14px] font-semibold text-right text-[var(--text-primary)] m-0 min-w-0">{row.value}</dd>
      </div>
    ))}
  </dl>
);
