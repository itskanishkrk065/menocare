import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  PlusCircle,
  Upload,
  FileText,
  Calendar as CalendarIcon,
  Activity,
  Flame,
  Wind,
  Video,
  Heart,
  Pill,
  MessageSquare,
  FlaskConical,
  TrendingUp,
  BookOpen,
  AlertCircle,
  RefreshCw,
  BarChart3,
  ChevronRight,
} from 'lucide-react';
import { api, clearAuthToken } from '../api/client';
import type {
  PatientOverviewResponse,
  ReportingPeriodDays,
} from '../types/patientOverview';
import { InteractiveCheckInModal } from '../components/patient/InteractiveCheckInModal';
import { LabUploadModal } from '../components/patient/LabUploadModal';
import { DoctorLinkCard } from '../components/patient/DoctorLinkCard';
import { AnomalyBanner } from '../components/patient/AnomalyBanner';
import { SymptomTrendsChart } from '../components/patient/SymptomTrendsChart';
import { OverviewBurdenChart } from '../components/patient/OverviewBurdenChart';
import { SymptomsAndFactorsView } from '../components/patient/SymptomsAndFactorsView';
import { BreathingReliefModal } from '../components/patient/BreathingReliefModal';
import { PatientTelehealthModal } from '../components/patient/PatientTelehealthModal';
import { CycleCalendarView } from '../components/patient/CycleCalendarView';
import { MedicationAdherenceCard } from '../components/patient/MedicationAdherenceCard';
import { MRSAssessmentModal } from '../components/patient/MRSAssessmentModal';
import { CareTeamChatModal } from '../components/patient/CareTeamChatModal';
import { BiomarkerGaugesCard } from '../components/patient/BiomarkerGaugesCard';
import { AnalyticsBento } from '@/components/ui/analytics-bento';
import { getPatientBentoData } from '@/lib/bento-adapters';
import { ClinicalScienceDrawer } from '../components/common/ClinicalScienceDrawer';
import { ReportPreviewModal } from '../components/patient/ReportPreviewModal';
import { RankedSymptomBreakdown } from '../components/patient/RankedSymptomBreakdown';
import { PatientNextActionsCard } from '../components/patient/PatientNextActionsCard';
import { PatientOverviewHeader } from '../components/patient/PatientOverviewHeader';
import { SymptomDistributionDonut } from '../components/patient/SymptomDistributionDonut';
import { TrendDirectionSummary } from '../components/patient/TrendDirectionSummary';
import { DailyLifeConnectionsCard } from '../components/patient/DailyLifeConnectionsCard';
import { PatientBottomNav } from '../components/navigation/PatientBottomNav';
import { MobileMoreDrawer } from '../components/navigation/MobileMoreDrawer';
import { translateStage } from '../utils/terminology';

interface PatientDashboardProps {
  user: any;
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ user }) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'symptoms_factors' | 'calendar' | 'medications' | 'analytics' | 'labs' | 'telehealth'
  >('overview');

  const [selectedDays, setSelectedDays] = useState<ReportingPeriodDays>(30);
  const [selectedSymptomCode, setSelectedSymptomCode] = useState<string>('VM_HF');

  const [overview, setOverview] = useState<PatientOverviewResponse | null>(null);
  const [isOverviewLoading, setIsOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [profile, setProfile] = useState<any | null>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [chartsData, setChartsData] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);

  // Modals
  const [isCheckInOpen, setIsCheckInOpen] = useState(false);
  const [isLabUploadOpen, setIsLabUploadOpen] = useState(false);
  const [isBreathingOpen, setIsBreathingOpen] = useState(false);
  const [isTelehealthOpen, setIsTelehealthOpen] = useState(false);
  const [isMrsOpen, setIsMrsOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isScienceOpen, setIsScienceOpen] = useState(false);
  const [isReportPreviewOpen, setIsReportPreviewOpen] = useState(false);
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);

  // Quick Flash feedback toast
  const [quickFlashCount, setQuickFlashCount] = useState<number>(0);
  const [quickFlashToast, setQuickFlashToast] = useState<string | null>(null);

  const rankingSectionRef = useRef<HTMLDivElement | null>(null);
  const trendSectionRef = useRef<HTMLDivElement | null>(null);
  const overviewAbortRef = useRef<AbortController | null>(null);
  const overviewSeqRef = useRef<number>(0);

  const loadOverview = useCallback(async (days: ReportingPeriodDays) => {
    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    const seq = ++overviewSeqRef.current;

    setIsOverviewLoading(true);
    setOverviewError(null);
    try {
      const res = await api.getPatientOverview(days, { signal: controller.signal });
      if (seq === overviewSeqRef.current) {
        setOverview(res);
        // Ensure selected symptom exists in current ranking
        if (
          res.symptom_ranking.length > 0 &&
          !res.symptom_ranking.some((s) => s.code === selectedSymptomCode)
        ) {
          setSelectedSymptomCode(res.symptom_ranking[0].code);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (seq === overviewSeqRef.current) {
        setOverviewError(err?.message || 'Unable to load your health overview right now.');
      }
    } finally {
      if (seq === overviewSeqRef.current) {
        setIsOverviewLoading(false);
      }
    }
  }, [selectedSymptomCode]);

  const loadSupportingData = useCallback(async (days: ReportingPeriodDays) => {
    try {
      const [profRes, alertsRes, chartsRes, histRes, apptsRes] = await Promise.all([
        api.getPatientProfile().catch(() => null),
        api.listAlerts().catch(() => []),
        api.getCharts(days).catch(() => null),
        api.getCheckInHistory().catch(() => []),
        api.listAppointments().catch(() => []),
      ]);
      setProfile(profRes);
      setAlerts(alertsRes);
      setChartsData(chartsRes);
      setHistory(histRes);
      setAppointments(apptsRes);
    } catch (err) {
      console.error('Error loading supporting patient telemetry:', err);
    }
  }, []);

  const loadAllData = useCallback(
    async (days: ReportingPeriodDays = selectedDays) => {
      await Promise.all([loadOverview(days), loadSupportingData(days)]);
    },
    [loadOverview, loadSupportingData, selectedDays]
  );

  useEffect(() => {
    loadAllData(selectedDays);
    return () => {
      overviewAbortRef.current?.abort();
    };
  }, [selectedDays]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleQuickHotFlash = () => {
    const newCount = quickFlashCount + 1;
    setQuickFlashCount(newCount);
    setQuickFlashToast(`Hot Flash noted (#${newCount} today). Opening check-in.`);
    setTimeout(() => {
      setQuickFlashToast(null);
      setIsCheckInOpen(true);
    }, 900);
  };

  const handleDrillDownTrend = (code?: string) => {
    if (code) setSelectedSymptomCode(code);
    trendSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleNextActionTrigger = (target: string) => {
    if (target === 'checkin') {
      setIsCheckInOpen(true);
    } else if (target.startsWith('trend:')) {
      const code = target.split(':')[1];
      handleDrillDownTrend(code);
    } else if (target === 'medications') {
      setActiveTab('medications');
    } else if (target === 'labs') {
      setActiveTab('labs');
    } else if (target === 'report') {
      setIsReportPreviewOpen(true);
    } else if (target === 'chat') {
      setIsChatOpen(true);
    }
  };

  const bentoData = useMemo(() => {
    return getPatientBentoData(chartsData, history);
  }, [chartsData, history]);

  const latestMrs = useMemo(() => {
    if (profile?.latest_mrs_score !== undefined) return profile.latest_mrs_score;
    if (history.length > 0 && history[0].mrs_total !== undefined) return history[0].mrs_total;
    return null;
  }, [profile, history]);

  const hasCompletedCheckInToday = overview?.data_quality.has_checked_in_today ?? false;

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className="w-full min-h-screen bg-ivory text-charcoal pb-28 md:pb-16">
      {/* Toast Notification */}
      {quickFlashToast && (
        <div className="fixed top-20 right-6 z-50 bg-peach text-white font-medium text-xs px-4 py-2.5 rounded-xl shadow-warm-lg flex items-center space-x-2 border border-peach/50">
          <Flame className="w-4 h-4 text-white" />
          <span>{quickFlashToast}</span>
        </div>
      )}

      {/* Desktop Top Subnav */}
      <div className="hidden md:block bg-cream/90 backdrop-blur-md border-b border-[#E2DBD0] sticky top-16 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between overflow-x-auto py-2.5 gap-2 scrollbar-none">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
              {[
                { id: 'overview', label: 'Overview', icon: Activity },
                { id: 'symptoms_factors', label: 'Symptoms & Factors', icon: Heart },
                { id: 'analytics', label: 'Detailed Analytics', icon: TrendingUp },
                { id: 'calendar', label: 'Cycle Calendar', icon: CalendarIcon },
                { id: 'medications', label: 'Medications', icon: Pill },
                { id: 'labs', label: 'Labs', icon: FlaskConical },
                { id: 'telehealth', label: 'Doctor Visits', icon: Video },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                      isActive
                        ? 'bg-sage-soft text-sage-dark border border-sage/30 shadow-warm-sm'
                        : 'text-charcoal-muted hover:text-charcoal hover:bg-oat-light border border-transparent'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-sage-dark' : 'text-charcoal-light'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsScienceOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white text-charcoal hover:bg-oat-light border border-[#E2DBD0] transition-all shadow-warm-sm"
              >
                <BookOpen className="w-3.5 h-3.5 text-sage-dark" />
                <span className="hidden lg:inline">Science &amp; Methodology</span>
              </button>
              <button
                type="button"
                onClick={() => setIsChatOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-soft text-teal-dark border border-teal/20 hover:bg-teal/15 transition-all shadow-warm-sm"
              >
                <MessageSquare className="w-3.5 h-3.5 text-teal" />
                <span className="hidden sm:inline">Message Doctor</span>
              </button>
              <button
                type="button"
                onClick={() => setIsTelehealthOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sage-dark hover:bg-[#2F4836] text-cream transition-all shadow-warm-sm"
              >
                <Video className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Video Visit</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Page Body Container (Responsive Desktop / Tablet / Mobile) */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-6">
        {/* Mobile Header for Non-Overview Tabs */}
        {activeTab !== 'overview' && (
          <div className="md:hidden flex items-center justify-between pb-3 border-b border-[#E2DBD0]">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-1.5 text-xs font-semibold text-sage-dark bg-sage-soft px-3 py-1.5 rounded-xl border border-sage/20 min-h-[36px]"
            >
              <span>← Back to Overview</span>
            </button>
            <span className="text-xs font-serif font-bold text-charcoal capitalize">
              {activeTab === 'analytics'
                ? 'Detailed Analytics'
                : activeTab === 'medications'
                ? 'Care & Medications'
                : activeTab === 'calendar'
                ? 'Cycle Calendar'
                : activeTab === 'labs'
                ? 'Blood Tests & Labs'
                : 'Doctor Telehealth'}
            </span>
          </div>
        )}

        {/* ============================================================ */}
        {/* LEVEL 1: MAIN HEALTH DASHBOARD (OVERVIEW TAB)                */}
        {/* ============================================================ */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Compact Greeting & Quick Care Actions */}
            <div className="bg-cream rounded-2xl p-3.5 sm:p-4 border border-[#E2DBD0] shadow-warm-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-sage-dark bg-sage-soft px-2.5 py-0.5 rounded-full border border-sage/20">
                    {translateStage(profile?.straw_stage || 'early_perimenopause', 'patient')}
                  </span>
                  {profile?.linked_doctor_name && (
                    <span className="text-[11px] font-medium text-charcoal-muted bg-ivory px-2.5 py-0.5 rounded-full border border-[#E2DBD0]">
                      Paired with {profile.linked_doctor_name}
                    </span>
                  )}
                </div>
                <h1 className="font-serif text-xl sm:text-2xl text-charcoal font-normal">
                  {getGreeting()}, <span className="italic">{user.full_name}</span>
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCheckInOpen(true)}
                  className="h-9 px-3.5 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-semibold shadow-warm-sm inline-flex items-center gap-1.5 transition-colors"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{hasCompletedCheckInToday ? 'Update Today’s Check-In' : 'Daily Check-In'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsMrsOpen(true)}
                  className="h-9 px-3 rounded-xl bg-ivory hover:bg-oat-light text-charcoal border border-[#E2DBD0] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Heart className="w-3.5 h-3.5 text-sage-dark" aria-hidden="true" />
                  <span>MRS Scale</span>
                </button>
                <button
                  type="button"
                  onClick={handleQuickHotFlash}
                  className="h-9 px-3 rounded-xl bg-peach-soft hover:bg-peach/25 text-charcoal border border-peach/30 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Flame className="w-3.5 h-3.5 text-peach" aria-hidden="true" />
                  <span>Flash (+1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBreathingOpen(true)}
                  className="h-9 px-3 rounded-xl bg-teal-soft hover:bg-teal/20 text-teal-dark border border-teal/25 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Wind className="w-3.5 h-3.5 text-teal" aria-hidden="true" />
                  <span>4-7-8 Breathe</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsReportPreviewOpen(true)}
                  className="h-9 px-3 rounded-xl bg-ivory hover:bg-oat-light text-charcoal border border-[#E2DBD0] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-teal" aria-hidden="true" />
                  <span>Health Report</span>
                </button>
              </div>
            </div>

            {/* Active Anomaly / Alert Banner */}
            {alerts && alerts.length > 0 && (
              <AnomalyBanner alerts={alerts} onAppointmentBooked={() => loadAllData(selectedDays)} />
            )}

            {/* Error State */}
            {overviewError && (
              <div className="p-4 rounded-2xl bg-peach-soft/60 border border-peach/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-charcoal">
                  <AlertCircle className="w-4 h-4 text-peach shrink-0" />
                  <span>{overviewError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadAllData(selectedDays)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#E2DBD0] text-xs font-semibold text-charcoal inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {isOverviewLoading && !overview ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-44 rounded-2xl bg-cream border border-[#E2DBD0]" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-24 rounded-2xl bg-cream border border-[#E2DBD0]" />
                  ))}
                </div>
              </div>
            ) : overview ? (
              <div className="space-y-4">
                {/* 1 & 2. Health Summary + 4 Essential Indicators */}
                <PatientOverviewHeader
                  overview={overview}
                  selectedDays={selectedDays}
                  onSelectDays={setSelectedDays}
                  isLoading={isOverviewLoading}
                  onOpenCheckIn={() => setIsCheckInOpen(true)}
                  onDrillDownTrend={handleDrillDownTrend}
                  onScrollToRanking={() =>
                    rankingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                />

                {/* 3. Compact Overview Symptom Burden Trend Chart */}
                <div ref={trendSectionRef}>
                  <OverviewBurdenChart
                    overview={overview}
                    selectedDays={selectedDays}
                    onSelectDays={setSelectedDays}
                    onOpenDetailedTrends={() => setActiveTab('analytics')}
                  />
                </div>

                {/* 4 & 5. Most Affecting Symptoms + Improving & Worsening */}
                <div ref={rankingSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-6">
                    <RankedSymptomBreakdown
                      ranking={overview.symptom_ranking}
                      days={overview.period.days}
                      selectedSymptomCode={selectedSymptomCode}
                      onSelectSymptom={(code) => {
                        setSelectedSymptomCode(code);
                        setActiveTab('analytics');
                      }}
                    />
                  </div>
                  <div className="lg:col-span-6">
                    <TrendDirectionSummary
                      trendBuckets={overview.trend_buckets}
                      days={overview.period.days}
                      onSelectSymptom={(code) => {
                        setSelectedSymptomCode(code);
                        setActiveTab('analytics');
                      }}
                    />
                  </div>
                </div>

                {/* 6. Daily Patterns + Your Symptom Groups */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-8">
                    <DailyLifeConnectionsCard
                      dailyLife={overview.daily_life}
                      days={overview.period.days}
                      onOpenMedications={() => setActiveTab('medications')}
                    />
                  </div>
                  <div className="lg:col-span-4">
                    <SymptomDistributionDonut
                      distribution={overview.distribution}
                      days={overview.period.days}
                    />
                  </div>
                </div>

                {/* 8. Context-Aware Next Actions */}
                <PatientNextActionsCard
                  actions={overview.next_actions}
                  onTriggerAction={handleNextActionTrigger}
                />

                {/* Unknown Question Code Provenance Notice (if any) */}
                {overview.data_quality.unknown_question_codes.length > 0 && (
                  <div className="p-3 rounded-xl bg-oat-light border border-[#E2DBD0] text-[11px] text-charcoal-muted">
                    Note: Unmapped symptom codes detected in historical records (
                    {overview.data_quality.unknown_question_codes.join(', ')}) — surfaced for clinical data review rather than silently discarded.
                  </div>
                )}

                {/* Gateway to Level 2 Detailed Health Analytics */}
                <div className="bg-cream rounded-2xl p-5 border border-[#E2DBD0] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sage-soft text-sage-dark flex items-center justify-center border border-sage/20 shrink-0">
                      <BarChart3 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-serif text-base font-semibold text-charcoal">
                        Want Deeper Clinical &amp; Historical Analytics?
                      </h3>
                      <p className="text-xs text-charcoal-muted">
                        Explore body region hotspots, daytime vs. nighttime patterns, trigger correlations, and full questionnaire logs.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('analytics')}
                    className="px-4 py-2.5 rounded-xl bg-ivory hover:bg-oat-light text-sage-dark border border-sage/30 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <span>Explore Detailed Analytics</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* ============================================================ */}
        {/* DEDICATED DESTINATION: SYMPTOMS & FACTORS                    */}
        {/* ============================================================ */}
        {activeTab === 'symptoms_factors' && (
          <SymptomsAndFactorsView
            history={history}
            userId={user?.id}
            onOpenCheckIn={() => setIsCheckInOpen(true)}
            onSelectSymptomForTrend={(code) => {
              setSelectedSymptomCode(code);
              setActiveTab('analytics');
            }}
          />
        )}

        {/* ============================================================ */}
        {/* LEVEL 2: DETAILED HEALTH ANALYTICS                           */}
        {/* ============================================================ */}
        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div className="bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-charcoal">
                  Detailed Health Analytics
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Longitudinal domain breakdowns, body regions, lifestyle factors, and full symptom history.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="px-3.5 py-2 rounded-xl bg-ivory hover:bg-oat-light text-charcoal border border-[#E2DBD0] text-xs font-semibold"
                >
                  ← Back to Summary
                </button>
                <button
                  type="button"
                  onClick={() => setIsReportPreviewOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Preview Doctor Dossier</span>
                </button>
              </div>
            </div>

            {overview && (
              <SymptomTrendsChart
                overview={overview}
                selectedSymptomCode={selectedSymptomCode}
                onSelectSymptomCode={setSelectedSymptomCode}
              />
            )}

            <div className="bg-cream rounded-2xl p-4 sm:p-6 border border-[#E2DBD0] shadow-warm-sm overflow-hidden">
              <AnalyticsBento
                revenue={bentoData.revenue}
                sessions={bentoData.sessions}
                categories={bentoData.categories}
                seasonality={bentoData.seasonality}
                colors={{
                  revenue: ['#4A5F43', '#71846A'],
                  desktop: ['#4A5F43', '#71846A'],
                  mobile: ['#527772', '#E8F1EF'],
                  radar: '#4A5F43',
                }}
                credit={false}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm flex flex-col justify-between gap-4">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-charcoal">
                    Body Regions &amp; Lifestyle Factors
                  </h3>
                  <p className="text-xs text-charcoal-muted mt-1 leading-relaxed">
                    Review your logged symptom history by body region and manage the daily lifestyle factors you are tracking in the dedicated Symptoms &amp; Factors workspace.
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('symptoms_factors')}
                    className="h-9 px-4 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-warm-sm"
                  >
                    <span>Manage Symptoms &amp; Factors</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="lg:col-span-5">
                <DoctorLinkCard
                  linkedDoctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
                  onLinked={() => loadAllData(selectedDays)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Cycle & Menstrual Calendar */}
        {activeTab === 'calendar' && (
          <div className="bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm">
            <CycleCalendarView
              history={history}
              strawStage={profile?.straw_stage || 'early_transition'}
            />
          </div>
        )}

        {/* Tab 3: Medications & HRT Tracker */}
        {activeTab === 'medications' && (
          <div className="bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm">
            <MedicationAdherenceCard onLogged={() => loadAllData(selectedDays)} />
          </div>
        )}

        {/* Tab 5: Lab Tests & Bloodwork */}
        {activeTab === 'labs' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl font-semibold text-charcoal">
                  Your Blood Tests &amp; Labs
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Track and review your hormone and health test results with your doctor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLabUploadOpen(true)}
                className="px-4 py-2 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-medium flex items-center gap-2 shadow-warm-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>+ Upload Lab Report (PDF)</span>
              </button>
            </div>
            <BiomarkerGaugesCard />
          </div>
        )}

        {/* Tab 6: Care Team & Telehealth */}
        {activeTab === 'telehealth' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm space-y-4">
              <h2 className="font-serif text-xl font-semibold text-charcoal">
                Your Upcoming Appointments
              </h2>
              <p className="text-xs text-charcoal-muted">
                Secure, private video room for scheduled appointments with your doctor.
              </p>
              <div className="p-8 rounded-xl bg-ivory border border-[#E2DBD0] text-center space-y-3">
                <Video className="w-10 h-10 text-teal mx-auto" />
                <h3 className="font-serif text-lg font-semibold text-charcoal">
                  Virtual Consultation Ready
                </h3>
                <p className="text-xs text-charcoal-muted max-w-md mx-auto text-pretty">
                  {appointments.length > 0
                    ? `You have ${appointments.length} appointment request(s) on file. Your symptom logs are organized for review.`
                    : 'Request a video consultation with your linked clinician anytime.'}
                </p>
                <button
                  type="button"
                  onClick={() => setIsTelehealthOpen(true)}
                  className="px-5 py-2.5 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-medium shadow-warm-sm"
                >
                  Open Telehealth Hub
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm space-y-4">
              <h2 className="font-serif text-xl font-semibold text-charcoal">
                Messages With Your Care Team
              </h2>
              <p className="text-xs text-charcoal-muted">
                Send a private question or update directly to your doctor&apos;s office.
              </p>
              <button
                type="button"
                onClick={() => setIsChatOpen(true)}
                className="w-full py-3 rounded-xl bg-teal-soft hover:bg-teal/20 text-teal-dark border border-teal/25 text-xs font-medium shadow-warm-sm flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-teal" />
                <span>Open Messages</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals Suite */}
      <InteractiveCheckInModal
        isOpen={isCheckInOpen}
        onClose={() => setIsCheckInOpen(false)}
        onSuccess={(newAlerts) => {
          loadAllData(selectedDays);
          if (newAlerts && newAlerts.length > 0) {
            setAlerts((prev) => [...newAlerts, ...prev]);
          }
        }}
      />
      <MRSAssessmentModal
        isOpen={isMrsOpen}
        onClose={() => setIsMrsOpen(false)}
        onCompleted={() => loadAllData(selectedDays)}
      />
      <LabUploadModal
        isOpen={isLabUploadOpen}
        onClose={() => setIsLabUploadOpen(false)}
        onVerified={() => loadAllData(selectedDays)}
      />
      <BreathingReliefModal
        isOpen={isBreathingOpen}
        onClose={() => setIsBreathingOpen(false)}
      />
      <PatientTelehealthModal
        isOpen={isTelehealthOpen}
        onClose={() => setIsTelehealthOpen(false)}
        onSuccess={() => loadAllData(selectedDays)}
      />
      <CareTeamChatModal isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} />
      <ClinicalScienceDrawer isOpen={isScienceOpen} onClose={() => setIsScienceOpen(false)} />
      <ReportPreviewModal
        isOpen={isReportPreviewOpen}
        onClose={() => setIsReportPreviewOpen(false)}
        profile={profile}
        history={history}
        latestMrs={latestMrs ?? 0}
        linkedDoctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
      />

      {/* Mobile Bottom Navigation */}
      <PatientBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenCheckIn={() => setIsCheckInOpen(true)}
        onOpenMore={() => setIsMobileMoreOpen(true)}
        hasUnloggedToday={!hasCompletedCheckInToday}
      />

      <MobileMoreDrawer
        isOpen={isMobileMoreOpen}
        onClose={() => setIsMobileMoreOpen(false)}
        user={user}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenScience={() => setIsScienceOpen(true)}
        onOpenChat={() => setIsChatOpen(true)}
        onOpenTelehealth={() => setIsTelehealthOpen(true)}
        onLogout={() => {
          clearAuthToken();
          window.location.reload();
        }}
      />
    </div>
  );
};
