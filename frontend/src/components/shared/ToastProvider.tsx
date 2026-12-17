import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { AnimatedCheckmark, useMotionReduced } from './motion/MotionPrimitives';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'title' | 'tone'>> {
  id: string;
  description?: string;
}

interface ToastContextValue {
  toast: (input: ToastInput | string) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<
  ToastTone,
  { icon: React.ComponentType<{ className?: string }>; badgeBg: string; badgeText: string; border: string }
> = {
  success: {
    icon: CheckCircle2,
    badgeBg: 'bg-[var(--sage-fill)]',
    badgeText: 'text-[var(--sage-text)]',
    border: 'border-[var(--accent-border)]',
  },
  error: {
    icon: AlertCircle,
    badgeBg: 'bg-[var(--blush-fill)]',
    badgeText: 'text-[var(--blush-text)]',
    border: 'border-[var(--urgent-border)]',
  },
  warning: {
    icon: AlertTriangle,
    badgeBg: 'bg-[var(--butter-fill)]',
    badgeText: 'text-[var(--butter-text)]',
    border: 'border-[var(--caution-border)]',
  },
  info: {
    icon: Info,
    badgeBg: 'bg-[var(--powder-blue-fill)]',
    badgeText: 'text-[var(--powder-blue-text)]',
    border: 'border-[var(--info-border)]',
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const timersRef = useRef<Record<string, number>>({});
  const reduced = useMotionReduced();

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    if (timersRef.current[id]) {
      window.clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
  }, []);

  const toast = useCallback(
    (input: ToastInput | string) => {
      const normalized: ToastInput = typeof input === 'string' ? { title: input } : input;
      const id = `mc_toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const tone: ToastTone = normalized.tone ?? 'info';
      const duration = normalized.durationMs ?? (tone === 'error' ? 5500 : 3800);

      setItems((prev) => [...prev.slice(-3), { id, title: normalized.title, description: normalized.description, tone }]);

      timersRef.current[id] = window.setTimeout(() => {
        dismiss(id);
      }, duration);
    },
    [dismiss]
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (title, description) => toast({ title, description, tone: 'success' }),
      error: (title, description) => toast({ title, description, tone: 'error' }),
      warning: (title, description) => toast({ title, description, tone: 'warning' }),
      info: (title, description) => toast({ title, description, tone: 'info' }),
      dismiss,
    }),
    [toast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        onFocus={() => setExpanded(true)}
        onBlur={() => setExpanded(false)}
        className="fixed z-[110] pointer-events-none bottom-20 sm:bottom-6 right-4 left-4 sm:left-auto sm:w-[360px] flex flex-col-reverse"
      >
        <AnimatePresence initial={false}>
          {items.map((item, rawIdx) => {
            const style = TONE_STYLES[item.tone];
            const Icon = style.icon;
            // Newest toast is at the front (indexFromFront = 0)
            const indexFromFront = items.length - 1 - rawIdx;
            const isStacked = !expanded && !reduced && items.length > 1;
            const scale = isStacked ? Math.max(0.88, 1 - indexFromFront * 0.045) : 1;
            const yOffset = isStacked ? -indexFromFront * 10 : 0;
            const opacity = isStacked ? Math.max(0.55, 1 - indexFromFront * 0.18) : 1;

            return (
              <motion.div
                key={item.id}
                layout={!reduced}
                role={item.tone === 'error' ? 'alert' : 'status'}
                drag={reduced ? false : 'x'}
                dragConstraints={{ left: 0, right: 160 }}
                dragElastic={0.25}
                onDragEnd={(_, info) => {
                  if (info.offset.x > 72 || info.velocity.x > 320) {
                    dismiss(item.id);
                  }
                }}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.94 }}
                animate={{
                  opacity,
                  y: yOffset,
                  scale,
                  marginTop: expanded || indexFromFront === 0 ? 10 : -62,
                }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: 48, scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                style={{ zIndex: 110 + rawIdx }}
                className={`pointer-events-auto flex items-start gap-3 rounded-2xl bg-[var(--card-bg)] border ${style.border} p-3.5 shadow-warm-lg text-[var(--text-primary)] cursor-grab active:cursor-grabbing`}
              >
                <div
                  className={`w-8 h-8 rounded-lg ${style.badgeBg} ${style.badgeText} flex items-center justify-center shrink-0 mt-0.5`}
                >
                  {item.tone === 'success' ? (
                    <AnimatedCheckmark size={16} />
                  ) : (
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[var(--text-primary)] leading-snug">
                    {item.title}
                  </p>
                  {item.description && (
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

const FALLBACK_TOAST: ToastContextValue = {
  toast: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
  dismiss: () => {},
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  return ctx ?? FALLBACK_TOAST;
}
