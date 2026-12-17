import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Copy,
  Check,
  Clock,
  CheckCircle2,
  ArrowRight,
  LayoutGrid,
  ChevronDown,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  CelestialGreetingBadge,
  OpenCanvasHeader,
  SegmentedControl,
  SlideDrawer,
  Skeleton,
  useToast,
} from '../shared';
import { usePersonalQuirks } from '../../utils/personalQuirks';
import type { DashboardLayout, DashboardLayoutItem } from '../../dashboard/types';
import { presetToWidthUnits } from '../../dashboard/resizeConfig';
import { DashboardGridEditor } from '../../dashboard/DashboardGridEditor';
import {
  DOCTOR_DASHBOARD_REGISTRY,
  DOCTOR_LIBRARY_CATEGORIES,
  DOCTOR_LAYOUT_PRESETS,
  DOCTOR_LAYOUT_PRESET_LIST,
  detectDoctorLayoutPreset,
  getDefaultDoctorDashboardLayout,
  type DoctorLayoutPresetId,
} from '../../doctor-dashboard/DoctorDashboardRegistry';
import { DoctorPresetGallery } from '../../doctor-dashboard/DoctorPresetGallery';
import type { DoctorDrillDown } from '../../doctor-dashboard/DoctorWidgets';
import { useDoctorPreferences } from '../../utils/doctorPreferences';

export interface DailyCommandCenterProps {
  doctorName: string;
  clinicName?: string | null;
  practiceCode?: string | null;
  overviewData?: any;
  overview?: any;
  patients?: any[];
  alerts?: any[];
  appointments?: any[];
  isLoading?: boolean;
  /** Monotonic counter bumped by the parent shell on every data refresh — re-fetches widgets + activity feed. */
  refreshKey?: number;
  /** Accepted for uniform shell wiring (this view mutates data only through parent callbacks). */
  onMutated?: () => void;
  onNavigate?: (tab: string) => void;
  onNavigateTab?: (tab: string) => void;
  onSelectTab?: (tab: string) => void;
  onDrillDown?: (target: DoctorDrillDown) => void;
  onSelectPatient?: (patientId: string) => void;
  onAcknowledgeAlert?: (alertId: string) => void;
  onScheduleMeeting?: () => void;
  onOpenScheduleModal?: (patientId?: string) => void;
  onCopyPracticeCode?: (code: string) => void;
}

function getScopedDoctorLayoutCacheKey(): string {
  try {
    const rawUser = localStorage.getItem('menocare_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const uid = parsed?.id || parsed?.user_id || parsed?.user?.id || parsed?.email;
      if (uid) return `menocare_doctor_overview_layout_v2_${String(uid)}`;
    }
  } catch {
    // ignore storage errors
  }
  return 'menocare_doctor_overview_layout_v2_default';
}

function sanitizeClinicalText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\b\d{1,3}%\s*Confidence[:.\-\s]*/gi, '')
    .replace(/\(\s*\d{1,3}%?\.?\s*\)/g, '')
    .replace(/^\[[A-Z0-9_]+\]\s*/i, '')
    .replace(/\.{2,}/g, '.')
    .trim();
}

export const DailyCommandCenter: React.FC<DailyCommandCenterProps> = ({
  doctorName,
  clinicName,
  practiceCode,
  patients = [],
  alerts = [],
  appointments = [],
  refreshKey = 0,
  onNavigate,
  onNavigateTab,
  onSelectTab,
  onDrillDown,
  onSelectPatient,
  onAcknowledgeAlert,
  onScheduleMeeting,
  onOpenScheduleModal,
  onCopyPracticeCode,
}) => {
  const navigate = onNavigate || onNavigateTab || onSelectTab || (() => {});
  const triggerSchedule = onScheduleMeeting || onOpenScheduleModal;

  const [prefs] = useDoctorPreferences();
  const [windowDays, setWindowDays] = useState<7 | 30 | 60 | 90>(() => prefs.defaultWindowDays);
  const [widgetsData, setWidgetsData] = useState<any | null>(null);
  const [widgetsLoading, setWidgetsLoading] = useState(true);
  const [layout, setLayout] = useState<DashboardLayout>(() => getDefaultDoctorDashboardLayout());
  const [layoutLoading, setLayoutLoading] = useState(true);

  const [activityFeed, setActivityFeed] = useState<any[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [switchingPreset, setSwitchingPreset] = useState(false);
  const [presetGalleryOpen, setPresetGalleryOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    setWindowDays(prefs.defaultWindowDays);
  }, [prefs.defaultWindowDays]);

  const activePreset = useMemo(() => detectDoctorLayoutPreset(layout), [layout]);

  const LOCAL_LAYOUT_CACHE_KEY = useMemo(() => getScopedDoctorLayoutCacheKey(), []);

  const readLocalLayoutCache = (): DashboardLayout | null => {
    try {
      const raw = localStorage.getItem(LOCAL_LAYOUT_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.items) ? parsed : null;
    } catch {
      return null;
    }
  };

  const writeLocalLayoutCache = (next: DashboardLayout | null) => {
    try {
      if (!next) localStorage.removeItem(LOCAL_LAYOUT_CACHE_KEY);
      else localStorage.setItem(LOCAL_LAYOUT_CACHE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const fromBackendLayout = (res: any): DashboardLayout | null => {
    if (!res?.items?.length) return null;
    const cached = readLocalLayoutCache();
    const cachedById = new Map<string, DashboardLayoutItem>(
      (cached?.items || []).map((c) => [c.instance_id, c])
    );
    const serverHasLayoutMode = res.layout_mode === 'free' || res.layout_mode === 'grid';

    const sorted = [...res.items]
      .filter((it: any) => it?.visible !== false && Boolean(DOCTOR_DASHBOARD_REGISTRY[it?.component_id]))
      .sort((a: any, b: any) => (Number(a.order ?? 0) - Number(b.order ?? 0)));

    const valid: DashboardLayoutItem[] = sorted.map((it: any) => {
      const entry = DOCTOR_DASHBOARD_REGISTRY[it.component_id];
      const fallbackItem = cachedById.get(it.instance_id);
      const orientation: 'horizontal' | 'vertical' =
        it.orientation === 'vertical' || it.orientation === 'horizontal'
          ? it.orientation
          : fallbackItem?.orientation || 'horizontal';
      const rawSize = it.size;
      const rawPreset = it.size_preset;
      const validSize: 'S' | 'M' | 'L' =
        rawSize === 'S' || rawSize === 'M' || rawSize === 'L'
          ? rawSize
          : rawPreset === 'S' || rawPreset === 'M' || rawPreset === 'L'
          ? rawPreset
          : fallbackItem?.size && (fallbackItem.size === 'S' || fallbackItem.size === 'M' || fallbackItem.size === 'L')
          ? fallbackItem.size
          : typeof it.width_units === 'number'
          ? it.width_units >= 9
            ? 'L'
            : it.width_units >= 5
            ? 'M'
            : 'S'
          : entry.defaultSize;

      const widthUnits =
        typeof it.width_units === 'number' && Number.isFinite(it.width_units)
          ? Math.max(2, Math.min(12, Math.round(it.width_units)))
          : presetToWidthUnits(validSize, orientation);

      const heightUnits =
        typeof it.height_units === 'number' && Number.isFinite(it.height_units)
          ? Math.max(4, Math.min(40, Math.round(it.height_units)))
          : fallbackItem?.height_units;

      const rawCfg = it.config && typeof it.config === 'object' ? { ...it.config } : {};
      const xVal =
        typeof it.x === 'number' && Number.isFinite(it.x)
          ? it.x
          : typeof rawCfg.x === 'number' && Number.isFinite(rawCfg.x)
          ? rawCfg.x
          : fallbackItem?.x;
      const yVal =
        typeof it.y === 'number' && Number.isFinite(it.y)
          ? it.y
          : typeof rawCfg.y === 'number' && Number.isFinite(rawCfg.y)
          ? rawCfg.y
          : fallbackItem?.y;
      delete rawCfg.x;
      delete rawCfg.y;

      return {
        instance_id: it.instance_id,
        component_id: it.component_id,
        size: validSize,
        size_preset: rawPreset === 'custom' ? 'custom' : validSize,
        width_units: widthUnits,
        ...(heightUnits !== undefined ? { height_units: heightUnits } : {}),
        orientation,
        view:
          it.view === 'chart' || it.view === 'summary'
            ? it.view
            : fallbackItem?.view || entry.defaultView,
        ...(xVal !== undefined ? { x: Number(Math.max(0, Math.min(100, xVal)).toFixed(2)) } : {}),
        ...(yVal !== undefined ? { y: Math.max(0, Math.round(yVal)) } : {}),
        config: rawCfg,
      };
    });

    if (valid.length === 0) return null;
    return {
      version: res.version || 1,
      layout_mode: serverHasLayoutMode
        ? res.layout_mode
        : cached?.layout_mode === 'free'
        ? 'free'
        : 'grid',
      items: valid,
    };
  };

  const prevWindowDaysRef = useRef<number | null>(null);
  useEffect(() => {
    let active = true;
    const isWindowSwitchOrInitial = prevWindowDaysRef.current !== windowDays;
    prevWindowDaysRef.current = windowDays;
    if (isWindowSwitchOrInitial) {
      setWidgetsLoading(true);
    }
    api
      .getDoctorWidgetsData(windowDays)
      .then((res) => {
        if (active) setWidgetsData(res);
      })
      .catch(() => {
        if (active && isWindowSwitchOrInitial) setWidgetsData(null);
      })
      .finally(() => {
        if (active) setWidgetsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [windowDays, refreshKey]);

  useEffect(() => {
    let active = true;
    setLayoutLoading(true);
    api
      .getPageLayout('doctor_overview')
      .then((res) => {
        if (!active) return;
        const parsed = fromBackendLayout(res);
        if (parsed) {
          setLayout(parsed);
        }
      })
      .catch(() => {
        // Default layout already initialized
      })
      .finally(() => {
        if (active) setLayoutLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getClinicFeed()
      .then((feed) => {
        if (!active) return;
        const list = Array.isArray(feed) ? feed : [];
        const nonAlert = list.filter((item) => {
          const cat = String(item.category || item.type || '').toLowerCase();
          return cat !== 'alert' && !String(item.id || '').startsWith('al-');
        });
        nonAlert.sort((a, b) =>
          String(b.timestamp || b.created_at || '').localeCompare(
            String(a.timestamp || a.created_at || '')
          )
        );
        setActivityFeed(nonAlert);
      })
      .catch(() => {
        if (active) setActivityFeed([]);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const patientNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of patients) {
      const pid = p.patient_id || p.id;
      if (pid) map[pid] = p.full_name || p.name || 'Patient';
    }
    return map;
  }, [patients]);

  const handleDrill = (target: DoctorDrillDown) => {
    if (onDrillDown) onDrillDown(target);
    else navigate(target.tab);
  };

  const toBackendLayoutPayload = (nextLayout: DashboardLayout) => ({
    version: nextLayout.version || 1,
    page_id: 'doctor_overview',
    layout_mode: nextLayout.layout_mode === 'free' ? ('free' as const) : ('grid' as const),
    items: nextLayout.items.map((it, idx) => {
      const orientation: 'horizontal' | 'vertical' =
        it.orientation === 'vertical' ? 'vertical' : 'horizontal';
      const validSize: 'S' | 'M' | 'L' =
        it.size === 'S' || it.size === 'M' || it.size === 'L' ? it.size : 'M';
      const widthUnits =
        typeof it.width_units === 'number' && Number.isFinite(it.width_units)
          ? Math.max(2, Math.min(12, Math.round(it.width_units)))
          : presetToWidthUnits(validSize, orientation);
      const cleanConfig: Record<string, any> = { ...(it.config || {}) };
      delete cleanConfig.x;
      delete cleanConfig.y;
      return {
        instance_id: it.instance_id,
        component_id: it.component_id,
        visible: true,
        order: idx,
        width_units: widthUnits,
        ...(typeof it.height_units === 'number' && Number.isFinite(it.height_units)
          ? { height_units: Math.max(4, Math.min(40, Math.round(it.height_units))) }
          : {}),
        size: validSize,
        size_preset: it.size_preset === 'custom' ? ('custom' as const) : validSize,
        orientation,
        view: it.view === 'chart' || it.view === 'summary' ? it.view : ('summary' as const),
        ...(typeof it.x === 'number' && Number.isFinite(it.x)
          ? { x: Number(Math.max(0, Math.min(100, it.x)).toFixed(2)) }
          : {}),
        ...(typeof it.y === 'number' && Number.isFinite(it.y)
          ? { y: Math.max(0, Math.round(it.y)) }
          : {}),
        config: cleanConfig,
      };
    }),
  });

  const handleSaveLayout = async (nextLayout: DashboardLayout) => {
    writeLocalLayoutCache(nextLayout);
    const saved = await api.savePageLayout('doctor_overview', toBackendLayoutPayload(nextLayout));
    const parsed = fromBackendLayout(saved);
    const resolved = parsed || nextLayout;
    writeLocalLayoutCache(resolved);
    setLayout(resolved);
  };

  const handleQuickViewChange = async (nextLayout: DashboardLayout) => {
    writeLocalLayoutCache(nextLayout);
    const saved = await api.savePageLayout('doctor_overview', toBackendLayoutPayload(nextLayout));
    const parsed = fromBackendLayout(saved);
    const resolved = parsed || nextLayout;
    writeLocalLayoutCache(resolved);
    setLayout(resolved);
  };

  const handleResetLayout = async (): Promise<DashboardLayout> => {
    writeLocalLayoutCache(null);
    await api.resetPageLayout('doctor_overview').catch(() => {});
    const def = getDefaultDoctorDashboardLayout();
    setLayout(def);
    return def;
  };

  const handleApplyPreset = async (presetId: DoctorLayoutPresetId) => {
    const preset = DOCTOR_LAYOUT_PRESETS[presetId];
    if (!preset || switchingPreset) return;
    const presetLayout = preset.buildLayout();
    setSwitchingPreset(true);
    try {
      await handleSaveLayout(presetLayout);
      toast.success(`${preset.name} preset active`, preset.tagline);
    } catch {
      writeLocalLayoutCache(presetLayout);
      setLayout(presetLayout);
      toast.info(`${preset.name} preset active`, 'Applied locally for this session.');
    } finally {
      setSwitchingPreset(false);
    }
  };

  const runtimeCtx: any = useMemo(
    () => ({
      overview: {
        symptom_ranking: [],
        period: {
          days: windowDays,
          start_date: widgetsData?.data_window_start || '',
          end_date: widgetsData?.data_window_end || '',
          logged_days: 7,
          complete_days: 7,
        },
      },
      history: [],
      alerts,
      appointments,
      goals: [],
      medications: [],
      careCompanion: null,
      savedInsightsCount: 0,
      personalisation: null,
      selectedDays: windowDays,
      isOverviewLoading: widgetsLoading,
      displayName: doctorName,
      greetingHeadline: '',
      returnContextLine: '',
      todayStatus: 'completed',
      hasCompletedCheckInToday: true,
      cycleSnapshot: null,
      hotFlashesToday: 0,
      profile: null,
      patternCollapsed: false,
      nextStepsCollapsed: false,
      isNewPattern: false,
      onTogglePatternCollapse: () => {},
      onToggleNextStepsCollapse: () => {},
      onSelectDays: () => {},
      onOpenCheckIn: () => {},
      onQuickHotFlash: () => {},
      onOpenTab: (t: string) => navigate(t),
      onDrillDownTrend: () => {},
      onAppointmentBooked: () => {},
      onNextActionTrigger: () => {},
      onRefreshMedications: () => {},
      __doctor: {
        widgetsData,
        patients,
        alerts,
        appointments,
        activityFeed,
        patientNameMap,
        windowDays,
        defaultQueueTab: prefs.defaultQueueTab,
        onDrillDown: handleDrill,
        onSelectPatient: (pid: string) => onSelectPatient?.(pid),
        onInspectAlert: (al: any) => setSelectedAlert(al),
        onScheduleMeeting: triggerSchedule ? () => triggerSchedule() : undefined,
      },
    }),
    [
      widgetsData,
      patients,
      alerts,
      appointments,
      activityFeed,
      patientNameMap,
      windowDays,
      prefs.defaultQueueTab,
      widgetsLoading,
      doctorName,
    ]
  );

  const greeting =
    new Date().getHours() < 12
      ? 'Good morning'
      : new Date().getHours() < 17
      ? 'Good afternoon'
      : 'Good evening';

  const displayDoctor = doctorName
    ? doctorName.replace(/^(Dr\.\s*)+/i, 'Dr. ')
    : 'Dr. Clinician';

  const handleCopyCode = () => {
    if (!practiceCode) return;
    navigator.clipboard?.writeText(practiceCode);
    onCopyPracticeCode?.(practiceCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const [quirks, updateQuirks] = usePersonalQuirks();
  const [editingMotto, setEditingMotto] = useState(false);
  const [draftMotto, setDraftMotto] = useState('');

  const bannerTintClass =
    quirks.bannerMood === 'mist'
      ? 'rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[var(--accent-wash)] to-transparent border border-[var(--border-hairline)]'
      : quirks.bannerMood === 'sand'
      ? 'rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[var(--peach-fill)]/45 to-transparent border border-[var(--border-hairline)]'
      : quirks.bannerMood === 'twilight'
      ? 'rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[var(--lavender-fill)]/45 to-transparent border border-[var(--border-hairline)]'
      : '';

  const pendingUrgentCount = alerts.filter(
    (a) =>
      !a.is_acknowledged_by_doctor &&
      ['emergency', 'urgent', 'high'].includes(String(a.severity_level || '').toLowerCase())
  ).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Open-Canvas Studio Header */}
      <div className={bannerTintClass}>
      <OpenCanvasHeader
        title={
          <span className="inline-flex items-center gap-2.5">
            <span>{greeting}, {quirks.customGreetingName || displayDoctor}</span>
            <CelestialGreetingBadge />
          </span>
        }
        subtitle={
          <>
            <span className="font-medium text-[var(--text-secondary)]">
              {clinicName || 'MenoCare Clinical Practice'}
            </span>
            {patients.length > 0 && pendingUrgentCount === 0 && (
              <>
                <span className="hidden sm:inline text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11.5px] font-semibold text-[var(--primary)]">
                  Queue cleared ✨
                </span>
              </>
            )}
            {!editingMotto ? (
              <button
                type="button"
                onClick={() => {
                  setDraftMotto(quirks.intentionOrMotto || '');
                  setEditingMotto(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--accent-wash)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Set practice motto or daily clinical focus"
              >
                <span>{quirks.intentionOrMotto ? `“${quirks.intentionOrMotto}”` : '+ Practice motto'}</span>
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateQuirks({ intentionOrMotto: draftMotto.trim() });
                  setEditingMotto(false);
                }}
                className="inline-flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={draftMotto}
                  onChange={(e) => setDraftMotto(e.target.value)}
                  placeholder="e.g., Unrushed, evidence-first care"
                  autoFocus
                  maxLength={60}
                  className="h-7 px-3 rounded-full bg-[var(--card-bg)] border border-[var(--accent-border)] text-[11.5px] text-[var(--text-primary)] focus:outline-none w-52"
                />
                <button
                  type="submit"
                  className="h-7 px-2.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[11px] font-semibold cursor-pointer"
                >
                  Save
                </button>
              </form>
            )}
            {practiceCode && (
              <>
                <span className="hidden sm:inline text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-0 px-2.5 py-1 sm:py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-hairline)] shadow-warm-xs hover:border-[var(--accent-border)] text-[11.5px] font-mono text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                  title="Copy patient pairing code"
                >
                  <span>{practiceCode}</span>
                  {copiedCode ? (
                    <Check className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </button>
              </>
            )}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Visual Preset Gallery Trigger Pill */}
            <button
              type="button"
              disabled={switchingPreset}
              onClick={() => setPresetGalleryOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={presetGalleryOpen}
              className="inline-flex items-center gap-2 min-h-[38px] sm:min-h-0 pl-3 pr-2.5 py-1.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)] shadow-warm-xs text-[12.5px] text-[var(--text-primary)] transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] mc-press"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span className="font-semibold truncate max-w-[170px]">
                {activePreset ? DOCTOR_LAYOUT_PRESETS[activePreset].name : 'Custom Layout'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[10.5px] font-semibold tabular-nums shrink-0">
                {DOCTOR_LAYOUT_PRESET_LIST.length} presets
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            </button>

            <SegmentedControl<7 | 30 | 60 | 90>
              size="sm"
              ariaLabel="Widget reporting window"
              value={windowDays}
              onChange={setWindowDays}
              options={[
                { value: 7, label: '7d' },
                { value: 30, label: '30d' },
                { value: 60, label: '60d' },
                { value: 90, label: '90d' },
              ]}
            />
          </div>
        }
      />
      </div>

      {/* Shared Patient-Parity Widget Engine (Drag, Snap, Free Move, 8-Handle Resize, Library, Undo/Redo, Persist) */}
      {(widgetsLoading && !widgetsData) || layoutLoading ? (
        <div
          role="status"
          aria-label="Loading clinical practice dashboard"
          className="space-y-4 mc-stagger"
        >
          {/* Row 1 Asymmetric Bento Skeleton: 5 + 4 + 3 */}
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-12 lg:col-span-5 mc-studio-card p-6 min-h-[300px] flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32 rounded-lg" />
                <Skeleton className="h-4 w-16 rounded-full" />
              </div>
              <div className="flex items-baseline gap-2.5">
                <Skeleton className="h-9 w-20 rounded-xl" />
                <Skeleton className="h-5 w-28 rounded-full" />
              </div>
              <div className="grid grid-cols-7 gap-2.5 items-end h-32 pt-2">
                {[52, 74, 62, 88, 70, 94, 64].map((h, i) => (
                  <div key={i} className="h-full flex items-end">
                    <div
                      className="w-full rounded-t-xl rounded-b-md bg-[var(--surface-secondary)] animate-pulse"
                      style={{ height: `${h}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-3.5 w-20 rounded-full" />
                <Skeleton className="h-3.5 w-24 rounded-full" />
                <Skeleton className="h-3.5 w-16 rounded-full" />
              </div>
            </div>

            <div className="col-span-12 md:col-span-6 lg:col-span-4 mc-studio-card mc-finish-terracotta p-6 min-h-[300px] flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32 rounded-lg" />
                <Skeleton className="h-4 w-14 rounded-full" />
              </div>
              <div className="flex items-baseline gap-2.5">
                <Skeleton className="h-10 w-16 rounded-xl" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-40 rounded-full" />
                <Skeleton className="h-3.5 w-full rounded-full" />
              </div>
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-28 rounded-md" />
                    <Skeleton className="h-2.5 w-40 rounded-md" />
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-24 rounded-md" />
                    <Skeleton className="h-2.5 w-36 rounded-md" />
                  </div>
                </div>
              </div>
            </div>

            <div className="col-span-12 md:col-span-6 lg:col-span-3 mc-studio-card mc-finish-eucalyptus p-6 min-h-[300px] flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div
                  className="h-4 w-28 rounded-lg animate-pulse"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 22%, transparent)' }}
                />
                <div
                  className="h-11 w-16 rounded-xl animate-pulse"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 28%, transparent)' }}
                />
                <div
                  className="h-3.5 w-32 rounded-full animate-pulse"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 20%, transparent)' }}
                />
              </div>
              <div
                className="space-y-2 pt-3 border-t"
                style={{ borderColor: 'color-mix(in srgb, var(--text-on-accent) 18%, transparent)' }}
              >
                <div
                  className="h-3.5 w-full rounded-md animate-pulse"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 18%, transparent)' }}
                />
                <div
                  className="h-3.5 w-4/5 rounded-md animate-pulse"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 18%, transparent)' }}
                />
              </div>
              <div
                className="h-10 w-full rounded-full animate-pulse"
                style={{ backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 22%, transparent)' }}
              />
            </div>
          </div>

          {/* Row 2 Asymmetric Bento Skeleton: 8 + 4 */}
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-12 lg:col-span-8 mc-studio-card p-6 min-h-[340px] flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-4 w-40 rounded-lg" />
                <Skeleton className="h-8 w-52 rounded-xl" />
              </div>
              <div className="divide-y divide-[var(--border-hairline)] flex-1">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1">
                      <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <Skeleton className="h-3.5 w-36 rounded-md" />
                        <Skeleton className="h-3 w-56 rounded-md" />
                      </div>
                    </div>
                    <Skeleton className="h-6 w-20 rounded-full shrink-0" />
                  </div>
                ))}
              </div>
            </div>

            <div className="col-span-12 lg:col-span-4 mc-studio-card p-6 min-h-[340px] flex flex-col justify-between gap-4">
              <Skeleton className="h-4 w-28 rounded-lg" />
              <div className="grid grid-cols-7 gap-1.5">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <Skeleton key={d} className="h-12 rounded-xl" />
                ))}
              </div>
              <div className="space-y-3 flex-1">
                {[0, 1].map((v) => (
                  <div key={v} className="flex items-center gap-2.5">
                    <Skeleton className="w-8 h-8 rounded-full shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-28 rounded-md" />
                      <Skeleton className="h-3 w-36 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
              <Skeleton className="h-10 w-full rounded-full" />
            </div>
          </div>
        </div>
      ) : (
        <div className="mc-bento-focus">
          <DashboardGridEditor
            layout={layout}
            ctx={runtimeCtx}
            registry={DOCTOR_DASHBOARD_REGISTRY}
            defaultLayout={getDefaultDoctorDashboardLayout()}
            libraryCategories={DOCTOR_LIBRARY_CATEGORIES}
            fixedTopCount={0}
            hidePresets={true}
            onSaveLayout={handleSaveLayout}
            onResetLayout={handleResetLayout}
            onQuickViewChange={handleQuickViewChange}
          />
        </div>
      )}

      {/* Clinical Observation Detail Drawer */}
      <SlideDrawer
        open={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        title={selectedAlert?.condition_name || 'Clinical observation'}
        subtitle={
          selectedAlert ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span className="font-medium text-[var(--primary)]">
                {selectedAlert.patient_name ||
                  patientNameMap[selectedAlert.patient_id] ||
                  'Patient'}
              </span>
              {selectedAlert.created_at && (
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)] tabular-nums">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Recorded {new Date(selectedAlert.created_at).toLocaleDateString()}
                </span>
              )}
            </span>
          ) : undefined
        }
        footer={
          selectedAlert ? (
            <div className="flex items-center gap-2.5">
              {!selectedAlert.is_acknowledged_by_doctor && onAcknowledgeAlert && (
                <button
                  type="button"
                  onClick={() => {
                    onAcknowledgeAlert(selectedAlert.id);
                    setSelectedAlert(null);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-[12.5px] font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] transition-colors mc-press cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Mark Reviewed</span>
                </button>
              )}
              {selectedAlert.patient_id && onSelectPatient && (
                <button
                  type="button"
                  onClick={() => {
                    const pid = selectedAlert.patient_id;
                    setSelectedAlert(null);
                    onSelectPatient(pid);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-[12.5px] font-semibold bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] transition-colors mc-press cursor-pointer"
                >
                  <span>Open Patient Chart</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {selectedAlert && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">
                Observation Evidence
              </h4>
              <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                {sanitizeClinicalText(selectedAlert.description)}
              </p>
            </div>

            {selectedAlert.recommended_action && (
              <div className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-1.5">
                <h4 className="text-[13px] font-semibold text-[var(--primary)]">
                  Suggested Clinical Workup
                </h4>
                <p className="text-[13.5px] text-[var(--text-primary)] leading-relaxed">
                  {sanitizeClinicalText(selectedAlert.recommended_action)}
                </p>
              </div>
            )}

            <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
              Screening observations support clinician triage and do not constitute an automated diagnosis.
            </p>
          </div>
        )}
      </SlideDrawer>

      {/* Visual Dashboard Preset Gallery Modal */}
      <DoctorPresetGallery
        open={presetGalleryOpen}
        onClose={() => setPresetGalleryOpen(false)}
        activePresetId={activePreset}
        switching={switchingPreset}
        onSelectPreset={handleApplyPreset}
      />
    </div>
  );
};
