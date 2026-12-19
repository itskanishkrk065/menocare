import React, { useCallback, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useHaptics } from './controls';

/** How far (in px) a pull has to go before letting go refreshes. */
const ARM_AT = 64;
const MAX_PULL = 96;

/**
 * The frame of a tab's screen: a bar that stays while the content scrolls, a big title that
 * scrolls away with it, and pull-to-refresh where there is something to refresh.
 */
export const TabPage: React.FC<{
  /** Short title for the bar that stays put. */
  title: string;
  /** Big title at the top of the content. */
  largeTitle?: React.ReactNode;
  /** A line under the big title. */
  subtitle?: React.ReactNode;
  /** Buttons on the right of the bar. */
  right?: React.ReactNode;
  /** Enables pull-to-refresh. */
  onRefresh?: () => Promise<unknown> | unknown;
  /** Pinned above the tab bar, for the screen's main action. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, largeTitle, subtitle, right, onRefresh, footer, children }) => {
  const vibrate = useHaptics();
  const scroller = useRef<HTMLDivElement | null>(null);
  const pull = useMotionValue(0);
  const iconTurn = useTransform(pull, (value) => value * 3.2);
  const indicatorVisible = useTransform(pull, (value) => (value > 0.5 ? 1 : 0));
  const [refreshing, setRefreshing] = useState(false);
  const gesture = useRef({ active: false, startY: 0, armed: false });
  const [elevated, setElevated] = useState(false);
  const [compact, setCompact] = useState(false);
  const refreshingRef = useRef(false);

  const settle = useCallback((open: boolean) => {
    animate(pull, open ? 30 : 0, { type: 'spring', stiffness: 460, damping: open ? 34 : 30 });
  }, [pull]);

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const el = scroller.current;
    gesture.current.active = Boolean(onRefresh) && !refreshingRef.current && !!el && el.scrollTop <= 0;
    gesture.current.startY = event.touches[0]?.clientY ?? 0;
    gesture.current.armed = false;
  };

  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const state = gesture.current;
    if (!state.active) return;
    const el = scroller.current;
    if (!el || el.scrollTop > 0) {
      state.active = false;
      return;
    }
    const next = Math.max(0, Math.min((event.touches[0]?.clientY ?? state.startY) - state.startY, MAX_PULL * 2) * 0.5);
    pull.set(next);
    if (!state.armed && next >= ARM_AT) {
      state.armed = true;
      vibrate('light');
    } else if (state.armed && next < ARM_AT - 12) {
      state.armed = false;
    }
  };

  const onTouchEnd = async () => {
    const state = gesture.current;
    if (!state.active) return;
    state.active = false;
    if (state.armed && onRefresh) {
      state.armed = false;
      refreshingRef.current = true;
      setRefreshing(true);
      vibrate('medium');
      settle(true);
      try {
        await onRefresh();
      } finally {
        refreshingRef.current = false;
        setRefreshing(false);
        settle(false);
      }
      return;
    }
    settle(false);
  };

  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const top = event.currentTarget.scrollTop;
    setElevated(top > 8);
    setCompact(top > 34);
  };

  return (
    <div className="mc-mob-tabpage">
      <div
        className="mc-mob-tabheader"
        data-elevated={elevated}
        data-compact={largeTitle ? compact : true}
      >
        <span className="mc-mob-tabheader__title">{title}</span>
        {right}
      </div>
      <div className="relative flex flex-col flex-1 min-h-0 overflow-hidden">
        {onRefresh && (
          <motion.div className="mc-mob-ptr" style={{ y: pull, opacity: indicatorVisible }} aria-hidden="true">
            {refreshing ? (
              <ChevronDown className="w-[18px] h-[18px] animate-spin" />
            ) : (
              <motion.div style={{ rotate: iconTurn }}>
                <ChevronDown className="w-[18px] h-[18px]" />
              </motion.div>
            )}
          </motion.div>
        )}
        <div
          ref={scroller}
          className="mc-mob-scroll"
          onScroll={onScroll}
          onTouchStart={onRefresh ? onTouchStart : undefined}
          onTouchMove={onRefresh ? onTouchMove : undefined}
          onTouchEnd={onRefresh ? onTouchEnd : undefined}
          onTouchCancel={onRefresh ? onTouchEnd : undefined}
        >
          {largeTitle ? (
            <div className="mc-mob-largetitle">
              <h1>{largeTitle}</h1>
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
          ) : null}
          {children}
          <div className="mc-mob-tabbar-space" />
        </div>
      </div>
      {footer}
    </div>
  );
};
