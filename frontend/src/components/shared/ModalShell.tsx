import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export interface ModalShellProps {
  open?: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidthClassName?: string;
  bodyClassName?: string;
  footer?: React.ReactNode;
  hideCloseButton?: boolean;
  closeOnBackdrop?: boolean;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ModalShell({
  open = true,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClassName = 'max-w-lg',
  bodyClassName = 'p-5 sm:p-6',
  footer,
  hideCloseButton = false,
  closeOnBackdrop = true,
  children,
}: ModalShellProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    dialogRef.current?.focus({ preventScroll: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 backdrop-blur-[2px] mc-animate-fade"
      style={{ backgroundColor: 'var(--scrim-backdrop)' }}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={`w-full ${maxWidthClassName} bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-t-3xl sm:rounded-3xl shadow-warm-xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[88dvh] overscroll-contain outline-none mc-animate-sheet sm:mc-animate-modal`}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <div className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        {(title || !hideCloseButton) && (
          <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              {icon && (
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2
                    id={titleId}
                    className="font-sans text-[16px] sm:text-[17px] font-semibold text-[var(--text-primary)] leading-snug tracking-[-0.01em]"
                  >
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="p-2 -mr-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] transition-colors shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className={`flex-1 overflow-y-auto overscroll-contain ${bodyClassName}`}>{children}</div>

        {footer && (
          <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--surface-tint)] shrink-0 pb-safe">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
