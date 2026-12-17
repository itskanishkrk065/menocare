import React from 'react';
import { motion } from 'framer-motion';
import { TOGGLE_SPRING, useMotionReduced } from './motion/MotionPrimitives';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, id, ariaLabel, disabled = false }: SwitchProps) {
  const reduced = useMotionReduced();
  return (
    <motion.button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      whileTap={disabled || reduced ? undefined : { scale: 0.96 }}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
        checked
          ? 'bg-[var(--primary)] border-[var(--primary)]'
          : 'bg-[var(--surface-secondary)] border-[var(--border-strong)]'
      }`}
    >
      <motion.span
        aria-hidden="true"
        layout={!reduced}
        animate={{ x: checked ? 20 : 2 }}
        transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
        className={`pointer-events-none inline-block h-4 w-4 rounded-full shadow-warm-xs ${
          checked
            ? 'bg-[var(--text-on-accent)]'
            : 'bg-[var(--card-bg)] border border-[var(--card-border)]'
        }`}
      />
    </motion.button>
  );
}
