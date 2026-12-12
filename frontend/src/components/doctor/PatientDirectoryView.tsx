import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Users,
  Search,
  ArrowRight,
  Calendar,
  X,
  FlaskConical,
  Pill,
  Activity,
  Clock,
} from 'lucide-react';
import { api } from '../../api/client';
import type { PatientOverviewResponse } from '../../types/patientOverview';
import {
  OpenCanvasHeader,
  AnimatedNumber,
  HatchedProgressBar,
  MiniSparkline,
  MonogramAvatar,
  SegmentedControl,
  StatusPill,
  EmptyState,
} from '../shared';

interface PatientDirectoryViewProps {
  patients: any[];
  alerts?: any[];
  appointments?: any[];
  initialStage?: string;
  initialPriority?: 'all' | 'attention' | 'stable';
  initialAgeBand?: string;
  onBackToOverview?: () => void;
  onSelectPatient: (patientId: string) => void;
  onOpenScheduleModal: (patientId: string) => void;
}

interface DossierTelemetryCache {
  overview: PatientOverviewResponse | null;
  labReports: any[];
  fetched: boolean;
}

const formatMedsList = (meds: any): string[] => {
  if (Array.isArray(meds)) return meds.map((m) => String(m || '').trim()).filter(Boolean);
  if (typeof meds === 'string') {
    return meds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const formatMedsText = (meds: any): string => formatMedsList(meds).join(', ');

const formatStageLabel = (stage?: string | null): string => {
  if (!stage) return 'Unspecified';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const normalizeStageKey = (val?: string | null): string => {
  if (!val) return 'unclassified';
  const cleaned = String(val)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'unclassified';
};

const toStageFilterValue = (val?: string | null): string => {
  if (!val || String(val).trim().toUpperCase() === 'ALL') return 'ALL';
  return normalizeStageKey(val);
};

const getLocalTodayISO = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

const sanitizeClinicalCopy = (raw?: string | null): string => {
  if (!raw) return '';
  return raw
    .replace(/\(\s*\d{1,3}(?:\.\d+)?%\s*confidence\s*\)\s*:?\s*/gi, '')
    .replace(/\bDr\.\s+Dr\.\s+/gi, 'Dr. ')
    .replace(/\.{2,}/g, '.')
    .trim();
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatShortDate = (raw?: string | null): string => {
  if (!raw) return '—';
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const monthIdx = Number(isoMatch[2]) - 1;
    const dayNum = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && dayNum > 0) {
      return `${SHORT_MONTHS[monthIdx]} ${dayNum}`;
    }
  }
  return str.slice(0, 10);
};

interface ExtractedBiomarker {
  key: string;
  name: string;
  value: number | string;
  unit: string;
  flag: 'high' | 'low' | 'normal';
  verified: boolean;
}

const extractLatestBiomarkers = (reports: any[]): ExtractedBiomarker[] => {
  if (!Array.isArray(reports) || reports.length === 0) return [];
  const verifiedReports = reports.filter(
    (r) =>
      r?.status === 'verified' ||
      (Array.isArray(r?.analytes) && r.analytes.some((a: any) => a?.is_verified_by_user))
  );
  if (verifiedReports.length === 0) return [];

  const sortedReports = [...verifiedReports].sort((a, b) =>
    String(b.report_date || b.created_at || '').localeCompare(
      String(a.report_date || a.created_at || '')
    )
  );

  const seen = new Map<string, ExtractedBiomarker>();
  for (const report of sortedReports) {
    const isVerified = report.status === 'verified';
    const analytes = Array.isArray(report.analytes) ? report.analytes : [];
    for (const a of analytes) {
      if (!isVerified && !a?.is_verified_by_user) continue;
      const name = String(a.analyte_name || a.name || '').trim();
      if (!name) continue;
      const dedupeKey = name.toLowerCase();
      if (seen.has(dedupeKey)) continue;

      const numVal = Number(a.numeric_value ?? a.value);
      const refLow =
        a.reference_range_low != null && Number.isFinite(Number(a.reference_range_low))
          ? Number(a.reference_range_low)
          : null;
      const refHigh =
        a.reference_range_high != null && Number.isFinite(Number(a.reference_range_high))
          ? Number(a.reference_range_high)
          : null;
      const rawFlag = String(a.flag || '').toLowerCase();
      let flag: 'high' | 'low' | 'normal' = 'normal';
      if (rawFlag === 'high' || rawFlag === 'elevated' || rawFlag === 'critical') {
        flag = 'high';
      } else if (rawFlag === 'low') {
        flag = 'low';
      } else if (Number.isFinite(numVal)) {
        if (refHigh !== null && numVal > refHigh) flag = 'high';
        else if (refLow !== null && numVal < refLow) flag = 'low';
      }

      seen.set(dedupeKey, {
        key: a.id || `${dedupeKey}-${seen.size}`,
        name,
        value: a.numeric_value ?? a.value ?? '—',
        unit: a.unit ? String(a.unit) : '',
        flag,
        verified: true,
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) => {
    const aAbn = a.flag !== 'normal' ? 1 : 0;
    const bAbn = b.flag !== 'normal' ? 1 : 0;
    return bAbn - aAbn;
  });
};

const extractBurdenSparkValues = (overview: PatientOverviewResponse | null): number[] => {
  if (!overview?.burden_series?.length) return [];
  const todayISO = getLocalTodayISO();
  return overview.burden_series
    .filter((pt) => pt.date && pt.date <= todayISO && pt.burden !== null && pt.burden !== undefined)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((pt) => Number(pt.burden))
    .filter((v) => Number.isFinite(v));
};

const PAGE_SIZE = 30;

export const PatientDirectoryView: React.FC<PatientDirectoryViewProps> = ({
  patients = [],
  alerts = [],
  appointments = [],
  initialStage,
  initialPriority,
  initialAgeBand,
  onBackToOverview,
  onSelectPatient,
  onOpenScheduleModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'attention' | 'stable'>(
    initialPriority || 'all'
  );
  const [selectedStage, setSelectedStage] = useState(() => toStageFilterValue(initialStage));
  const [selectedAgeBand, setSelectedAgeBand] = useState(initialAgeBand || 'ALL');
  const [sortBy, setSortBy] = useState<'priority' | 'name' | 'age'>('priority');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [selectedDossierId, setSelectedDossierId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Lazy-fetched & cached clinical telemetry per selected patient
  const [dossierCache, setDossierCache] = useState<Record<string, DossierTelemetryCache>>({});
  const [loadingDossierId, setLoadingDossierId] = useState<string | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());
  const fetchedIdsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setPriorityFilter(initialPriority || 'all');
    setSelectedStage(toStageFilterValue(initialStage));
    setSelectedAgeBand(initialAgeBand || 'ALL');
  }, [initialPriority, initialStage, initialAgeBand]);

  // Lazy-fetch real 30-day overview + lab reports for the selected dossier patient
  useEffect(() => {
    if (!selectedDossierId) return;
    if (fetchedIdsRef.current.has(selectedDossierId)) return;
    if (inFlightRef.current.has(selectedDossierId)) return;

    const pid = selectedDossierId;
    inFlightRef.current.add(pid);
    setLoadingDossierId(pid);

    const todayISO = getLocalTodayISO();
    Promise.all([
      api.getPatientOverview(30, { patientId: pid, clientDate: todayISO }).catch(() => null),
      api.listLabReports(pid).catch(() => []),
    ])
      .then(([overview, labReports]) => {
        if (!isMountedRef.current) return;
        fetchedIdsRef.current.add(pid);
        setDossierCache((prev) => ({
          ...prev,
          [pid]: {
            overview,
            labReports: Array.isArray(labReports) ? labReports : [],
            fetched: true,
          },
        }));
      })
      .finally(() => {
        inFlightRef.current.delete(pid);
        if (isMountedRef.current) {
          setLoadingDossierId((cur) => (cur === pid ? null : cur));
        }
      });
  }, [selectedDossierId]);

  const availableStages = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of patients) {
      if (!p.straw_stage) continue;
      const key = normalizeStageKey(p.straw_stage);
      if (!map.has(key)) {
        map.set(key, formatStageLabel(p.straw_stage));
      }
    }
    if (selectedStage !== 'ALL' && !map.has(selectedStage)) {
      map.set(selectedStage, formatStageLabel(selectedStage));
    }
    return [
      { key: 'ALL', label: 'All stages' },
      ...Array.from(map.entries()).map(([key, label]) => ({ key, label })),
    ];
  }, [patients, selectedStage]);

  const filteredPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = patients.filter((p) => {
      const hasAttention =
        p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0;
      if (priorityFilter === 'attention' && !hasAttention) return false;
      if (priorityFilter === 'stable' && hasAttention) return false;
      if (selectedStage !== 'ALL' && normalizeStageKey(p.straw_stage) !== selectedStage) return false;
      if (selectedAgeBand !== 'ALL') {
        const age = p.age;
        if (selectedAgeBand === 'Under 40' && !(age != null && age <= 39)) return false;
        if (selectedAgeBand === '40–44' && !(age != null && age >= 40 && age <= 44)) return false;
        if (selectedAgeBand === '45–49' && !(age != null && age >= 45 && age <= 49)) return false;
        if (selectedAgeBand === '50–54' && !(age != null && age >= 50 && age <= 54)) return false;
        if (selectedAgeBand === '55+' && !(age != null && age >= 55)) return false;
      }
      if (!q) return true;
      const medsText = formatMedsText(p.current_medications).toLowerCase();
      return (
        (p.full_name || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.straw_stage || '').toLowerCase().includes(q) ||
        medsText.includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.full_name || '').localeCompare(String(b.full_name || ''));
      }
      if (sortBy === 'age') {
        return (b.age ?? 0) - (a.age ?? 0);
      }
      const aUrg = a.has_high_priority_alerts ? 2 : (a.unacknowledged_alerts_count ?? 0) > 0 ? 1 : 0;
      const bUrg = b.has_high_priority_alerts ? 2 : (b.unacknowledged_alerts_count ?? 0) > 0 ? 1 : 0;
      if (bUrg !== aUrg) return bUrg - aUrg;
      const aCnt = a.unacknowledged_alerts_count ?? 0;
      const bCnt = b.unacknowledged_alerts_count ?? 0;
      if (bCnt !== aCnt) return bCnt - aCnt;
      return String(a.full_name || '').localeCompare(String(b.full_name || ''));
    });
  }, [patients, searchTerm, priorityFilter, selectedStage, selectedAgeBand, sortBy]);

  const attentionCount = patients.filter(
    (p) => p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0
  ).length;
  const stableCount = Math.max(0, patients.length - attentionCount);

  const visiblePatients = useMemo(
    () => filteredPatients.slice(0, visibleLimit),
    [filteredPatients, visibleLimit]
  );

  const attentionGroup = useMemo(
    () =>
      visiblePatients.filter(
        (p) => p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0
      ),
    [visiblePatients]
  );
  const monitoredGroup = useMemo(
    () =>
      visiblePatients.filter(
        (p) => !(p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0)
      ),
    [visiblePatients]
  );

  useEffect(() => {
    if (filteredPatients.length === 0) {
      setSelectedDossierId(null);
      return;
    }
    const stillVisible = filteredPatients.some(
      (p) => (p.patient_id || p.id) === selectedDossierId
    );
    if (!stillVisible) {
      setSelectedDossierId(filteredPatients[0].patient_id || filteredPatients[0].id);
    }
  }, [filteredPatients, selectedDossierId]);

  const activePatient = useMemo(() => {
    if (!selectedDossierId) return null;
    return (
      filteredPatients.find((p) => (p.patient_id || p.id) === selectedDossierId) ||
      patients.find((p) => (p.patient_id || p.id) === selectedDossierId) ||
      null
    );
  }, [selectedDossierId, filteredPatients, patients]);

  const activePatientAlerts = useMemo(() => {
    if (!activePatient) return [];
    const pid = activePatient.patient_id || activePatient.id;
    return alerts
      .filter((a) => a.patient_id === pid && !a.is_acknowledged_by_doctor)
      .slice(0, 4);
  }, [activePatient, alerts]);

  const activePatientVisits = useMemo(() => {
    if (!activePatient) return [];
    const pid = activePatient.patient_id || activePatient.id;
    return appointments
      .filter((ap) => ap.patient_id === pid && ap.status !== 'cancelled')
      .slice(0, 2);
  }, [activePatient, appointments]);

  const hasActiveFilters =
    selectedStage !== 'ALL' || priorityFilter !== 'all' || selectedAgeBand !== 'ALL' || Boolean(searchTerm.trim());

  const handleRowSelect = (pid: string) => {
    setSelectedDossierId(pid);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  };

  const renderDossierContent = (patient: any, isMobileSheet = false) => {
    const pid = patient.patient_id || patient.id;
    const alertCount = patient.unacknowledged_alerts_count ?? 0;
    const isUrgent = Boolean(patient.has_high_priority_alerts);
    const medsList = formatMedsList(patient.current_medications);

    const cached = dossierCache[pid];
    const isFetchingTelemetry =
      !cached?.fetched && (loadingDossierId === pid || inFlightRef.current.has(pid));
    const overview = cached?.overview ?? null;
    const labReports = cached?.labReports ?? [];

    const burdenScore = overview?.overall_summary?.avg_daily_burden ?? null;
    const burdenTier = overview?.overall_summary?.burden_tier ?? null;
    const burdenDirection = overview?.overall_summary?.direction ?? null;
    const adherencePct = overview?.period?.adherence_pct ?? null;
    const loggedDays = overview?.period?.logged_days ?? 0;
    const sparkValues = extractBurdenSparkValues(overview);
    const diagnosticEligibility =
      (overview as any)?.diagnostic_eligibility ?? (overview as any)?.eligibility ?? null;
    const validObservationDays: number | null =
      typeof diagnosticEligibility?.valid_observation_days === 'number'
        ? diagnosticEligibility.valid_observation_days
        : null;
    const requiredObservationDays: number =
      typeof diagnosticEligibility?.required_observation_days === 'number'
        ? diagnosticEligibility.required_observation_days
        : 30;
    const isDiagnosticEligible =
      typeof diagnosticEligibility?.is_eligible === 'boolean'
        ? diagnosticEligibility.is_eligible
        : validObservationDays !== null && validObservationDays >= requiredObservationDays;

    const biomarkers = extractLatestBiomarkers(labReports);
    const abnormalBiomarkerCount = biomarkers.filter((b) => b.flag !== 'normal').length;
    const visibleBiomarkers = biomarkers.slice(0, 6);

    return (
      <div className="flex flex-col flex-1 h-full">
        {/* Soft Botanical Tonal Header Band */}
        <div className="mc-finish-sage rounded-t-[24px] p-5 border-b border-[var(--border-hairline)] space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <MonogramAvatar name={patient.full_name} size="lg" />
              <div className="min-w-0">
                <h2 className="font-serif text-[22px] font-normal text-[var(--text-primary)] leading-tight tracking-[-0.015em] truncate">
                  {patient.full_name}
                </h2>
                {patient.email && (
                  <p className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                    {patient.email}
                  </p>
                )}
              </div>
            </div>
            {isMobileSheet && (
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Close patient preview"
                className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone="accent">{formatStageLabel(patient.straw_stage)}</StatusPill>
            {patient.age != null && (
              <StatusPill tone="neutral" className="tabular-nums">
                {patient.age} yrs
              </StatusPill>
            )}
            {alertCount > 0 ? (
              <StatusPill tone={isUrgent ? 'urgent' : 'caution'} dot className="tabular-nums">
                {alertCount} {alertCount === 1 ? 'flag' : 'flags'}
              </StatusPill>
            ) : (
              <StatusPill tone="positive" dot>
                Stable
              </StatusPill>
            )}
          </div>
        </div>

        {/* Main Clinical Dossier Body */}
        <div className="p-5 space-y-5 flex-1 overflow-y-auto overscroll-contain">
          {/* 30-Day Trajectory Strip */}
          <div className="rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                <Activity className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>30-Day Trajectory</span>
              </span>
              {burdenTier ? (
                <span className="text-[11px] font-medium text-[var(--text-secondary)] capitalize">
                  {burdenTier}
                  {burdenDirection && burdenDirection !== 'insufficient_data'
                    ? ` · ${burdenDirection}`
                    : ''}
                </span>
              ) : (
                <span className="text-[11px] text-[var(--text-muted)]">
                  {isFetchingTelemetry ? 'Syncing…' : 'Symptom score'}
                </span>
              )}
            </div>

            {isFetchingTelemetry ? (
              <div className="space-y-2.5 animate-pulse">
                <div className="flex items-center justify-between">
                  <div className="h-7 w-20 rounded-lg bg-[var(--surface-secondary)]" />
                  <div className="h-7 w-28 rounded-lg bg-[var(--surface-secondary)]" />
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--surface-secondary)]" />
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-baseline gap-1">
                        {burdenScore != null ? (
                          <>
                            <AnimatedNumber
                              value={burdenScore}
                              decimals={1}
                              className="text-[24px] font-semibold text-[var(--text-primary)] leading-none tracking-[-0.02em]"
                            />
                            <span className="text-[12px] text-[var(--text-muted)] font-medium">/24</span>
                          </>
                        ) : (
                          <span className="text-[20px] font-semibold text-[var(--text-muted)] leading-none">
                            —
                          </span>
                        )}
                      </div>
                      {diagnosticEligibility && validObservationDays != null && (
                        <StatusPill
                          tone={isDiagnosticEligible ? 'positive' : 'caution'}
                          dot
                          className="text-[10.5px] px-2 py-0.5 tabular-nums"
                        >
                          {isDiagnosticEligible
                            ? `${requiredObservationDays}d Baseline Ready`
                            : `${validObservationDays}/${requiredObservationDays} valid days`}
                        </StatusPill>
                      )}
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Avg daily burden
                    </span>
                  </div>

                  <MiniSparkline
                    values={sparkValues}
                    width={116}
                    height={32}
                    stroke={
                      burdenScore != null && burdenScore >= 14
                        ? 'var(--blush-strong)'
                        : 'var(--primary)'
                    }
                  />
                </div>

                <div className="pt-2.5 border-t border-[var(--border-hairline)] space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px] tabular-nums">
                    <span className="text-[var(--text-muted)]">Logging adherence</span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {adherencePct != null ? `${adherencePct}%` : '—'}
                      {overview?.period && (
                        <span className="font-normal text-[var(--text-muted)] ml-1">
                          ({loggedDays}/30d)
                        </span>
                      )}
                    </span>
                  </div>
                  <HatchedProgressBar
                    valuePct={adherencePct ?? 0}
                    heightClassName="h-2"
                    ariaLabel="30-day logging adherence"
                  />
                </div>
              </>
            )}
          </div>

          {/* Latest Verified Biomarkers */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                <FlaskConical className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>Latest Verified Biomarkers</span>
              </span>
              {abnormalBiomarkerCount > 0 && (
                <StatusPill tone="urgent" className="text-[10.5px] px-2 py-0">
                  {abnormalBiomarkerCount} out of range
                </StatusPill>
              )}
            </div>

            {isFetchingTelemetry ? (
              <div className="flex flex-wrap gap-2 animate-pulse">
                <div className="h-7 w-24 rounded-full bg-[var(--surface-secondary)]" />
                <div className="h-7 w-28 rounded-full bg-[var(--surface-secondary)]" />
                <div className="h-7 w-20 rounded-full bg-[var(--surface-secondary)]" />
              </div>
            ) : visibleBiomarkers.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {visibleBiomarkers.map((bio) => {
                  const isAbnormal = bio.flag !== 'normal';
                  return (
                    <span
                      key={bio.key}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] border tabular-nums ${
                        isAbnormal
                          ? 'bg-[var(--blush-fill)] text-[var(--blush-text)] border-[var(--urgent-border)]'
                          : 'bg-[var(--surface-tint)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      <span className="font-medium truncate max-w-[105px]">{bio.name}</span>
                      <span className="font-semibold">
                        {bio.value}
                        {bio.unit ? (
                          <span className="text-[10px] font-normal opacity-80 ml-0.5">
                            {bio.unit}
                          </span>
                        ) : null}
                      </span>
                      {isAbnormal && (
                        <span className="uppercase text-[9.5px] font-bold tracking-wide px-1.5 py-0.2 rounded-full bg-[var(--card-bg)] border border-[var(--urgent-border)]">
                          {bio.flag}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="text-[12px] text-[var(--text-muted)]">
                No verified lab biomarkers uploaded yet.
              </p>
            )}
          </div>

          {/* Priority Flags with Concise Descriptions */}
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                Priority Flags
              </span>
              <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {activePatientAlerts.length > 0
                  ? `${activePatientAlerts.length} unreviewed`
                  : 'All clear'}
              </span>
            </div>

            {activePatientAlerts.length > 0 ? (
              <ul className="divide-y divide-[var(--border-hairline)]">
                {activePatientAlerts.map((al) => {
                  const sev = String(al.severity_level || 'review').toLowerCase();
                  const isHigh = sev === 'emergency' || sev === 'urgent' || sev === 'high';
                  const desc = sanitizeClinicalCopy(al.evidence_summary || al.description);
                  return (
                    <li key={al.id} className="py-2.5 first:pt-0.5 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2.5 text-[12.5px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isHigh ? 'bg-[var(--blush-strong)]' : 'bg-[var(--butter-strong)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[var(--text-primary)] font-semibold">
                            {al.condition_name}
                          </span>
                        </div>
                        <span
                          className={`text-[10.5px] font-medium capitalize shrink-0 ${
                            isHigh ? 'text-[var(--blush-text)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {sev}
                        </span>
                      </div>
                      {desc && (
                        <p className="text-[11.5px] text-[var(--text-secondary)] leading-snug pl-4 line-clamp-2">
                          {desc}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[12px] text-[var(--text-secondary)]">
                {alertCount > 0
                  ? `${alertCount} observation${alertCount > 1 ? 's' : ''} awaiting review in full chart.`
                  : 'No unreviewed clinical observations pending.'}
              </p>
            )}
          </div>

          {/* Active Medications + Upcoming Visit Summary */}
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3.5">
            {medsList.length > 0 && (
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
                  <Pill className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                  <span>Active Protocol ({medsList.length})</span>
                </span>
                <p className="text-[12.5px] text-[var(--text-primary)] leading-relaxed">
                  {medsList.join(' · ')}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
                <Clock className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                <span>Upcoming &amp; Recent Visits</span>
              </span>
              {activePatientVisits.length > 0 ? (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {activePatientVisits.map((ap) => (
                    <div
                      key={ap.id}
                      className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-[12.5px]"
                    >
                      <span className="text-[var(--text-primary)] truncate">
                        {ap.reason || 'Clinical consultation'}
                      </span>
                      <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                        {formatShortDate(ap.requested_date)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-[var(--text-muted)]">
                  No upcoming consultation scheduled.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Pinned Bottom Action Row */}
        <div className="mt-auto px-5 py-4 border-t border-[var(--border-hairline)] bg-[var(--card-bg)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 rounded-b-[24px]">
          <button
            type="button"
            onClick={() => onSelectPatient(pid)}
            className="flex-1 min-h-[44px] sm:min-h-[40px] sm:h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] mc-press cursor-pointer"
          >
            <span>Open Full Chart</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onOpenScheduleModal(pid)}
            className="min-h-[44px] sm:min-h-[40px] sm:h-10 px-4 rounded-full border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[13px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] mc-press cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Schedule</span>
          </button>
        </div>
      </div>
    );
  };

  const renderPatientRow = (patient: any) => {
    const pid = patient.patient_id || patient.id;
    const alertCount = patient.unacknowledged_alerts_count ?? 0;
    const isUrgent = Boolean(patient.has_high_priority_alerts);
    const isSelected = selectedDossierId === pid;
    const stageText = formatStageLabel(patient.straw_stage);
    const medsCount = formatMedsList(patient.current_medications).length;
    const cachedRowOverview = dossierCache[pid]?.overview ?? null;
    const rowSparkValues = extractBurdenSparkValues(cachedRowOverview);

    return (
      <div
        key={pid}
        className={`group relative w-full min-h-[64px] flex items-center justify-between gap-2 motion-safe:transition-colors ${
          isSelected
            ? 'bg-[var(--accent-wash)]'
            : 'hover:bg-[var(--surface-tint)]'
        }`}
      >
        {/* Primary Row Selection Button (non-nested interactive control) */}
        <button
          type="button"
          onClick={() => handleRowSelect(pid)}
          onDoubleClick={() => onSelectPatient(pid)}
          aria-current={isSelected ? 'true' : undefined}
          className="flex-1 min-w-0 text-left pl-4 sm:pl-5 pr-2 py-3 flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring-soft)] cursor-pointer"
        >
          <MonogramAvatar name={patient.full_name} size="md" active={isSelected} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate leading-snug">
                {patient.full_name}
              </span>
              {medsCount > 0 && (
                <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--surface-secondary)] text-[10.5px] font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                  <Pill className="w-2.5 h-2.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>{medsCount} Rx</span>
                </span>
              )}
            </div>
            <div className="text-[12px] text-[var(--text-muted)] truncate leading-snug mt-0.5 tabular-nums flex items-center gap-1.5">
              <span className="truncate">
                {stageText}
                {patient.age != null ? ` · ${patient.age} yrs` : ''}
              </span>
              {rowSparkValues.length >= 2 && (
                <span className="hidden xl:inline-flex items-center ml-1 opacity-85" aria-hidden="true">
                  <MiniSparkline values={rowSparkValues} width={40} height={14} />
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Sibling Quick-Action Controls + Status Pill */}
        <div className="flex items-center gap-2 pr-4 sm:pr-5 py-3 shrink-0">
          {/* Quick Actions (always accessible on tablet, hover/selected reveal on desktop) */}
          <div
            className={`hidden sm:flex items-center gap-1.5 motion-safe:transition-opacity duration-150 ${
              isSelected
                ? 'opacity-100'
                : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => onOpenScheduleModal(pid)}
              aria-label={`Schedule visit for ${patient.full_name}`}
              title="Schedule visit"
              className="min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:text-[var(--primary)] text-[var(--text-secondary)] inline-flex items-center justify-center motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
            >
              <Calendar className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelectPatient(pid)}
              className="min-h-[40px] px-3 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] text-[12px] font-semibold text-[var(--primary)] inline-flex items-center gap-1 motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
            >
              <span>Chart</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {alertCount > 0 ? (
            <StatusPill tone={isUrgent ? 'urgent' : 'caution'} dot className="tabular-nums">
              {alertCount} {alertCount === 1 ? 'flag' : 'flags'}
            </StatusPill>
          ) : (
            <StatusPill tone="positive" dot>
              Stable
            </StatusPill>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 w-full">
      {/* Open-Canvas Editorial Header */}
      <OpenCanvasHeader
        title="Patients"
        meta={
          <span className="text-[13px] text-[var(--text-muted)] tabular-nums">
            {patients.length} active · {attentionCount} need review
          </span>
        }
        subtitle={
          hasActiveFilters || selectedAgeBand !== 'ALL' ? (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              {onBackToOverview && (
                <button
                  type="button"
                  onClick={onBackToOverview}
                  className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                >
                  ← Overview
                </button>
              )}
              {selectedAgeBand !== 'ALL' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[11.5px] font-medium">
                  Age: {selectedAgeBand}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setPriorityFilter('all');
                  setSelectedStage('ALL');
                  setSelectedAgeBand('ALL');
                  setVisibleLimit(PAGE_SIZE);
                }}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] underline-offset-2 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Single Unified Floating Command Bar */}
      <div
        className="mc-studio-card rounded-[22px] xl:rounded-full p-2.5 flex flex-col xl:flex-row xl:items-center gap-2.5"
        role="region"
        aria-label="Patient directory filters"
      >
        {/* Search Input */}
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setVisibleLimit(PAGE_SIZE);
            }}
            aria-label="Search patients"
            placeholder="Search name, stage, or Rx…"
            className="w-full min-h-[40px] xl:min-h-0 xl:h-9 pl-9 pr-8 rounded-full bg-[var(--surface-tint)] focus:bg-[var(--card-bg)] border border-[var(--border-subtle)] focus:border-[var(--primary)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setVisibleLimit(PAGE_SIZE);
              }}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] xl:min-w-0 xl:min-h-0 xl:right-2.5 inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="hidden xl:block w-px h-6 bg-[var(--border-hairline)] shrink-0" aria-hidden="true" />

        {/* Status Segmented Control + Stage & Sort Selects */}
        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2">
          <div className="min-w-0 max-w-full">
            <SegmentedControl<'all' | 'attention' | 'stable'>
              size="sm"
              ariaLabel="Filter patients by review status"
              value={priorityFilter}
              onChange={(val) => {
                setPriorityFilter(val);
                setVisibleLimit(PAGE_SIZE);
              }}
              options={[
                { value: 'all', label: 'All', badge: patients.length },
                { value: 'attention', label: 'Needs Review', badge: attentionCount },
                { value: 'stable', label: 'Monitored', badge: stableCount },
              ]}
            />
          </div>

          <div className="flex items-center gap-2">
            {(availableStages.length > 1 || selectedStage !== 'ALL') && (
              <select
                value={selectedStage}
                onChange={(e) => {
                  setSelectedStage(toStageFilterValue(e.target.value));
                  setVisibleLimit(PAGE_SIZE);
                }}
                aria-label="Filter by clinical stage"
                className="min-h-[40px] xl:min-h-0 xl:h-9 px-3.5 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-secondary)] border border-[var(--border-subtle)] text-[12.5px] font-medium text-[var(--text-primary)] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
              >
                {availableStages.map((stage) => (
                  <option key={stage.key} value={stage.key}>
                    {stage.label}
                  </option>
                ))}
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'priority' | 'name' | 'age')}
              aria-label="Sort patients"
              className="min-h-[40px] xl:min-h-0 xl:h-9 px-3.5 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-secondary)] border border-[var(--border-subtle)] text-[12.5px] font-medium text-[var(--text-primary)] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
            >
              <option value="priority">Sort: Priority</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="age">Sort: Age</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Workspace: Patient Roster (7 cols) + Full-Height Sticky Studio Dossier (5 cols) */}
      {filteredPatients.length === 0 ? (
        <div className="mc-studio-card p-6">
          <EmptyState
            icon={<Users className="w-5 h-5" aria-hidden="true" />}
            title="No matching patients"
            description={
              patients.length === 0
                ? 'Linked patients will appear here once connected via your Practice Pairing Code in Settings.'
                : 'Try adjusting your search or filter selection.'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cohort Worklist */}
          <div className="lg:col-span-7 space-y-5">
            {attentionGroup.length > 0 && (
              <section
                aria-label="Needs review"
                className="mc-studio-card overflow-hidden"
              >
                <div className="px-5 pt-4 pb-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full bg-[var(--blush-strong)]"
                      aria-hidden="true"
                    />
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Needs Review
                    </span>
                  </div>
                  <span className="text-[12px] font-medium text-[var(--text-muted)] tabular-nums">
                    {attentionGroup.length}
                  </span>
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {attentionGroup.map((p) => renderPatientRow(p))}
                </div>
              </section>
            )}

            {monitoredGroup.length > 0 && (
              <section
                aria-label="Monitored patients"
                className="mc-studio-card overflow-hidden"
              >
                <div className="px-5 pt-4 pb-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full bg-[var(--sage-strong)]"
                      aria-hidden="true"
                    />
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Monitored
                    </span>
                  </div>
                  <span className="text-[12px] font-medium text-[var(--text-muted)] tabular-nums">
                    {monitoredGroup.length}
                  </span>
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {monitoredGroup.map((p) => renderPatientRow(p))}
                </div>
              </section>
            )}

            {filteredPatients.length > visiblePatients.length && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[12.5px] font-medium text-[var(--text-primary)] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  Show more ({filteredPatients.length - visiblePatients.length} remaining)
                </button>
              </div>
            )}
          </div>

          {/* Desktop Persistent Full-Height Sticky Studio Dossier */}
          {activePatient && (
            <aside
              aria-label="Patient clinical dossier"
              className="hidden lg:flex lg:flex-col lg:col-span-5 mc-studio-card overflow-hidden lg:sticky lg:top-6 lg:min-h-[calc(100vh-11rem)] lg:max-h-[calc(100vh-3rem)]"
            >
              {renderDossierContent(activePatient, false)}
            </aside>
          )}
        </div>
      )}

      {/* Mobile Dossier Sheet */}
      {mobileSheetOpen && activePatient && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 mc-animate-fade"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Patient clinical dossier"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto overscroll-contain bg-[var(--card-bg)] rounded-t-[28px] sm:rounded-[28px] border border-[var(--mc-studio-border)] shadow-warm-xl mc-animate-sheet sm:mc-animate-modal"
          >
            {renderDossierContent(activePatient, true)}
          </div>
        </div>
      )}
    </div>
  );
};
