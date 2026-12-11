import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Copy,
  Check,
  X,
  Clock,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { api } from '../../api/client';
import type { DashboardLayout, DashboardLayoutItem } from '../../dashboard/types';
import { DashboardGridEditor } from '../../dashboard/DashboardGridEditor';
import {
  DOCTOR_DASHBOARD_REGISTRY,
  DOCTOR_LIBRARY_CATEGORIES,
  getDefaultDoctorDashboardLayout,
} from '../../doctor-dashboard/DoctorDashboardRegistry';
import type { DoctorDrillDown } from '../../doctor-dashboard/DoctorWidgets';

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
  onNavigate,
  onNavigateTab,
  onSelectTab,
  onDrillDown,
  onSelectPatient,
  onAcknowledgeAlert,
  onScheduleMeeting,
  onOpenScheduleModal,
}) => {
  const navigate = onNavigate || onNavigateTab || onSelectTab || (() => {});
  const triggerSchedule = onScheduleMeeting || onOpenScheduleModal || (() => {});

  const [windowDays, setWindowDays] = useState<7 | 30 | 60 | 90>(30);
  const [widgetsData, setWidgetsData] = useState<any | null>(null);
  const [widgetsLoading, setWidgetsLoading] = useState(true);
  const [layout, setLayout] = useState<DashboardLayout>(() => getDefaultDoctorDashboardLayout());

  const [activityFeed, setActivityFeed] = useState<any[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    let active = true;
    setWidgetsLoading(true);
    api
      .getDoctorWidgetsData(windowDays)
      .then((res) => {
        if (active) setWidgetsData(res);
      })
      .catch(() => {
        if (active) setWidgetsData(null);
      })
      .finally(() => {
        if (active) setWidgetsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [windowDays]);

  useEffect(() => {
    let active = true;
    api
      .getPageLayout('doctor_overview')
      .then((res) => {
        if (!active || !res?.items?.length) return;
        const valid: DashboardLayoutItem[] = res.items
          .filter((it: any) => Boolean(DOCTOR_DASHBOARD_REGISTRY[it.component_id]))
          .map((it: any) => {
            const entry = DOCTOR_DASHBOARD_REGISTRY[it.component_id];
            const sz = (it.size_preset || it.size || entry.defaultSize) as 'S' | 'M' | 'L';
            return {
              instance_id: it.instance_id,
              component_id: it.component_id,
              size: sz,
              size_preset: sz,
              width_units: it.width_units || (sz === 'L' ? 12 : sz === 'M' ? 6 : 4),
              height_units: it.height_units || 13,
              orientation: it.orientation || 'horizontal',
              view: it.view || entry.defaultView,
              x: typeof it.x === 'number' ? it.x : it.config?.x,
              y: typeof it.y === 'number' ? it.y : it.config?.y,
              config: it.config || {},
            };
          });
        if (valid.length > 0) {
          setLayout({
            version: res.version || 1,
            layout_mode: res.layout_mode || 'grid',
            items: valid,
          });
        }
      })
      .catch(() => {
        // Default layout already initialized
      });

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
  }, []);

  useEffect(() => {
    if (!selectedAlert) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedAlert(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedAlert]);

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
    items: nextLayout.items.map((it, idx) => ({
      instance_id: it.instance_id,
      component_id: it.component_id,
      visible: true,
      order: idx,
      width_units: it.width_units || (it.size === 'L' ? 12 : it.size === 'M' ? 6 : 4),
      height_units: it.height_units || 13,
      size_preset: it.size_preset === 'custom' ? 'custom' : it.size,
      config: {
        ...(it.config || {}),
        ...(typeof it.x === 'number' ? { x: it.x } : {}),
        ...(typeof it.y === 'number' ? { y: it.y } : {}),
      },
    })),
  });

  const handleSaveLayout = async (nextLayout: DashboardLayout) => {
    setLayout(nextLayout);
    await api.savePageLayout('doctor_overview', toBackendLayoutPayload(nextLayout));
  };

  const handleQuickViewChange = async (nextLayout: DashboardLayout) => {
    setLayout(nextLayout);
    await api.savePageLayout('doctor_overview', toBackendLayoutPayload(nextLayout));
  };

  const handleResetLayout = async (): Promise<DashboardLayout> => {
    await api.resetPageLayout('doctor_overview').catch(() => {});
    const def = getDefaultDoctorDashboardLayout();
    setLayout(def);
    return def;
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
        onDrillDown: handleDrill,
        onSelectPatient: (pid: string) => onSelectPatient?.(pid),
        onInspectAlert: (al: any) => setSelectedAlert(al),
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
      widgetsLoading,
      doctorName,
    ]
  );

  const greetingName = doctorName
    ? doctorName.replace(/^(Dr\.\s*)+/i, 'Dr. ')
    : 'Dr. Clinician';

  const handleCopyCode = () => {
    if (!practiceCode) return;
    navigator.clipboard?.writeText(practiceCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Workspace Header */}
      <header
        className="rounded-[22px] px-5 py-4 sm:px-6 sm:py-5 border border-[var(--mc-border)] bg-[var(--mc-surface)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{
          boxShadow: 'var(--mc-shadow-card)',
        }}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--mc-text-muted)]">
            <span className="font-medium text-[var(--mc-forest)]">
              {clinicName || 'MenoCare Clinical Practice'}
            </span>
            {practiceCode && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[8px] bg-[var(--mc-surface-secondary)] hover:bg-[var(--mc-surface-sage)] text-[11px] font-mono text-[var(--mc-text)] transition-colors"
                  title="Copy Patient Pairing Code"
                >
                  <span>Code: {practiceCode}</span>
                  {copiedCode ? (
                    <Check className="w-3 h-3 text-[var(--mc-forest)]" />
                  ) : (
                    <Copy className="w-3 h-3 text-[var(--mc-text-muted)]" />
                  )}
                </button>
              </>
            )}
          </div>
          <h1 className="font-serif text-[25px] sm:text-[28px] font-normal tracking-[-0.015em] text-[var(--mc-text)] text-balance leading-tight">
            {new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening'}, {greetingName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Reporting Window Selector */}
          <div
            className="inline-flex items-center bg-[var(--mc-surface-secondary)] rounded-[11px] p-1"
            role="group"
            aria-label="Widget reporting window"
          >
            {([7, 30, 60, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setWindowDays(d)}
                className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium transition-colors tabular-nums ${
                  windowDays === d
                    ? 'bg-[var(--mc-forest)] text-white'
                    : 'text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => triggerSchedule()}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[11px] text-[12.5px] font-semibold bg-[var(--mc-forest)] hover:bg-[var(--mc-forest-hover)] text-white transition-colors"
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Book Consultation</span>
          </button>
        </div>
      </header>

      {/* Shared Patient-Parity Widget Engine (Drag, Snap, Free Move, 8-Handle Resize, Library, Undo/Redo, Persist) */}
      {widgetsLoading && !widgetsData ? (
        <div className="p-12 text-center text-xs text-charcoal-muted">
          Loading clinical practice widgets…
        </div>
      ) : (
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
      )}

      {/* Clinical Observation Detail Drawer */}
      {selectedAlert && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex justify-end"
          onClick={() => setSelectedAlert(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Clinical observation details"
            className="w-full max-w-md bg-[var(--card-bg)] h-full border-l border-[var(--card-border)] p-6 overflow-y-auto overscroll-contain flex flex-col justify-between gap-6 shadow-warm-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--card-border)] pb-4">
                <div>
                  <span className="text-xs font-medium text-[var(--primary)]">
                    {selectedAlert.patient_name ||
                      patientNameMap[selectedAlert.patient_id] ||
                      'Patient'}
                  </span>
                  <h3 className="font-sans text-[18px] font-semibold text-[var(--text-primary)] mt-0.5">
                    {selectedAlert.condition_name}
                  </h3>
                  {selectedAlert.created_at && (
                    <p className="text-xs text-charcoal-muted mt-1 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      Recorded {new Date(selectedAlert.created_at).toLocaleDateString()}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAlert(null)}
                  aria-label="Close observation details"
                  className="p-1.5 rounded-lg text-charcoal-muted hover:text-charcoal hover:bg-[var(--surface-hover)]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal-muted">
                  Observation Evidence
                </h4>
                <p className="text-sm text-charcoal leading-relaxed">
                  {sanitizeClinicalText(selectedAlert.description)}
                </p>
              </div>

              {selectedAlert.recommended_action && (
                <div className="p-4 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] space-y-1.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
                    Suggested Clinical Workup
                  </h4>
                  <p className="text-xs text-charcoal leading-relaxed">
                    {sanitizeClinicalText(selectedAlert.recommended_action)}
                  </p>
                </div>
              )}

              <p className="text-[11px] text-charcoal-muted">
                Screening observations support clinician triage and do not constitute an automated diagnosis.
              </p>
            </div>

            <div className="pt-4 border-t border-[var(--card-border)] flex flex-col gap-2">
              <div className="flex items-center gap-2">
                {!selectedAlert.is_acknowledged_by_doctor && onAcknowledgeAlert && (
                  <button
                    type="button"
                    onClick={() => {
                      onAcknowledgeAlert(selectedAlert.id);
                      setSelectedAlert(null);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white transition-colors"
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
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[var(--surface-soft)] hover:bg-[var(--surface-hover)] text-charcoal border border-[var(--card-border)] transition-colors"
                  >
                    <span>Open Patient Chart</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
