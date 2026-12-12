import React from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, id, ariaLabel, disabled = false }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked
          ? 'bg-[var(--primary)] border-[var(--primary)]'
          : 'bg-[var(--surface-secondary)] border-[var(--border-strong)]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-4 w-4 rounded-full shadow-warm-xs transition-transform duration-200 ${
          checked
            ? 'translate-x-5 bg-[var(--text-on-accent)]'
            : 'translate-x-0.5 bg-[var(--card-bg)] border border-[var(--card-border)]'
        }`}
      />
    </button>
  );
}
