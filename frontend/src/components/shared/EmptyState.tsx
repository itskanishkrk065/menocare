import React from 'react';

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
  return (
    <div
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
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-[var(--surface-secondary)] ${className}`}
    />
  );
}
