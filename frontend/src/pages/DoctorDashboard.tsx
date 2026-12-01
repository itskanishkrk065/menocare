import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Users,
  Video,
  FlaskConical,
  ShieldAlert,
  Calendar,
  Sparkles,
  ArrowLeft,
  MessageSquare,
  FileText,
  Activity,
  HeartPulse,
} from 'lucide-react';
import { api } from '../api/client';
import { PracticeCodeCard } from '../components/doctor/PracticeCodeCard';
import { DailyCommandCenter } from '../components/doctor/DailyCommandCenter';
import { PatientDirectoryView } from '../components/doctor/PatientDirectoryView';
import { ConsultationsHub } from '../components/doctor/ConsultationsHub';
import { DiagnosticsHub } from '../components/doctor/DiagnosticsHub';
import { PatientProfileView } from '../components/doctor/PatientProfileView';
import { ScheduleMeetingModal } from '../components/doctor/ScheduleMeetingModal';
import { PageSectionEditor } from '../dashboard/components/PageSectionEditor';
import { DoctorChatHub } from '../components/doctor/DoctorChatHub';
import { DoctorBottomNav } from '../components/navigation/DoctorBottomNav';

interface DoctorDashboardProps {
  user: any;
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ user }) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'patients' | 'consultations' | 'diagnostics' | 'messages'>('overview');
  const [doctorProfile, setDoctorProfile] = useState<any | null>(null);
  const [overviewData, setOverviewData] = useState<any | null>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Meeting modal state
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [meetingModalPatientId, setMeetingModalPatientId] = useState<string | null>(null);

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setIsLoading(true);
    try {
      const [profRes, overviewRes, patientsRes, alertsRes] = await Promise.all([
        api.getDoctorProfile().catch(() => null),
        api.getDoctorOverview().catch(() => null),
        api.listAuthorizedPatients().catch(() => []),
        api.listAlerts().catch(() => []),
      ]);
      setDoctorProfile(profRes);
      setOverviewData(overviewRes);
      setPatients(patientsRes);
      setAlerts(alertsRes);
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
      alert(err.message || 'Failed to acknowledge alert.');
    }
  };

  const openScheduleModal = (patientId?: string) => {
    setMeetingModalPatientId(patientId || null);
    setIsMeetingModalOpen(true);
  };

  const criticalCount = alerts.filter((a) => a.severity_level === 'emergency' || a.severity_level === 'urgent').length;

  return (
    <div className="w-full min-h-screen bg-[var(--page-bg)] text-[var(--text-primary)] pb-28 md:pb-16">
      
      {/* Desktop Top Header / Pathways Subnav (Hidden on mobile <768px, replaced by DoctorBottomNav) */}
      <div className="hidden md:block bg-[var(--card-bg)] backdrop-blur-md border-b border-[var(--card-border)] sticky top-16 z-30">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between overflow-x-auto py-2.5 gap-2 scrollbar-none">
            <div className="flex items-center gap-1.5 shrink-0">
              {[
                { id: 'overview', label: 'Daily Command Center', icon: LayoutDashboard, badge: criticalCount > 0 ? criticalCount : null },
                { id: 'patients', label: 'Patient Cohort Directory', icon: Users, badge: patients.length },
                { id: 'consultations', label: 'Telehealth & Consultations', icon: Video, badge: overviewData?.today_appointments_count || null },
                { id: 'diagnostics', label: 'Biomarkers & Lab Hub', icon: FlaskConical },
                { id: 'messages', label: 'Secure Patient Messages', icon: MessageSquare },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id && !selectedPatientId;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setSelectedPatientId(null);
                      setActiveTab(tab.id as any);
                    }}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] shadow-warm-sm'
                        : 'text-charcoal-muted hover:text-charcoal hover:bg-[var(--surface-hover)] border border-transparent'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[var(--primary)]' : 'text-charcoal-light'}`} />
                    <span>{tab.label}</span>
                    {tab.badge !== null && tab.badge !== undefined && (
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        tab.id === 'overview' && criticalCount > 0
                          ? 'bg-error-container text-error border border-error/20'
                          : 'bg-[var(--surface-secondary)] text-charcoal-muted'
                      }`}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => openScheduleModal()}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white transition-colors shadow-warm-sm"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Schedule Telehealth</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">

        {/* If viewing a selected patient deep dive */}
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
            {/* Tab 1: Overview / Daily Command Center (Customisable Doctor Page) */}
            {activeTab === 'overview' && (
              <PageSectionEditor
                pageId="doctor_overview"
                pageTitle="Doctor Overview"
                renderComponent={(item) => {
                  switch (item.component_id) {
                    case 'doc_practice_code':
                      return (
                        <PracticeCodeCard
                          practiceCode={doctorProfile?.active_code || null}
                          doctorName={user.full_name}
                          clinicName={doctorProfile?.clinic_name || null}
                        />
                      );
                    case 'doc_kpi_metrics':
                      return (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]">
                            <span className="text-xs text-[var(--text-secondary)] block">Active Cohort</span>
                            <strong className="font-serif text-2xl text-[var(--text-primary)] tabular-nums">
                              {overviewData?.total_patients ?? patients.length}
                            </strong>
                          </div>
                          <div className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]">
                            <span className="text-xs text-[var(--text-secondary)] block">Critical Alerts</span>
                            <strong className="font-serif text-2xl text-[var(--text-primary)] tabular-nums">
                              {criticalCount}
                            </strong>
                          </div>
                          <div className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]">
                            <span className="text-xs text-[var(--text-secondary)] block">Today&apos;s Visits</span>
                            <strong className="font-serif text-2xl text-[var(--text-primary)] tabular-nums">
                              {overviewData?.today_appointments_count ?? 0}
                            </strong>
                          </div>
                          <div className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]">
                            <span className="text-xs text-[var(--text-secondary)] block">Active Alerts</span>
                            <strong className="font-serif text-2xl text-[var(--text-primary)] tabular-nums">
                              {alerts.length}
                            </strong>
                          </div>
                        </div>
                      );
                    case 'doc_priority_triage':
                      return (
                        <DailyCommandCenter
                          overviewData={overviewData}
                          alerts={alerts}
                          patients={patients}
                          onSelectPatient={(pid) => setSelectedPatientId(pid)}
                          onAcknowledgeAlert={handleAcknowledgeAlert}
                          onOpenScheduleModal={(pid) => openScheduleModal(pid)}
                        />
                      );
                    case 'doc_todays_schedule':
                      return (
                        <div className="p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2">
                          <div className="flex items-center justify-between">
                            <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                              Today&apos;s Schedule &amp; Follow-ups
                            </h3>
                            <button
                              type="button"
                              onClick={() => setActiveTab('consultations')}
                              className="text-xs font-semibold text-[var(--primary)] hover:underline"
                            >
                              Open Consultations
                            </button>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {overviewData?.today_appointments_count ?? 0} consultation(s) scheduled today.
                          </p>
                        </div>
                      );
                    case 'doc_recent_patients':
                      return (
                        <div className="p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2.5">
                          <div className="flex items-center justify-between">
                            <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                              Cohort Quick-Access
                            </h3>
                            <button
                              type="button"
                              onClick={() => setActiveTab('patients')}
                              className="text-xs font-semibold text-[var(--primary)] hover:underline"
                            >
                              View Directory
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {patients.slice(0, 4).map((p: any) => (
                              <button
                                key={p.patient_id || p.id}
                                type="button"
                                onClick={() => setSelectedPatientId(p.patient_id || p.id)}
                                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:border-[var(--primary)] text-xs text-left"
                              >
                                <span className="font-semibold text-[var(--text-primary)]">{p.full_name}</span>
                                <span className="text-[var(--text-secondary)]">Open chart</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    default:
                      return null;
                  }
                }}
              />
            )}

            {/* Tab 2: Patient Directory */}
            {activeTab === 'patients' && (
              <>
                <PracticeCodeCard
                  practiceCode={doctorProfile?.active_code || null}
                  doctorName={user.full_name}
                  clinicName={doctorProfile?.clinic_name || null}
                />
                <PatientDirectoryView
                  patients={patients}
                  onSelectPatient={(pid) => setSelectedPatientId(pid)}
                  onOpenScheduleModal={(pid) => openScheduleModal(pid)}
                />
              </>
            )}

            {/* Tab 3: Consultations & Telehealth */}
            {activeTab === 'consultations' && (
              <ConsultationsHub
                onOpenScheduleModal={(pid) => openScheduleModal(pid)}
              />
            )}

            {/* Tab 4: Diagnostics Hub */}
            {activeTab === 'diagnostics' && (
              <DiagnosticsHub
                patients={patients}
                onSelectPatient={(pid) => setSelectedPatientId(pid)}
              />
            )}

            {/* Tab 5: Messages */}
            {activeTab === 'messages' && (
              <DoctorChatHub
                patients={patients}
                defaultPatientId={null}
              />
            )}
          </>
        )}

      </div>

      {/* Schedule Meeting Modal */}
      {isMeetingModalOpen && (
        <ScheduleMeetingModal
          patients={patients}
          defaultPatientId={meetingModalPatientId}
          onClose={() => setIsMeetingModalOpen(false)}
          onScheduled={loadAllData}
        />
      )}

      {/* Doctor Mobile Bottom Navigation (< 768px, active when browsing main dashboard) */}
      {!selectedPatientId && (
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
      )}

      {/* Doctor Mobile Bottom Action Bar when viewing deep-dive patient profile (< 768px) */}
      {selectedPatientId && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--card-bg)] backdrop-blur-lg border-t border-[var(--card-border)] shadow-warm-lg p-3 pb-[env(safe-area-inset-bottom,12px)] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedPatientId(null)}
            className="flex-1 px-3 py-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] text-charcoal text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4 text-charcoal-muted" />
            <span>Back to Cohort</span>
          </button>
          <button
            type="button"
            onClick={() => openScheduleModal(selectedPatientId)}
            className="flex-1 px-3 py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-warm-sm min-h-[44px]"
          >
            <Video className="w-4 h-4" />
            <span>Video Visit</span>
          </button>
        </div>
      )}

    </div>
  );
};