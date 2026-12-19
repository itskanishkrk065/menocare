import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlaskConical,
  Home,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  UserRound,
  Users,
  Video,
} from 'lucide-react';
import { clearAuthToken } from '../../api/client';
import { MonogramAvatar } from '../../components/shared/studio/StudioPrimitives';
import { MobileRoot, useMobileChrome } from '../MobileRoot';
import { TabBar, type MobileTab } from '../TabBar';
import { IconCircle, ListRow } from '../controls';
import type { DoctorMobileTab } from './contracts';

/** Which tab a section of the desktop portal belongs to on the phone. */
const TAB_OF: Record<string, DoctorMobileTab> = {
  overview: 'overview',
  patients: 'patients',
  consultations: 'consultations',
  messages: 'messages',
};

/** Sections that are a page over a tab, with where their back button goes. */
const PAGE_OF: Record<string, { title: string; backTo: DoctorMobileTab }> = {
  diagnostics: { title: 'Labs', backTo: 'overview' },
  settings: { title: 'Settings', backTo: 'overview' },
};

export interface DoctorMobileShellProps {
  /** The desktop portal's active tab. */
  activeTab: string;
  /** Switches to a desktop tab. */
  onSelect: (tab: string) => void;
  user: any;
  onLogout?: () => void;
  /** Whether the queue (the raised middle button) is showing; the portal remembers it. */
  queueOpen: boolean;
  onQueueOpenChange: (open: boolean) => void;
  /** A patient whose record is open, shown as a page over the Patients tab. */
  activePatientId?: string | null;
  activePatientName?: string | null;
  /** Closes the open patient record. */
  onClosePatient?: () => void;
  /** Changes whenever the portal refreshes its data. */
  refreshKey: unknown;
  patients: any[];
  badges?: { patients?: number | null; schedule?: number | null; messages?: number | null; queue?: number | null };
  /** Screens built for the phone, by tab. A tab without one shows the desktop content. */
  mobileViews: Partial<Record<DoctorMobileTab, React.ReactNode>>;
  children: React.ReactNode;
}

const DoctorMobileContext = createContext<{ openMore: () => void } | null>(null);

/** The "more" button for the right side of a tab's bar. */
export const DoctorMoreButton: React.FC = () => {
  const mobile = useContext(DoctorMobileContext);
  return (
    <button
      type="button"
      className="mc-mob-iconbtn"
      aria-label="More options"
      aria-haspopup="dialog"
      onClick={() => mobile?.openMore()}
    >
      <Menu className="w-[22px] h-[22px]" aria-hidden="true" />
    </button>
  );
};

const MoreSheet: React.FC<{ user: any; onSelect: (tab: string) => void; onLogout?: () => void }> = ({
  user,
  onSelect,
  onLogout,
}) => {
  const { closeSheet } = useMobileChrome();
  const go = (tab: string) => () => closeSheet(() => onSelect(tab));
  const name = String(user?.full_name || '').trim() || 'Doctor';
  return (
    <div>
      <div className="flex items-center gap-3 px-2 pt-2 pb-4">
        <MonogramAvatar name={name} size="lg" />
        <div className="min-w-0">
          <div className="text-[16px] font-semibold text-[var(--text-primary)] truncate">{name}</div>
          {user?.clinic_name ? (
            <div className="text-[13px] text-[var(--text-secondary)] truncate">{String(user.clinic_name)}</div>
          ) : user?.email ? (
            <div className="text-[13px] text-[var(--text-secondary)] truncate">{String(user.email)}</div>
          ) : null}
        </div>
      </div>
      <div className="mc-mob-card overflow-hidden">
        <ListRow
          leading={<IconCircle icon={FlaskConical} tone="powder" />}
          title="Labs and diagnostics"
          subtitle="Reports, biomarkers and references"
          chevron
          onClick={go('diagnostics')}
        />
        <ListRow
          leading={<IconCircle icon={UserRound} tone="sand" />}
          title="Profile"
          subtitle="Your details, clinic and practice code"
          chevron
          onClick={go('settings')}
        />
        <ListRow
          leading={<IconCircle icon={Settings} tone="neutral" />}
          title="Settings"
          subtitle="Navigation, layout and appearance"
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

/**
 * The phone frame of the doctor portal: Today, the queue (the raised middle button), patients,
 * schedule and messages. Labs and settings are pages over the tabs.
 *
 * The queue exists only on the phone, so the frame remembers it itself; everything else is the
 * portal's own navigation state.
 */
export const DoctorMobileShell: React.FC<DoctorMobileShellProps> = (props) => {
  const queueOpen = props.queueOpen;
  const lastActiveTab = useRef(props.activeTab);
  useEffect(() => {
    // The portal moved to a section on its own (a patient was opened, a message arrived): leave the queue.
    if (lastActiveTab.current !== props.activeTab) {
      lastActiveTab.current = props.activeTab;
      props.onQueueOpenChange(false);
    }
  }, [props.activeTab, props.onQueueOpenChange]);

  const rootTab = TAB_OF[props.activeTab] ?? 'overview';
  const page = PAGE_OF[props.activeTab];
  // A patient's record is a page over the Patients tab.
  const patientPage = !page && rootTab === 'patients' && !!props.activePatientId;
  const pushed = Boolean(page) || patientPage;
  const visible: DoctorMobileTab = !pushed && queueOpen ? 'queue' : rootTab;
  // A page (a record, Labs, Settings) closes back onto the tab it was opened from.
  const originRef = useRef<DoctorMobileTab | null>(null);
  useEffect(() => {
    if (!pushed) originRef.current = rootTab;
  }, [pushed, rootTab]);

  const select = (tab: DoctorMobileTab) => {
    if (tab === 'queue') {
      props.onQueueOpenChange(true);
      return;
    }
    props.onQueueOpenChange(false);
    if (tab !== rootTab) props.onSelect(tab);
  };

  const tabs: [MobileTab, MobileTab, MobileTab, MobileTab] = [
    { id: 'overview', label: 'Today', icon: Home },
    { id: 'patients', label: 'Patients', icon: Users, badge: props.badges?.patients },
    { id: 'consultations', label: 'Schedule', icon: Video, badge: props.badges?.schedule },
    { id: 'messages', label: 'Messages', icon: MessageSquare, badge: props.badges?.messages, badgeTone: 'alert' },
  ];

  const body = pushed ? props.children : props.mobileViews[visible] ?? props.children;
  const showDesktop = !pushed && props.mobileViews[visible] === undefined;

  return (
    <MobileRoot
      viewKey={pushed ? `page:${props.activeTab}:${props.activePatientId ?? ''}` : `tab:${visible}`}
      pushed={pushed}
      title={patientPage ? props.activePatientName || 'Patient' : page?.title}
      onBack={() => {
        if (patientPage) props.onClosePatient?.();
        else props.onSelect(originRef.current ?? page?.backTo ?? rootTab);
      }}
      pageClassName="doctor-portal-container px-4 pt-2"
      tabBar={
        <TabBar
          tabs={tabs}
          activeId={visible}
          hidden={pushed}
          onSelect={(id) => select(id as DoctorMobileTab)}
          action={{
            label: 'Queue',
            icon: ListChecks,
            onClick: () => select('queue'),
            attention: (props.badges?.queue ?? 0) > 0,
          }}
        />
      }
    >
      <DoctorBody showDesktopPad={showDesktop} user={props.user} onSelect={props.onSelect} onLogout={props.onLogout}>
        {body}
      </DoctorBody>
    </MobileRoot>
  );
};

const DoctorBody: React.FC<{
  children: React.ReactNode;
  showDesktopPad: boolean;
  user: any;
  onSelect: (tab: string) => void;
  onLogout?: () => void;
}> = ({ children, showDesktopPad, user, onSelect, onLogout }) => {
  const { pushSheet } = useMobileChrome();
  const mobile = useMemo(
    () => ({
      openMore: () =>
        pushSheet({
          key: 'more',
          title: 'More',
          content: <MoreSheet user={user} onSelect={onSelect} onLogout={onLogout} />,
        }),
    }),
    [pushSheet, user, onSelect, onLogout]
  );
  return (
    <DoctorMobileContext.Provider value={mobile}>
      {showDesktopPad ? <div className="px-4 pt-3 pb-24">{children}</div> : children}
    </DoctorMobileContext.Provider>
  );
};

