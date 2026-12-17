import React from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';
import type { StudioCardFinish } from '../components/shared';

export type DoctorWidgetFinish = StudioCardFinish;

const VALID_FINISHES = new Set<DoctorWidgetFinish>([
  'default',
  'sage',
  'sand',
  'terracotta',
  'eucalyptus',
]);

export function resolveWidgetFinish(
  appearance?: Record<string, any> | null,
  fallback: DoctorWidgetFinish = 'default'
): DoctorWidgetFinish {
  const raw = appearance?.finish;
  if (typeof raw === 'string' && VALID_FINISHES.has(raw as DoctorWidgetFinish)) {
    return raw as DoctorWidgetFinish;
  }
  return fallback;
}

interface DoctorWidgetSurfaceProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  interactive?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  finish?: DoctorWidgetFinish;
  appearance?: Record<string, any> | null;
}

/**
 * Standardised MenoCare Studio widget container using `.mc-studio-card`
 * (rounded-[24px], whisper border, soft ambient depth, generous p-6 rhythm)
 * with calibrated Light/Dark surface finishes.
 */
export const DoctorWidgetSurface: React.FC<DoctorWidgetSurfaceProps> = ({
  children,
  className = '',
  style,
  interactive = false,
  onClick,
  ariaLabel,
  finish = 'default',
  appearance,
}) => {
  const resolvedFinish = resolveWidgetFinish(appearance, finish);
  const finishClass = resolvedFinish !== 'default' ? `mc-finish-${resolvedFinish}` : '';

  const eucalyptusVars: React.CSSProperties | undefined =
    resolvedFinish === 'eucalyptus'
      ? ({
          '--text-primary': 'var(--text-on-accent)',
          '--text-secondary': 'color-mix(in srgb, var(--text-on-accent) 78%, transparent)',
          '--text-muted': 'color-mix(in srgb, var(--text-on-accent) 68%, transparent)',
          '--surface-secondary': 'color-mix(in srgb, var(--text-on-accent) 14%, transparent)',
          '--surface-tint': 'color-mix(in srgb, var(--text-on-accent) 12%, transparent)',
          '--surface-soft': 'color-mix(in srgb, var(--text-on-accent) 14%, transparent)',
          '--mc-studio-border': 'color-mix(in srgb, var(--text-on-accent) 20%, transparent)',
          '--border-hairline': 'color-mix(in srgb, var(--text-on-accent) 20%, transparent)',
          '--border-subtle': 'color-mix(in srgb, var(--text-on-accent) 24%, transparent)',
          '--card-border': 'color-mix(in srgb, var(--text-on-accent) 22%, transparent)',
        } as React.CSSProperties)
      : undefined;

  const mergedStyle: React.CSSProperties | undefined =
    eucalyptusVars || style ? { ...eucalyptusVars, ...style } : undefined;

  const baseClasses = `mc-studio-card ${finishClass} rounded-[24px] p-6 h-full flex flex-col justify-between gap-4 font-sans ${
    interactive
      ? 'mc-studio-card-interactive group w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]'
      : 'hover:shadow-[var(--mc-studio-shadow-hover)]'
  } ${className}`;

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        style={mergedStyle}
        className={baseClasses}
      >
        {children}
      </button>
    );
  }

  return (
    <div
      className={baseClasses}
      style={mergedStyle}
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
 * Minimal Studio widget header: crisp 15px Figtree title, quiet optional
 * subtitle only when non-empty, and subtle trailing icon or action slot.
 */
export const DoctorWidgetHeader: React.FC<DoctorWidgetHeaderProps> = ({
  title,
  subtitle,
  icon,
  iconTone = 'neutral',
  action,
  leadingDot,
}) => {
  const cleanSubtitle = subtitle?.trim();
  const iconToneClass =
    iconTone === 'alert'
      ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
      : iconTone === 'warning'
      ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
      : iconTone === 'sage'
      ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
      : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]';

  return (
    <div
      className={`flex ${cleanSubtitle ? 'items-start' : 'items-center'} justify-between gap-3 w-full`}
    >
      <div className="min-w-0">
        <h3 className="font-sans text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] flex items-center gap-2 leading-snug">
          {leadingDot && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: leadingDot }}
              aria-hidden="true"
            />
          )}
          <span className="truncate">{title}</span>
        </h3>
        {cleanSubtitle && (
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-snug tabular-nums truncate">
            {cleanSubtitle}
          </p>
        )}
      </div>

      {action ? (
        <div className="shrink-0">{action}</div>
      ) : icon ? (
        <span
          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${iconToneClass}`}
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
  <span className="text-[12px] font-medium text-[var(--text-muted)] group-hover:text-[var(--primary)] transition-colors inline-flex items-center gap-1 shrink-0">
    <span>{label}</span>
    <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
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
      <div className="py-8 flex items-center justify-center text-[12px] text-[var(--text-muted)] animate-pulse">
        {message}
      </div>
    );
  }
  if (kind === 'error') {
    return (
      <div className="py-6 px-4 rounded-xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-center space-y-2 text-[12px]">
        <AlertCircle className="w-5 h-5 text-[var(--blush-text)] mx-auto" aria-hidden="true" />
        <p className="text-[var(--blush-text)] font-medium">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded-lg bg-[var(--card-bg)] text-[var(--text-primary)] font-semibold border border-[var(--border-hairline)] hover:border-[var(--border-subtle)] transition-colors cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="py-8 px-4 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex items-center justify-center text-center text-[12px] text-[var(--text-muted)]">
      {message}
    </div>
  );
};
