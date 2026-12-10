import React, { useState, useEffect } from 'react';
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
import { PatientProfileView } from '../components/doctor/PatientProfileView';
import { ScheduleMeetingModal } from '../components/doctor/ScheduleMeetingModal';
import { DoctorChatHub } from '../components/doctor/DoctorChatHub';
import { DoctorSettingsView } from '../components/doctor/DoctorSettingsView';
import { DoctorBottomNav } from '../components/navigation/DoctorBottomNav';
import {
  PortalNavigationShell,
  type PortalNavLayout,
  type PortalSidebarMode,
} from '../components/navigation/PortalNavigationShell';

interface DoctorDashboardProps {
  user: any;
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ user }) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'patients' | 'consultations' | 'diagnostics' | 'messages' | 'settings'>('overview');
  const [doctorProfile, setDoctorProfile] = useState<any | null>(null);
  const [overviewData, setOverviewData] = useState<any | null>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Meeting modal state
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [meetingModalPatientId, setMeetingModalPatientId] = useState<string | null>(null);

  // Widget drill-down filter state
  const [directoryDrill, setDirectoryDrill] = useState<DoctorDrillDown | null>(null);
  const [consultDrillFilter, setConsultDrillFilter] = useState<string | undefined>(undefined);

  // Navigation layout preferences (matching Patient Portal parity)
  const [navLayout, setNavLayout] = useState<PortalNavLayout>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('menocare_doctor_nav_prefs') || '{}');
      return saved.nav_layout === 'horizontal' ? 'horizontal' : 'vertical';
    } catch {
      return 'vertical';
    }
  });
  const [sidebarMode, setSidebarMode] = useState<PortalSidebarMode>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('menocare_doctor_nav_prefs') || '{}');
      if (saved.sidebar_mode === 'compact' || saved.sidebar_mode === 'expanded') return saved.sidebar_mode;
      return 'collapsible';
    } catch {
      return 'collapsible';
    }
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('menocare_doctor_nav_prefs') || '{}');
      return Boolean(saved.collapsed);
    } catch {
      return false;
    }
  });

  const handleNavPrefsChange = (next: { nav_layout?: PortalNavLayout; sidebar_mode?: PortalSidebarMode }) => {
    const updatedLayout = next.nav_layout ?? navLayout;
    const updatedMode = next.sidebar_mode ?? sidebarMode;
    setNavLayout(updatedLayout);
    setSidebarMode(updatedMode);
    localStorage.setItem(
      'menocare_doctor_nav_prefs',
      JSON.stringify({ nav_layout: updatedLayout, sidebar_mode: updatedMode, collapsed: isSidebarCollapsed })
    );
  };

  const handleToggleCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(
        'menocare_doctor_nav_prefs',
        JSON.stringify({ nav_layout: navLayout, sidebar_mode: sidebarMode, collapsed: next })
      );
      return next;
    });
  };

  const handleWidgetDrillDown = (target: DoctorDrillDown) => {
    if (target.tab === 'patients') {
      setDirectoryDrill(target);
      setActiveTab('patients');
    } else if (target.tab === 'consultations') {
      setConsultDrillFilter(target.consultFilter || 'all');
      setActiveTab('consultations');
    } else {
      setActiveTab(target.tab as any);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab, selectedPatientId]);

  const loadAllData = async () => {
    setIsLoading(true);
    try {
      const [profRes, overviewRes, patientsRes, alertsRes, apptsRes] = await Promise.all([
        api.getDoctorProfile().catch(() => null),
        api.getDoctorOverview().catch(() => null),
        api.listAuthorizedPatients().catch(() => []),
        api.listAlerts().catch(() => []),
        api.listAppointments().catch(() => []),
      ]);
      setDoctorProfile(profRes);
      setOverviewData(overviewRes);
      setPatients(patientsRes);
      setAlerts(alertsRes);
      setAppointments(apptsRes);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      await api.acknowledgeAlert(alertId);
      loadAllData();
    } catch (err: any) {
      alert(err.message || 'Failed to acknowledge observation.');
    }
  };

  const openScheduleModal = (patientId?: string) => {
    setMeetingModalPatientId(patientId || null);
    setIsMeetingModalOpen(true);
  };

  const criticalCount = alerts.filter(
    (a) => a.severity_level === 'emergency' || a.severity_level === 'urgent'
  ).length;

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, badge: criticalCount > 0 ? criticalCount : null, badgeTone: 'alert' as const },
    { id: 'patients', label: 'Patients', icon: Users, badge: patients.length, badgeTone: 'neutral' as const },
    { id: 'consultations', label: 'Consultations', icon: Video, badge: overviewData?.today_appointments_count || null, badgeTone: 'neutral' as const },
    { id: 'diagnostics', label: 'Labs', icon: FlaskConical },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="w-full min-h-screen bg-[var(--page-bg)] text-[var(--text-primary)] pb-28 lg:pb-12">
      <PortalNavigationShell
        navItems={navItems}
        activeId={selectedPatientId ? '' : activeTab}
        onSelect={(id) => {
          setSelectedPatientId(null);
          setActiveTab(id as any);
        }}
        navLayout={navLayout}
        sidebarMode={sidebarMode}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        primaryAction={{
          label: 'Schedule Visit',
          icon: Calendar,
          onClick: () => openScheduleModal(),
        }}
        ariaLabel="Doctor Workspace Navigation"
      >
        {selectedPatientId ? (
          <PatientProfileView
            patientId={selectedPatientId}
            patientsList={patients}
            onSelectPatient={(pid) => setSelectedPatientId(pid)}
            onBack={() => setSelectedPatientId(null)}
            onScheduleMeeting={(pid) => openScheduleModal(pid)}
          />
        ) : (
          <>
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
                onSelectPatient={(pid) => setSelectedPatientId(pid)}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
                onNavigateTab={(tab) => setActiveTab(tab as any)}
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
                onSelectPatient={(pid) => setSelectedPatientId(pid)}
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              />
            )}

            {activeTab === 'consultations' && (
              <ConsultationsHub
                initialFilter={consultDrillFilter as any}
                onSelectPatient={(pid) => setSelectedPatientId(pid)}
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              />
            )}

            {activeTab === 'diagnostics' && (
              <DiagnosticsHub
                patients={patients}
                onSelectPatient={(pid) => setSelectedPatientId(pid)}
              />
            )}

            {activeTab === 'messages' && (
              <DoctorChatHub
                patients={patients}
                defaultPatientId={patients.length > 0 ? (patients[0].patient_id || patients[0].id) : null}
                onSelectPatient={(pid) => setSelectedPatientId(pid)}
              />
            )}

            {activeTab === 'settings' && (
              <DoctorSettingsView
                user={user}
                doctorProfile={doctorProfile}
                navLayout={navLayout}
                sidebarMode={sidebarMode}
                onNavPrefsChange={handleNavPrefsChange}
                onProfileUpdated={(updated) => setDoctorProfile(updated)}
              />
            )}
          </>
        )}
      </PortalNavigationShell>

      {/* Schedule Meeting Modal */}
      {isMeetingModalOpen && (
        <ScheduleMeetingModal
          patients={patients}
          defaultPatientId={meetingModalPatientId}
          onClose={() => setIsMeetingModalOpen(false)}
          onScheduled={() => {
            setIsMeetingModalOpen(false);
            loadAllData();
          }}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <DoctorBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setSelectedPatientId(null);
          setActiveTab(tab);
        }}
        criticalAlertsCount={criticalCount}
        patientsCount={patients.length}
        appointmentsCount={overviewData?.today_appointments_count || 0}
      />
    </div>
  );
};
