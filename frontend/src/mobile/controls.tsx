import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion, type PanInfo } from 'framer-motion';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { useMotionReduced } from '../components/shared/motion/MotionPrimitives';

/* ---------------------------------------------------------------------------------------------- */
/* Haptics                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

export type HapticKind = 'light' | 'medium' | 'success' | 'warning';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  light: 10,
  medium: 20,
  success: [10, 50, 20],
  warning: [24, 70, 24],
};

/** A short vibration where the browser allows one (Android). iOS Safari ignores it silently. */
export function useHaptics() {
  return useCallback((kind: HapticKind = 'light') => {
    try {
      const nav = navigator as Navigator & { vibrate?: (pattern: number | number[]) => boolean };
      if (typeof nav?.vibrate === 'function') nav.vibrate(HAPTIC_PATTERNS[kind]);
    } catch {
      /* not supported on this browser */
    }
  }, []);
}

/* ---------------------------------------------------------------------------------------------- */
/* Press feedback                                                                                  */
/* ---------------------------------------------------------------------------------------------- */

export interface PressableProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  id?: string;
  title?: string;
  role?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Called after a tap. */
  onTap?: () => void;
  /** The haptic to give on a tap; null for none. */
  haptic?: HapticKind | null;
  'aria-label'?: string;
  'aria-pressed'?: boolean | 'mixed';
  'aria-haspopup'?: boolean | 'dialog' | 'menu' | 'listbox' | 'tree' | 'grid';
}

/** A button that answers the finger: a small shrink while pressed and, by default, a light haptic. */
export const Pressable: React.FC<PressableProps> = ({ onTap, haptic = 'light', onClick, children, ...rest }) => {
  const reduced = useMotionReduced();
  const vibrate = useHaptics();
  return (
    <motion.button
      {...rest}
      whileTap={reduced ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 620, damping: 34 }}
      onClick={(event) => {
        if (haptic) vibrate(haptic);
        onClick?.(event);
        onTap?.();
      }}
    >
      {children}
    </motion.button>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Segmented control                                                                               */
/* ---------------------------------------------------------------------------------------------- */

export interface SegmentOption {
  id: string;
  label: string;
  badge?: number | null;
}

export const SegmentedControl: React.FC<{
  options: SegmentOption[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
}> = ({ options, value, onChange, label, className = '' }) => {
  const layoutKey = useId();
  const vibrate = useHaptics();
  const reduced = useMotionReduced();
  return (
    <div className={`mc-mob-seg ${className}`} role="tablist" aria-label={label}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className="mc-mob-seg__item"
            data-selected={selected}
            onClick={() => {
              if (selected) return;
              vibrate('light');
              onChange(option.id);
            }}
          >
            {selected && (
              <motion.span
                layoutId={layoutKey}
                className="mc-mob-seg__thumb"
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
            <span className="mc-mob-seg__label">{option.label}</span>
            {option.badge ? <span className="mc-mob-seg__badge">{option.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Swipe row: actions revealed by a sideways drag                                                  */
/* ---------------------------------------------------------------------------------------------- */

export interface SwipeAction {
  key: string;
  label: string;
  icon?: LucideIcon;
  tone?: 'danger' | 'primary' | 'success' | 'neutral';
  onClick: () => void;
  /** A long, fast swipe performs this action straight away. */
  fullSwipe?: boolean;
}

const ACTION_WIDTH = 76;
const ACTION_TONE = {
  danger: 'var(--status-error, #a64134)',
  primary: 'var(--primary, #1e4d44)',
  success: 'var(--status-success, #2f7d5b)',
  neutral: 'var(--text-secondary, #4b5b57)',
} as const;

type SwipeSide = 0 | -1 | 1;

// Only one row is open at a time; the row that is open closes the previous one.
let closeOpenRow: (() => void) | null = null;

/**
 * A list row with actions behind it, as on iOS Mail and Android system apps.
 *
 * Drag left for `actions`, right for `leading`. A long, fast drag runs the action marked
 * `fullSwipe` at once. With "reduce motion" on, the drag is off and the row keeps its tap.
 * Every action here must also exist on the screen the row opens, for people who use a
 * keyboard or a screen reader.
 */
export const SwipeRow: React.FC<{
  actions?: SwipeAction[];
  leading?: SwipeAction[];
  children: React.ReactNode;
  className?: string;
}> = ({ actions, leading, children, className = '' }) => {
  const reduced = useMotionReduced();
  const vibrate = useHaptics();
  const [side, setSide] = useState<SwipeSide>(0);
  const iAmOpen = useRef(false);
  const trailingWidth = (actions?.length ?? 0) * ACTION_WIDTH;
  const leadingWidth = (leading?.length ?? 0) * ACTION_WIDTH;
  const canSwipe = !reduced && (trailingWidth > 0 || leadingWidth > 0);

  useEffect(() => () => {
    if (iAmOpen.current && closeOpenRow) closeOpenRow = null;
  }, []);

  const open = useCallback(
    (next: Exclude<SwipeSide, 0>) => {
      if (closeOpenRow && !iAmOpen.current) closeOpenRow();
      iAmOpen.current = true;
      closeOpenRow = () => {
        iAmOpen.current = false;
        closeOpenRow = null;
        setSide(0);
      };
      setSide(next);
    },
    []
  );

  const close = useCallback(() => {
    if (iAmOpen.current) closeOpenRow?.();
    else setSide(0);
  }, []);

  const onDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const { x, y } = info.offset;
    if (Math.abs(y) > Math.abs(x) * 1.2) {
      close();
      return;
    }
    const fullTrailing = actions?.find((action) => action.fullSwipe);
    const fullLeading = leading?.find((action) => action.fullSwipe);
    if (fullTrailing && (x < -(trailingWidth + 52) || info.velocity.x < -1000)) {
      vibrate('medium');
      close();
      fullTrailing.onClick();
      return;
    }
    if (fullLeading && (x > leadingWidth + 52 || info.velocity.x > 1000)) {
      vibrate('medium');
      close();
      fullLeading.onClick();
      return;
    }
    if (x < -32 || info.velocity.x < -420) {
      vibrate('light');
      open(-1);
    } else if (x > 32 || info.velocity.x > 420) {
      vibrate('light');
      open(1);
    } else {
      close();
    }
  };

  const renderActions = (list: SwipeAction[] | undefined, which: 'trailing' | 'leading') =>
    list?.length ? (
      <div className="mc-mob-swipe__actions" data-side={which} aria-hidden={side === 0}>
        {list.map((action) => (
          <button
            key={action.key}
            type="button"
            tabIndex={side === 0 ? -1 : 0}
            className="mc-mob-swipe__action"
            style={{ background: ACTION_TONE[action.tone ?? 'primary'] }}
            onClick={() => {
              vibrate('light');
              close();
              action.onClick();
            }}
          >
            {action.icon ? <action.icon className="w-[18px] h-[18px]" aria-hidden="true" /> : null}
            <span>{action.label}</span>
          </button>
        ))}
      </div>
    ) : null;

  return (
    <div className={`mc-mob-swipe ${className}`}>
      {renderActions(leading, 'leading')}
      {renderActions(actions, 'trailing')}
      <motion.div
        className="mc-mob-swipe__face"
        drag={canSwipe ? 'x' : false}
        dragConstraints={{ left: -trailingWidth, right: leadingWidth }}
        dragElastic={0.14}
        dragMomentum={false}
        animate={{ x: side === -1 ? -trailingWidth : side === 1 ? leadingWidth : 0 }}
        transition={{ type: 'spring', stiffness: 480, damping: 38 }}
        onDragEnd={onDragEnd}
        onClickCapture={(event) => {
          // A tap on an open row closes it instead of pressing whatever is inside the row.
          if (side !== 0) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        {children}
      </motion.div>
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* List row                                                                                        */
/* ---------------------------------------------------------------------------------------------- */

export const ListRow: React.FC<{
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  className?: string;
  disabled?: boolean;
}> = ({ leading, title, subtitle, trailing, onClick, chevron, destructive, className = '', disabled }) => {
  const vibrate = useHaptics();
  const body = (
    <>
      {leading ? <span className="mc-mob-row__leading">{leading}</span> : null}
      <span className="mc-mob-row__text">
        <span className="mc-mob-row__title" data-destructive={destructive ? 'true' : undefined}>{title}</span>
        {subtitle ? <span className="mc-mob-row__subtitle">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="mc-mob-row__trailing">{trailing}</span> : null}
      {chevron ? <ChevronRight className="w-[18px] h-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : null}
    </>
  );
  const classes = `mc-mob-row ${onClick ? 'mc-mob-row--tap' : ''} ${className}`;
  if (!onClick) {
    return <div className={classes} data-disabled={disabled ? 'true' : undefined}>{body}</div>;
  }
  return (
    <button
      type="button"
      className={classes}
      disabled={disabled}
      onClick={() => {
        vibrate('light');
        onClick();
      }}
    >
      {body}
    </button>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Small building blocks                                                                           */
/* ---------------------------------------------------------------------------------------------- */

export const SectionTitle: React.FC<{ title: string; action?: React.ReactNode }> = ({ title, action }) => (
  <div className="flex items-baseline justify-between gap-3 px-1 mb-2">
    <h2 className="mc-mob-eyebrow m-0">{title}</h2>
    {action}
  </div>
);

export type PillTone = 'sage' | 'sand' | 'blush' | 'lavender' | 'neutral' | 'powder';

const PILL_TONE: Record<PillTone, string> = {
  sage: 'bg-[var(--sage-fill)] text-[var(--sage-text)]',
  sand: 'bg-[var(--butter-fill)] text-[var(--butter-text)]',
  blush: 'bg-[var(--blush-fill)] text-[var(--blush-text)]',
  lavender: 'bg-[var(--lavender-fill)] text-[var(--lavender-text)]',
  powder: 'bg-[var(--powder-blue-fill)] text-[var(--powder-blue-text)]',
  neutral: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]',
};

export const Pill: React.FC<{ tone?: PillTone; children: React.ReactNode; className?: string }> = ({
  tone = 'neutral',
  children,
  className = '',
}) => <span className={`inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[12px] font-semibold whitespace-nowrap ${PILL_TONE[tone]} ${className}`}>{children}</span>;

export const Skeleton: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className = '', style }) => (
  <div aria-hidden="true" className={`mc-mob-skeleton ${className}`} style={style} />
);

export const IconCircle: React.FC<{ icon: LucideIcon; tone?: PillTone; size?: number; className?: string }> = ({
  icon: Icon,
  tone = 'sage',
  size = 40,
  className = '',
}) => (
  <span
    className={`inline-flex items-center justify-center shrink-0 rounded-full ${PILL_TONE[tone]} ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <Icon style={{ width: Math.round(size * 0.45), height: Math.round(size * 0.45) }} />
  </span>
);

export const EmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  compact?: boolean;
}> = ({ icon: Icon, title, description, action, compact }) => (
  <div className={`flex flex-col items-center text-center ${compact ? 'px-4 py-6' : 'px-8 py-12'}`}>
    <IconCircle icon={Icon} tone="sage" size={compact ? 44 : 56} />
    <h3 className="font-serif text-[20px] font-medium leading-tight mt-3 mb-0 text-[var(--text-primary)]">{title}</h3>
    {description ? <p className="text-[14px] leading-relaxed text-[var(--text-secondary)] mt-1.5 mb-0 max-w-[280px]">{description}</p> : null}
    {action ? (
      <Pressable
        type="button"
        className="mt-4 h-11 px-5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[14px] font-semibold"
        onTap={action.onClick}
      >
        {action.label}
      </Pressable>
    ) : null}
  </div>
);

/* ---------------------------------------------------------------------------------------------- */
/* Ring: the one number a screen is about                                                          */
/* ---------------------------------------------------------------------------------------------- */

export const Ring: React.FC<{
  /** 0 to 1 */
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
  label?: string;
}> = ({ value, size = 132, stroke = 11, color = 'var(--primary, #1e4d44)', track = 'var(--surface-secondary)', children, label }) => {
  const reduced = useMotionReduced();
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: reduced ? undefined : circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped) }}
          transition={{ duration: reduced ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
};

/**
 * A trend as a short signed label: "+1.4 pts", "−0.8 pts" or "No change".
 * Which direction is good depends on the measure, so the caller decides how to colour it.
 */
export function trendLabel(
  delta: number | null | undefined,
  unit = 'pts'
): { text: string; direction: 'up' | 'down' | 'flat' } {
  if (delta === null || delta === undefined || !Number.isFinite(delta) || Math.abs(delta) < 0.05) {
    return { text: 'No change', direction: 'flat' };
  }
  const magnitude = Math.round(Math.abs(delta) * 10) / 10;
  return delta > 0
    ? { text: `+${magnitude} ${unit}`, direction: 'up' }
    : { text: `\u2212${magnitude} ${unit}`, direction: 'down' };
}
