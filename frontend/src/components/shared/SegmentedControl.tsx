import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { TOGGLE_SPRING, useMotionReduced } from './motion/MotionPrimitives';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
}

export interface SegmentedControlProps<T extends string | number> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Width (px) of the soft fade painted on each scrollable edge of a horizontal strip. */
const SCROLL_FADE_PX = 20;
/** Scroll distance (px) that must be travelled before an edge counts as "more content". */
const SCROLL_EDGE_EPSILON = 4;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    (document.documentElement.getAttribute('data-motion') === 'reduced' ||
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  );
}

function isHorizontallyScrollable(el: HTMLElement): boolean {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return true;
  }
  const overflowX = window.getComputedStyle(el).overflowX;
  return overflowX === 'auto' || overflowX === 'scroll';
}

/**
 * Horizontally scrolls `container` so `target` is fully in view with `marginPx` of breathing
 * room — centred when it fits, otherwise aligned to its nearest edge.
 *
 * Only mutates `container`'s own scroll position. It never calls `scrollIntoView()`, so the
 * window and ancestor scrollers are never moved (no vertical page jumps).
 */
export function revealTargetHorizontally(
  container: HTMLElement,
  target: HTMLElement,
  behavior: ScrollBehavior,
  marginPx = 0
): void {
  if (!isHorizontallyScrollable(container)) return;
  const maxScrollLeft = container.scrollWidth - container.clientWidth;
  if (maxScrollLeft <= 1) return;

  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const targetLeft = targetRect.left - containerRect.left + container.scrollLeft;
  const targetRight = targetLeft + targetRect.width;
  const viewLeft = container.scrollLeft + marginPx;
  const viewRight = container.scrollLeft + container.clientWidth - marginPx;

  // Already fully visible (and clear of any edge fade) — never yank the strip.
  if (targetLeft >= viewLeft && targetRight <= viewRight) return;

  const fitsWithMargins = targetRect.width + marginPx * 2 <= container.clientWidth;
  let nextLeft: number;
  if (fitsWithMargins) {
    nextLeft = targetLeft + targetRect.width / 2 - container.clientWidth / 2;
  } else {
    nextLeft =
      targetLeft < viewLeft
        ? targetLeft - marginPx
        : targetRight - container.clientWidth + marginPx;
  }
  nextLeft = Math.max(0, Math.min(maxScrollLeft, nextLeft));
  if (Math.abs(nextLeft - container.scrollLeft) < 1) return;

  if (typeof container.scrollTo === 'function') {
    container.scrollTo({ left: nextLeft, behavior });
  } else {
    container.scrollLeft = nextLeft;
  }
}

/**
 * Builds an edge-fade mask so a horizontally scrollable strip gently dissolves at whichever
 * edge still has more content, instead of hard-clipping items mid-letter.
 */
export function buildHorizontalFadeMask(
  canScrollLeft: boolean,
  canScrollRight: boolean,
  fadePx: number = SCROLL_FADE_PX
): React.CSSProperties | undefined {
  if (!canScrollLeft && !canScrollRight) return undefined;
  const stops: string[] = [];
  if (canScrollLeft) stops.push('rgba(0, 0, 0, 0) 0px', `#000 ${fadePx}px`);
  if (canScrollRight) stops.push(`#000 calc(100% - ${fadePx}px)`, 'rgba(0, 0, 0, 0) 100%');
  const maskImage = `linear-gradient(to right, ${stops.join(', ')})`;
  return { WebkitMaskImage: maskImage, maskImage };
}

export interface HorizontalScrollFadeState {
  canScrollLeft: boolean;
  canScrollRight: boolean;
  /** Spread onto the scroll container. `undefined` when nothing is clipped. */
  maskStyle: React.CSSProperties | undefined;
  /** Re-reads scroll geometry (call after content changes that are not resize/scroll driven). */
  remeasure: () => void;
}

/**
 * Tracks whether a horizontal scroller still has content hidden past its left/right edge.
 * Re-measures on scroll, on size changes (ResizeObserver) and whenever `remeasure()` is called.
 */
export function useHorizontalScrollFade(
  scrollRef: React.RefObject<HTMLElement | null>,
  {
    fadePx = SCROLL_FADE_PX,
    onResize: onContainerResize,
  }: { fadePx?: number; onResize?: () => void } = {}
): HorizontalScrollFadeState {
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const remeasure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (!isHorizontallyScrollable(el)) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const overflow = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(overflow > 1 && el.scrollLeft > SCROLL_EDGE_EPSILON);
    setCanScrollRight(overflow - el.scrollLeft > SCROLL_EDGE_EPSILON);
  }, [scrollRef]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    remeasure();
    const onScroll = () => remeasure();
    const onResize = () => {
      remeasure();
      onContainerResize?.();
    };

    el.addEventListener('scroll', onScroll, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(el);
    } else {
      window.addEventListener('resize', onResize);
    }

    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) onResize();
    });

    return () => {
      cancelled = true;
      el.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [scrollRef, remeasure, onContainerResize]);

  const maskStyle = useMemo(
    () => buildHorizontalFadeMask(canScrollLeft, canScrollRight, fadePx),
    [canScrollLeft, canScrollRight, fadePx]
  );

  return { canScrollLeft, canScrollRight, maskStyle, remeasure };
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedControlProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);
  const pillLayoutId = useId();
  const reduced = useMotionReduced();
  const previousValueRef = useRef<T>(value);

  // ≥40px touch targets on mobile (min-h-[40px] below); sm+ keeps the compact vertical rhythm.
  const paddingClass =
    size === 'sm'
      ? 'px-2.5 py-2 sm:py-1.5 text-[12px]'
      : 'px-3.5 py-2 sm:py-1.5 text-[12.5px]';

  const revealActiveTab = useCallback((behavior: ScrollBehavior) => {
    const container = scrollRef.current;
    const activeEl = activeTabRef.current;
    // Margin keeps the active tab clear of the edge fade, not merely inside the clip box.
    if (container && activeEl) {
      revealTargetHorizontally(container, activeEl, behavior, SCROLL_FADE_PX);
    }
  }, []);

  const handleStripResize = useCallback(() => revealActiveTab('auto'), [revealActiveTab]);

  const { maskStyle, remeasure } = useHorizontalScrollFade(scrollRef, { onResize: handleStripResize });
  const optionsKey = options.map((opt) => `${String(opt.value)}:${opt.label}:${opt.badge ?? ''}`).join('\u0001');

  // Keep the active tab in view whenever the selection or options change. The first reveal
  // (mount, or a freshly switched view) snaps instantly so nothing visibly slides; later changes glide.
  useLayoutEffect(() => {
    const shouldGlide = previousValueRef.current !== value && !prefersReducedMotion();
    previousValueRef.current = value;
    revealActiveTab(shouldGlide ? 'smooth' : 'auto');
    remeasure();
  }, [value, optionsKey, revealActiveTab, remeasure]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (options.length < 2) return;
    let nextIdx: number;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % options.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + options.length) % options.length;
    } else {
      return;
    }
    e.preventDefault();
    onChange(options[nextIdx].value);
    // Roving tabindex: move keyboard focus along with the selection (without scrolling the window).
    scrollRef.current
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [nextIdx]?.focus({ preventScroll: true });
  };

  return (
    <div
      className={`inline-flex min-w-0 max-w-full rounded-full bg-[var(--surface-secondary)] border border-[var(--border-hairline)] ${className}`}
    >
      <div
        ref={scrollRef}
        role="tablist"
        aria-label={ariaLabel}
        style={maskStyle}
        className="flex items-center gap-0.5 p-1 min-w-0 max-w-full rounded-full overflow-x-auto scrollbar-none overflow-touch"
      >
        {options.map((opt, idx) => {
          const active = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              ref={active ? activeTabRef : undefined}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(opt.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-full font-medium whitespace-nowrap transition-colors duration-150 tabular-nums cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${paddingClass} ${
                active
                  ? 'text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={pillLayoutId}
                  transition={reduced ? { duration: 0.01 } : TOGGLE_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[var(--card-bg)] border border-[var(--border-hairline)] shadow-warm-xs"
                />
              )}
              <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
                {opt.icon && <span aria-hidden="true">{opt.icon}</span>}
                <span>{opt.label}</span>
                {opt.badge !== undefined && opt.badge !== 0 && (
                  <span
                    className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                        : 'bg-[var(--card-bg)] text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.badge}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
