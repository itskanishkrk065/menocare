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
  SlidersHorizontal,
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
import { SimplifiedDashboardView } from '../components/patient/SimplifiedDashboardView';
import { ExperimentalDashboardView } from '../components/patient/ExperimentalDashboardView';
import { PageSectionEditor } from '../dashboard/components/PageSectionEditor';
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
  DEFAULT_EXPERIENCE_SETTINGS,
  SECONDARY_SECTION_KEYS,
  type PersonalGoal,
} from '../types/personalisation';
import { DashboardGridEditor } from '../dashboard/DashboardGridEditor';
import { getDefaultLayoutClient } from '../dashboard/DashboardComponentRegistry';
import type { DashboardLayout, DashboardRuntimeContext } from '../dashboard/types';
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
    | 'calendar'
    | 'medications'
    | 'labs'
    | 'telehealth'
    | 'insights'
    | 'reports'
    | 'settings'
    | 'my_menocare'
    | 'journey'
    | 'care_companion'
  >('overview');
  const [careSubTab, setCareSubTab] = useState<'calendar' | 'medications'>('calendar');
  const [careTeamSubTab, setCareTeamSubTab] = useState<'visits' | 'prepare' | 'labs'>('visits');
  const [insightsSubTab, setInsightsSubTab] = useState<'summary' | 'history'>('summary');
  const [apptFilter, setApptFilter] = useState<'upcoming' | 'history'>('upcoming');
  const [useCustomGrid, setUseCustomGrid] = useState(false);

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
  const [dashboardLayout, setDashboardLayout] = useState<DashboardLayout>(() =>
    getDefaultLayoutClient()
  );
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
  const [medications, setMedications] = useState<any[]>([]);
  const [careCompanionSummary, setCareCompanionSummary] = useState<{
    unanswered_questions_count: number;
    discussed_questions_count: number;
  } | null>(null);
  const [savedInsightsCount, setSavedInsightsCount] = useState<number>(0);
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
      experience_settings: p.experience_settings,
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
  const [messages, setMessages] = useState<any[]>([]);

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
  const [dismissedAlertSig, setDismissedAlertSig] = useState<string>('');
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
      const [profRes, alertsRes, chartsRes, histRes, apptsRes, msgsRes] = await Promise.all([
        api.getPatientProfile().catch(() => null),
        api.listAlerts().catch(() => []),
        api.getCharts(days).catch(() => null),
        api.getCheckInHistory().catch(() => []),
        api.listAppointments().catch(() => []),
        api.getMessages().catch(() => []),
      ]);
      setProfile(profRes);
      setAlerts(alertsRes);
      setChartsData(chartsRes);
      setHistory(histRes);
      setAppointments(apptsRes);
      setMessages(msgsRes);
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
      .getDashboardLayout()
      .then((layoutRes) => {
        if (layoutRes && Array.isArray(layoutRes.items) && layoutRes.items.length > 0) {
          setDashboardLayout(layoutRes);
        }
      })
      .catch(() => {});

    api.listPersonalGoals().then(setGoals).catch(() => {});
    api.listMedications().then(setMedications).catch(() => {});
    api.listSavedInsights().then((items) => setSavedInsightsCount(items.length)).catch(() => {});

    api
      .getCareCompanionOverview()
      .then((cc) => {
        setUnansweredQuestionsCount(cc.unanswered_questions_count || 0);
        setCareCompanionSummary({
          unanswered_questions_count: cc.unanswered_questions_count || 0,
          discussed_questions_count: cc.discussed_questions_count || 0,
        });
      })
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
        <div role="status" aria-live="polite" className="fixed top-20 right-6 z-50 bg-peach text-white font-medium text-xs px-4 py-2.5 rounded-xl shadow-warm-lg flex items-center space-x-2 border border-[var(--peach-accent)]">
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

      {/* Navigation & Main Content Wrapper (Shared Custom Navigation Config) */}
      {(() => {
        const expSettings = personalisationProfile?.experience_settings;
        const navLayout = expSettings?.nav_layout || 'vertical';
        const sidebarMode = expSettings?.sidebar_mode || 'expanded';
        const isSidebarCompact =
          sidebarMode === 'compact' ||
          (sidebarMode === 'collapsible' && Boolean(expSettings?.sidebar_collapsed));

        const visibleNavTabs = [
          { id: 'overview', label: 'Dashboard', icon: Activity, activeWhen: ['overview'], badgeCount: 0 },
          { id: 'calendar', label: 'Calendar & Meds', icon: CalendarIcon, activeWhen: ['calendar', 'medications'], badgeCount: 0 },
          { id: 'telehealth', label: 'Visits & Chat', icon: Video, activeWhen: ['telehealth', 'labs', 'care_companion'], badgeCount: appointments.filter((a) => a && a.status !== 'completed' && a.status !== 'cancelled').length },
          { id: 'insights', label: 'Insights', icon: Sparkles, activeWhen: ['insights'], badgeCount: activeInsightCount },
          { id: 'reports', label: 'Reports', icon: FileText, activeWhen: ['reports'], badgeCount: 0 },
          { id: 'settings', label: 'Settings', icon: SlidersHorizontal, activeWhen: ['settings', 'my_menocare'], badgeCount: 0 },
        ].filter((tab) => {
          if (tab.id === 'overview' || tab.id === 'settings') return true;
          const hidden = expSettings?.hidden_tabs || [];
          return !hidden.includes(tab.id);
        });

        const handleToggleSidebarCollapse = async () => {
          const baseExp = expSettings || DEFAULT_EXPERIENCE_SETTINGS;
          const nextCollapsed = !isSidebarCompact;
          const nextExp = {
            ...baseExp,
            sidebar_mode: 'collapsible' as const,
            sidebar_collapsed: nextCollapsed,
          };
          // Optimistic immediate UI update so collapse/expand never stalls
          setPersonalisationProfile((prev) =>
            prev ? { ...prev, experience_settings: nextExp } : prev
          );
          try {
            const updated = await api.updatePersonalisation({ experience_settings: nextExp });
            applyPersonalisation(updated);
          } catch {
            // non-blocking
          }
        };

        return (
          <>
            {navLayout === 'horizontal' && (
              <div className="hidden md:block bg-[var(--card-bg)] backdrop-blur-md border-b border-[var(--card-border)] sticky top-16 z-30">
                <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
                  <div className="flex items-center justify-between overflow-x-auto py-2.5 gap-2 scrollbar-none">
                    <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none" aria-label="Patient Portal Navigation">
                      {visibleNavTabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = tab.activeWhen.includes(activeTab);
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id as any)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`min-h-[40px] flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                              isActive
                                ? 'bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] shadow-warm-sm'
                                : 'text-charcoal-muted hover:text-charcoal hover:bg-[var(--surface-hover)] border border-transparent'
                            }`}
                          >
                            <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[var(--primary)]' : 'text-charcoal-light'}`} aria-hidden="true" />
                            <span>{tab.label}</span>
                            {tab.badgeCount > 0 && (
                              <span
                                className={`ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold ${
                                  isActive
                                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                                    : 'bg-[var(--accent-soft)] text-[var(--primary)]'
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
                        className="min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--surface-secondary)] text-charcoal hover:bg-[var(--surface-hover)] border border-[var(--card-border)] transition-all"
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                        <span>Clinician Report</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className={navLayout === 'vertical' ? 'w-full md:flex md:items-start' : ''}>
              {navLayout === 'vertical' && (
                <aside
                  aria-label="Patient Portal Sidebar"
                  className={`hidden md:flex flex-col shrink-0 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto border-r border-[var(--card-border)] bg-[var(--card-bg)]/95 p-3.5 pt-4 space-y-2 transition-[width] duration-150 ${
                    isSidebarCompact ? 'w-[72px]' : 'w-60'
                  }`}
                >
                  {(sidebarMode === 'collapsible' || sidebarMode === 'compact') && (
                    <button
                      type="button"
                      onClick={handleToggleSidebarCollapse}
                      aria-label={isSidebarCompact ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
                      className="min-h-[40px] px-2.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5"
                    >
                      <ChevronRight
                        className={`w-4 h-4 transition-transform ${isSidebarCompact ? '' : 'rotate-180'}`}
                        aria-hidden="true"
                      />
                      {!isSidebarCompact && <span>Collapse</span>}
                    </button>
                  )}

                  {!isSidebarCompact && (
                    <button
                      type="button"
                      onClick={() => setIsCheckInOpen(true)}
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold flex items-center justify-center gap-2 shadow-warm-xs transition-colors"
                    >
                      <PlusCircle className="w-4 h-4" aria-hidden="true" />
                      <span>{hasCompletedCheckInToday ? 'Check-in Complete' : 'Daily Check-in'}</span>
                    </button>
                  )}

                  <nav className="flex flex-col gap-1" aria-label="Patient Portal Navigation">
                    {visibleNavTabs.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = tab.activeWhen.includes(activeTab);
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id as any)}
                          aria-current={isActive ? 'page' : undefined}
                          aria-label={tab.label}
                          title={isSidebarCompact ? tab.label : undefined}
                          className={`min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border-l-4 ${
                            isSidebarCompact ? 'justify-center px-2' : ''
                          } ${
                            isActive
                              ? 'bg-[var(--sage-fill)] text-[var(--sage-text)] border-l-[var(--primary)] border border-[var(--primary)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--page-bg)] border-l-transparent border border-transparent'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          {!isSidebarCompact && <span className="truncate flex-1 text-left">{tab.label}</span>}
                          {!isSidebarCompact && tab.badgeCount > 0 && (
                            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold bg-[var(--primary)] text-[var(--text-on-accent)]">
                              {tab.badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>

                  <div className="pt-2 border-t border-[var(--card-border)]">
                    <button
                      type="button"
                      onClick={() => setIsReportPreviewOpen(true)}
                      aria-label="Clinician Report"
                      title={isSidebarCompact ? 'Clinician Report' : undefined}
                      className={`w-full min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--page-bg)] text-[var(--text-primary)] border border-[var(--card-border)] hover:bg-[var(--sage-fill)] ${
                        isSidebarCompact ? 'justify-center px-2' : ''
                      }`}
                    >
                      <FileText className="w-4 h-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                      {!isSidebarCompact && <span>Clinician Report</span>}
                    </button>
                  </div>
                </aside>
              )}

              {/* Main Page Body Container (Responsive Desktop / Tablet / Mobile) */}
              <div
                className={
                  navLayout === 'vertical'
                    ? 'flex-1 min-w-0 patient-portal-container w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-6'
                    : 'patient-portal-container w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-6'
                }
              >
        {/* Mobile Header for Non-Overview Tabs */}
        {activeTab !== 'overview' && (
          <div className="md:hidden flex items-center justify-between pb-3 border-b border-[var(--card-border)]">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] bg-[var(--accent-soft)] px-3 py-1.5 rounded-xl border border-[var(--accent-border)] min-h-[36px]"
            >
              <span>← Back to Overview</span>
            </button>
            <span className="text-xs font-serif font-bold text-charcoal capitalize">
              {activeTab === 'medications' || activeTab === 'calendar'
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
                <div className="h-24 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]" />
                <div className="h-40 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]" />
              </div>
            ) : overview ? (
              <div className="space-y-4">
                {/* Top Health Pattern Notice — Calm, Non-Alarming Prompt */}
                {(() => {
                  const activeAlertSig = alerts
                    .map((a) => `${a.id}:${a.condition_code || ''}:${a.severity || ''}`)
                    .join('|');
                  if (alerts.length === 0 || dismissedAlertSig === activeAlertSig) return null;
                  return (
                    <div
                      role="alert"
                      aria-live="polite"
                      className="rounded-2xl px-4 py-3 bg-[var(--blush-fill)] border border-[#EBC2B7] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        <AlertCircle className="w-4 h-4 text-[#C25D48] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                        <span className="text-[var(--text-primary)] leading-relaxed">
                          <strong>We found a clinical pattern in your logs.</strong> Please consult with your doctor or schedule an appointment.
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 pl-6 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => setIsTelehealthOpen(true)}
                          className="text-xs font-semibold text-[#9E3F2C] hover:underline"
                        >
                          Schedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('insights')}
                          className="text-xs font-semibold text-[var(--text-primary)] hover:underline"
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          onClick={() => setDismissedAlertSig(activeAlertSig)}
                          className="text-xs font-semibold text-[var(--text-secondary)] hover:underline"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  );
                })()}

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

                {/* Experimental Bento Dashboard (Default) */}
                {!useCustomGrid ? (
                  <div className="space-y-4">
                    <ExperimentalDashboardView
                      greetingHeadline={greetingHeadline}
                      overview={overview}
                      selectedDays={selectedDays}
                      onSelectDays={handleSelectDays}
                      isLoadingPeriod={isOverviewLoading}
                      hasCompletedCheckInToday={hasCompletedCheckInToday}
                      answeredTodayCount={hasCompletedCheckInToday ? 13 : 0}
                      totalQuestionsCount={13}
                      streakDays={profile?.logging_streak_days ?? 0}
                      alerts={alerts}
                      nextActions={formattedOverviewActions}
                      cycleSnapshot={cycleSnapshot}
                      appointments={appointments}
                      messages={messages}
                      doctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
                      medications={medications}
                      onOpenCheckIn={() => setIsCheckInOpen(true)}
                      onOpenMrs={() => setIsMrsOpen(true)}
                      onOpenTelehealth={() => setIsTelehealthOpen(true)}
                      onOpenChat={() => setIsChatOpen(true)}
                      onOpenReport={() => setIsReportPreviewOpen(true)}
                      onOpenSymptomTrend={handleDrillDownTrend}
                      onOpenTab={(t) => setActiveTab(t as any)}
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setUseCustomGrid(true)}
                        className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)] px-3 py-1.5 rounded-lg"
                      >
                        Customize Widgets
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setUseCustomGrid(false)}
                        className="text-xs font-semibold text-[var(--primary)] hover:underline px-3 py-1.5 rounded-lg"
                      >
                        Back to Clean Dashboard
                      </button>
                    </div>
                    <DashboardGridEditor
                  layout={dashboardLayout}
                  experienceSettings={personalisationProfile?.experience_settings}
                  onUpdateExperienceSettings={async (nextExp) => {
                    const updated = await api.updatePersonalisation({ experience_settings: nextExp });
                    setPersonalisationProfile(updated);
                  }}
                  ctx={{
                    overview,
                    history,
                    alerts,
                    appointments,
                    goals,
                    medications,
                    careCompanion: careCompanionSummary,
                    savedInsightsCount,
                    personalisation: personalisationProfile,
                    selectedDays,
                    isOverviewLoading,
                    displayName,
                    greetingHeadline,
                    returnContextLine,
                    todayStatus,
                    hasCompletedCheckInToday,
                    cycleSnapshot,
                    hotFlashesToday,
                    profile,
                    patternCollapsed: collapsePrefs.patternCollapsed,
                    nextStepsCollapsed: collapsePrefs.nextStepsCollapsed,
                    isNewPattern,
                    onTogglePatternCollapse: handleTogglePatternCollapse,
                    onToggleNextStepsCollapse: handleToggleNextStepsCollapse,
                    onSelectDays: handleSelectDays,
                    onOpenCheckIn: () => setIsCheckInOpen(true),
                    onQuickHotFlash: handleQuickHotFlash,
                    onOpenTab: (t) => setActiveTab(t as any),
                    onDrillDownTrend: handleDrillDownTrend,
                    onAppointmentBooked: () => loadAllData(selectedDays),
                    onNextActionTrigger: handleNextActionTrigger,
                    onRefreshMedications: () => {
                      api.listMedications().then(setMedications).catch(() => {});
                    },
                  } satisfies DashboardRuntimeContext}
                  onSaveLayout={async (next) => {
                    const saved = await api.saveDashboardLayout(next);
                    const merged: DashboardLayout = {
                      ...saved,
                      layout_mode: saved?.layout_mode ?? next.layout_mode ?? 'grid',
                      items: (saved?.items || next.items).map((it: any) => {
                        const localItem = next.items.find((n) => n.instance_id === it.instance_id);
                        return {
                          ...it,
                          x: typeof it.x === 'number' ? it.x : localItem?.x,
                          y: typeof it.y === 'number' ? it.y : localItem?.y,
                        };
                      }),
                    };
                    setDashboardLayout(merged);
                  }}
                  onResetLayout={async () => {
                    const reset = await api.resetDashboardLayout();
                    setDashboardLayout(reset);
                    return reset;
                  }}
                  onQuickViewChange={async (next) => {
                    setDashboardLayout(next);
                    api.saveDashboardLayout(next).catch(() => {});
                  }}
                />
                  </div>
                )}

                {useCustomGrid && (
                  <>
                {/* Priority Focus Strip (Phase 2: adapts to patient's Phase 1 health priorities) */}
                <PriorityFocusStrip
                  priorities={healthPriorities}
                  explanationStyle={explanationStyle}
                  overview={overview}
                  history={history}
                  onDrillDownTrend={handleDrillDownTrend}
                  onOpenCalendar={() => setActiveTab('calendar')}
                  onOpenAnalytics={() => setActiveTab('symptoms_factors')}
                  onOpenMyMenoCare={() => setActiveTab('my_menocare')}
                />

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
                        className="px-3.5 py-2 rounded-xl bg-[var(--page-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>How We Calculate Your Results</span>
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
                      </div>
                    </div>
                  )}
                </div>
                  </>
                )}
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
            onOpenMrs={() => setIsMrsOpen(true)}
            onOpenBreathing={() => setIsBreathingOpen(true)}
            onSelectSymptomForTrend={(code) => {
              setSelectedSymptomCode(code);
              setActiveTab('overview');
            }}
          />
        )}

        {/* Tab 2 & 3: Calendar & Medications (Customisable Page) */}
        {(activeTab === 'calendar' || activeTab === 'medications') && (
          <PageSectionEditor
            pageId="calendar_meds"
            pageTitle="Calendar & Medications"
            renderComponent={(item) => {
              switch (item.component_id) {
                case 'cm_subnav':
                  return (
                    <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
                          Calendar &amp; Meds
                        </h1>
                      </div>
                      <div className="inline-flex items-center bg-[var(--surface-secondary)] p-0.5 rounded-xl border border-[var(--card-border)] self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setCareSubTab('calendar');
                            setActiveTab('calendar');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            (activeTab === 'calendar' && careSubTab === 'calendar') || (activeTab === 'calendar' && careSubTab !== 'medications')
                              ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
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
                              ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                              : 'text-charcoal-muted hover:text-charcoal'
                          }`}
                        >
                          Medications
                        </button>
                      </div>
                    </div>
                  );
                case 'cm_cycle_calendar':
                  if (activeTab === 'medications' || careSubTab === 'medications') return null;
                  return (
                    <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] shadow-warm-sm">
                      <CycleCalendarView
                        history={history}
                        strawStage={profile?.straw_stage || 'early_transition'}
                      />
                    </div>
                  );
                case 'cm_medication_adherence':
                  if (!(activeTab === 'medications' || careSubTab === 'medications')) return null;
                  return (
                    <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] shadow-warm-sm">
                      <MedicationAdherenceCard onLogged={() => loadAllData(selectedDays)} />
                    </div>
                  );
                default:
                  return null;
              }
            }}
          />
        )}

        {/* Tab 5 & 6: Care & Visits (Unified: Visits, Prepare & Questions, Labs) */}
        {(activeTab === 'labs' || activeTab === 'telehealth' || activeTab === 'care_companion') && (
          <div className="space-y-6">
            <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
                  Care &amp; Visits
                </h1>
              </div>
              <div className="inline-flex flex-wrap items-center bg-[var(--surface-secondary)] p-0.5 rounded-xl border border-[var(--card-border)] self-start sm:self-auto gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('visits');
                    setActiveTab('telehealth');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'telehealth' && careTeamSubTab === 'visits'
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Visits &amp; Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('prepare');
                    setActiveTab('care_companion');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'care_companion' || careTeamSubTab === 'prepare'
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Prepare &amp; Questions
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('labs');
                    setActiveTab('labs');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'labs' || careTeamSubTab === 'labs'
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'text-charcoal-muted hover:text-charcoal'
                  }`}
                >
                  Labs &amp; Biomarkers
                </button>
              </div>
            </div>

            {activeTab === 'care_companion' || careTeamSubTab === 'prepare' ? (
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
            ) : activeTab === 'labs' || careTeamSubTab === 'labs' ? (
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
                    className="px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-medium flex items-center gap-2 shadow-warm-sm"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>+ Upload Lab Report (PDF)</span>
                  </button>
                </div>
                <BiomarkerGaugesCard />
              </div>
            ) : (() => {
                const todayIso = new Date().toISOString().slice(0, 10);
                const upcomingAppts = appointments.filter((a) => {
                  if (!a) return false;
                  const st = String(a.status || '').toLowerCase();
                  if (st === 'completed' || st === 'cancelled') return false;
                  if (a.requested_date && String(a.requested_date).slice(0, 10) < todayIso) {
                    return false;
                  }
                  return true;
                });
                const historyAppts = appointments.filter((a) => !upcomingAppts.includes(a));
                const displayedAppts = apptFilter === 'upcoming' ? upcomingAppts : historyAppts;

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] shadow-warm-sm space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-serif text-xl font-semibold text-charcoal">
                            Doctor Appointments
                          </h3>
                          <p className="text-xs text-charcoal-muted">
                            {profile?.linked_doctor_name || profile?.doctor_name || 'Dr. Ananya Sharma'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <div
                            className="inline-flex bg-[var(--surface-secondary)] p-0.5 rounded-xl border border-[var(--card-border)]"
                            role="group"
                            aria-label="Filter appointments"
                          >
                            <button
                              type="button"
                              onClick={() => setApptFilter('upcoming')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                apptFilter === 'upcoming'
                                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                                  : 'text-charcoal-muted hover:text-charcoal'
                              }`}
                            >
                              Upcoming ({upcomingAppts.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setApptFilter('history')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                apptFilter === 'history'
                                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                                  : 'text-charcoal-muted hover:text-charcoal'
                              }`}
                            >
                              History ({historyAppts.length})
                            </button>
                          </div>
                          {(displayedAppts.length > 0 || apptFilter === 'history') && (
                            <button
                              type="button"
                              onClick={() => setIsTelehealthOpen(true)}
                              className="px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold shadow-warm-sm inline-flex items-center gap-1.5"
                            >
                              <Video className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Book</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {displayedAppts.length === 0 ? (
                        <div className="p-8 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-center space-y-3">
                          <Video className="w-10 h-10 text-teal mx-auto" />
                          <h4 className="font-serif text-lg font-semibold text-charcoal">
                            {apptFilter === 'upcoming' ? 'No Upcoming Appointments' : 'No Past Appointments'}
                          </h4>
                          {apptFilter === 'upcoming' && (
                            <button
                              type="button"
                              onClick={() => setIsTelehealthOpen(true)}
                              className="px-5 py-2.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-medium shadow-warm-sm"
                            >
                              Book Appointment
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {displayedAppts.map((appt) => (
                            <div
                              key={appt.id}
                              className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-semibold text-charcoal">
                                    {appt.requested_date || 'Date pending'}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] capitalize">
                                    {appt.status || 'Requested'}
                                  </span>
                                </div>
                                <p className="text-xs text-charcoal-muted truncate">
                                  {appt.reason || 'Clinical consultation'}
                                </p>
                              </div>
                              {appt.meeting_link && apptFilter === 'upcoming' && (
                                <a
                                  href={appt.meeting_link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold shrink-0 text-center"
                                >
                                  Join Video
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-5 bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] shadow-warm-sm flex flex-col justify-between gap-4 self-start">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif text-xl font-semibold text-charcoal">
                            Messages
                          </h3>
                          {messages.filter((m) => m.sender_role === 'doctor' && m.is_read === false).length > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--primary)] text-[var(--text-on-accent)]">
                              {messages.filter((m) => m.sender_role === 'doctor' && m.is_read === false).length} new
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-charcoal-muted">
                          {profile?.linked_doctor_name || profile?.doctor_name || 'Dr. Ananya Sharma'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsChatOpen(true)}
                        className="w-full py-3 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] text-xs font-semibold shadow-warm-sm flex items-center justify-center gap-2"
                      >
                        <MessageSquare className="w-4 h-4 text-teal" />
                        <span>Open Messages</span>
                      </button>
                    </div>
                  </div>
                );
              })()}
          </div>
        )}

        {/* ============================================================ */}
        {/* INSIGHTS & HEALTH HISTORY (CONSOLIDATED)                     */}
        {/* ============================================================ */}
        {(activeTab === 'insights' || activeTab === 'journey') && (
          <div className="space-y-4">
            {activeTab === 'journey' || insightsSubTab === 'history' ? (
              <div className="space-y-6">
                <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] flex flex-wrap items-center justify-between gap-3">
                  <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
                    Health History
                  </h1>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setInsightsSubTab('summary');
                        setActiveTab('insights');
                      }}
                      className="min-h-[36px] px-3.5 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold"
                    >
                      Health Insights
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsReportPreviewOpen(true)}
                      className="min-h-[36px] px-3.5 rounded-xl bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      <span>Clinician Report</span>
                    </button>
                  </div>
                </div>
                <MyHealthJourneyView
                  healthPriorities={healthPriorities}
                  weeklyReflectionsEnabled={weeklyReflectionsEnabled}
                  onNavigateTab={(tab) => setActiveTab(tab as any)}
                  onToggleReflections={(enabled) => {
                    setWeeklyReflectionsEnabled(enabled);
                    api.updatePersonalisation({ weekly_reflections_enabled: enabled }).catch(() => {});
                  }}
                />
              </div>
            ) : (
              <PatientInsightsView
                alerts={alerts}
                history={history}
                overview={overview}
                actions={overview?.next_actions || []}
                appointments={appointments}
                insightStates={insightStates}
                onUpdateInsightStatus={handleUpdateInsightStatus}
                onOpenHistory={() => setInsightsSubTab('history')}
                onTriggerAction={(target) => {
                  if (target.startsWith('trend:')) {
                    setActiveTab('overview');
                    setTimeout(() => handleNextActionTrigger(target), 50);
                  } else {
                    handleNextActionTrigger(target);
                  }
                }}
                onDiscussAlert={() => {
                  setCareTeamSubTab('prepare');
                  setActiveTab('telehealth');
                }}
                onOpenReport={() => setIsReportPreviewOpen(true)}
                onMessageDoctor={() => {
                  setCareTeamSubTab('visits');
                  setActiveTab('telehealth');
                }}
              />
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* REPORTS (CLINICAL SUMMARY, LABS & VISITS)                    */}
        {/* ============================================================ */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
                  Reports
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsReportPreviewOpen(true)}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>View &amp; Download Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('labs');
                    setActiveTab('labs');
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  Lab Reports
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCareTeamSubTab('visits');
                    setActiveTab('telehealth');
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  Care &amp; Visits
                </button>
              </div>
            </div>

            <div className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--card-border)] bg-[var(--surface-secondary)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Report</th>
                    <th className="py-3 px-4 font-semibold">Period</th>
                    <th className="py-3 px-4 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--card-border)] text-xs">
                  <tr>
                    <td className="py-3.5 px-4 font-semibold text-[var(--text-primary)]">
                      Clinician Summary Report
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)]">
                      Last {selectedDays} days ({history.length} check-ins)
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => setIsReportPreviewOpen(true)}
                        className="font-semibold text-[var(--primary)] hover:underline"
                      >
                        Open Report
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-4 font-semibold text-[var(--text-primary)]">
                      Lab &amp; Biomarker Records
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)]">
                      Uploaded PDFs &amp; hormone panels
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => {
                          setCareTeamSubTab('labs');
                          setActiveTab('labs');
                        }}
                        className="font-semibold text-[var(--primary)] hover:underline"
                      >
                        View Labs
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3.5 px-4 font-semibold text-[var(--text-primary)]">
                      Visit Preparation Summary
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)] tabular-nums">
                      {appointments.length} {appointments.length === 1 ? 'appointment' : 'appointments'}
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => {
                          setCareTeamSubTab('prepare');
                          setActiveTab('care_companion');
                        }}
                        className="font-semibold text-[var(--primary)] hover:underline"
                      >
                        Prepare Visit
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SETTINGS & PROFILE                                           */}
        {/* ============================================================ */}
        {(activeTab === 'settings' || activeTab === 'my_menocare') && (
          <MyMenoCareView
            initialTab="profile"
            onOpenReport={() => setIsReportPreviewOpen(true)}
            onPersonalisationUpdated={(updated) => {
              applyPersonalisation(updated);
              if (updated.default_reporting_period) {
                setSelectedDays(updated.default_reporting_period);
              }
            }}
          />
        )}
              </div>
            </div>
          </>
        );
      })()}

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
        doctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
        onSuccess={() => loadAllData(selectedDays)}
      />
      <CareTeamChatModal
        isOpen={isChatOpen}
        doctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
        onClose={() => {
          setIsChatOpen(false);
          api.getMessages().then(setMessages).catch(() => {});
        }}
      />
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
