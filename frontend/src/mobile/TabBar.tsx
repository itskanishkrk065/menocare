import React from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { useMotionReduced } from '../components/shared/motion/MotionPrimitives';
import { useHaptics } from './controls';

export interface MobileTab {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number | null;
  badgeTone?: 'alert' | 'neutral';
}

/**
 * The floating tab bar: four destinations and, in the middle, the one thing this portal is for.
 * Each icon sits in a 46 x 44 area, well above the 44pt minimum for a fingertip.
 */
export const TabBar: React.FC<{
  tabs: [MobileTab, MobileTab, MobileTab, MobileTab];
  action: { label: string; icon: LucideIcon; onClick: () => void; attention?: boolean };
  activeId: string | null;
  onSelect: (id: string) => void;
  /** Steps aside while a page is shown over the tabs. */
  hidden?: boolean;
}> = ({ tabs, action, activeId, onSelect, hidden = false }) => {
  const reduced = useMotionReduced();
  const vibrate = useHaptics();
  const ActionIcon = action.icon;

  const renderTab = (tab: MobileTab) => {
    const Icon = tab.icon;
    const active = tab.id === activeId;
    return (
      <button
        key={tab.id}
        type="button"
        role="tab"
        aria-selected={active}
        aria-label={tab.label}
        className="mc-mob-tab"
        data-active={active}
        onClick={() => {
          if (active) return;
          vibrate('light');
          onSelect(tab.id);
        }}
      >
        {active && (
          <motion.span
            layoutId="mc-mob-active-tab"
            className="mc-mob-tab__pill"
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }}
          />
        )}
        <span className="mc-mob-tab__icon">
          <Icon className="w-[22px] h-[22px]" aria-hidden="true" strokeWidth={active ? 2.4 : 2} />
          {tab.badge ? (
            <span className="mc-mob-badge" data-tone={tab.badgeTone ?? 'neutral'} aria-label={`${tab.badge} new`}>
              {tab.badge > 99 ? '99+' : tab.badge}
            </span>
          ) : null}
        </span>
        <span className="mc-mob-tab__label">{tab.label}</span>
      </button>
    );
  };

  return (
    <motion.nav
      className="mc-mob-tabbar"
      aria-label="Main"
      aria-hidden={hidden}
      initial={false}
      animate={{ y: hidden ? 150 : 0, opacity: hidden ? 0 : 1 }}
      transition={reduced ? { duration: 0.16 } : { type: 'spring', stiffness: 400, damping: 38 }}
      style={{ pointerEvents: hidden ? 'none' : undefined }}
    >
      <div className="mc-mob-tabbar__pill">
        {renderTab(tabs[0])}
        {renderTab(tabs[1])}
        <button
          type="button"
          className="mc-mob-action"
          data-attention={action.attention && !reduced ? 'true' : undefined}
          aria-label={action.label}
          onClick={() => {
            vibrate('medium');
            action.onClick();
          }}
        >
          <span className="mc-mob-action__button">
            <ActionIcon className="w-[26px] h-[26px]" aria-hidden="true" strokeWidth={2.4} />
          </span>
          <span className="mc-mob-tab__label">{action.label}</span>
        </button>
        {renderTab(tabs[2])}
        {renderTab(tabs[3])}
      </div>
    </motion.nav>
  );
};
