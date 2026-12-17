import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Loader2 } from 'lucide-react';

export function useMotionReduced(): boolean {
  const osReduced = useReducedMotion();
  const [domReduced, setDomReduced] = useState(() =>
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-motion') === 'reduced'
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setDomReduced(root.getAttribute('data-motion') === 'reduced');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-motion'] });
    return () => observer.disconnect();
  }, []);

  return Boolean(osReduced || domReduced);
}

/* -------------------------------------------------------------------------- */
/* #2 Number Odometer                                                         */
/* -------------------------------------------------------------------------- */

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export const NumberOdometer: React.FC<{
  value: number | string;
  decimals?: number;
  className?: string;
}> = ({ value, decimals, className = '' }) => {
  const reduced = useMotionReduced();
  const formatted = useMemo(() => {
    if (typeof value === 'number') {
      return decimals !== undefined ? value.toFixed(decimals) : String(value);
    }
    return String(value);
  }, [value, decimals]);

  if (reduced) {
    return <span className={`tabular-nums ${className}`}>{formatted}</span>;
  }

  return (
    <span className={`inline-flex items-baseline tabular-nums ${className}`} aria-label={formatted}>
      {formatted.split('').map((ch, idx) => {
        const digitIdx = DIGITS.indexOf(ch);
        if (digitIdx === -1) {
          return (
            <span key={`sep-${idx}-${ch}`} aria-hidden="true">
              {ch}
            </span>
          );
        }
        return (
          <span
            key={`pos-${formatted.length - idx}`}
            aria-hidden="true"
            className="relative inline-block h-[1.15em] overflow-hidden align-bottom"
          >
            <motion.span
              className="flex flex-col leading-[1.15em]"
              initial={false}
              animate={{ y: `-${digitIdx * 10}%` }}
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
            >
              {DIGITS.map((d) => (
                <span key={d} className="h-[1.15em] flex items-center justify-center">
                  {d}
                </span>
              ))}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* #3 Text Decode                                                             */
/* -------------------------------------------------------------------------- */

const DECODE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export const TextDecode: React.FC<{
  text: string;
  durationMs?: number;
  className?: string;
}> = ({ text, durationMs = 240, className = '' }) => {
  const reduced = useMotionReduced();
  const [display, setDisplay] = useState(text);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (reduced || !text) {
      setDisplay(text);
      return;
    }
    const start = performance.now();
    const len = text.length;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const revealedCount = Math.floor(progress * len);
      let out = '';
      for (let i = 0; i < len; i++) {
        const ch = text[i];
        if (i < revealedCount || ch === ' ' || ch === '.' || ch === ',' || ch === '!') {
          out += ch;
        } else {
          out += DECODE_GLYPHS[(i * 7 + Math.floor(now / 28)) % DECODE_GLYPHS.length];
        }
      }
      setDisplay(out);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setDisplay(text);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [text, durationMs, reduced]);

  return (
    <span className={className} aria-label={text}>
      {display}
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/* #5 Avatar Fan-Out                                                          */
/* -------------------------------------------------------------------------- */

export interface FanOutAvatarItem {
  id: string;
  name: string;
  subtitle?: string;
}

export const AvatarFanOut: React.FC<{
  items: FanOutAvatarItem[];
  maxVisible?: number;
  renderAvatar: (item: FanOutAvatarItem, index: number) => React.ReactNode;
  className?: string;
}> = ({ items, maxVisible = 5, renderAvatar, className = '' }) => {
  const reduced = useMotionReduced();
  const [expanded, setExpanded] = useState(false);
  const visible = items.slice(0, maxVisible);
  const overflow = items.length - visible.length;

  return (
    <div
      className={`inline-flex items-center ${className}`}
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      onFocus={() => setExpanded(true)}
      onBlur={() => setExpanded(false)}
    >
      <div className="flex items-center">
        {visible.map((item, idx) => {
          const mid = (visible.length - 1) / 2;
          const tilt = expanded && !reduced ? (idx - mid) * 3.5 : 0;
          return (
            <motion.div
              key={item.id}
              title={item.subtitle ? `${item.name} — ${item.subtitle}` : item.name}
              tabIndex={0}
              animate={{
                marginLeft: idx === 0 ? 0 : expanded ? 4 : -10,
                scale: expanded && !reduced ? 1.05 : 1,
                rotate: tilt,
                y: expanded && !reduced ? -2 : 0,
              }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="relative rounded-full ring-2 ring-[var(--card-bg)] focus:outline-none focus-visible:ring-[var(--ring-soft)]"
              style={{ zIndex: expanded ? 20 + idx : visible.length - idx }}
            >
              {renderAvatar(item, idx)}
            </motion.div>
          );
        })}
        {overflow > 0 && (
          <motion.span
            animate={{ marginLeft: expanded ? 6 : -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="relative z-0 inline-flex h-7 min-w-[28px] items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-tint)] px-1.5 text-[11px] font-semibold text-[var(--text-secondary)] ring-2 ring-[var(--card-bg)]"
          >
            +{overflow}
          </motion.span>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* #7 Swipe Action Row                                                        */
/* -------------------------------------------------------------------------- */

export const SwipeActionRow: React.FC<{
  children: React.ReactNode;
  actionLabel?: string;
  onSwipeAction?: () => void;
  actionTone?: 'danger' | 'primary';
  className?: string;
}> = ({
  children,
  actionLabel = 'Dismiss',
  onSwipeAction,
  actionTone = 'danger',
  className = '',
}) => {
  const reduced = useMotionReduced();
  const [revealed, setRevealed] = useState(false);

  if (!onSwipeAction) {
    return <div className={className}>{children}</div>;
  }

  const bgClass =
    actionTone === 'danger'
      ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
      : 'bg-[var(--sage-fill)] text-[var(--sage-text)]';

  return (
    <div className={`relative overflow-hidden rounded-xl ${className}`}>
      <div
        className={`absolute inset-y-0 right-0 flex items-center justify-end px-4 ${bgClass}`}
        aria-hidden={!revealed}
      >
        <button
          type="button"
          onClick={onSwipeAction}
          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-[var(--card-bg)]/90 text-[var(--text-primary)] shadow-xs cursor-pointer"
        >
          {actionLabel}
        </button>
      </div>
      <motion.div
        drag={reduced ? false : 'x'}
        dragConstraints={{ left: -96, right: 0 }}
        dragElastic={0.14}
        animate={{ x: revealed ? -88 : 0 }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -56 || info.velocity.x < -300) {
            setRevealed(true);
          } else {
            setRevealed(false);
          }
        }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className="relative z-10"
      >
        {children}
      </motion.div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* #8 Checkmark Draw                                                          */
/* -------------------------------------------------------------------------- */

export const AnimatedCheckmark: React.FC<{
  className?: string;
  size?: number;
}> = ({ className = '', size = 18 }) => {
  const reduced = useMotionReduced();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      initial={reduced ? false : { scale: 0.78, opacity: 0.6 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      aria-hidden="true"
    >
      <motion.path
        d="M5 13l4 4L19 7"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
      />
    </motion.svg>
  );
};

/* -------------------------------------------------------------------------- */
/* #9 Carousel Depth                                                          */
/* -------------------------------------------------------------------------- */

export const DepthCarousel: React.FC<{
  children: React.ReactNode[];
  className?: string;
}> = ({ children, className = '' }) => {
  const reduced = useMotionReduced();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const handleScroll = () => {
    const el = trackRef.current;
    if (!el || !el.children.length) return;
    const center = el.scrollLeft + el.clientWidth / 2;
    let closest = 0;
    let minDist = Infinity;
    Array.from(el.children).forEach((child, idx) => {
      const node = child as HTMLElement;
      const childCenter = node.offsetLeft + node.offsetWidth / 2;
      const dist = Math.abs(center - childCenter);
      if (dist < minDist) {
        minDist = dist;
        closest = idx;
      }
    });
    setActiveIdx(closest);
  };

  return (
    <div
      ref={trackRef}
      onScroll={handleScroll}
      className={`flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory [perspective:900px] ${className}`}
    >
      {children.map((child, idx) => {
        const dist = Math.abs(idx - activeIdx);
        const scale = reduced ? 1 : Math.max(0.92, 1 - dist * 0.045);
        const opacity = reduced ? 1 : Math.max(0.76, 1 - dist * 0.14);
        const rotateY = reduced ? 0 : (idx - activeIdx) * -3.5;
        return (
          <motion.div
            key={idx}
            className="snap-center shrink-0"
            animate={{ scale, opacity, rotateY }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          >
            {child}
          </motion.div>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* #10 Delete Collapse                                                        */
/* -------------------------------------------------------------------------- */

export const CollapsibleListItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const reduced = useMotionReduced();
  return (
    <motion.div
      layout={!reduced}
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={
        reduced
          ? { opacity: 0 }
          : { opacity: 0, height: 0, marginTop: 0, marginBottom: 0, overflow: 'hidden' }
      }
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export { AnimatePresence };

/* -------------------------------------------------------------------------- */
/* Page / Tab Route Transition                                                */
/* -------------------------------------------------------------------------- */

export const TOGGLE_SPRING = {
  type: 'spring',
  stiffness: 480,
  damping: 34,
} as const;

export const PageTransitionContainer: React.FC<{
  pageKey: string;
  children: React.ReactNode;
  className?: string;
}> = ({ pageKey, children, className = '' }) => {
  const reduced = useMotionReduced();
  return (
    <motion.div
      key={pageKey}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? { duration: 0.01 }
          : {
              y: { duration: 0.3, ease: 'linear' },
              opacity: { duration: 0.26, ease: 'easeOut' },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};

/* -------------------------------------------------------------------------- */
/* Animated Accordion (Smooth Height & Opacity Disclosure)                    */
/* -------------------------------------------------------------------------- */

export const AnimatedAccordion: React.FC<{
  isOpen: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ isOpen, children, className = '' }) => {
  const reduced = useMotionReduced();
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduced ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={`overflow-hidden ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* Staggered Card / Row Entrance                                              */
/* -------------------------------------------------------------------------- */

export const StaggerList: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const reduced = useMotionReduced();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.035, delayChildren: 0.02 },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const StaggerItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const reduced = useMotionReduced();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: {
            y: { duration: 0.28, ease: 'linear' },
            opacity: { duration: 0.24, ease: 'easeOut' },
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/* -------------------------------------------------------------------------- */
/* Animated Overlay (Unified Smooth Modal / Drawer / Fullscreen Backdrop)     */
/* -------------------------------------------------------------------------- */

export const AnimatedOverlay: React.FC<{
  open: boolean;
  onClose?: () => void;
  variant?: 'modal' | 'drawer' | 'fullscreen';
  zIndexClassName?: string;
  backdropClassName?: string;
  backdropStyle?: React.CSSProperties;
  panelClassName?: string;
  panelStyle?: React.CSSProperties;
  role?: string;
  ariaModal?: boolean;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  closeOnBackdrop?: boolean;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  variant = 'modal',
  zIndexClassName = 'z-[70]',
  backdropClassName = 'flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-[2px]',
  backdropStyle,
  panelClassName = '',
  panelStyle,
  role = 'dialog',
  ariaModal = true,
  ariaLabelledBy,
  ariaLabel,
  closeOnBackdrop = true,
  children,
}) => {
  const reduced = useMotionReduced();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current =
        typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      const raf = window.requestAnimationFrame(() => {
        if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
          panelRef.current.focus({ preventScroll: true });
        }
      });
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && onClose) {
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.cancelAnimationFrame(raf);
        window.removeEventListener('keydown', onKeyDown);
      };
    } else if (previousFocusRef.current) {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (typeof target.focus === 'function' && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    }
  }, [open, onClose]);

  const panelInitial = reduced
    ? { opacity: 0 }
    : variant === 'drawer'
    ? { opacity: 0, x: 36 }
    : variant === 'fullscreen'
    ? { opacity: 0, scale: 0.985 }
    : { opacity: 0, y: 16, scale: 0.965 };

  const panelAnimate = reduced
    ? { opacity: 1 }
    : variant === 'drawer'
    ? { opacity: 1, x: 0 }
    : variant === 'fullscreen'
    ? { opacity: 1, scale: 1 }
    : { opacity: 1, y: 0, scale: 1 };

  const panelExit = reduced
    ? { opacity: 0 }
    : variant === 'drawer'
    ? { opacity: 0, x: 28 }
    : variant === 'fullscreen'
    ? { opacity: 0, scale: 0.99 }
    : { opacity: 0, y: 10, scale: 0.97 };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.16 }}
          className={`fixed inset-0 ${zIndexClassName} ${backdropClassName}`}
          style={backdropStyle ?? { backgroundColor: 'var(--scrim-backdrop)' }}
          onClick={(e) => {
            if (closeOnBackdrop && onClose && e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role={role}
            aria-modal={ariaModal}
            aria-labelledby={ariaLabelledBy}
            aria-label={ariaLabel}
            initial={panelInitial}
            animate={panelAnimate}
            exit={panelExit}
            transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
            style={panelStyle}
            className={`outline-none ${panelClassName}`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* Action Button (Morphing Idle -> Loading -> Success Micro-Interaction)      */
/* -------------------------------------------------------------------------- */

export const ActionButton: React.FC<{
  status?: 'idle' | 'loading' | 'success';
  idleLabel: string;
  loadingLabel?: string;
  successLabel?: string;
  icon?: React.ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
}> = ({
  status = 'idle',
  idleLabel,
  loadingLabel = 'Saving…',
  successLabel = 'Saved',
  icon,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}) => {
  const reduced = useMotionReduced();
  const isBusy = status === 'loading';
  return (
    <motion.button
      type={type}
      disabled={disabled || isBusy}
      onClick={onClick}
      whileTap={disabled || isBusy || reduced ? undefined : { scale: 0.97 }}
      layout={!reduced}
      transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
      className={`mc-press inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {status === 'loading' ? (
          <motion.span
            key="loading"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0.01 : 0.15 }}
            className="inline-flex items-center gap-1.5"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span>{loadingLabel}</span>
          </motion.span>
        ) : status === 'success' ? (
          <motion.span
            key="success"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            transition={{ duration: reduced ? 0.01 : 0.16 }}
            className="inline-flex items-center gap-1.5"
          >
            <AnimatedCheckmark size={14} />
            <span>{successLabel}</span>
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0.01 : 0.15 }}
            className="inline-flex items-center gap-1.5"
          >
            {icon}
            <span>{idleLabel}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
};

/* -------------------------------------------------------------------------- */
/* Directional Step Container (Multi-Step Wizard Forward / Back Slide)        */
/* -------------------------------------------------------------------------- */

export const DirectionalStepContainer: React.FC<{
  stepKey: string | number;
  direction?: 1 | -1;
  children: React.ReactNode;
  className?: string;
}> = ({ stepKey, direction = 1, children, className = '' }) => {
  const reduced = useMotionReduced();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={stepKey}
        initial={reduced ? { opacity: 0 } : { opacity: 0, x: direction * 24 }}
        animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, x: direction * -24 }}
        transition={reduced ? { duration: 0.01 } : { duration: 0.22, ease: [0.22, 1, 0.3, 1] }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* Botanical Goal Celebration (Duolingo x Apple Health Organic Completion)    */
/* -------------------------------------------------------------------------- */

const CELEBRATION_PETALS = [
  { x: -34, y: -26, delay: 0.08, size: 6, tone: 'var(--primary)' },
  { x: 36, y: -22, delay: 0.14, size: 5, tone: 'var(--accent-secondary)' },
  { x: -42, y: 12, delay: 0.18, size: 5, tone: 'var(--accent-border)' },
  { x: 40, y: 14, delay: 0.12, size: 6, tone: 'var(--primary)' },
  { x: -16, y: -42, delay: 0.22, size: 4, tone: 'var(--accent-secondary)' },
  { x: 18, y: -38, delay: 0.16, size: 5, tone: 'var(--sage-text)' },
];

export const BotanicalGoalCelebration: React.FC<{
  title: string;
  subtitle?: string;
  size?: 'compact' | 'hero';
  className?: string;
}> = ({ title, subtitle, size = 'hero', className = '' }) => {
  const reduced = useMotionReduced();
  const isHero = size === 'hero';
  const badgeDim = isHero ? 'w-16 h-16' : 'w-11 h-11';
  const checkSize = isHero ? 28 : 20;

  return (
    <div
      className={`relative flex flex-col items-center justify-center text-center ${
        isHero ? 'py-14 px-6 gap-4' : 'py-8 px-4 gap-2.5'
      } ${className}`}
    >
      {/* Breathing botanical aura + floating petal particles */}
      <div className="relative flex items-center justify-center">
        {!reduced && (
          <motion.div
            aria-hidden="true"
            initial={{ scale: 0.65, opacity: 0 }}
            animate={{ scale: [0.92, 1.18, 1], opacity: [0.45, 0.22, 0.32] }}
            transition={{ duration: 1.8, ease: 'easeOut' }}
            className={`absolute rounded-full bg-[var(--accent-soft)] blur-md ${
              isHero ? 'w-28 h-28' : 'w-18 h-18'
            }`}
          />
        )}

        {!reduced &&
          CELEBRATION_PETALS.map((p, idx) => (
            <motion.span
              key={idx}
              aria-hidden="true"
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
              animate={{
                opacity: [0, 0.9, 0],
                x: p.x * (isHero ? 1 : 0.7),
                y: p.y * (isHero ? 1 : 0.7) - (isHero ? 14 : 8),
                scale: [0.5, 1.15, 0.8],
              }}
              transition={{ duration: 1.15, delay: p.delay, ease: [0.22, 1, 0.36, 1] }}
              style={{
                width: p.size,
                height: p.size,
                backgroundColor: p.tone,
              }}
              className="absolute rounded-full pointer-events-none"
            />
          ))}

        <motion.div
          initial={reduced ? false : { scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
          className={`relative z-10 ${badgeDim} rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] flex items-center justify-center shadow-warm-md`}
        >
          <AnimatedCheckmark size={checkSize} />
        </motion.div>
      </div>

      <motion.div
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0.01 } : { delay: 0.12, duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-1 max-w-sm"
      >
        <h3
          className={`font-sans font-semibold text-[var(--text-primary)] ${
            isHero ? 'text-[18px]' : 'text-[14px]'
          }`}
        >
          {title}
        </h3>
        {subtitle && (
          <p className={`text-[var(--text-secondary)] leading-relaxed ${isHero ? 'text-[13px]' : 'text-[12px]'}`}>
            {subtitle}
          </p>
        )}
      </motion.div>
    </div>
  );
};
