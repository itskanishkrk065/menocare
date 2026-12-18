import React from 'react';
import { motion } from 'framer-motion';
import { useMotionReduced } from './motion/MotionPrimitives';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}: EmptyStateProps) {
  const reduced = useMotionReduced();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, scale: 0.985, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-tint)] ${
        compact ? 'py-7 px-4' : 'py-11 px-6'
      } ${className}`}
    >
      {icon && (
        <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center mb-3">
          {icon}
        </div>
      )}
      <p className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</p>
      {description && (
        <p className="text-[12.5px] text-[var(--text-secondary)] mt-1 max-w-sm leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </motion.div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`mc-shimmer rounded-xl bg-[var(--surface-secondary)] ${className}`}
    />
  );
}
