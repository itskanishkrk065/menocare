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
import { BreathingReliefModal } from '../components/patient/BreathingReliefModal';
import { PatientTelehealthModal } from '../components/patient/PatientTelehealthModal';
import { CycleCalendarView } from '../components/patient/CycleCalendarView';
import { MedicationAdherenceCard } from '../components/patient/MedicationAdherenceCard';
import { MRSAssessmentModal } from '../components/patient/MRSAssessmentModal';
import { CareTeamChatModal, PatientCareChatPanel } from '../components/patient/CareTeamChatModal';
import { PortalNavigationShell } from '../components/navigation/PortalNavigationShell';
import { getLocalTodayISO } from '../components/shared/calendar/MenoCalendarGrid';
import { AppointmentCard } from '../components/shared/calendar/AppointmentCard';
import {
  EmptyState,
  OpenCanvasHeader,
  PageTransitionContainer,
  SegmentedControl,
  useToast,
} from '../components/shared';
import type { SegmentedOption } from '../components/shared';
import { BiomarkerGaugesCard } from '../components/patient/BiomarkerGaugesCard';
import { SimplifiedDashboardView } from '../components/patient/SimplifiedDashboardView';
import { ExperimentalDashboardView, toCanonicalSymptomCode } from '../components/patient/ExperimentalDashboardView';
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
import type { DiagnosticEligibility } from '../components/patient/PatientInsightsView';
import { PatientReportsView } from '../components/patient/PatientReportsView';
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
import { applyVisualPreferences, runCircularRevealTransition, type ThemeTransitionOrigin } from '../utils/themeManager';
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
  onLogout?: (origin?: ThemeTransitionOrigin) => void;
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

/**
 * Maps a top-level tab to the sub-tab its grouped page must show. `null` means the tab does
 * not belong to that page (so its sub-tab state is left untouched).
 */
function resolveSubTabs(tab: string): {
  care: 'calendar' | 'medications' | null;
  careTeam: 'visits' | 'prepare' | 'labs' | null;
  insights: 'summary' | 'history' | null;
} {
  return {
    care:
      tab === 'medications'
        ? 'medications'
        : tab === 'calendar'
        ? 'calendar'
        : null,
    careTeam:
      tab === 'care_companion'
        ? 'prepare'
        : tab === 'labs'
        ? 'labs'
        : tab === 'telehealth'
        ? 'visits'
        : null,
    insights:
      tab === 'journey'
        ? 'history'
        : tab === 'insights'
        ? 'summary'
        : null,
  };
}

/**
 * Segmented control with compact labels on phones and the full labels from `sm` up, so grouped
 * page headers never overflow (which hid the selected tab) or orphaned their action buttons.
 */
function ResponsiveSegmentedControl<T extends string | number>({
  mobileOptions,
  desktopOptions,
  value,
  onChange,
  ariaLabel,
}: {
  mobileOptions: SegmentedOption<T>[];
  desktopOptions: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <>
      <div className="sm:hidden">
        <SegmentedControl<T>
          ariaLabel={ariaLabel}
          options={mobileOptions}
          value={value}
          onChange={onChange}
        />
      </div>
      <div className="hidden sm:block">
        <SegmentedControl<T>
          ariaLabel={ariaLabel}
          options={desktopOptions}
          value={value}
          onChange={onChange}
        />
      </div>
    </>
  );
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ user, onLogout }) => {
  const toast = useToast();
  const [activeTab, setActiveTabState] = useState<
    | 'overview'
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
  >(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    const match = hash.match(/tab=([a-z_]+)/);
    const valid = [
      'overview', 'calendar', 'medications', 'labs',
      'telehealth', 'insights', 'reports', 'settings', 'my_menocare', 'journey', 'care_companion',
    ];
    return match && valid.includes(match[1]) ? (match[1] as any) : 'overview';
  });

  // Sub-tab state for the grouped pages. Declared before `setActiveTab` so every navigation
  // (sidebar, mobile nav, deep links, cross-tab shortcuts) can keep them in sync. Initial
  // values follow a `#tab=` deep link so a refresh never lands on the wrong section.
  const [careSubTab, setCareSubTab] = useState<'calendar' | 'medications'>(
    () => resolveSubTabs(activeTab).care ?? 'calendar'
  );
  const [careTeamSubTab, setCareTeamSubTab] = useState<'visits' | 'prepare' | 'labs'>(
    () => resolveSubTabs(activeTab).careTeam ?? 'visits'
  );
  const [insightsSubTab, setInsightsSubTab] = useState<'summary' | 'history'>(
    () => resolveSubTabs(activeTab).insights ?? 'summary'
  );

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  useEffect(() => {
    const first = (user?.full_name || '').trim().split(/\s+/)[0];
    document.title = first ? `${first} · MenoCare` : 'MenoCare';
    return () => {
      document.title = 'MenoCare | Clinical Menopause Care Platform';
    };
  }, [user?.full_name]);

  const getLogicalPageGroup = (tab: string): string => {
    if (tab === 'calendar' || tab === 'medications') return 'calendar_meds';
    if (tab === 'labs' || tab === 'telehealth' || tab === 'care_companion') return 'care_visits';
    if (tab === 'insights' || tab === 'journey') return 'insights_group';
    if (tab === 'settings' || tab === 'my_menocare') return 'settings_group';
    return tab;
  };

  const setActiveTab = useCallback((next: any) => {
    const normalized =
      next === 'analytics'
        ? 'insights'
        : next === 'visits'
        ? 'telehealth'
        : next;
    const prevGroup = getLogicalPageGroup(activeTabRef.current);
    const nextGroup = getLogicalPageGroup(normalized);

    const applyTabSwitch = () => {
      // A page can own several tabs (e.g. `calendar` + `medications`). Always set the matching
      // sub-tab here — otherwise a stale sub-tab value keeps rendering the previous section and
      // traps the patient inside it (e.g. tapping "Calendar" but still seeing "Medications").
      const subTabs = resolveSubTabs(normalized);
      if (subTabs.care) setCareSubTab(subTabs.care);
      if (subTabs.careTeam) setCareTeamSubTab(subTabs.careTeam);
      if (subTabs.insights) setInsightsSubTab(subTabs.insights);
      setActiveTabState(normalized);
      if (typeof window !== 'undefined') {
        const targetHash = normalized === 'overview' ? '' : `#tab=${normalized}`;
        if (window.location.hash !== targetHash) {
          window.history.replaceState(null, '', targetHash || window.location.pathname + window.location.search);
        }
      }
    };

    if (prevGroup !== nextGroup) {
      runCircularRevealTransition(applyTabSwitch);
    } else {
      applyTabSwitch();
    }
  }, []);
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
  // Explicit symptom trend drilled down from another tab (e.g. Symptoms & Factors).
  // `null` means "show the overall score" — it is only set by a deliberate drill-down.
  const [selectedSymptomCode, setSelectedSymptomCode] = useState<string | null>(null);

  const [overview, setOverview] = useState<PatientOverviewResponse | null>(null);
  const [isOverviewLoading, setIsOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [profile, setProfile] = useState<any | null>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [chartsData, setChartsData] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  // Differential screening payload (carries the 30-day observation eligibility used by
  // Dashboard, Insights, and Reports). Re-fetched with every supporting-data refresh.
  const [differentialData, setDifferentialData] = useState<any | null>(null);
  // Bumped whenever a lab report is verified so the Labs vault and Reports re-fetch immediately
  const [labRefreshKey, setLabRefreshKey] = useState<number>(0);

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
      const res = await api.getPatientOverview(days, {
        signal: controller.signal,
        clientDate: getLocalTodayISO(),
      });
      if (seq === overviewSeqRef.current) {
        setOverview(res);
        // Drop a drilled-down symptom that no longer exists in the current ranking rather than
        // silently swapping in an unrelated one (`null` = overall score).
        const canonicalSelection = toCanonicalSymptomCode(selectedSymptomCode);
        if (
          canonicalSelection &&
          res.symptom_ranking.length > 0 &&
          !res.symptom_ranking.some((s) => s.code === canonicalSelection)
        ) {
          setSelectedSymptomCode(null);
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
      const [
        profRes,
        alertsRes,
        chartsRes,
        histRes,
        apptsRes,
        msgsRes,
        medsRes,
        differentialRes,
      ] = await Promise.all([
        api.getPatientProfile().catch(() => null),
        api.listAlerts().catch(() => []),
        api.getCharts(days, undefined, { clientDate: getLocalTodayISO() }).catch(() => null),
        api.getCheckInHistory().catch(() => []),
        api.listAppointments().catch(() => []),
        api.getMessages().catch(() => []),
        // Medications + differential screening ride along on every refresh so check-ins,
        // medication changes, and lab verifications update Dashboard/Insights/Reports at once.
        api.listMedications().catch(() => []),
        api.getDifferential().catch(() => null),
      ]);
      setProfile(profRes);
      setAlerts(alertsRes);
      setChartsData(chartsRes);
      setHistory(histRes);
      setAppointments(apptsRes);
      setMessages(msgsRes);
      setMedications(medsRes);
      setDifferentialData(differentialRes);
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
    } else if (target === 'care_companion' || target === 'prepare' || target === 'visit_prep') {
      // Visit preparation & saved questions live in the Care Companion section
      setActiveTab('care_companion');
    } else if (target === 'telehealth' || target === 'appointments' || target === 'visits') {
      // Care visit / telehealth actions land on Care & Visits → Visits & Chat
      setActiveTab('telehealth');
    }
  };

  // Prefer the overview's all-time eligibility; fall back to the differential payload
  const diagnosticEligibility = useMemo<DiagnosticEligibility | null>(
    () =>
      (overview as (PatientOverviewResponse & { diagnostic_eligibility?: DiagnosticEligibility }) | null)
        ?.diagnostic_eligibility ??
      (differentialData?.eligibility as DiagnosticEligibility | undefined) ??
      null,
    [overview, differentialData]
  );

  const bentoData = useMemo(() => {
    return getPatientBentoData(chartsData, history);
  }, [chartsData, history]);

  const latestMrs = useMemo<number | null>(() => {
    if (typeof profile?.latest_mrs_score === 'number' && Number.isFinite(profile.latest_mrs_score)) {
      return profile.latest_mrs_score;
    }
    if (
      typeof profile?.surgical_history?.baseline_mrs?.total_score === 'number' &&
      Number.isFinite(profile.surgical_history.baseline_mrs.total_score)
    ) {
      return profile.surgical_history.baseline_mrs.total_score;
    }
    if (history.length > 0 && typeof history[0]?.mrs_total === 'number' && Number.isFinite(history[0].mrs_total)) {
      return history[0].mrs_total;
    }
    return null;
  }, [profile, history]);

  const computedStreakDays = useMemo(() => {
    if (typeof profile?.logging_streak_days === 'number' && Number.isFinite(profile.logging_streak_days)) {
      return Math.max(0, Math.round(profile.logging_streak_days));
    }
    const loggedDates = new Set<string>();
    for (const h of history || []) {
      const raw = String(h?.date || h?.assessment_date || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        loggedDates.add(raw);
      }
    }
    if (loggedDates.size === 0) return 0;

    const toLocalIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const cursor = new Date();
    if (!loggedDates.has(toLocalIso(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
      if (!loggedDates.has(toLocalIso(cursor))) return 0;
    }

    let streak = 0;
    while (loggedDates.has(toLocalIso(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }, [profile?.logging_streak_days, history]);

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
    const todayIso = overview?.period.end_date || getLocalTodayISO();
    const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
    const daysSince = Math.max(0, Math.round((todayMs - lastMs) / (1000 * 60 * 60 * 24)));
    return { lastDate, daysSince };
  }, [history, overview]);

  const hotFlashesToday = useMemo(() => {
    const todayIso = overview?.period.end_date || getLocalTodayISO();
    const todayRecord = history.find((h) => (h.date || h.assessment_date) === todayIso);
    const resp = todayRecord?.responses || {};
    const vm = resp.VM_HF || resp.CORE_VM_HF;
    const recorded =
      typeof vm?.frequency === 'number'
        ? vm.frequency
        : typeof vm?.frequency_count === 'number'
        ? vm.frequency_count
        : typeof todayRecord?.hot_flashes === 'number'
        ? todayRecord.hot_flashes
        : 0;
    return recorded + quickFlashCount;
  }, [history, overview, quickFlashCount]);

  const displayName = (preferredDisplayName || profile?.full_name || user?.full_name || '').trim();
  const safeGreetingName = PLACEHOLDER_NAMES.has(displayName.toLowerCase()) ? '' : displayName;
  const greetingHeadline = getContextualGreeting(safeGreetingName);
  const nextUpcomingAppointment = useMemo(() => {
    const todayIso = getLocalTodayISO();
    const valid = (appointments || []).filter((a) => {
      if (!a) return false;
      const st = String(a.status || '').toLowerCase();
      if (st === 'completed' || st === 'cancelled') return false;
      if (a.requested_date && String(a.requested_date).slice(0, 10) < todayIso) {
        return false;
      }
      return true;
    });
    valid.sort((a, b) =>
      String(a.requested_date || '9999-12-31').localeCompare(
        String(b.requested_date || '9999-12-31')
      )
    );
    return valid[0] || null;
  }, [appointments]);

  const upcomingApptDate = nextUpcomingAppointment?.requested_date || null;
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
    <div className="w-full min-h-screen bg-[var(--page-bg)] text-[var(--text-primary)] pb-24 lg:pb-8">
      {/* Toast Notifications */}
      {quickFlashToast && (
        <div role="status" aria-live="polite" className="fixed top-20 right-6 z-50 bg-[var(--peach-fill)] text-[var(--blush-text)] font-medium text-xs px-4 py-2.5 rounded-xl shadow-warm-lg flex items-center space-x-2 border border-[var(--peach-accent)]">
          <Flame className="w-4 h-4 text-[var(--blush-text)] shrink-0" aria-hidden="true" />
          <span>{quickFlashToast}</span>
        </div>
      )}
      {checkInAck && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-6 z-50 bg-[var(--card-bg)] text-[var(--text-primary)] font-medium text-xs px-4 py-3 rounded-xl shadow-warm-lg flex items-center gap-3 border border-[var(--accent-border)]"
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

      {/* Unified Navigation Shell (Shared with Clinician Portal) */}
      {(() => {
        const expSettings = personalisationProfile?.experience_settings;
        const navLayout = expSettings?.nav_layout || 'vertical';
        const sidebarMode = expSettings?.sidebar_mode || 'collapsible';
        const isSidebarCollapsed = Boolean(expSettings?.sidebar_collapsed);

        const visibleNavTabs = [
          { id: 'overview', label: 'Dashboard', icon: Activity, activeWhen: ['overview'], badge: null, badgeTone: 'neutral' as const },
          { id: 'calendar', label: 'Calendar & Meds', icon: CalendarIcon, activeWhen: ['calendar', 'medications'], badge: null, badgeTone: 'neutral' as const },
          {
            id: 'telehealth',
            label: 'Visits & Chat',
            icon: Video,
            activeWhen: ['telehealth', 'labs', 'care_companion'],
            badge: appointments.filter((a) => a && a.status !== 'completed' && a.status !== 'cancelled').length || null,
            badgeTone: 'neutral' as const,
          },
          {
            id: 'insights',
            label: 'Insights',
            icon: TrendingUp,
            activeWhen: ['insights', 'journey'],
            badge: activeInsightCount > 0 ? activeInsightCount : null,
            badgeTone: 'alert' as const,
          },
          { id: 'reports', label: 'Reports', icon: FileText, activeWhen: ['reports'], badge: null, badgeTone: 'neutral' as const },
          { id: 'settings', label: 'Settings', icon: SlidersHorizontal, activeWhen: ['settings', 'my_menocare'], badge: null, badgeTone: 'neutral' as const },
        ].filter((tab) => {
          if (tab.id === 'overview' || tab.id === 'settings') return true;
          const hidden = expSettings?.hidden_tabs || [];
          return !hidden.includes(tab.id);
        });

        const activeNavId =
          visibleNavTabs.find((t) => t.activeWhen.includes(activeTab))?.id || activeTab;

        const handleToggleSidebarCollapse = async () => {
          const baseExp = expSettings || DEFAULT_EXPERIENCE_SETTINGS;
          const isCurrentlyCompact =
            sidebarMode === 'compact' || (sidebarMode === 'collapsible' && isSidebarCollapsed);
          const nextCollapsed = !isCurrentlyCompact;
          const nextExp = {
            ...baseExp,
            sidebar_mode: 'collapsible' as const,
            sidebar_collapsed: nextCollapsed,
          };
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
          <PortalNavigationShell
            navItems={visibleNavTabs.map(({ id, label, icon, badge, badgeTone }) => ({
              id,
              label,
              icon,
              badge,
              badgeTone,
            }))}
            activeId={activeNavId}
            onSelect={(id) => setActiveTab(id as any)}
            navLayout={navLayout}
            sidebarMode={sidebarMode}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleCollapse={handleToggleSidebarCollapse}
            user={user}
            onLogout={onLogout}
            primaryAction={{
              label: hasCompletedCheckInToday ? 'Update Check-in' : 'Daily Check-in',
              icon: PlusCircle,
              onClick: () => setIsCheckInOpen(true),
            }}
            hideGlobalPrimaryAction={activeTab === 'reports'}
            contentClassName="patient-portal-container"
            ariaLabel="Patient Portal Navigation"
          >
        <PageTransitionContainer
          pageKey={
            activeTab === 'calendar' || activeTab === 'medications'
              ? 'calendar_meds'
              : activeTab === 'labs' || activeTab === 'telehealth' || activeTab === 'care_companion'
              ? 'care_visits'
              : activeTab === 'insights' || activeTab === 'journey'
              ? 'insights_group'
              : activeTab === 'settings' || activeTab === 'my_menocare'
              ? 'settings_group'
              : activeTab
          }
        >
        {/* ============================================================ */}
        {/* LEVEL 1: MAIN HEALTH DASHBOARD (OVERVIEW TAB)                */}
        {/* ============================================================ */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Error State */}
            {overviewError && (
              <div className="p-4 rounded-2xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[13px] text-[var(--blush-text)]">
                  <AlertCircle className="w-4 h-4 text-[var(--blush-strong)] shrink-0" aria-hidden="true" />
                  <span>{overviewError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => loadAllData(selectedDays)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {isOverviewLoading && !overview ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-24 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]" />
                <div className="h-56 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)]" />
              </div>
            ) : overview ? (
              <div className="space-y-3 sm:space-y-4">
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
                      className="rounded-2xl py-2.5 px-3.5 sm:px-4 sm:py-3 bg-[var(--blush-fill)] border border-[var(--urgent-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2.5 text-[12px] sm:text-[12.5px]"
                    >
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        <AlertCircle className="w-4 h-4 text-[var(--blush-strong)] shrink-0 mt-1 sm:mt-0" aria-hidden="true" />
                        <span className="text-[var(--blush-text)] leading-snug sm:leading-relaxed">
                          {alerts.every((a) => a.trigger_type === 'red_flag') ? (
                            <>
                              <strong>Urgent symptom notice in your latest check-in.</strong>{' '}
                              <span className="hidden sm:inline">Please review this with your doctor or schedule a consultation.</span>
                              <span className="sm:hidden">Please review with your doctor.</span>
                            </>
                          ) : (
                            <>
                              <strong>We noticed a clinical pattern in your logs.</strong>{' '}
                              <span className="hidden sm:inline">Review it with your doctor or schedule a consultation.</span>
                              <span className="sm:hidden">Review it with your doctor.</span>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 sm:gap-3 shrink-0 pl-[26px] sm:pl-0">
                        <button
                          type="button"
                          onClick={() => setIsTelehealthOpen(true)}
                          className="min-h-[40px] sm:min-h-[32px] inline-flex items-center px-2.5 sm:px-0 py-1.5 sm:py-0 rounded-full sm:rounded-none text-[12px] sm:text-[12.5px] font-semibold text-[var(--blush-text)] hover:bg-[var(--card-bg)] sm:hover:bg-transparent hover:underline cursor-pointer"
                        >
                          Schedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('insights')}
                          className="min-h-[40px] sm:min-h-[32px] inline-flex items-center px-2.5 sm:px-0 py-1.5 sm:py-0 rounded-full sm:rounded-none text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--card-bg)] sm:hover:bg-transparent hover:underline cursor-pointer"
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          onClick={() => setDismissedAlertSig(activeAlertSig)}
                          className="min-h-[40px] sm:min-h-[32px] inline-flex items-center px-2.5 sm:px-0 py-1.5 sm:py-0 rounded-full sm:rounded-none text-[12px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--card-bg)] sm:hover:bg-transparent hover:underline cursor-pointer"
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
                    className="mc-studio-card py-2.5 px-3.5 sm:p-4 flex items-center justify-between gap-2 sm:gap-3 text-[12px] sm:text-[13px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Heart className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <span className="text-[var(--text-primary)] leading-snug sm:leading-normal line-clamp-2 sm:line-clamp-none">
                        <strong>{milestoneNotice.title}:</strong> {milestoneNotice.description}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        markMilestoneSeen(storageUserId, milestoneNotice.milestone_key);
                        setMilestoneNotice(null);
                      }}
                      className="min-h-[40px] sm:min-h-[32px] inline-flex items-center px-2.5 sm:px-0 py-1.5 sm:py-0 -mr-1.5 sm:mr-0 rounded-full sm:rounded-none text-[12px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] sm:hover:bg-transparent hover:underline shrink-0 cursor-pointer"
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
                      streakDays={computedStreakDays}
                      alerts={alerts}
                      nextActions={formattedOverviewActions}
                      cycleSnapshot={cycleSnapshot}
                      appointments={appointments}
                      messages={messages}
                      doctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
                      medications={medications}
                      selectedSymptomCode={selectedSymptomCode}
                      eligibility={diagnosticEligibility}
                      onSelectSymptom={setSelectedSymptomCode}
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
                        className="min-h-[38px] sm:min-h-[32px] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)] px-3 py-1.5 rounded-lg cursor-pointer"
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
                        className="min-h-[38px] sm:min-h-[32px] text-xs font-semibold text-[var(--primary)] hover:underline px-3 py-1.5 rounded-lg cursor-pointer"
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
                    onRefreshMedications: () => loadSupportingData(selectedDays),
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
                  onOpenAnalytics={() => setActiveTab('insights')}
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
                      <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)] shrink-0">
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

        {/* Tab 2 & 3: Calendar & Medications (Customisable Page) */}
        {(activeTab === 'calendar' || activeTab === 'medications') && (
          <PageSectionEditor
            pageId="calendar_meds"
            pageTitle="Calendar & Medications"
            renderComponent={(item) => {
              switch (item.component_id) {
                case 'cm_subnav':
                  return (
                    <OpenCanvasHeader
                      title="Calendar & Meds"
                      subtitle="Monthly cycle patterns and daily medication schedule."
                      actions={
                        <SegmentedControl<'calendar' | 'medications'>
                          ariaLabel="Calendar and medications sections"
                          value={careSubTab}
                          // `setActiveTab` keeps the care sub-tab in sync (no stale sub-tab trap)
                          onChange={(val) => setActiveTab(val)}
                          options={[
                            { value: 'calendar', label: 'Cycle Calendar' },
                            { value: 'medications', label: 'Medications' },
                          ]}
                        />
                      }
                    />
                  );
                case 'cm_cycle_calendar':
                  if (careSubTab === 'medications') return null;
                  return (
                    <PageTransitionContainer pageKey="calendar">
                      <CycleCalendarView
                        history={history}
                        strawStage={profile?.straw_stage || 'early_transition'}
                        cyclePrediction={overview?.cycle_prediction ?? null}
                      />
                    </PageTransitionContainer>
                  );
                case 'cm_medication_adherence':
                  if (careSubTab !== 'medications') return null;
                  return (
                    <PageTransitionContainer pageKey="medications">
                      <MedicationAdherenceCard onLogged={() => loadAllData(selectedDays)} />
                    </PageTransitionContainer>
                  );
                default:
                  return null;
              }
            }}
          />
        )}

        {/* Tab 5 & 6: Care & Visits (Unified: Visits & Chat, Prepare & Questions, Labs) */}
        {(activeTab === 'labs' || activeTab === 'telehealth' || activeTab === 'care_companion') && (
          <div className="space-y-5 sm:space-y-6">
            <OpenCanvasHeader
              title="Care & Visits"
              subtitle="Consultations, direct messaging, visit prep, and lab records."
              actions={
                <ResponsiveSegmentedControl<'visits' | 'prepare' | 'labs'>
                  ariaLabel="Care and visits sections"
                  value={careTeamSubTab}
                  onChange={(val) =>
                    setActiveTab(
                      val === 'prepare'
                        ? 'care_companion'
                        : val === 'visits'
                        ? 'telehealth'
                        : val
                    )
                  }
                  mobileOptions={[
                    { value: 'visits', label: 'Visits & Chat' },
                    { value: 'prepare', label: 'Prep' },
                    { value: 'labs', label: 'Labs' },
                  ]}
                  desktopOptions={[
                    { value: 'visits', label: 'Visits & Chat' },
                    { value: 'prepare', label: 'Prepare & Questions' },
                    { value: 'labs', label: 'Labs & Biomarkers' },
                  ]}
                />
              }
            />

            <PageTransitionContainer pageKey={careTeamSubTab}>
            {careTeamSubTab === 'prepare' ? (
              <MyCareCompanionView
                personalisation={personalisationProfile}
                onPersonalisationUpdated={applyPersonalisation}
                onOpenCareTeam={() => setActiveTab('telehealth')}
                onOpenMedications={() => setActiveTab('medications')}
              />
            ) : careTeamSubTab === 'labs' ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                      Blood Tests &amp; Lab Panels
                    </h2>
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      Upload hormone and pathology reports to verify values with your doctor.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLabUploadOpen(true)}
                    className="mc-press h-10 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-2 shadow-warm-xs cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload Lab Report</span>
                  </button>
                </div>
                {/* `refreshKey` re-fetches the vault right after a report is verified or uploaded */}
                <BiomarkerGaugesCard
                  refreshKey={labRefreshKey}
                  onUploadLab={() => setIsLabUploadOpen(true)}
                />
              </div>
            ) : (() => {
                const todayIso = getLocalTodayISO();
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
                const linkedDoctorName = profile?.linked_doctor_name || profile?.doctor_name || null;

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start mc-stagger">
                    <div className="lg:col-span-6 mc-studio-card p-4 sm:p-6 space-y-4 sm:space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                        <div>
                          <h2 className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                            Appointments
                          </h2>
                          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                            {linkedDoctorName || 'Link a clinician in Settings to schedule visits'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsTelehealthOpen(true)}
                          className="mc-press min-h-[40px] sm:min-h-0 sm:h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold shadow-warm-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Request Visit</span>
                        </button>
                      </div>

                      <SegmentedControl<'upcoming' | 'history'>
                        ariaLabel="Filter appointments"
                        size="sm"
                        value={apptFilter}
                        onChange={setApptFilter}
                        options={[
                          { value: 'upcoming', label: 'Upcoming', badge: upcomingAppts.length },
                          { value: 'history', label: 'History', badge: historyAppts.length },
                        ]}
                      />

                      {displayedAppts.length === 0 ? (
                        <EmptyState
                          compact
                          icon={<Video className="w-5 h-5" aria-hidden="true" />}
                          title={apptFilter === 'upcoming' ? 'No upcoming visits' : 'No past visits yet'}
                          description={
                            apptFilter === 'upcoming'
                              ? 'Request a consultation whenever you want to review symptoms, labs, or treatment options.'
                              : 'Completed and past consultations will appear here for reference.'
                          }
                          action={
                            apptFilter === 'upcoming' ? (
                              <button
                                type="button"
                                onClick={() => setIsTelehealthOpen(true)}
                                className="mc-press min-h-[40px] sm:min-h-0 sm:h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold cursor-pointer"
                              >
                                Book Appointment
                              </button>
                            ) : undefined
                          }
                        />
                      ) : (
                        <div className="space-y-2.5">
                          {displayedAppts.map((appt) => (
                            <AppointmentCard
                              key={appt.id}
                              title={linkedDoctorName || 'Clinical Consultation'}
                              requestedDate={appt.requested_date}
                              status={appt.status}
                              reason={appt.reason}
                              meetingLink={appt.meeting_link}
                              showJoinLink={apptFilter === 'upcoming'}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* First-class embedded Patient Clinical Messenger (matching DoctorChatHub) */}
                    <div className="lg:col-span-6">
                      <PatientCareChatPanel
                        doctorName={linkedDoctorName}
                        doctorSpecialty={profile?.linked_doctor_specialty || undefined}
                        clinicName={profile?.linked_clinic_name || profile?.clinic_name || undefined}
                        nextAppointment={nextUpcomingAppointment}
                        onOpenBookVisit={() => setIsTelehealthOpen(true)}
                        onOpenLabs={() => setActiveTab('labs')}
                        onOpenVisitPrep={() => setActiveTab('care_companion')}
                        onOpenSettings={() => setActiveTab('settings')}
                        embedded
                      />
                    </div>
                  </div>
                );
              })()}
            </PageTransitionContainer>
          </div>
        )}

        {/* ============================================================ */}
        {/* INSIGHTS, SYMPTOMS & FACTORS, AND HEALTH HISTORY             */}
        {/* ============================================================ */}
        {(activeTab === 'insights' || activeTab === 'journey') && (() => {
          const activeInsightsView: 'summary' | 'history' = insightsSubTab;

          const handleInsightsViewChange = (val: 'summary' | 'history') => {
            // `setActiveTab` keeps the insights sub-tab in sync
            setActiveTab(val === 'history' ? 'journey' : 'insights');
          };

          const reportButtonClass =
            'mc-press min-h-[40px] sm:min-h-0 sm:h-10 px-3.5 sm:px-4 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 shadow-warm-xs transition-colors cursor-pointer';

          return (
            <div className="space-y-6">
              <OpenCanvasHeader
                title={
                  activeInsightsView === 'history' ? (
                    // Shortened on phones so the Report button sits cleanly inline beside the title
                    <>
                      <span className="sm:hidden">History</span>
                      <span className="hidden sm:inline">Health History</span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">Insights</span>
                      <span className="hidden sm:inline">Health Insights</span>
                    </>
                  )
                }
                subtitle={
                  activeInsightsView === 'history'
                    ? 'Timeline, private journal, milestones, and reflections.'
                    : 'Plain-language patterns surfaced from your symptom and lab history.'
                }
                meta={
                  /* Phones: Report aligns flush-right beside the title instead of orphaning on its own row */
                  <div className="md:hidden ml-auto">
                    <button
                      type="button"
                      onClick={() => setIsReportPreviewOpen(true)}
                      className={reportButtonClass}
                      style={{ border: '1px solid var(--mc-studio-border)' }}
                    >
                      <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      <span>Report</span>
                    </button>
                  </div>
                }
                actions={
                  <>
                    <ResponsiveSegmentedControl<'summary' | 'history'>
                      ariaLabel="Insights views"
                      value={activeInsightsView}
                      onChange={handleInsightsViewChange}
                      mobileOptions={[
                        { value: 'summary', label: 'Insights' },
                        { value: 'history', label: 'History' },
                      ]}
                      desktopOptions={[
                        { value: 'summary', label: 'Health Insights' },
                        { value: 'history', label: 'Health History' },
                      ]}
                    />
                    <div className="hidden md:block">
                      <button
                        type="button"
                        onClick={() => setIsReportPreviewOpen(true)}
                        className={reportButtonClass}
                        style={{ border: '1px solid var(--mc-studio-border)' }}
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                        <span>Report</span>
                      </button>
                    </div>
                  </>
                }
              />

              <PageTransitionContainer pageKey={activeInsightsView}>
              {activeInsightsView === 'history' ? (
                <MyHealthJourneyView
                  healthPriorities={healthPriorities}
                  weeklyReflectionsEnabled={weeklyReflectionsEnabled}
                  onNavigateTab={(tab) => setActiveTab(tab as any)}
                  onToggleReflections={(enabled) => {
                    setWeeklyReflectionsEnabled(enabled);
                    api.updatePersonalisation({ weekly_reflections_enabled: enabled }).catch(() => {});
                  }}
                />
              ) : (
                <PatientInsightsView
                  alerts={alerts}
                  history={history}
                  overview={overview}
                  actions={overview?.next_actions || []}
                  appointments={appointments}
                  insightStates={insightStates}
                  onUpdateInsightStatus={handleUpdateInsightStatus}
                  eligibility={diagnosticEligibility}
                  onStartCheckIn={() => setIsCheckInOpen(true)}
                  onOpenHistory={() => setActiveTab('journey')}
                  onTriggerAction={(target) => {
                    if (target.startsWith('trend:')) {
                      setActiveTab('overview');
                      setTimeout(() => handleNextActionTrigger(target), 50);
                    } else {
                      handleNextActionTrigger(target);
                    }
                  }}
                  // "Discuss" opens the Care Companion (visit prep + questions) section
                  onDiscussAlert={() => setActiveTab('care_companion')}
                  onOpenReport={() => setIsReportPreviewOpen(true)}
                  onMessageDoctor={() => setActiveTab('telehealth')}
                />
              )}
              </PageTransitionContainer>
            </div>
          );
        })()}

        {/* ============================================================ */}
        {/* REPORTS (CLINICAL SUMMARY, LABS & VISITS)                    */}
        {/* ============================================================ */}
        {activeTab === 'reports' && (
          <PatientReportsView
            overview={overview}
            profile={profile}
            history={history}
            appointments={appointments}
            selectedDays={selectedDays}
            onSelectDays={handleSelectDays}
            onOpenReportPreview={() => setIsReportPreviewOpen(true)}
            onOpenLabs={() => setActiveTab('labs')}
            onOpenVisitPrep={() => setActiveTab('care_companion')}
            onOpenUploadLab={() => setIsLabUploadOpen(true)}
            refreshKey={labRefreshKey}
            eligibility={diagnosticEligibility}
          />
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
              setProfile((prev: any) =>
                prev
                  ? { ...prev, linked_doctor_name: updated.linked_doctor_name ?? null }
                  : prev
              );
              if (updated.default_reporting_period) {
                setSelectedDays(updated.default_reporting_period);
              }
            }}
          />
        )}
        </PageTransitionContainer>
          </PortalNavigationShell>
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
          toast.success('Daily check-in saved', msg);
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
        onVerified={(newAlerts) => {
          // Newly verified markers must show up immediately in Labs and Reports
          setLabRefreshKey((k) => k + 1);
          loadAllData(selectedDays);
          if (newAlerts && newAlerts.length > 0) {
            setAlerts((prev) => [...newAlerts, ...prev]);
          }
        }}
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
        doctorSpecialty={profile?.linked_doctor_specialty || undefined}
        clinicName={profile?.linked_clinic_name || profile?.clinic_name || undefined}
        nextAppointment={nextUpcomingAppointment}
        onOpenBookVisit={() => setIsTelehealthOpen(true)}
        onOpenLabs={() => setActiveTab('labs')}
        onOpenVisitPrep={() => setActiveTab('care_companion')}
        onOpenSettings={() => setActiveTab('settings')}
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
        patientName={profile?.full_name || user?.full_name || undefined}
        strawStage={profile?.straw_stage || undefined}
        latestMrs={latestMrs}
        linkedDoctorName={profile?.linked_doctor_name || profile?.doctor_name || null}
        selectedDays={selectedDays}
        overview={overview}
        eligibility={diagnosticEligibility}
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
        onLogout={(origin) => {
          clearAuthToken();
          if (onLogout) {
            onLogout(origin);
          } else {
            window.location.reload();
          }
        }}
      />
    </div>
  );
};
