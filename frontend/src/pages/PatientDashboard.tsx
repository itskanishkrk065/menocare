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
  ChevronDown,
  ChevronUp,
  Sparkles,
  User,
  ClipboardList,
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
import {
  PatientNextActionsCard,
  filterAndFormatNextActions,
} from '../components/patient/PatientNextActionsCard';
import { PatientInsightsView } from '../components/patient/PatientInsightsView';
import { MyMenoCareView } from '../components/patient/MyMenoCareView';
import { MyHealthJourneyView } from '../components/patient/MyHealthJourneyView';
import { MyCareCompanionView } from '../components/patient/MyCareCompanionView';
import { PriorityFocusStrip } from '../components/patient/PriorityFocusStrip';
import type {
  PersonalisationProfile,
  HealthPriorityCode,
  ExplanationStyle,
  DashboardSectionKey,
  SecondarySectionKey,
} from '../types/personalisation';
import {
  DEFAULT_DASHBOARD_SECTION_ORDER,
  SECONDARY_SECTION_KEYS,
} from '../types/personalisation';
import { applyVisualPreferences } from '../utils/themeManager';
import {
  getContextualGreeting,
  getSecondaryGreeting,
  pickCheckInAcknowledgement,
  buildReturnContextMessage,
  getUnseenMilestone,
  markMilestoneSeen,
} from '../utils/microcopy';
import {
  type InsightStatus,
  type StoredInsightState,
  type CollapsePrefs,
  loadInsightStates,
  saveInsightStates,
  reconcileInsightState,
  loadCollapsePrefs,
  saveCollapsePrefs,
} from '../utils/insightsStore';
import {
  PatientOverviewHeader,
  HealthAtAGlanceSection,
} from '../components/patient/PatientOverviewHeader';
import { SymptomDistributionDonut } from '../components/patient/SymptomDistributionDonut';
import { TrendDirectionSummary } from '../components/patient/TrendDirectionSummary';
import { DailyLifeConnectionsCard } from '../components/patient/DailyLifeConnectionsCard';
import { PatientBottomNav } from '../components/navigation/PatientBottomNav';
import { MobileMoreDrawer } from '../components/navigation/MobileMoreDrawer';
import { translateStage } from '../utils/terminology';

interface PatientDashboardProps {
  user: any;
}

const PLACEHOLDER_NAMES = new Set([
  'typical perimenopause',
  'priya onboarded',
  'qa overview patient',
  'test patient',
]);

function getFirstName(fullName?: string | null): string {
  const cleaned = (fullName || '').trim();
  if (!cleaned || PLACEHOLDER_NAMES.has(cleaned.toLowerCase())) return '';
  return cleaned.split(/\s+/)[0] || '';
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ user }) => {
  const [activeTab, setActiveTab] = useState<
    | 'overview'
    | 'symptoms_factors'
    | 'analytics'
    | 'calendar'
    | 'medications'
    | 'labs'
    | 'telehealth'
    | 'insights'
    | 'my_menocare'
    | 'journey'
    | 'care_companion'
  >('overview');
  const [careSubTab, setCareSubTab] = useState<'calendar' | 'medications'>('calendar');
  const [careTeamSubTab, setCareTeamSubTab] = useState<'visits' | 'labs'>('visits');

  const [selectedDays, setSelectedDays] = useState<ReportingPeriodDays>(30);
  const [preferredDisplayName, setPreferredDisplayName] = useState<string | null>(null);
  const [healthPriorities, setHealthPriorities] = useState<HealthPriorityCode[]>([]);
  const [explanationStyle, setExplanationStyle] = useState<ExplanationStyle>('concise');
  const [sectionOrder, setSectionOrder] = useState<DashboardSectionKey[]>(
    DEFAULT_DASHBOARD_SECTION_ORDER
  );
  const [hiddenSecondarySections, setHiddenSecondarySections] = useState<SecondarySectionKey[]>([]);
  const [weeklyReflectionsEnabled, setWeeklyReflectionsEnabled] = useState<boolean>(true);
  const [personalisationProfile, setPersonalisationProfile] = useState<PersonalisationProfile | null>(null);
  const personalisationLoadedRef = useRef(false);

  const applyPersonalisation = useCallback((p: PersonalisationProfile) => {
    setPersonalisationProfile(p);
    setPreferredDisplayName(p.preferred_display_name || null);
    setHealthPriorities(p.health_priorities || []);
    setExplanationStyle(p.explanation_style || 'concise');
    setSectionOrder(
      p.dashboard_section_order && p.dashboard_section_order.length > 0
        ? p.dashboard_section_order
        : DEFAULT_DASHBOARD_SECTION_ORDER
    );
    setHiddenSecondarySections(p.hidden_secondary_sections || []);
    setWeeklyReflectionsEnabled(p.weekly_reflections_enabled ?? true);
    applyVisualPreferences({
      appearance_mode: p.appearance_mode,
      accent_palette: p.accent_palette,
      text_scale: p.text_scale,
      display_density: p.display_density,
      motion_preference: p.motion_preference,
    });
  }, []);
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
  const [methodologyMobileOpen, setMethodologyMobileOpen] = useState(false);

  // Quick Flash feedback toast
  const [quickFlashCount, setQuickFlashCount] = useState<number>(0);
  const [quickFlashToast, setQuickFlashToast] = useState<string | null>(null);
  const [checkInAck, setCheckInAck] = useState<string | null>(null);
  const [milestoneNotice, setMilestoneNotice] = useState<{
    milestone_key: string;
    title: string;
    description: string;
  } | null>(null);
  const [unansweredQuestionsCount, setUnansweredQuestionsCount] = useState<number>(0);

  const storageUserId = String(user?.id || profile?.id || 'default');
  const [collapsePrefs, setCollapsePrefs] = useState<CollapsePrefs>(() =>
    loadCollapsePrefs(storageUserId)
  );
  const [insightStates, setInsightStates] = useState<Record<string, StoredInsightState>>(() =>
    loadInsightStates(storageUserId)
  );
  const [isNewPattern, setIsNewPattern] = useState<boolean>(false);

  useEffect(() => {
    setCollapsePrefs(loadCollapsePrefs(storageUserId));
    setInsightStates(loadInsightStates(storageUserId));
  }, [storageUserId]);

  const formattedOverviewActions = useMemo(
    () =>
      filterAndFormatNextActions(
        overview?.next_actions || [],
        Boolean(alerts && alerts.length > 0),
        appointments
      ),
    [overview?.next_actions, alerts, appointments]
  );

  // Reconcile Insights tab item states & auto-expand Overview sections on new/worsening changes
  useEffect(() => {
    if (!overview) return;

    setInsightStates((prev) => {
      const next = { ...prev };
      let changed = false;

      for (const alert of alerts) {
        const id = `pattern:${alert.condition_code || alert.id}`;
        const sig = `${alert.id}:${alert.condition_code || ''}`;
        const reconciled = reconcileInsightState(next, id, sig);
        if (reconciled !== next[id]) {
          next[id] = reconciled;
          changed = true;
        }
      }

      for (const act of formattedOverviewActions) {
        const id = `step:${act.id}`;
        const sig = `${act.id}:${act.description}`;
        const reconciled = reconcileInsightState(next, id, sig);
        if (reconciled !== next[id]) {
          next[id] = reconciled;
          changed = true;
        }
      }

      if (changed) {
        saveInsightStates(storageUserId, next);
        return next;
      }
      return prev;
    });

    const currentPatternSig = alerts.map((a) => `${a.id}:${a.condition_code || ''}`).join('|');
    const currentDirection = overview.overall_summary?.direction || null;

    setCollapsePrefs((prev) => {
      const patternChanged =
        alerts.length > 0 &&
        currentPatternSig !== '' &&
        currentPatternSig !== prev.lastPatternSignature;
      const turnedHigher =
        currentDirection === 'worsening' && prev.lastDirection !== 'worsening';

      if (!patternChanged && !turnedHigher && currentPatternSig === prev.lastPatternSignature && currentDirection === prev.lastDirection) {
        return prev;
      }

      if (patternChanged) {
        setIsNewPattern(true);
      }

      const updated: CollapsePrefs = {
        ...prev,
        patternCollapsed: patternChanged || turnedHigher ? false : prev.patternCollapsed,
        lastPatternSignature: currentPatternSig,
        lastDirection: currentDirection,
      };
      saveCollapsePrefs(storageUserId, updated);
      return updated;
    });
  }, [overview, alerts, formattedOverviewActions, storageUserId]);

  const handleTogglePatternCollapse = useCallback(() => {
    setCollapsePrefs((prev) => {
      const updated = { ...prev, patternCollapsed: !prev.patternCollapsed };
      saveCollapsePrefs(storageUserId, updated);
      return updated;
    });
    setIsNewPattern(false);
  }, [storageUserId]);

  const handleToggleNextStepsCollapse = useCallback(() => {
    setCollapsePrefs((prev) => {
      const updated = { ...prev, nextStepsCollapsed: !prev.nextStepsCollapsed };
      saveCollapsePrefs(storageUserId, updated);
      return updated;
    });
  }, [storageUserId]);

  const handleUpdateInsightStatus = useCallback(
    (id: string, status: InsightStatus, signature: string) => {
      const now = new Date().toISOString();
      setInsightStates((prev) => {
        const existing = prev[id];
        const next = {
          ...prev,
          [id]: {
            id,
            status,
            firstNoticedAt: existing?.firstNoticedAt || now,
            updatedAt: now,
            signature,
          },
        };
        saveInsightStates(storageUserId, next);
        return next;
      });
    },
    [storageUserId]
  );

  const activeInsightCount = useMemo(() => {
    const activePatterns = alerts.filter((a) => {
      const id = `pattern:${a.condition_code || a.id}`;
      return (insightStates[id]?.status || 'active') === 'active';
    }).length;
    const activeSteps = formattedOverviewActions.filter((act) => {
      const id = `step:${act.id}`;
      return (insightStates[id]?.status || 'active') === 'active';
    }).length;
    return activePatterns + activeSteps;
  }, [alerts, formattedOverviewActions, insightStates]);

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
    if (personalisationLoadedRef.current) return;
    personalisationLoadedRef.current = true;
    api
      .getPersonalisation()
      .then((p) => {
        applyPersonalisation(p);
        if (p.default_reporting_period && p.default_reporting_period !== selectedDays) {
          setSelectedDays(p.default_reporting_period);
        }
      })
      .catch(() => {
        // Ignore if personalisation endpoint is unavailable
      });

    api
      .listMilestones()
      .then((ms) => {
        const unseen = getUnseenMilestone(storageUserId, ms);
        if (unseen) setMilestoneNotice(unseen);
      })
      .catch(() => {});

    api
      .getCareCompanionOverview()
      .then((cc) => setUnansweredQuestionsCount(cc.unanswered_questions_count || 0))
      .catch(() => {});
  }, [applyPersonalisation, storageUserId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectDays = useCallback((days: ReportingPeriodDays) => {
    setSelectedDays(days);
    api.updatePersonalisation({ default_reporting_period: days }).catch(() => {
      // Non-blocking preference persistence
    });
  }, []);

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

  const todayStatus = useMemo<'completed' | 'incomplete' | 'not_started'>(() => {
    if (!overview) return 'not_started';
    const endIso = overview.period.end_date;
    const todayPt = overview.burden_series.find((p) => p.date === endIso);
    if (todayPt?.status === 'complete' || hasCompletedCheckInToday) return 'completed';
    if (todayPt?.status === 'incomplete') return 'incomplete';
    return 'not_started';
  }, [overview, hasCompletedCheckInToday]);

  const cycleSnapshot = useMemo(() => {
    const bleedingEntries = history
      .filter((h) => h?.bleeding?.status && h.bleeding.status !== 'none')
      .map((h) => h.date || h.assessment_date)
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort((a, b) => b.localeCompare(a));

    if (bleedingEntries.length === 0) return null;
    const lastDate = bleedingEntries[0];
    const lastMs = new Date(`${lastDate}T00:00:00`).getTime();
    const todayIso = overview?.period.end_date || new Date().toISOString().slice(0, 10);
    const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
    const daysSince = Math.max(0, Math.round((todayMs - lastMs) / (1000 * 60 * 60 * 24)));
    return { lastDate, daysSince };
  }, [history, overview]);

  const hotFlashesToday = useMemo(() => {
    const todayIso = overview?.period.end_date || new Date().toISOString().slice(0, 10);
    const todayRecord = history.find((h) => (h.date || h.assessment_date) === todayIso);
    const recorded = typeof todayRecord?.hot_flashes === 'number' ? todayRecord.hot_flashes : 0;
    return recorded + quickFlashCount;
  }, [history, overview, quickFlashCount]);

  const displayName = (preferredDisplayName || profile?.full_name || user?.full_name || '').trim();
  const greetingHeadline = getContextualGreeting(displayName);
  const upcomingApptDate = useMemo(() => {
    const upcoming = appointments.find(
      (a) => a && (a.status === 'scheduled' || a.status === 'confirmed') && a.requested_date
    );
    return upcoming?.requested_date || null;
  }, [appointments]);
  const returnContextLine = useMemo(
    () =>
      buildReturnContextMessage({
        latestRecordedDate: overview?.period.latest_recorded_date,
        todayIso: overview?.period.end_date,
        upcomingAppointmentDate: upcomingApptDate,
        unansweredQuestionsCount,
      }) || getSecondaryGreeting(hasCompletedCheckInToday),
    [overview?.period.latest_recorded_date, overview?.period.end_date, upcomingApptDate, unansweredQuestionsCount, hasCompletedCheckInToday]
  );

  return (
    <div className="w-full min-h-screen bg-[var(--page-bg)] text-[var(--text-primary)] pb-28 md:pb-16">
      {/* Toast Notifications */}
      {quickFlashToast && (
        <div role="status" aria-live="polite" className="fixed top-20 right-6 z-50 bg-peach text-white font-medium text-xs px-4 py-2.5 rounded-xl shadow-warm-lg flex items-center space-x-2 border border-peach/50">
          <Flame className="w-4 h-4 text-white" />
          <span>{quickFlashToast}</span>
        </div>
      )}
      {checkInAck && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-6 z-50 bg-[var(--card-bg)] text-[var(--text-primary)] font-medium text-xs px-4 py-3 rounded-xl shadow-warm-lg flex items-center gap-3 border border-[#78A684]"
        >
          <span>{checkInAck}</span>
          <button
            type="button"
            onClick={() => setCheckInAck(null)}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-semibold"
            aria-label="Dismiss acknowledgement"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Top Subnav — Consolidated 5 Clear Destinations */}
      <div className="hidden md:block bg-cream/90 backdrop-blur-md border-b border-[#E2DBD0] sticky top-16 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between overflow-x-auto py-2.5 gap-2 scrollbar-none">
            <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none" aria-label="Patient Portal Navigation">
              {[
                { id: 'overview', label: 'Overview', icon: Activity, activeWhen: ['overview'], badgeCount: 0 },
                { id: 'symptoms_factors', label: 'Symptoms & Factors', icon: Heart, activeWhen: ['symptoms_factors'], badgeCount: 0 },
                { id: 'analytics', label: 'Your Health Details', icon: TrendingUp, activeWhen: ['analytics'], badgeCount: 0 },
                { id: 'calendar', label: 'Calendar & Meds', icon: CalendarIcon, activeWhen: ['calendar', 'medications'], badgeCount: 0 },
                { id: 'telehealth', label: 'Care & Labs', icon: Video, activeWhen: ['telehealth', 'labs'], badgeCount: 0 },
                { id: 'insights', label: 'Insights', icon: Sparkles, activeWhen: ['insights'], badgeCount: activeInsightCount },
                { id: 'journey', label: 'My Journey', icon: BookOpen, activeWhen: ['journey'], badgeCount: 0 },
                { id: 'care_companion', label: 'Care Companion', icon: ClipboardList, activeWhen: ['care_companion'], badgeCount: 0 },
                { id: 'my_menocare', label: 'My MenoCare', icon: User, activeWhen: ['my_menocare'], badgeCount: 0 },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = tab.activeWhen.includes(activeTab);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as any)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                      isActive
                        ? 'bg-sage-soft text-sage-dark border border-sage/30 shadow-warm-sm'
                        : 'text-charcoal-muted hover:text-charcoal hover:bg-oat-light border border-transparent'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-sage-dark' : 'text-charcoal-light'}`} />
                    <span>{tab.label}</span>
                    {tab.badgeCount > 0 && (
                      <span
                        className={`ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold ${
                          isActive
                            ? 'bg-sage-dark text-white'
                            : 'bg-sage/20 text-sage-dark'
                        }`}
                      >
                        {tab.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsReportPreviewOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-ivory text-charcoal hover:bg-oat-light border border-[#E2DBD0] transition-all"
              >
                <FileText className="w-3.5 h-3.5 text-sage-dark" />
                <span>Clinician Report</span>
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
                ? 'Your Health Details'
                : activeTab === 'medications' || activeTab === 'calendar'
                ? 'Calendar & Meds'
                : activeTab === 'symptoms_factors'
                ? 'Symptoms & Factors'
                : activeTab === 'insights'
                ? 'Insights'
                : activeTab === 'my_menocare'
                ? 'My MenoCare'
                : activeTab === 'journey'
                ? 'My Health Journey'
                : activeTab === 'care_companion'
                ? 'My Care Companion'
                : 'Care & Labs'}
            </span>
          </div>
        )}

        {/* ============================================================ */}
        {/* LEVEL 1: MAIN HEALTH DASHBOARD (OVERVIEW TAB)                */}
        {/* ============================================================ */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* 1. Greeting + Today & Cycle Snapshot + Single Primary Action + Quick Log a Hot Flash */}
            <div
              className="rounded-2xl p-3.5 sm:p-4 border border-[var(--card-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              style={{
                background: 'var(--greeting-bg)',
                boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
              }}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h1 className="font-serif text-xl sm:text-2xl text-[var(--text-primary)] font-normal">
                    {greetingHeadline}
                  </h1>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {translateStage(profile?.straw_stage || 'early_perimenopause', 'patient')}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {returnContextLine}
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border ${
                      todayStatus === 'completed'
                        ? 'bg-[#E4EFE6] text-[#264A30] border-[#C7DFCD]'
                        : todayStatus === 'incomplete'
                        ? 'bg-[#F8DDD6] text-[#6E3528] border-[#EBC2B7]'
                        : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--card-border)]'
                    }`}
                  >
                    Today: {todayStatus === 'completed' ? 'Check-in completed' : todayStatus === 'incomplete' ? 'Check-in incomplete' : 'Not yet checked in'}
                  </span>
                  <span>
                    {cycleSnapshot
                      ? `Last recorded period: ${cycleSnapshot.lastDate} (${cycleSnapshot.daysSince}d ago)`
                      : 'No period dates recorded'}
                  </span>
                  {hotFlashesToday > 0 && (
                    <span>
                      Hot flashes logged today: <strong className="text-[var(--text-primary)]">{hotFlashesToday}</strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCheckInOpen(true)}
                  className="h-9 px-4 rounded-xl bg-[var(--primary)] hover:bg-[#2F4836] text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 transition-colors"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{hasCompletedCheckInToday ? 'Update Today’s Check-In' : 'Check In'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleQuickHotFlash}
                  className="h-9 px-3 rounded-xl bg-[#F8DDD6] hover:bg-[#F3CCC1] text-[#6E3528] border border-[#EBC2B7] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Flame className="w-3.5 h-3.5 text-[#D98C7A]" aria-hidden="true" />
                  <span>Log a Hot Flash</span>
                </button>
              </div>
            </div>

            {/* Error State */}
            {overviewError && (
              <div className="p-4 rounded-2xl bg-[#F8DDD6]/70 border border-[#EBC2B7] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
                  <AlertCircle className="w-4 h-4 text-[#D98C7A] shrink-0" />
                  <span>{overviewError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadAllData(selectedDays)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {isOverviewLoading && !overview ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-40 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-24 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]" />
                  ))}
                </div>
              </div>
            ) : overview ? (
              <div className="space-y-4">
                {/* Subtle Milestone Acknowledgement (shown once per achieved milestone) */}
            {milestoneNotice && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl px-4 py-3 bg-[var(--card-bg)] border border-[#78A684]/50 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <span className="text-[var(--text-primary)]">
                    <strong>{milestoneNotice.title}:</strong> {milestoneNotice.description}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    markMilestoneSeen(storageUserId, milestoneNotice.milestone_key);
                    setMilestoneNotice(null);
                  }}
                  className="text-xs font-semibold text-[var(--primary)] hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* 2. Current Health Status (compact, visible above the fold at 1440x900) */}
                <PatientOverviewHeader
                  overview={overview}
                  selectedDays={selectedDays}
                  onSelectDays={handleSelectDays}
                  isLoading={isOverviewLoading}
                />

                {/* 3. Doctor-Pattern Card */}
                {alerts && alerts.length > 0 && (
                  <AnomalyBanner
                    alerts={alerts}
                    history={history}
                    onAppointmentBooked={() => loadAllData(selectedDays)}
                    collapsed={collapsePrefs.patternCollapsed}
                    onToggleCollapse={handleTogglePatternCollapse}
                    isNew={isNewPattern}
                  />
                )}

                {/* 4. Next Steps */}
                <PatientNextActionsCard
                  actions={overview.next_actions}
                  hasActiveObservation={Boolean(alerts && alerts.length > 0)}
                  appointments={appointments}
                  onTriggerAction={handleNextActionTrigger}
                  collapsed={collapsePrefs.nextStepsCollapsed}
                  onToggleCollapse={handleToggleNextStepsCollapse}
                />

                {/* Priority Focus Strip (Phase 2: adapts to patient's Phase 1 health priorities) */}
                <PriorityFocusStrip
                  priorities={healthPriorities}
                  explanationStyle={explanationStyle}
                  overview={overview}
                  history={history}
                  onDrillDownTrend={handleDrillDownTrend}
                  onOpenCalendar={() => setActiveTab('calendar')}
                  onOpenAnalytics={() => setActiveTab('analytics')}
                  onOpenMyMenoCare={() => setActiveTab('my_menocare')}
                />

                {/* Personalised Secondary Sections (ordered & toggled via Phase 1/2 preferences) */}
                {sectionOrder
                  .filter(
                    (key): key is SecondarySectionKey =>
                      SECONDARY_SECTION_KEYS.includes(key as SecondarySectionKey) &&
                      !hiddenSecondarySections.includes(key as SecondarySectionKey)
                  )
                  .map((secKey) => {
                    if (secKey === 'symptom_trend') {
                      return (
                        <div key={secKey} ref={trendSectionRef}>
                          <OverviewBurdenChart
                            overview={overview}
                            selectedDays={selectedDays}
                            onOpenDetailedTrends={() => setActiveTab('analytics')}
                          />
                        </div>
                      );
                    }
                    if (secKey === 'health_at_a_glance') {
                      return (
                        <HealthAtAGlanceSection
                          key={secKey}
                          overview={overview}
                          appointments={appointments}
                          onDrillDownTrend={handleDrillDownTrend}
                          onScrollToRanking={() =>
                            rankingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                          }
                          onOpenMedications={() => {
                            setCareSubTab('medications');
                            setActiveTab('medications');
                          }}
                          onOpenCareTeam={() => setActiveTab('telehealth')}
                        />
                      );
                    }
                    if (secKey === 'strongest_symptoms') {
                      return (
                        <div key={secKey} ref={rankingSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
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
                              coOccurrences={overview.daily_life.co_occurrences}
                              onSelectSymptom={(code) => {
                                setSelectedSymptomCode(code);
                                setActiveTab('analytics');
                              }}
                            />
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div key={secKey} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <div className="lg:col-span-8">
                          <DailyLifeConnectionsCard
                            dailyLife={overview.daily_life}
                            timeSeries={overview.time_series}
                            symptomRanking={overview.symptom_ranking}
                            days={overview.period.days}
                            onOpenMedications={() => {
                              setCareSubTab('medications');
                              setActiveTab('medications');
                            }}
                          />
                        </div>
                        <div className="lg:col-span-4">
                          <SymptomDistributionDonut
                            distribution={overview.distribution}
                            days={overview.period.days}
                          />
                        </div>
                      </div>
                    );
                  })}

                {/* Unknown Question Code Provenance Notice (if any) */}
                {overview.data_quality.unknown_question_codes.length > 0 && (
                  <div className="p-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
                    Note: Unmapped symptom codes detected in historical records (
                    {overview.data_quality.unknown_question_codes.join(', ')}) — surfaced for clinical data review rather than silently discarded.
                  </div>
                )}

                {/* 9. Methodology Footer (collapsible on mobile) */}
                <div
                  className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-3"
                  style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setMethodologyMobileOpen((v) => !v)}
                      aria-expanded={methodologyMobileOpen}
                      className="md:pointer-events-none flex items-center gap-3 text-left min-w-0"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#E4EFE6] text-[#264A30] flex items-center justify-center border border-[#C7DFCD] shrink-0">
                        <BarChart3 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                          Explore Your Health Details &amp; Scoring Methodology
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] hidden md:block">
                          View 7-day moving averages, body region patterns, symptom assessments, and how your results are calculated.
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMethodologyMobileOpen((v) => !v)}
                      className="md:hidden text-[var(--text-secondary)] p-1"
                      aria-label="Toggle methodology links"
                    >
                      {methodologyMobileOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    <div className="hidden md:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsScienceOpen(true)}
                        className="px-3.5 py-2 rounded-xl bg-[var(--page-bg)] hover:bg-oat-light text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>How We Calculate Your Results</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('analytics')}
                        className="px-4 py-2 rounded-xl bg-[var(--page-bg)] hover:bg-oat-light text-[var(--primary)] border border-[#C7DFCD] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <span>Your Health Details</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {methodologyMobileOpen && (
                    <div className="md:hidden space-y-2.5 pt-2 border-t border-[var(--card-border)]">
                      <p className="text-xs text-[var(--text-secondary)]">
                        View 7-day moving averages, body region patterns, symptom assessments, and how your results are calculated.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setIsScienceOpen(true)}
                          className="px-3.5 py-2 rounded-xl bg-[var(--page-bg)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-[var(--primary)]" />
                          <span>How We Calculate Your Results</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('analytics')}
                          className="px-4 py-2 rounded-xl bg-[var(--page-bg)] text-[var(--primary)] border border-[#C7DFCD] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <span>Your Health Details</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* ============================================================ */}
        {/* DEDICATED DESTINATION: SYMPTOMS & FACTORS                    */}
        {/* ============================================================ */}
        {activeTab === 'symptoms_factors' && (
          <div className="space-y-4">
            <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-semibold text-charcoal">
                  Symptoms, Assessments &amp; Quick Relief
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Take a structured Symptom Assessment or use guided breathing exercises anytime.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsMrsOpen(true)}
                  className="h-9 px-3 rounded-xl bg-ivory hover:bg-oat-light text-charcoal border border-[#E2DBD0] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Heart className="w-3.5 h-3.5 text-sage-dark" aria-hidden="true" />
                  <span>Symptom Assessment</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBreathingOpen(true)}
                  className="h-9 px-3 rounded-xl bg-teal-soft hover:bg-teal/20 text-teal-dark border border-teal/25 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Wind className="w-3.5 h-3.5 text-teal" aria-hidden="true" />
                  <span>Breathing Exercises</span>
                </button>
              </div>
            </div>

            <SymptomsAndFactorsView
              history={history}
              userId={user?.id}
              onOpenCheckIn={() => setIsCheckInOpen(true)}
              onSelectSymptomForTrend={(code) => {
                setSelectedSymptomCode(code);
                setActiveTab('analytics');
              }}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* LEVEL 2: DETAILED HEALTH ANALYTICS                           */}
        {/* ============================================================ */}
        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div className="bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-charcoal">
                  Your Health Details
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Longitudinal domain breakdowns, 7-day moving averages, body regions, lifestyle factors, and full symptom history.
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

        {/* Tab 2 & 3: Calendar & Medications (Unified with Segmented Switcher) */}
        {(activeTab === 'calendar' || activeTab === 'medications') && (
          <div className="space-y-4">
            <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-semibold text-charcoal">
                  Calendar &amp; Medications
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Track your cycle calendar alongside daily medications and supplements.
                </p>
              </div>
              <div className="inline-flex items-center bg-ivory p-0.5 rounded-xl border border-[#E2DBD0] self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setCareSubTab('calendar');
                    setActiveTab('calendar');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    (activeTab === 'calendar' && careSubTab === 'calendar') || activeTab === 'calendar' && careSubTab !== 'medications'
                      ? 'bg-sage-dark text-white'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Cycle Calendar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCareSubTab('medications');
                    setActiveTab('medications');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'medications' || careSubTab === 'medications'
                      ? 'bg-sage-dark text-white'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Medications
                </button>
              </div>
            </div>

            {activeTab === 'medications' || careSubTab === 'medications' ? (
              <div className="bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm">
                <MedicationAdherenceCard onLogged={() => loadAllData(selectedDays)} />
              </div>
            ) : (
              <div className="bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm">
                <CycleCalendarView
                  history={history}
                  strawStage={profile?.straw_stage || 'early_transition'}
                />
              </div>
            )}
          </div>
        )}

        {/* Tab 5 & 6: Care & Labs (Unified with Segmented Switcher) */}
        {(activeTab === 'labs' || activeTab === 'telehealth') && (
          <div className="space-y-6">
            <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-semibold text-charcoal">
                  Care Team &amp; Lab Results
                </h2>
                <p className="text-xs text-charcoal-muted">
                  Manage appointments, care-team messages, and uploaded lab reports.
                </p>
              </div>
              <div className="inline-flex items-center bg-ivory p-0.5 rounded-xl border border-[#E2DBD0] self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('visits');
                    setActiveTab('telehealth');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'telehealth' && careTeamSubTab === 'visits'
                      ? 'bg-sage-dark text-white'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Doctor Visits &amp; Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('labs');
                    setActiveTab('labs');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'labs' || careTeamSubTab === 'labs'
                      ? 'bg-sage-dark text-white'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Labs &amp; Biomarkers
                </button>
              </div>
            </div>

            {activeTab === 'labs' || careTeamSubTab === 'labs' ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-charcoal">
                      Your Blood Tests &amp; Labs
                    </h3>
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
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-cream rounded-2xl p-6 border border-[#E2DBD0] shadow-warm-sm space-y-4">
                  <h3 className="font-serif text-xl font-semibold text-charcoal">
                    Your Upcoming Appointments
                  </h3>
                  <p className="text-xs text-charcoal-muted">
                    Secure, private video room for scheduled appointments with your doctor.
                  </p>
                  <div className="p-8 rounded-xl bg-ivory border border-[#E2DBD0] text-center space-y-3">
                    <Video className="w-10 h-10 text-teal mx-auto" />
                    <h4 className="font-serif text-lg font-semibold text-charcoal">
                      Virtual Consultation Ready
                    </h4>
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
                  <h3 className="font-serif text-xl font-semibold text-charcoal">
                    Messages With Your Care Team
                  </h3>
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
        )}

        {/* ============================================================ */}
        {/* LEVEL 6: INSIGHTS TAB                                        */}
        {/* ============================================================ */}
        {activeTab === 'insights' && (
          <PatientInsightsView
            alerts={alerts}
            history={history}
            actions={overview?.next_actions || []}
            appointments={appointments}
            insightStates={insightStates}
            onUpdateInsightStatus={handleUpdateInsightStatus}
            onTriggerAction={(target) => {
              if (target.startsWith('trend:')) {
                setActiveTab('overview');
                setTimeout(() => handleNextActionTrigger(target), 50);
              } else {
                handleNextActionTrigger(target);
              }
            }}
            onDiscussAlert={() => {
              setCareTeamSubTab('visits');
              setActiveTab('telehealth');
            }}
          />
        )}

        {/* ============================================================ */}
        {/* LEVEL 7: MY MENOCARE (PERSONALISATION PROFILE)               */}
        {/* ============================================================ */}
        {activeTab === 'my_menocare' && (
          <MyMenoCareView
            onPersonalisationUpdated={(updated) => {
              applyPersonalisation(updated);
              if (updated.default_reporting_period) {
                setSelectedDays(updated.default_reporting_period);
              }
            }}
          />
        )}

        {/* ============================================================ */}
        {/* LEVEL 8: MY HEALTH JOURNEY (PHASE 3)                         */}
        {/* ============================================================ */}
        {activeTab === 'journey' && (
          <MyHealthJourneyView
            healthPriorities={healthPriorities}
            weeklyReflectionsEnabled={weeklyReflectionsEnabled}
            onNavigateTab={(tab) => setActiveTab(tab as any)}
            onToggleReflections={(enabled) => {
              setWeeklyReflectionsEnabled(enabled);
              api.updatePersonalisation({ weekly_reflections_enabled: enabled }).catch(() => {});
            }}
          />
        )}

        {/* ============================================================ */}
        {/* LEVEL 9: MY CARE COMPANION (PHASE 4)                         */}
        {/* ============================================================ */}
        {activeTab === 'care_companion' && (
          <MyCareCompanionView
            personalisation={personalisationProfile}
            onPersonalisationUpdated={applyPersonalisation}
            onOpenCareTeam={() => {
              setCareTeamSubTab('visits');
              setActiveTab('telehealth');
            }}
            onOpenMedications={() => {
              setCareSubTab('medications');
              setActiveTab('medications');
            }}
          />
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
          const msg = pickCheckInAcknowledgement();
          setCheckInAck(msg);
          setTimeout(() => setCheckInAck(null), 6500);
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
