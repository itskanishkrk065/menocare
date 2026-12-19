import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import {
  CalendarDays,
  FileText,
  LogOut,
  Menu,
  Plus,
  Settings,
  Sparkles,
  Stethoscope,
  Sunrise,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import { clearAuthToken } from '../api/client';
import type { ThemeTransitionOrigin } from '../utils/themeManager';
import { MonogramAvatar } from '../components/shared/studio/StudioPrimitives';
import './kit/kit.css';
import { MobileRoot, useMobileChrome } from './MobileRoot';
import { TabBar, type MobileTab } from './TabBar';
import { IconCircle, ListRow } from './controls';

/** The four places along the bottom of the patient portal. */
export type PatientMobileTab = 'overview' | 'insights' | 'calendar' | 'telehealth';

/** Which tab a section of the portal belongs to. */
const TAB_OF: Record<string, PatientMobileTab> = {
  overview: 'overview',
  insights: 'insights',
  journey: 'insights',
  calendar: 'calendar',
  medications: 'calendar',
  telehealth: 'telehealth',
  labs: 'telehealth',
  care_companion: 'telehealth',
};

/** Sections that are a page over a tab, with where their back button goes. */
const PAGE_OF: Record<string, { title: string; backTo: PatientMobileTab }> = {
  journey: { title: 'My Journey', backTo: 'insights' },
  labs: { title: 'Lab Results', backTo: 'telehealth' },
  care_companion: { title: 'Care Companion', backTo: 'telehealth' },
  reports: { title: 'Reports', backTo: 'overview' },
  settings: { title: 'Settings', backTo: 'overview' },
  my_menocare: { title: 'My MenoCare', backTo: 'overview' },
};

export const isPatientMobilePage = (activeTab: string): boolean => activeTab in PAGE_OF;

export interface PatientMobileShellProps {
  activeTab: string;
  onSelect: (tab: string) => void;
  user: any;
  onLogout?: (origin?: ThemeTransitionOrigin) => void;
  onOpenCheckIn: () => void;
  checkInDone: boolean;
  insightBadge?: number | null;
  careBadge?: number | null;
  /** Screens built for the phone, by tab. A tab without one shows the desktop content. */
  mobileViews: Partial<Record<PatientMobileTab, React.ReactNode>>;
  onRefresh?: () => Promise<unknown> | unknown;
  children: React.ReactNode;
}

const PatientMobileContext = createContext<{ openMore: () => void } | null>(null);

/** The "more" button for the right side of a tab's bar. */
export const PatientMoreButton: React.FC = () => {
  const mobile = useContext(PatientMobileContext);
  return (
    <button
      type="button"
      className="mc-kit-iconbtn"
      aria-label="Menu"
      aria-haspopup="dialog"
      title="Menu"
      onClick={() => mobile?.openMore()}
    >
      <Menu className="w-[20px] h-[20px]" aria-hidden="true" strokeWidth={2.2} />
      <span>Menu</span>
    </button>
  );
};

const MoreSheet: React.FC<{
  user: any;
  onSelect: (tab: string) => void;
  onLogout?: () => void;
}> = ({ user, onSelect, onLogout }) => {
  const { closeSheet } = useMobileChrome();
  const go = (tab: string) => () => closeSheet(() => onSelect(tab));
  const name = String(user?.full_name || '').trim() || 'You';
  return (
    <div>
      <div className="flex items-center gap-3 px-2 pt-2 pb-4">
        <MonogramAvatar name={name} size="lg" />
        <div className="min-w-0">
          <div className="text-[16px] font-semibold text-[var(--text-primary)] truncate">{name}</div>
          {user?.email ? (
            <div className="text-[13px] text-[var(--text-secondary)] truncate">{String(user.email)}</div>
          ) : null}
        </div>
      </div>
      <div className="mc-mob-card overflow-hidden">
        <ListRow
          leading={<IconCircle icon={FileText} tone="powder" />}
          title="Reports"
          subtitle="Your summary to share with your clinician"
          chevron
          onClick={go('reports')}
        />
        <ListRow
          leading={<IconCircle icon={Sparkles} tone="lavender" />}
          title="My MenoCare"
          subtitle="How this app works for you"
          chevron
          onClick={go('my_menocare')}
        />
        <ListRow
          leading={<IconCircle icon={UserRound} tone="sand" />}
          title="Profile and settings"
          subtitle="Personal details, appearance, notifications"
          chevron
          onClick={go('settings')}
        />
        <ListRow
          leading={<IconCircle icon={Settings} tone="neutral" />}
          title="Portal settings"
          subtitle="Navigation and layout"
          chevron
          onClick={go('settings')}
        />
      </div>
      {onLogout ? (
        <div className="mc-mob-card overflow-hidden mt-3">
          <ListRow
            leading={<IconCircle icon={LogOut} tone="blush" />}
            title="Sign out"
            destructive
            onClick={() =>
              closeSheet(() => {
                clearAuthToken();
                onLogout?.();
              })
            }
          />
        </div>
      ) : null}
    </div>
  );
};

const PatientMobileBody: React.FC<PatientMobileShellProps & { rootTab: PatientMobileTab; pushed: boolean }> = ({
  rootTab,
  pushed,
  ...props
}) => {
  const { pushSheet } = useMobileChrome();

  const mobile = useMemo(
    () => ({
      openMore: () =>
        pushSheet({
          key: 'more',
          title: 'More',
          content: (
            <MoreSheet
              user={props.user}
              onSelect={props.onSelect}
              onLogout={props.onLogout && (() => props.onLogout?.())}
            />
          ),
        }),
    }),
    [pushSheet, props.user, props.onSelect, props.onLogout]
  );

  // A tab that has no screen of its own yet shows the desktop content, with room to breathe.
  const native = props.mobileViews[rootTab];
  const content = pushed ? props.children : native ?? props.children;
  const needsRoom = !pushed && native === undefined;

  return (
    <PatientMobileContext.Provider value={mobile}>
      {needsRoom ? <div className="px-4 pt-3">{content}</div> : content}
    </PatientMobileContext.Provider>
  );
};

/**
 * The phone frame of the patient portal. It takes the portal's own navigation state (the active
 * tab), decides whether that is one of the four tabs or a page over them, and animates between.
 * Screens built for the phone replace the desktop content; everything else is shown as a page.
 */
export const PatientMobileShell: React.FC<PatientMobileShellProps> = (props) => {
  const rootTab = TAB_OF[props.activeTab] ?? 'overview';
  const page = PAGE_OF[props.activeTab];
  const pushed = Boolean(page);
  // A page closes back onto the tab it was opened from (Reports and Settings can open from any).
  const originRef = useRef<PatientMobileTab | null>(null);
  useEffect(() => {
    if (!pushed) originRef.current = rootTab;
  }, [pushed, rootTab]);

  const tabs: [MobileTab, MobileTab, MobileTab, MobileTab] = [
    { id: 'overview', label: 'Today', icon: Sunrise },
    { id: 'insights', label: 'Insights', icon: TrendingUp, badge: props.insightBadge, badgeTone: 'alert' },
    { id: 'calendar', label: 'Cycle', icon: CalendarDays },
    { id: 'telehealth', label: 'Care', icon: Stethoscope, badge: props.careBadge },
  ];

  return (
    <MobileRoot
      viewKey={pushed ? props.activeTab : rootTab}
      pushed={pushed}
      title={page?.title}
      onBack={() => props.onSelect(originRef.current ?? page?.backTo ?? rootTab)}
      pageClassName="patient-portal-container px-4 pt-2"
      tabBar={
        <TabBar
          tabs={tabs}
          activeId={rootTab}
          hidden={pushed}
          onSelect={props.onSelect}
          action={{ label: 'Check-in', icon: Plus, onClick: props.onOpenCheckIn, attention: !props.checkInDone }}
        />
      }
    >
      <PatientMobileBody {...props} rootTab={rootTab} pushed={pushed} />
    </MobileRoot>
  );
};
