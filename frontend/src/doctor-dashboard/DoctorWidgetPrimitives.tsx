import React from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';

interface DoctorWidgetSurfaceProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

/**
 * Standardised MenoCare widget container using shared tonal surface,
 * consistent 18–22px geometry, hairline border, and restrained elevation.
 */
export const DoctorWidgetSurface: React.FC<DoctorWidgetSurfaceProps> = ({
  children,
  className = '',
  interactive = false,
  onClick,
  ariaLabel,
}) => {
  const baseClasses = `bg-[var(--mc-surface)] rounded-[18px] border border-[var(--mc-border)] p-5 h-full flex flex-col justify-between gap-3.5 font-sans ${
    interactive
      ? 'w-full text-left hover:border-[var(--mc-eucalyptus)] motion-safe:transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mc-forest)]/40'
      : ''
  } ${className}`;

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={baseClasses}
        style={{ boxShadow: 'var(--mc-shadow-card)' }}
      >
        {children}
      </button>
    );
  }

  return (
    <div
      className={baseClasses}
      style={{ boxShadow: 'var(--mc-shadow-card)' }}
      aria-label={ariaLabel}
    >
      {children}
    </div>
  );
};

interface DoctorWidgetHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconTone?: 'neutral' | 'sage' | 'alert' | 'warning';
  action?: React.ReactNode;
  leadingDot?: string;
}

/**
 * Predictable widget header: title + optional subtitle on the left,
 * optional contextual icon well or control on the right.
 */
export const DoctorWidgetHeader: React.FC<DoctorWidgetHeaderProps> = ({
  title,
  subtitle,
  icon,
  iconTone = 'neutral',
  action,
  leadingDot,
}) => {
  const iconToneClass =
    iconTone === 'alert'
      ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
      : iconTone === 'warning'
      ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
      : iconTone === 'sage'
      ? 'bg-[var(--mc-surface-sage)] text-[var(--mc-forest)]'
      : 'bg-[var(--mc-surface-secondary)] text-[var(--mc-forest)]';

  return (
    <div className="flex items-start justify-between gap-3 w-full">
      <div className="min-w-0">
        <h3 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--mc-text)] flex items-center gap-1.5 leading-snug">
          {leadingDot && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: leadingDot }}
              aria-hidden="true"
            />
          )}
          <span className="truncate">{title}</span>
        </h3>
        {subtitle && (
          <p className="text-[12px] text-[var(--mc-text-muted)] mt-0.5 leading-snug tabular-nums truncate">
            {subtitle}
          </p>
        )}
      </div>

      {action ? (
        <div className="shrink-0">{action}</div>
      ) : icon ? (
        <span
          className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${iconToneClass}`}
          aria-hidden="true"
        >
          {icon}
        </span>
      ) : null}
    </div>
  );
};

interface DoctorWidgetActionLinkProps {
  label: string;
}

export const DoctorWidgetActionLink: React.FC<DoctorWidgetActionLinkProps> = ({ label }) => (
  <span className="text-[12px] font-semibold text-[var(--mc-forest)] inline-flex items-center gap-1 shrink-0">
    <span>{label}</span>
    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
  </span>
);

interface DoctorWidgetStateProps {
  kind: 'empty' | 'loading' | 'error';
  message: string;
  onRetry?: () => void;
}

export const DoctorWidgetState: React.FC<DoctorWidgetStateProps> = ({
  kind,
  message,
  onRetry,
}) => {
  if (kind === 'loading') {
    return (
      <div className="py-8 flex items-center justify-center text-[12px] text-[var(--mc-text-muted)] animate-pulse">
        {message}
      </div>
    );
  }
  if (kind === 'error') {
    return (
      <div className="py-6 px-4 rounded-[12px] bg-[var(--blush-fill)]/40 text-center space-y-2 text-[12px]">
        <AlertCircle className="w-5 h-5 text-[var(--blush-text)] mx-auto" aria-hidden="true" />
        <p className="text-[var(--blush-text)] font-medium">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded-[8px] bg-[var(--mc-surface)] text-[var(--mc-text)] font-semibold border border-[var(--mc-border)]"
          >
            Retry
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="py-8 px-4 rounded-[12px] bg-[var(--mc-surface-secondary)]/60 flex items-center justify-center text-center text-[12px] text-[var(--mc-text-muted)]">
      {message}
    </div>
  );
};
