import React, { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { TOGGLE_SPRING, useMotionReduced } from './motion/MotionPrimitives';

export interface SlideDrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  widthClassName?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function SlideDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  widthClassName = 'sm:max-w-md',
  footer,
  children,
}: SlideDrawerProps) {
  const titleId = useId();
  const drawerRef = useRef<HTMLDivElement>(null);
  const reduced = useMotionReduced();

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
      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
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
    drawerRef.current?.focus({ preventScroll: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocused?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.16 }}
          className="fixed inset-0 z-[70] flex justify-end items-end sm:items-stretch backdrop-blur-[2px]"
          style={{ backgroundColor: 'var(--scrim-backdrop)' }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: 36 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: 28 }}
            transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
            className={`w-full ${widthClassName} bg-[var(--card-bg)] border-t sm:border-t-0 sm:border-l border-[var(--border-subtle)] rounded-t-3xl sm:rounded-none shadow-warm-xl flex flex-col max-h-[88dvh] sm:max-h-none sm:h-full overscroll-contain outline-none`}
          >
            <motion.div
              className="sm:hidden flex justify-center pt-2.5 pb-1.5 shrink-0 touch-pan-y cursor-grab"
              aria-hidden="true"
              drag={reduced ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 120 }}
              dragElastic={0.2}
              onDragEnd={(_, info) => {
                if (info.offset.y > 72 || info.velocity.y > 320) onClose();
              }}
            >
              <div className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
            </motion.div>

        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id={titleId}
                className="font-sans text-[16px] font-semibold text-[var(--text-primary)] leading-snug"
              >
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 -mr-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] transition-colors shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5">{children}</div>

        {footer && (
          <div className="px-5 sm:px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--surface-tint)] shrink-0 pb-safe">
            {footer}
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
