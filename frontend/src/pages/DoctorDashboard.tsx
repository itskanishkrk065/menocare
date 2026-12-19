import React, { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import {
  LayoutDashboard,
  Users,
  Video,
  FlaskConical,
  Calendar,
  MessageSquare,
  Settings,
} from 'lucide-react';
import { api } from '../api/client';
import { DailyCommandCenter } from '../components/doctor/DailyCommandCenter';
import type { DoctorDrillDown } from '../doctor-dashboard/DoctorWidgets';
import { PatientDirectoryView } from '../components/doctor/PatientDirectoryView';
import { ConsultationsHub } from '../components/doctor/ConsultationsHub';
import { DiagnosticsHub } from '../components/doctor/DiagnosticsHub';
import { ScheduleMeetingModal } from '../components/doctor/ScheduleMeetingModal';
import { DoctorChatHub } from '../components/doctor/DoctorChatHub';
import { DoctorSettingsView } from '../components/doctor/DoctorSettingsView';
import { DoctorCommandPalette } from '../components/doctor/DoctorCommandPalette';
import { DoctorBottomNav } from '../components/navigation/DoctorBottomNav';
import { useIsMobile } from '../mobile/useIsMobile';
import { DoctorMobileShell, HomeScreen, PatientsScreen, QueueScreen } from '../mobile/doctor/lazyDoctor';
import {
  PortalNavigationShell,
  type PortalNavLayout,
  type PortalSidebarMode,
} from '../components/navigation/PortalNavigationShell';
import { AnimatedOverlay, PageTransitionContainer, useToast } from '../components/shared';
import { useDoctorPreferences } from '../utils/doctorPreferences';
import { runCircularRevealTransition, type ThemeTransitionOrigin } from '../utils/themeManager';

// A patient's record is large and brings the charting library; it loads when a patient is opened.
const PatientRecord = lazy(() =>
  import('../components/doctor/PatientProfileView').then((module) => ({ default: module.PatientProfileView }))
);
const LazyPatientRecord: React.FC<React.ComponentProps<typeof PatientRecord>> = (props) => (
  <Suspense fallback={<div aria-hidden="true" className="rounded-2xl bg-[var(--surface-secondary, #eff2f0)] animate-pulse min-h-[320px]" />}>
    <PatientRecord {...props} />
  </Suspense>
);

interface DoctorDashboardProps {
  user: any;
  onLogout?: (origin?: ThemeTransitionOrigin) => void;
}

type DoctorTabId = 'overview' | 'patients' | 'consultations' | 'diagnostics' | 'messages' | 'settings';

const VALID_DOCTOR_TABS: DoctorTabId[] = [
  'overview',
  'patients',
  'consultations',
  'diagnostics',
  'messages',
  'settings',
];

function readDoctorHashState(): { tab: DoctorTabId; patientId: string | null } {
  if (typeof window === 'undefined') return { tab: 'overview', patientId: null };
  const hash = window.location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const rawTab = params.get('tab') as DoctorTabId | null;
  const tab = rawTab && VALID_DOCTOR_TABS.includes(rawTab) ? rawTab : 'overview';
  const patientId = params.get('patient') || null;
  return { tab, patientId };
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ user, onLogout }) => {
  const toast = useToast();
  const [prefs] = useDoctorPreferences();
  const initialHash = readDoctorHashState();
  const [activeTab, setActiveTabState] = useState<DoctorTabId>(initialHash.tab);
  const [selectedPatientId, setSelectedPatientIdState] = useState<string | null>(initialHash.patientId);

  const [doctorProfile, setDoctorProfile] = useState<any | null>(null);
  const [overviewData, setOverviewData] = useState<any | null>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [messageThreads, setMessageThreads] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dataVersion, setDataVersion] = useState(0);
  const isMobile = useIsMobile();
  // Phones only: whether the queue (the raised middle button) is showing.
  const [mobileQueueOpen, setMobileQueueOpen] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [lastPatientContext, setLastPatientContext] = useState<{ id: string; name: string } | null>(() => {
    try {
      const raw = sessionStorage.getItem('menocare_last_patient_ctx');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Single-key chord shortcut refs (`g` followed by destination key)
  const gChordPendingRef = useRef(false);
  const gChordTimerRef = useRef<number | null>(null);

  // Meeting modal state
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [meetingModalPatientId, setMeetingModalPatientId] = useState<string | null>(null);

  // Widget drill-down filter state
  const [directoryDrill, setDirectoryDrill] = useState<DoctorDrillDown | null>(null);
  const [consultDrillFilter, setConsultDrillFilter] = useState<string | undefined>(undefined);

  // Phones slide between tabs and pages in their own frame, so there the switch is applied at
  // once; the desktop keeps its circular reveal.
  const reveal = useCallback(
    (apply: () => void, origin?: ThemeTransitionOrigin) => {
      if (isMobile) apply();
      else runCircularRevealTransition(apply, origin);
    },
    [isMobile]
  );

  const syncUrlHash = useCallback((tab: DoctorTabId, patientId: string | null) => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    if (patientId) {
      params.set('patient', patientId);
    } else if (tab !== 'overview') {
      params.set('tab', tab);
    }
    const nextHash = params.toString() ? `#${params.toString()}` : '';
    if (window.location.hash !== nextHash) {
      // Keeps what history already holds for this entry (the phone frame notes open pages there).
      window.history.replaceState(window.history.state, '', nextHash || window.location.pathname + window.location.search);
    }
  }, []);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const selectedPatientIdRef = useRef(selectedPatientId);
  selectedPatientIdRef.current = selectedPatientId;

  useEffect(() => {
    const docName = (doctorProfile?.full_name || user?.full_name || '').trim();
    const shortName = docName ? docName.replace(/^(Dr\.\s*)+/i, 'Dr. ') : 'Clinician';
    const urgent = alerts.filter(
      (a) =>
        !a.is_acknowledged_by_doctor &&
        ['emergency', 'urgent', 'high'].includes(String(a.severity_level || '').toLowerCase())
    ).length;
    document.title = urgent > 0 ? `(${urgent}) ${shortName} · MenoCare` : `${shortName} · MenoCare`;
    return () => {
      document.title = 'MenoCare | Clinical Menopause Care Platform';
    };
  }, [doctorProfile?.full_name, user?.full_name, alerts]);

  const setActiveTab = useCallback(
    (tab: DoctorTabId, options?: { preserveDrill?: boolean }) => {
      const isPageChange = tab !== activeTabRef.current || selectedPatientIdRef.current !== null;
      const applySwitch = () => {
        if (!options?.preserveDrill) {
          setDirectoryDrill(null);
          setConsultDrillFilter(undefined);
        }
        setActiveTabState(tab);
        setSelectedPatientIdState(null);
        syncUrlHash(tab, null);
      };

      if (isPageChange) {
        reveal(applySwitch);
      } else {
        applySwitch();
      }
    },
    [syncUrlHash, reveal]
  );

  const setSelectedPatientId = useCallback(
    (pid: string | null) => {
      setSelectedPatientIdState(pid);
      syncUrlHash(activeTab, pid);
    },
    [activeTab, syncUrlHash]
  );

  // Global Cmd+K / Ctrl+K shortcut + Single-Key Desktop Shortcuts (`g o/p/c/l/m/s`) + Navbar trigger
  useEffect(() => {
    const clearGChord = () => {
      gChordPendingRef.current = false;
      if (gChordTimerRef.current !== null) {
        window.clearTimeout(gChordTimerRef.current);
        gChordTimerRef.current = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        clearGChord();
        setIsPaletteOpen((prev) => !prev);
        return;
      }

      if (!prefs.enableKeyboardShortcuts || isPaletteOpen || isMeetingModalOpen) {
        clearGChord();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) {
        clearGChord();
        return;
      }

      const target = e.target;
      const isEditable =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('[contenteditable="true"]')));

      if (isEditable) {
        clearGChord();
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        clearGChord();
        setIsShortcutsOpen((prev) => !prev);
        return;
      }

      const key = e.key.toLowerCase();
      if (gChordPendingRef.current) {
        clearGChord();
        const shortcutMap: Record<string, DoctorTabId> = {
          o: 'overview',
          p: 'patients',
          c: 'consultations',
          l: 'diagnostics',
          m: 'messages',
          s: 'settings',
        };
        const destination = shortcutMap[key];
        if (destination) {
          e.preventDefault();
          setActiveTab(destination);
        }
        return;
      }

      if (key === 'g') {
        gChordPendingRef.current = true;
        if (gChordTimerRef.current !== null) {
          window.clearTimeout(gChordTimerRef.current);
        }
        gChordTimerRef.current = window.setTimeout(() => {
          gChordPendingRef.current = false;
          gChordTimerRef.current = null;
        }, 900);
      }
    };

    const onCustomOpen = () => setIsPaletteOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('menocare:open-command-palette', onCustomOpen);
    return () => {
      clearGChord();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('menocare:open-command-palette', onCustomOpen);
    };
  }, [prefs.enableKeyboardShortcuts, isPaletteOpen, isMeetingModalOpen, setActiveTab]);

  // User-scoped navigation layout preferences (prevent leaking across clinician logins on shared devices).
  // The auth payload exposes `id` (from /auth/me) or `user_id` (login token) depending on the entry path.
  const navPrefsKey = `menocare_doctor_nav_prefs_${
    user?.id || user?.user_id || user?.profile_id || 'default'
  }`;

  const readSavedNavPrefs = useCallback((storageKey: string) => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      const layoutVal: PortalNavLayout = saved.nav_layout === 'horizontal' ? 'horizontal' : 'vertical';
      const modeVal: PortalSidebarMode =
        saved.sidebar_mode === 'compact' || saved.sidebar_mode === 'expanded'
          ? saved.sidebar_mode
          : 'collapsible';
      const collapsedVal = saved.collapsed !== undefined ? Boolean(saved.collapsed) : true;
      return { navLayout: layoutVal, sidebarMode: modeVal, isSidebarCollapsed: collapsedVal };
    } catch {
      return {
        navLayout: 'vertical' as PortalNavLayout,
        sidebarMode: 'collapsible' as PortalSidebarMode,
        isSidebarCollapsed: true,
      };
    }
  }, []);

  const [navLayout, setNavLayout] = useState<PortalNavLayout>(() => readSavedNavPrefs(navPrefsKey).navLayout);
  const [sidebarMode, setSidebarMode] = useState<PortalSidebarMode>(
    () => readSavedNavPrefs(navPrefsKey).sidebarMode
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(
    () => readSavedNavPrefs(navPrefsKey).isSidebarCollapsed
  );

  useEffect(() => {
    const loaded = readSavedNavPrefs(navPrefsKey);
    setNavLayout(loaded.navLayout);
    setSidebarMode(loaded.sidebarMode);
    setIsSidebarCollapsed(loaded.isSidebarCollapsed);
  }, [navPrefsKey, readSavedNavPrefs]);

  const handleNavPrefsChange = (next: { nav_layout?: PortalNavLayout; sidebar_mode?: PortalSidebarMode }) => {
    const updatedLayout = next.nav_layout ?? navLayout;
    const updatedMode = next.sidebar_mode ?? sidebarMode;
    setNavLayout(updatedLayout);
    setSidebarMode(updatedMode);
    try {
      localStorage.setItem(
        navPrefsKey,
        JSON.stringify({ nav_layout: updatedLayout, sidebar_mode: updatedMode, collapsed: isSidebarCollapsed })
      );
    } catch {
      // ignore storage errors
    }
  };

  const handleToggleCollapse = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    try {
      localStorage.setItem(
        navPrefsKey,
        JSON.stringify({ nav_layout: navLayout, sidebar_mode: 'collapsible', collapsed: next })
      );
    } catch {
      // ignore storage errors
    }
    if (sidebarMode === 'compact') {
      setSidebarMode('collapsible');
    }
  };

  const handleWidgetDrillDown = (target: DoctorDrillDown) => {
    if (target.tab === 'patients') {
      setDirectoryDrill(target);
      setConsultDrillFilter(undefined);
      setActiveTab('patients', { preserveDrill: true });
    } else if (target.tab === 'consultations') {
      setDirectoryDrill(null);
      setConsultDrillFilter(target.consultFilter || 'all');
      setActiveTab('consultations', { preserveDrill: true });
    } else {
      setActiveTab(target.tab as DoctorTabId);
    }
  };

  const loadAllData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const [profRes, overviewRes, patientsRes, alertsRes, apptsRes, threadsRes] = await Promise.all([
        api.getDoctorProfile().catch(() => null),
        api.getDoctorOverview().catch(() => null),
        api.listAuthorizedPatients().catch(() => []),
        api.listAlerts().catch(() => []),
        api.listAppointments().catch(() => []),
        api.getMessageThreads().catch(() => []),
      ]);
      setDoctorProfile(profRes);
      setOverviewData(overviewRes);
      setPatients(patientsRes);
      setAlerts(alertsRes);
      setAppointments(apptsRes);
      setMessageThreads(Array.isArray(threadsRes) ? threadsRes : []);
      setDataVersion((v) => v + 1);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  const handleLiveSyncMutation = useCallback(() => {
    void loadAllData(true);
  }, [loadAllData]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    // Keep unread message badge synced when navigating between workspace views
    api
      .getMessageThreads()
      .then((res) => {
        if (Array.isArray(res)) setMessageThreads(res);
      })
      .catch(() => {});
  }, [activeTab, selectedPatientId]);

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      await api.acknowledgeAlert(alertId);
      toast.success('Observation marked reviewed');
      void loadAllData(true);
    } catch (err: any) {
      toast.error('Review failed', err.message || 'Unable to acknowledge observation.');
    }
  };

  const openPatientProfile = useCallback(
    (pid: string, origin?: ThemeTransitionOrigin) => {
      const matched = patients.find((p) => String(p.id || p.patient_id) === String(pid));
      if (matched) {
        const ctx = { id: String(pid), name: String(matched.full_name || 'Patient') };
        setLastPatientContext(ctx);
        try {
          sessionStorage.setItem('menocare_last_patient_ctx', JSON.stringify(ctx));
        } catch {
          // ignore
        }
      }
      reveal(
        () => {
          setSelectedPatientId(pid);
        },
        origin
      );
    },
    [setSelectedPatientId, patients, reveal]
  );

  const closePatientProfile = useCallback(
    (origin?: ThemeTransitionOrigin) => {
      reveal(
        () => {
          setSelectedPatientId(null);
        },
        origin
      );
    },
    [setSelectedPatientId, reveal]
  );

  const openScheduleModal = (patientId?: string) => {
    setMeetingModalPatientId(patientId || null);
    setIsMeetingModalOpen(true);
  };

  const criticalCount = alerts.filter(
    (a) =>
      !a.is_acknowledged_by_doctor &&
      (a.severity_level === 'emergency' || a.severity_level === 'urgent')
  ).length;

  const unreadMessagesCount = prefs.notifications.patientMessages
    ? messageThreads.reduce((sum, thread) => {
        if (!thread || thread.is_archived || thread.is_muted) return sum;
        const count =
          typeof thread.unread_count === 'number' && thread.unread_count > 0
            ? thread.unread_count
            : thread.marked_unread
            ? 1
            : 0;
        return sum + count;
      }, 0)
    : 0;

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, badge: criticalCount > 0 ? criticalCount : null, badgeTone: 'alert' as const },
    { id: 'patients', label: 'Patients', icon: Users, badge: patients.length, badgeTone: 'neutral' as const },
    { id: 'consultations', label: 'Consultations', icon: Video, badge: overviewData?.today_appointments_count || null, badgeTone: 'neutral' as const },
    { id: 'diagnostics', label: 'Labs', icon: FlaskConical },
    { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadMessagesCount > 0 ? unreadMessagesCount : null, badgeTone: 'alert' as const },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Phones get their own frame (tab bar, pages that slide in); everything else keeps this shell.
  const Shell = (isMobile ? DoctorMobileShell : PortalNavigationShell) as unknown as React.FC<any>;
  const openPatient = patients.find((p) => String(p.id || p.patient_id) === String(selectedPatientId));
  const mobileOnly = isMobile
    ? {
        activeTab,
        queueOpen: mobileQueueOpen,
        onQueueOpenChange: setMobileQueueOpen,
        activePatientId: selectedPatientId,
        activePatientName: String(openPatient?.full_name || 'Patient'),
        onClosePatient: () => closePatientProfile(),
        refreshKey: dataVersion,
        patients,
        badges: {
          patients: patients.length,
          schedule: overviewData?.today_appointments_count || null,
          messages: unreadMessagesCount > 0 ? unreadMessagesCount : null,
          queue: criticalCount,
        },
        mobileViews: {
          overview: (
            <HomeScreen
              doctorName={doctorProfile?.full_name || user?.full_name || overviewData?.doctor_name}
              clinicName={doctorProfile?.clinic_name || overviewData?.clinic_name}
              overviewData={overviewData}
              alerts={alerts}
              patients={patients}
              appointments={appointments}
              isLoading={isLoading}
              onSelectPatient={(pid) => openPatientProfile(pid)}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onNavigate={(tab) => setActiveTab(tab as DoctorTabId)}
              onOpenQueue={() => setMobileQueueOpen(true)}
              onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              onRefresh={() => loadAllData(true)}
            />
          ),
          queue: (
            <QueueScreen
              refreshKey={dataVersion}
              patients={patients}
              onNavigate={(tab) => setActiveTab(tab as DoctorTabId)}
              onSelectPatient={(pid) => openPatientProfile(pid)}
            />
          ),
          patients: (
            <PatientsScreen
              patients={patients}
              alerts={alerts}
              appointments={appointments}
              isLoading={isLoading}
              onSelectPatient={(pid) => openPatientProfile(pid)}
              onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              onRefresh={() => loadAllData(true)}
            />
          ),
        },
      }
    : {};

  return (
    <div className="w-full min-h-screen text-[var(--text-primary)] pb-24 lg:pb-8">
      <Shell
        {...mobileOnly}
        navItems={navItems}
        activeId={selectedPatientId ? 'patients' : activeTab}
        onSelect={(id) => setActiveTab(id as DoctorTabId)}
        navLayout={navLayout}
        sidebarMode={sidebarMode}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        user={user}
        onLogout={onLogout}
        showQuickJump
        hideGlobalPrimaryAction={Boolean(selectedPatientId)}
        primaryAction={{
          label: 'Schedule Visit',
          icon: Calendar,
          onClick: () => openScheduleModal(),
        }}
        ariaLabel="Clinician Workspace Navigation"
      >
        <PageTransitionContainer
          pageKey={selectedPatientId ? `patient:${selectedPatientId}` : activeTab}
        >
        {selectedPatientId ? (
          <LazyPatientRecord
            patientId={selectedPatientId}
            patientsList={patients}
            refreshKey={dataVersion}
            onMutated={handleLiveSyncMutation}
            onAlertReviewed={handleLiveSyncMutation}
            onSelectPatient={(pid) => openPatientProfile(pid)}
            onBack={() => closePatientProfile()}
            onScheduleMeeting={(pid) => openScheduleModal(pid)}
          />
        ) : (
          <>
            {lastPatientContext && (
              <div className="mb-4 flex items-center justify-between gap-2 px-3.5 py-2 rounded-full bg-[var(--accent-wash)] border border-[var(--accent-border)] text-[12px]">
                <span className="text-[var(--text-secondary)] truncate">
                  Interrupted? Resume chart for <strong className="text-[var(--text-primary)]">{lastPatientContext.name}</strong>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => openPatientProfile(lastPatientContext.id, e)}
                    className="px-2.5 py-0.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] font-semibold text-[11.5px] cursor-pointer"
                  >
                    Resume →
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLastPatientContext(null);
                      try {
                        sessionStorage.removeItem('menocare_last_patient_ctx');
                      } catch {
                        // ignore
                      }
                    }}
                    aria-label="Dismiss resume prompt"
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
            {activeTab === 'overview' && (
              <DailyCommandCenter
                doctorName={doctorProfile?.full_name || user?.full_name || overviewData?.doctor_name}
                clinicName={doctorProfile?.clinic_name || overviewData?.clinic_name}
                practiceCode={doctorProfile?.active_code || null}
                overviewData={overviewData}
                alerts={alerts}
                patients={patients}
                appointments={appointments}
                isLoading={isLoading}
                refreshKey={dataVersion}
                onMutated={handleLiveSyncMutation}
                onSelectPatient={(pid) => openPatientProfile(pid)}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
                onNavigateTab={(tab) => setActiveTab(tab as DoctorTabId)}
                onDrillDown={handleWidgetDrillDown}
              />
            )}

            {activeTab === 'patients' && (
              <PatientDirectoryView
                patients={patients}
                alerts={alerts}
                appointments={appointments}
                initialStage={directoryDrill?.stage}
                initialPriority={directoryDrill?.priority}
                initialAgeBand={directoryDrill?.ageBand}
                onBackToOverview={() => {
                  setDirectoryDrill(null);
                  setActiveTab('overview');
                }}
                onSelectPatient={(pid) => openPatientProfile(pid)}
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              />
            )}

            {activeTab === 'consultations' && (
              <ConsultationsHub
                initialFilter={consultDrillFilter as any}
                refreshKey={dataVersion}
                onStatusChanged={handleLiveSyncMutation}
                onMutated={handleLiveSyncMutation}
                onSelectPatient={(pid) => openPatientProfile(pid)}
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              />
            )}

            {activeTab === 'diagnostics' && (
              <DiagnosticsHub
                patients={patients}
                patientsLoading={isLoading}
                onMutated={handleLiveSyncMutation}
                onSelectPatient={(pid) => openPatientProfile(pid)}
              />
            )}

            {activeTab === 'messages' && (
              <DoctorChatHub
                patients={patients}
                defaultPatientId={patients.length > 0 ? patients[0].patient_id || patients[0].id : null}
                refreshKey={dataVersion}
                onThreadRead={handleLiveSyncMutation}
                onMutated={handleLiveSyncMutation}
                onSelectPatient={(pid) => openPatientProfile(pid)}
              />
            )}

            {activeTab === 'settings' && (
              <DoctorSettingsView
                user={user}
                doctorProfile={doctorProfile}
                patients={patients}
                appointments={appointments}
                navLayout={navLayout}
                sidebarMode={sidebarMode}
                onNavPrefsChange={handleNavPrefsChange}
                onProfileUpdated={(updated) => setDoctorProfile(updated)}
              />
            )}
          </>
        )}
        </PageTransitionContainer>
      </Shell>

      {/* Quick Jump Command Palette (Cmd+K) */}
      <DoctorCommandPalette
        open={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        patients={patients}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onSelectPatient={(pid) => setSelectedPatientId(pid)}
        onScheduleVisit={() => openScheduleModal()}
      />

      {/* Keyboard Shortcuts Cheat Sheet (?) */}
      <AnimatedOverlay
        open={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
        variant="modal"
        zIndexClassName="z-[90]"
        panelClassName="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-warm-xl space-y-4"
        ariaLabel="Keyboard shortcuts"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
          <div>
            <h2 className="font-sans text-[16px] font-semibold text-[var(--text-primary)]">
              Keyboard Shortcuts
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              Navigate the clinical workspace without leaving the keyboard.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsShortcutsOpen(false)}
            className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Esc
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12.5px]">
          {[
            { keys: '⌘K', label: 'Quick Jump Palette' },
            { keys: '?', label: 'Toggle Shortcuts' },
            { keys: 'g o', label: 'Overview' },
            { keys: 'g p', label: 'Patients Directory' },
            { keys: 'g c', label: 'Consultations' },
            { keys: 'g l', label: 'Labs & Biomarkers' },
            { keys: 'g m', label: 'Messages' },
            { keys: 'g s', label: 'Settings' },
          ].map((item) => (
            <div
              key={item.keys}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]"
            >
              <span className="text-[var(--text-secondary)]">{item.label}</span>
              <kbd className="px-2 py-0.5 rounded-md bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[11px] font-mono font-semibold text-[var(--text-primary)]">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </AnimatedOverlay>

      {/* Schedule Meeting Modal */}
      <ScheduleMeetingModal
        open={isMeetingModalOpen}
        patients={patients}
        defaultPatientId={meetingModalPatientId}
        onClose={() => setIsMeetingModalOpen(false)}
        onScheduled={() => {
          setIsMeetingModalOpen(false);
          void loadAllData(true);
        }}
      />

      {/* Interim phone navigation for the desktop layout, which only shows below the lg breakpoint. */}
      {!isMobile && (
        <DoctorBottomNav
          activeTab={selectedPatientId ? 'patients' : activeTab}
          isViewingPatient={Boolean(selectedPatientId)}
          onSelectTab={(tab) => setActiveTab(tab)}
          onOpenSchedule={() => openScheduleModal()}
          criticalAlertsCount={criticalCount}
          patientsCount={patients.length}
          appointmentsCount={overviewData?.today_appointments_count || 0}
        />
      )}
    </div>
  );
};
