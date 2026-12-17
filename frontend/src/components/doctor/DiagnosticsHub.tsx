import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FlaskConical,
  Search,
  ArrowRight,
  X,
  CheckCircle2,
  Table2,
  LayoutGrid,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  OpenCanvasHeader,
  AnimatedNumber,
  HatchedProgressBar,
  BiomarkerRangeBar,
  MonogramAvatar,
  EmptyState,
  PageTransitionContainer,
  SegmentedControl,
  StatusPill,
  SlideDrawer,
  Skeleton,
  useToast,
} from '../shared';
import {
  useDoctorPreferences,
  convertBiomarkerReading,
} from '../../utils/doctorPreferences';

interface DiagnosticsHubProps {
  patients: any[];
  patientsLoading?: boolean;
  onLabVerified?: () => void;
  onMutated?: () => void;
  onSelectPatient: (patientId: string) => void;
}

interface PatientLabEntry {
  patientId: string;
  patientName: string;
  strawStage: string;
  report: any;
}

interface ClinicalReferenceSpec {
  canonical: string;
  aliases: string[];
  low: number;
  high: number;
  unit: string;
}

const CLINICAL_REFERENCE_SPECS: ClinicalReferenceSpec[] = [
  {
    canonical: 'FSH',
    aliases: ['fsh', 'follicle stimulating hormone', 's.fsh', 'serum fsh'],
    low: 3.5,
    high: 12.5,
    unit: 'mIU/mL',
  },
  {
    canonical: 'Estradiol',
    aliases: ['estradiol', 'e2', 's.estradiol', '17-beta estradiol', 'serum estradiol'],
    low: 30,
    high: 120,
    unit: 'pg/mL',
  },
  {
    canonical: 'TSH',
    aliases: ['tsh', 'thyroid stimulating hormone', 's.tsh', 'thyrotropin', 'ultrasensitive tsh'],
    low: 0.4,
    high: 4.5,
    unit: 'mIU/L',
  },
  {
    canonical: 'Free T4',
    aliases: ['free t4', 'ft4', 'free thyroxine'],
    low: 0.8,
    high: 1.8,
    unit: 'ng/dL',
  },
  {
    canonical: 'Free T3',
    aliases: ['free t3', 'ft3', 'free triiodothyronine'],
    low: 2.3,
    high: 4.2,
    unit: 'pg/mL',
  },
  {
    canonical: 'Hemoglobin',
    aliases: ['hemoglobin', 'hb', 'haemoglobin', 'total hb'],
    low: 12.0,
    high: 15.5,
    unit: 'g/dL',
  },
  {
    canonical: 'Ferritin',
    aliases: ['ferritin', 'serum ferritin', 's.ferritin'],
    low: 15,
    high: 150,
    unit: 'ng/mL',
  },
  {
    canonical: 'Testosterone',
    aliases: ['testosterone', 'total testosterone', 's.testosterone'],
    low: 15,
    high: 70,
    unit: 'ng/dL',
  },
  {
    canonical: 'LH',
    aliases: ['lh', 'luteinizing hormone', 's.lh', 'serum lh'],
    low: 2.0,
    high: 15.0,
    unit: 'mIU/mL',
  },
  {
    canonical: 'AMH',
    aliases: ['amh', 'anti-mullerian hormone', 'anti-müllerian hormone'],
    low: 1.0,
    high: 4.0,
    unit: 'ng/mL',
  },
  {
    canonical: 'Vitamin D3',
    aliases: [
      'vitamin d',
      'vitamin d3',
      '25-oh vitamin d',
      'vit d',
      'vit d3',
      'vitamin d total',
      '25-hydroxy vitamin d',
    ],
    low: 30,
    high: 100,
    unit: 'ng/mL',
  },
  {
    canonical: 'Vitamin B12',
    aliases: ['vitamin b12', 'vit b12', 'cyanocobalamin', 'b12'],
    low: 200,
    high: 900,
    unit: 'pg/mL',
  },
  {
    canonical: 'Fasting Glucose',
    aliases: ['fasting glucose', 'fasting blood sugar', 'fbs', 'glucose fasting', 'fbg'],
    low: 70,
    high: 99,
    unit: 'mg/dL',
  },
  {
    canonical: 'HbA1c',
    aliases: ['hba1c', 'glycated hemoglobin', 'glycosylated hemoglobin', 'a1c'],
    low: 4.0,
    high: 5.6,
    unit: '%',
  },
  {
    canonical: 'Total Cholesterol',
    aliases: ['total cholesterol', 'cholesterol total', 'serum cholesterol'],
    low: 120,
    high: 200,
    unit: 'mg/dL',
  },
  {
    canonical: 'HDL',
    aliases: ['hdl', 'hdl cholesterol', 'high density lipoprotein'],
    low: 50,
    high: 90,
    unit: 'mg/dL',
  },
  {
    canonical: 'LDL',
    aliases: ['ldl', 'ldl cholesterol', 'low density lipoprotein'],
    low: 50,
    high: 100,
    unit: 'mg/dL',
  },
  {
    canonical: 'Triglycerides',
    aliases: ['triglycerides', 'serum triglycerides', 'tg'],
    low: 50,
    high: 150,
    unit: 'mg/dL',
  },
  {
    canonical: 'Calcium',
    aliases: ['calcium', 'serum calcium', 'calcium total', 's.calcium'],
    low: 8.5,
    high: 10.5,
    unit: 'mg/dL',
  },
  {
    canonical: 'CA-125',
    aliases: ['ca-125', 'ca 125', 'cancer antigen 125'],
    low: 0,
    high: 35,
    unit: 'U/mL',
  },
  {
    canonical: 'Progesterone',
    aliases: ['progesterone', 'serum progesterone'],
    low: 0.2,
    high: 15.0,
    unit: 'ng/mL',
  },
  {
    canonical: 'Prolactin',
    aliases: ['prolactin', 'serum prolactin'],
    low: 4.8,
    high: 23.3,
    unit: 'ng/mL',
  },
  {
    canonical: 'DHEA-S',
    aliases: ['dhea-s', 'dheas', 'dhea sulfate'],
    low: 35,
    high: 430,
    unit: 'µg/dL',
  },
];

interface ResolvedAnalyte {
  id: string;
  rawName: string;
  canonicalName: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
  flag: 'normal' | 'high' | 'low';
  isAbnormal: boolean;
}

interface EnrichedLabEntry extends PatientLabEntry {
  isVerified: boolean;
  resolvedAnalytes: ResolvedAnalyte[];
  abnormalAnalytes: ResolvedAnalyte[];
  optimalAnalytes: ResolvedAnalyte[];
}

interface WatchlistItem {
  canonicalName: string;
  highCount: number;
  lowCount: number;
  totalAbnormal: number;
}

function findClinicalSpec(name: string): ClinicalReferenceSpec | null {
  const norm = String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .trim();
  if (!norm) return null;
  for (const spec of CLINICAL_REFERENCE_SPECS) {
    if (spec.canonical.toLowerCase() === norm || spec.aliases.includes(norm)) {
      return spec;
    }
  }
  for (const spec of CLINICAL_REFERENCE_SPECS) {
    if (spec.aliases.some((alias) => norm.includes(alias) && alias.length >= 3)) {
      return spec;
    }
  }
  return null;
}

function resolveAnalyte(a: any, fallbackKey: string): ResolvedAnalyte {
  const rawName = String(a?.analyte_name || 'Biomarker').trim();
  const spec = findClinicalSpec(rawName);
  const canonicalName = spec?.canonical || rawName;
  const value = Number(a?.numeric_value);

  const backendLow =
    a?.reference_range_low != null && Number.isFinite(Number(a.reference_range_low))
      ? Number(a.reference_range_low)
      : null;
  const backendHigh =
    a?.reference_range_high != null && Number.isFinite(Number(a.reference_range_high))
      ? Number(a.reference_range_high)
      : null;
  const hasBackendRange = backendLow !== null && backendHigh !== null && backendHigh > backendLow;

  const low = hasBackendRange ? backendLow : spec ? spec.low : backendLow;
  const high = hasBackendRange ? backendHigh : spec ? spec.high : backendHigh;
  const hasEffectiveRange = low !== null && high !== null && high > low;

  const backendUnit = typeof a?.unit === 'string' ? a.unit.trim() : '';
  const unit = backendUnit || spec?.unit || '';

  const rawFlag = String(a?.flag || '').toLowerCase();
  let flag: 'normal' | 'high' | 'low' = 'normal';

  if (hasEffectiveRange && Number.isFinite(value)) {
    if (value > high!) {
      flag = 'high';
    } else if (value < low!) {
      flag = 'low';
    } else if (hasBackendRange && (rawFlag === 'high' || rawFlag === 'elevated' || rawFlag === 'low')) {
      flag = rawFlag === 'low' ? 'low' : 'high';
    } else {
      flag = 'normal';
    }
  } else if (rawFlag === 'high' || rawFlag === 'elevated' || rawFlag === 'critical') {
    flag = 'high';
  } else if (rawFlag === 'low') {
    flag = 'low';
  }

  return {
    id: String(a?.id || fallbackKey),
    rawName,
    canonicalName,
    value,
    unit,
    low,
    high,
    flag,
    isAbnormal: flag !== 'normal',
  };
}

function formatReportDate(raw?: string | null): string {
  if (!raw) return 'Date pending';
  const iso = String(raw).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return String(raw);
}

function formatStrawStage(stage?: string | null): string {
  if (!stage) return '';
  return stage
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatCompactValue(val: number): string {
  if (!Number.isFinite(val)) return '—';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
}

export const DiagnosticsHub: React.FC<DiagnosticsHubProps> = ({
  patients = [],
  patientsLoading = false,
  onLabVerified,
  onMutated,
  onSelectPatient,
}) => {
  const [prefs, updatePrefs] = useDoctorPreferences();
  const toast = useToast();

  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'flagged' | 'pending'>('all');
  const [selectedAnalyte, setSelectedAnalyte] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [verifyingReportId, setVerifyingReportId] = useState<string | null>(null);
  const [labEntries, setLabEntries] = useState<PatientLabEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Biomarker watchlist rail: right-edge scroll fade is only shown while chips remain off-screen
  const chipRailRef = useRef<HTMLDivElement | null>(null);
  const [canScrollChipsRight, setCanScrollChipsRight] = useState(false);
  const updateChipRailCue = useCallback(() => {
    const el = chipRailRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollChipsRight(maxScrollLeft > 4 && el.scrollLeft < maxScrollLeft - 4);
  }, []);

  useEffect(() => {
    let active = true;
    const loadAllLabs = async () => {
      if (patients.length === 0) {
        setLabEntries([]);
        setIsLoading(patientsLoading);
        return;
      }
      setIsLoading(true);
      try {
        const results = await Promise.all(
          patients.map(async (p) => {
            const pid = p.patient_id || p.id;
            const reports = await api.listLabReports(pid).catch(() => []);
            return (reports || []).map((report: any) => ({
              patientId: pid,
              patientName: p.full_name || 'Patient',
              strawStage: p.straw_stage || '',
              report,
            }));
          })
        );
        if (active) {
          const flat = results.flat().sort((a, b) =>
            String(b.report.report_date || b.report.created_at || '').localeCompare(
              String(a.report.report_date || a.report.created_at || '')
            )
          );
          setLabEntries(flat);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    loadAllLabs();
    return () => {
      active = false;
    };
  }, [patients, patientsLoading]);

  const enrichedEntries = useMemo<EnrichedLabEntry[]>(() => {
    return labEntries.map((entry) => {
      const resolvedAnalytes = (entry.report.analytes || []).map((a: any, idx: number) =>
        resolveAnalyte(a, `${entry.report.id}-${idx}`)
      );
      const abnormalAnalytes = resolvedAnalytes.filter((a: ResolvedAnalyte) => a.isAbnormal);
      const optimalAnalytes = resolvedAnalytes.filter((a: ResolvedAnalyte) => !a.isAbnormal);
      return {
        ...entry,
        isVerified: entry.report.status === 'verified',
        resolvedAnalytes,
        abnormalAnalytes,
        optimalAnalytes,
      };
    });
  }, [labEntries]);

  const totalPanels = enrichedEntries.length;
  const flaggedCount = useMemo(
    () => enrichedEntries.filter((e) => e.abnormalAnalytes.length > 0).length,
    [enrichedEntries]
  );
  const pendingCount = useMemo(
    () => enrichedEntries.filter((e) => !e.isVerified).length,
    [enrichedEntries]
  );
  const verifiedCount = totalPanels - pendingCount;
  const verifiedPct = totalPanels > 0 ? Math.round((verifiedCount / totalPanels) * 100) : 0;

  const { watchlist, totalAbnormalCount } = useMemo(() => {
    const map = new Map<string, { highCount: number; lowCount: number }>();
    let totalAbn = 0;

    for (const entry of enrichedEntries) {
      for (const analyte of entry.resolvedAnalytes) {
        if (!analyte.isAbnormal) continue;
        totalAbn += 1;
        const current = map.get(analyte.canonicalName) || { highCount: 0, lowCount: 0 };
        if (analyte.flag === 'high') current.highCount += 1;
        if (analyte.flag === 'low') current.lowCount += 1;
        map.set(analyte.canonicalName, current);
      }
    }

    const items: WatchlistItem[] = Array.from(map.entries())
      .map(([canonicalName, stats]) => ({
        canonicalName,
        highCount: stats.highCount,
        lowCount: stats.lowCount,
        totalAbnormal: stats.highCount + stats.lowCount,
      }))
      .sort(
        (a, b) =>
          b.totalAbnormal - a.totalAbnormal || a.canonicalName.localeCompare(b.canonicalName)
      );

    return {
      watchlist: items,
      totalAbnormalCount: totalAbn,
    };
  }, [enrichedEntries]);

  // (Re)measure the watchlist rail whenever its chips change
  useEffect(() => {
    const el = chipRailRef.current;
    updateChipRailCue();
    if (!el) return;
    const onScroll = () => updateChipRailCue();
    el.addEventListener('scroll', onScroll, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateChipRailCue());
      resizeObserver.observe(el);
    }
    window.addEventListener('resize', updateChipRailCue);
    return () => {
      el.removeEventListener('scroll', onScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateChipRailCue);
    };
  }, [updateChipRailCue, watchlist, isLoading]);

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedEntries.filter((entry) => {
      if (statusFilter === 'flagged' && entry.abnormalAnalytes.length === 0) return false;
      if (statusFilter === 'pending' && entry.isVerified) return false;
      if (
        selectedAnalyte &&
        !entry.abnormalAnalytes.some((a) => a.canonicalName === selectedAnalyte)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        entry.patientName.toLowerCase().includes(q) ||
        String(entry.report.file_name || '')
          .toLowerCase()
          .includes(q) ||
        entry.resolvedAnalytes.some(
          (a) =>
            a.rawName.toLowerCase().includes(q) ||
            a.canonicalName.toLowerCase().includes(q)
        )
      );
    });
  }, [enrichedEntries, searchTerm, statusFilter, selectedAnalyte]);

  const selectedEntry = useMemo(
    () => enrichedEntries.find((e) => e.report.id === selectedReportId) || null,
    [enrichedEntries, selectedReportId]
  );

  const hasActiveFilters = Boolean(searchTerm.trim() || statusFilter !== 'all' || selectedAnalyte);

  const resetAllFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setSelectedAnalyte(null);
  };

  const handleToggleUnitSystem = () => {
    const nextUnit = prefs.labUnitSystem === 'si' ? 'conventional' : 'si';
    updatePrefs({ labUnitSystem: nextUnit });
  };

  const handleVerifyPanel = useCallback(
    async (entry: EnrichedLabEntry) => {
      if (!entry || entry.isVerified || verifyingReportId) return;
      const reportId = entry.report.id;
      setVerifyingReportId(reportId);
      try {
        const rawAnalytes = Array.isArray(entry.report.analytes) ? entry.report.analytes : [];
        const verifiedAnalytes =
          rawAnalytes.length > 0
            ? rawAnalytes.map((a: any) => ({
                analyte_name: String(a.analyte_name || 'Biomarker'),
                numeric_value: Number.isFinite(Number(a.numeric_value))
                  ? Number(a.numeric_value)
                  : 0,
                unit: typeof a.unit === 'string' ? a.unit : '',
                reference_range_low:
                  a.reference_range_low != null && Number.isFinite(Number(a.reference_range_low))
                    ? Number(a.reference_range_low)
                    : null,
                reference_range_high:
                  a.reference_range_high != null && Number.isFinite(Number(a.reference_range_high))
                    ? Number(a.reference_range_high)
                    : null,
                flag: a.flag || 'normal',
              }))
            : entry.resolvedAnalytes.map((a) => ({
                analyte_name: a.rawName,
                numeric_value: Number.isFinite(a.value) ? a.value : 0,
                unit: a.unit,
                reference_range_low: a.low,
                reference_range_high: a.high,
                flag: a.flag,
              }));

        await api.verifyLabReport(reportId, verifiedAnalytes);

        setLabEntries((prev) =>
          prev.map((item) =>
            item.report.id === reportId
              ? {
                  ...item,
                  report: {
                    ...item.report,
                    status: 'verified',
                    analytes: (item.report.analytes || []).map((a: any) => ({
                      ...a,
                      is_verified_by_user: true,
                    })),
                  },
                }
              : item
          )
        );
        toast.success('Lab panel verified');
        (onLabVerified || onMutated)?.();
      } catch (err: any) {
        toast.error(
          'Unable to verify lab panel',
          err?.message || 'Please check permissions and try again.'
        );
      } finally {
        setVerifyingReportId(null);
      }
    },
    [toast, verifyingReportId, onLabVerified, onMutated]
  );

  const sortAbnormalForDisplay = (analytes: ResolvedAnalyte[]) =>
    [...analytes].sort((a, b) => {
      const aSelected = selectedAnalyte && a.canonicalName === selectedAnalyte ? 1 : 0;
      const bSelected = selectedAnalyte && b.canonicalName === selectedAnalyte ? 1 : 0;
      if (aSelected !== bSelected) return bSelected - aSelected;
      return a.canonicalName.localeCompare(b.canonicalName);
    });

  return (
    <div className="space-y-5 w-full">
      {/* Open-Canvas Header */}
      <OpenCanvasHeader
        title="Labs & Diagnostics"
        meta={
          !isLoading && (
            <span className="text-[13px] text-[var(--text-muted)] tabular-nums">
              {totalPanels} {totalPanels === 1 ? 'panel' : 'panels'} · {verifiedPct}% verified ·{' '}
              {totalAbnormalCount} flagged
            </span>
          )
        }
        actions={
          // Mobile always renders the clean Cards/Ledger view — the switcher is desktop/tablet only
          <div className="hidden md:inline-flex">
            <SegmentedControl<'table' | 'cards'>
              size="sm"
              ariaLabel="Switch diagnostics layout view"
              value={viewMode}
              onChange={setViewMode}
              options={[
                {
                  value: 'table',
                  label: 'Table',
                  icon: <Table2 className="w-3.5 h-3.5" />,
                },
                {
                  value: 'cards',
                  label: 'Cards',
                  icon: <LayoutGrid className="w-3.5 h-3.5" />,
                },
              ]}
            />
          </div>
        }
      />

      {isLoading ? (
        <div className="space-y-5">
          {/* Command Strip Skeleton */}
          <div className="mc-studio-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center gap-4">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-8 w-24" />
              <div className="flex items-center gap-2 flex-1">
                <Skeleton className="h-7 w-14 rounded-full" />
                <Skeleton className="h-7 w-20 rounded-full" />
                <Skeleton className="h-7 w-24 rounded-full" />
                <Skeleton className="h-7 w-20 rounded-full" />
              </div>
            </div>
            <div className="pt-3.5 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
              <Skeleton className="h-9 w-72 rounded-full" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-9 w-64 rounded-full" />
                <Skeleton className="h-9 w-20 rounded-full" />
              </div>
            </div>
          </div>

          {/* Ledger Table Skeleton */}
          <div className="mc-studio-card overflow-hidden">
            <div className="px-5 py-3 bg-[var(--surface-tint)] border-b border-[var(--border-hairline)]">
              <Skeleton className="h-3.5 w-80" />
            </div>
            <div className="divide-y divide-[var(--border-hairline)]">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="w-8 h-8 rounded-full" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                  <Skeleton className="h-4 w-44 hidden sm:block" />
                  <div className="flex items-center gap-1.5">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Sleek Compact Command Strip */}
          <section
            aria-label="Diagnostics Summary and Filters"
            className="mc-studio-card p-4 sm:p-5 space-y-3.5"
          >
            {/* Row 1: Compact Cohort Metrics Inline + Single-Row Scrollable Watchlist Ribbon */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-3.5 lg:gap-5">
              {/* Inline Cohort Summary Metrics — compact single row on phones (no wrapped orphan dividers) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0 sm:gap-x-5">
                <div className="flex items-baseline gap-2">
                  <span className="font-sans text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none tabular-nums">
                    <AnimatedNumber value={totalPanels} />
                  </span>
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)]">
                    <span className="sm:hidden">Panels</span>
                    <span className="hidden sm:inline">Total Panels</span>
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block w-px h-5 bg-[var(--border-hairline)]"
                />

                <div className="flex items-center gap-2.5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-sans text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none tabular-nums">
                      <AnimatedNumber value={verifiedPct} suffix="%" />
                    </span>
                    <span className="text-[11.5px] font-medium text-[var(--text-muted)]">
                      Verified
                    </span>
                  </div>
                  <HatchedProgressBar
                    valuePct={verifiedPct}
                    heightClassName="h-2"
                    tone={verifiedPct === 100 ? 'primary' : 'caution'}
                    className="hidden sm:block w-20"
                    ariaLabel="Verified lab panels percentage"
                  />
                </div>

                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block w-px h-5 bg-[var(--border-hairline)]"
                />

                <div className="flex items-baseline gap-2">
                  <span
                    className={`font-sans text-[20px] font-semibold tracking-[-0.02em] leading-none tabular-nums ${
                      totalAbnormalCount > 0
                        ? 'text-[var(--blush-text)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <AnimatedNumber value={totalAbnormalCount} />
                  </span>
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)]">
                    <span className="sm:hidden">Flagged</span>
                    <span className="hidden sm:inline">Flagged Readings</span>
                  </span>
                </div>
              </div>

              <span
                aria-hidden="true"
                className="hidden lg:block w-px h-6 bg-[var(--border-hairline)] shrink-0"
              />

              {/* Single-Row Horizontally Scrollable Biomarker Watchlist Ribbon (+ right scroll-fade cue) */}
              <div className="relative flex-1 min-w-0">
                <div
                  ref={chipRailRef}
                  role="group"
                  aria-label="Filter by abnormal biomarker"
                  className="flex items-center flex-nowrap gap-1.5 overflow-x-auto scrollbar-none py-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={selectedAnalyte === null}
                    onClick={() => setSelectedAnalyte(null)}
                    className={`mc-press shrink-0 whitespace-nowrap min-h-[36px] px-3 py-1 rounded-full text-[12px] font-semibold border inline-flex items-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                      selectedAnalyte === null
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                        : 'bg-[var(--surface-tint)] hover:bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    All
                  </button>

                  {watchlist.length > 0 ? (
                    watchlist.map((item) => {
                      const isActive = selectedAnalyte === item.canonicalName;
                      const dirSummary =
                        item.highCount > 0 && item.lowCount > 0
                          ? `${item.highCount}↑ ${item.lowCount}↓`
                          : item.highCount > 0
                          ? `${item.highCount}↑`
                          : `${item.lowCount}↓`;

                      return (
                        <button
                          key={item.canonicalName}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() =>
                            setSelectedAnalyte((prev) =>
                              prev === item.canonicalName ? null : item.canonicalName
                            )
                          }
                          className={`mc-press shrink-0 whitespace-nowrap min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer tabular-nums focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                            isActive
                              ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                              : 'bg-[var(--blush-fill)] text-[var(--blush-text)] border-[var(--urgent-border)] hover:opacity-90'
                          }`}
                        >
                          <span>{item.canonicalName}</span>
                          <span className="opacity-85">{dirSummary}</span>
                          {isActive && <X className="w-3 h-3 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })
                  ) : (
                    <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-full text-[12px] font-medium bg-[var(--accent-wash)] text-[var(--sage-text)] border border-[var(--accent-border)]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      <span>All biomarkers within range</span>
                    </span>
                  )}
                </div>

                {canScrollChipsRight && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-10 z-10"
                    style={{
                      background: 'linear-gradient(to left, var(--card-bg) 12%, transparent 100%)',
                    }}
                  />
                )}
              </div>
            </div>

            {/* Row 2: stacked on phones & 768px tablets so the 3-tab filter never clips */}
            <div className="pt-3.5 border-t border-[var(--border-hairline)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0 max-w-full">
                <SegmentedControl<'all' | 'flagged' | 'pending'>
                  size="sm"
                  ariaLabel="Filter laboratory reports"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { value: 'all', label: 'All Reports', badge: totalPanels },
                    { value: 'flagged', label: 'Out of Range', badge: flaggedCount },
                    { value: 'pending', label: 'Pending Review', badge: pendingCount },
                  ]}
                />
              </div>

              <div className="flex items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 min-w-0 lg:w-60 xl:w-72">
                  <Search
                    className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    aria-label="Search patient, panel, or analyte"
                    placeholder="Search patient, panel, or analyte…"
                    className="w-full min-h-[40px] md:min-h-0 md:h-9 pl-9 pr-8 rounded-full bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus-visible:border-[var(--accent-border)] transition-colors"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      aria-label="Clear search"
                      className="absolute right-1 md:right-2.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] md:min-w-0 md:min-h-0 inline-flex items-center justify-center p-0.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleToggleUnitSystem}
                  title="Toggle lab display units (synced with Doctor Settings)"
                  aria-label={`Laboratory units: ${
                    prefs.labUnitSystem === 'si' ? 'SI' : 'US Conventional'
                  }. Click to switch.`}
                  className="mc-press min-h-[40px] md:min-h-0 md:h-9 px-3 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--accent-wash)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[11.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)] inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  <SlidersHorizontal className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                  <span>{prefs.labUnitSystem === 'si' ? 'SI' : 'US'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Empty State or Ledger / Cards Content */}
          {filteredEntries.length === 0 ? (
            <div className="mc-studio-card p-6">
              <EmptyState
                icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
                title={
                  hasActiveFilters
                    ? 'No matching laboratory panels'
                    : 'No laboratory reports on file'
                }
                description={
                  hasActiveFilters
                    ? 'Try clearing your biomarker filter or adjusting the search query to see more patient panels.'
                    : 'Uploaded hormone, thyroid, and metabolic panels from linked patients will appear here.'
                }
                action={
                  hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="mc-press h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    >
                      Reset filters
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <PageTransitionContainer pageKey={viewMode}>
            {viewMode === 'table' ? (
            /* Default View: Clean Clinical Ledger Table */
            <div className="mc-studio-card overflow-hidden">
              {/* Desktop / Tablet Ledger Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--surface-tint)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      <th className="py-3 pl-5 pr-3 font-semibold">Patient</th>
                      <th className="py-3 px-3 font-semibold">Panel &amp; Date</th>
                      <th className="py-3 px-3 font-semibold">Flagged Markers</th>
                      <th className="py-3 px-3 font-semibold">Status</th>
                      <th className="py-3 pl-3 pr-5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {filteredEntries.map((entry) => {
                      const {
                        patientId,
                        patientName,
                        strawStage,
                        report,
                        isVerified,
                        abnormalAnalytes,
                        optimalAnalytes,
                      } = entry;
                      const stageLabel = formatStrawStage(strawStage);
                      const sortedAbnormal = sortAbnormalForDisplay(abnormalAnalytes);
                      const visibleChips = sortedAbnormal.slice(0, 3);
                      const extraFlaggedCount = Math.max(0, sortedAbnormal.length - 3);

                      return (
                        <tr
                          key={report.id}
                          onClick={() => setSelectedReportId(report.id)}
                          className="h-[60px] hover:bg-[var(--surface-tint)] transition-colors cursor-pointer group"
                        >
                          {/* Patient */}
                          <td className="py-2.5 pl-5 pr-3 align-middle">
                            <div className="flex items-center gap-2.5 min-w-[160px]">
                              <MonogramAvatar name={patientName} size="sm" />
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                                  {patientName}
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                                  {stageLabel || 'Stage unspecified'}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Panel & Date */}
                          <td className="py-2.5 px-3 align-middle">
                            <div className="min-w-[150px] max-w-[230px]">
                              <div
                                title={report.file_name || 'Biochemical Lab Panel'}
                                className="text-[13px] font-medium text-[var(--text-primary)] truncate"
                              >
                                {report.file_name || 'Biochemical Lab Panel'}
                              </div>
                              <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                                {formatReportDate(report.report_date || report.created_at)}
                              </div>
                            </div>
                          </td>

                          {/* Flagged Markers */}
                          <td className="py-2.5 px-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {visibleChips.length > 0 ? (
                                <>
                                  {visibleChips.map((analyte) => {
                                    const conv = convertBiomarkerReading(
                                      analyte.rawName,
                                      analyte.value,
                                      analyte.unit,
                                      analyte.low,
                                      analyte.high,
                                      prefs.labUnitSystem
                                    );
                                    const arrow = analyte.flag === 'high' ? '↑' : '↓';
                                    return (
                                      <span
                                        key={analyte.id}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[var(--urgent-border)] tabular-nums whitespace-nowrap"
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)] shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>
                                          {analyte.canonicalName} {formatCompactValue(conv.value)}{' '}
                                          {arrow}
                                        </span>
                                      </span>
                                    );
                                  })}
                                  {extraFlaggedCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-hairline)] tabular-nums whitespace-nowrap">
                                      +{extraFlaggedCount}
                                    </span>
                                  )}
                                  {optimalAnalytes.length > 0 && (
                                    <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums whitespace-nowrap ml-0.5">
                                      {optimalAnalytes.length} optimal
                                    </span>
                                  )}
                                </>
                              ) : optimalAnalytes.length > 0 ? (
                                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--sage-text)] tabular-nums whitespace-nowrap">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-[var(--sage-strong)] shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>All {optimalAnalytes.length} optimal</span>
                                </span>
                              ) : (
                                <span className="text-[12px] text-[var(--text-muted)]">
                                  No analytes extracted
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                            <StatusPill tone={isVerified ? 'positive' : 'caution'} dot>
                              {isVerified ? 'Verified' : 'Pending Review'}
                            </StatusPill>
                          </td>

                          {/* Actions */}
                          <td
                            className="py-2.5 pl-3 pr-5 align-middle text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedReportId(report.id)}
                                className="mc-press min-h-[38px] inline-flex items-center px-3 rounded-full text-[12px] font-semibold bg-[var(--accent-wash)] hover:bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectPatient(patientId)}
                                aria-label={`Open ${patientName}'s chart`}
                                className="mc-press min-h-[38px] inline-flex items-center gap-1 px-2.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--surface-secondary)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              >
                                <span>Chart</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Ledger List */}
              <div className="md:hidden divide-y divide-[var(--border-hairline)]">
                {filteredEntries.map((entry) => {
                  const {
                    patientId,
                    patientName,
                    strawStage,
                    report,
                    isVerified,
                    abnormalAnalytes,
                    optimalAnalytes,
                  } = entry;
                  const stageLabel = formatStrawStage(strawStage);
                  const sortedAbnormal = sortAbnormalForDisplay(abnormalAnalytes);
                  const visibleChips = sortedAbnormal.slice(0, 3);
                  const extraFlaggedCount = Math.max(0, sortedAbnormal.length - 3);

                  return (
                    <div
                      key={report.id}
                      onClick={() => setSelectedReportId(report.id)}
                      className="p-4 space-y-2.5 hover:bg-[var(--surface-tint)] transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MonogramAvatar name={patientName} size="sm" />
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                              {patientName}
                            </p>
                            <p className="text-[11.5px] text-[var(--text-muted)] truncate tabular-nums">
                              {report.file_name || 'Biochemical Lab Panel'} ·{' '}
                              {formatReportDate(report.report_date || report.created_at)}
                              {stageLabel ? ` · ${stageLabel}` : ''}
                            </p>
                          </div>
                        </div>
                        <StatusPill tone={isVerified ? 'positive' : 'caution'} dot>
                          {isVerified ? 'Verified' : 'Pending'}
                        </StatusPill>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {visibleChips.length > 0 ? (
                          <>
                            {visibleChips.map((analyte) => {
                              const conv = convertBiomarkerReading(
                                analyte.rawName,
                                analyte.value,
                                analyte.unit,
                                analyte.low,
                                analyte.high,
                                prefs.labUnitSystem
                              );
                              return (
                                <span
                                  key={analyte.id}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[var(--urgent-border)] tabular-nums"
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)] shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {analyte.canonicalName} {formatCompactValue(conv.value)}{' '}
                                    {analyte.flag === 'high' ? '↑' : '↓'}
                                  </span>
                                </span>
                              );
                            })}
                            {extraFlaggedCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                                +{extraFlaggedCount}
                              </span>
                            )}
                            {optimalAnalytes.length > 0 && (
                              <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                                {optimalAnalytes.length} optimal
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[12px] text-[var(--sage-text)] font-medium">
                            {optimalAnalytes.length > 0
                              ? `All ${optimalAnalytes.length} optimal`
                              : 'No analytes extracted'}
                          </span>
                        )}
                      </div>

                      <div
                        className="flex items-center justify-end gap-2 pt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedReportId(report.id)}
                          className="mc-press min-h-[38px] inline-flex items-center px-3 rounded-full text-[12px] font-semibold bg-[var(--accent-wash)] text-[var(--primary)] border border-[var(--accent-border)] cursor-pointer"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectPatient(patientId)}
                          aria-label={`Open ${patientName}'s chart`}
                          className="mc-press min-h-[38px] inline-flex items-center gap-1 px-2.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                        >
                          <span>Chart</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Optional Cards View: Refined 2-Col Flagged-Only Cards */
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mc-stagger">
              {filteredEntries.map((entry) => {
                const {
                  patientId,
                  patientName,
                  strawStage,
                  report,
                  isVerified,
                  resolvedAnalytes,
                  abnormalAnalytes,
                  optimalAnalytes,
                } = entry;
                const stageLabel = formatStrawStage(strawStage);
                const sortedAbnormal = sortAbnormalForDisplay(abnormalAnalytes);
                const visibleFlagged = sortedAbnormal.slice(0, 4);
                const overflowFlagged = Math.max(0, sortedAbnormal.length - 4);

                const optimalSummaryParts = optimalAnalytes.slice(0, 3).map((a) => {
                  const conv = convertBiomarkerReading(
                    a.rawName,
                    a.value,
                    a.unit,
                    a.low,
                    a.high,
                    prefs.labUnitSystem
                  );
                  return `${a.canonicalName} ${formatCompactValue(conv.value)}`;
                });
                const optimalOverflow = Math.max(0, optimalAnalytes.length - 3);

                return (
                  <article
                    key={report.id}
                    className="mc-studio-card p-5 flex flex-col justify-between gap-3.5"
                  >
                    <div className="space-y-3">
                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MonogramAvatar name={patientName} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <h3 className="font-sans text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
                                {patientName}
                              </h3>
                              {stageLabel && (
                                <span className="hidden sm:inline-block text-[11.5px] text-[var(--text-muted)] truncate">
                                  · {stageLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-[11.5px] text-[var(--text-muted)] truncate tabular-nums">
                              {report.file_name || 'Biochemical Lab Panel'} ·{' '}
                              {formatReportDate(report.report_date || report.created_at)}
                            </p>
                          </div>
                        </div>

                        <StatusPill tone={isVerified ? 'positive' : 'caution'} dot>
                          {isVerified ? 'Verified' : 'Pending Review'}
                        </StatusPill>
                      </div>

                      {/* Flagged Analytes Only via Streamlined 2-Row BiomarkerRangeBar */}
                      {visibleFlagged.length > 0 ? (
                        <div className="divide-y divide-[var(--border-hairline)]">
                          {visibleFlagged.map((analyte) => (
                            <BiomarkerRangeBar
                              key={analyte.id}
                              variant="inline"
                              unitSystem={prefs.labUnitSystem}
                              name={analyte.rawName}
                              value={analyte.value}
                              unit={analyte.unit}
                              low={analyte.low}
                              high={analyte.high}
                              flag={analyte.flag}
                            />
                          ))}
                          {overflowFlagged > 0 && (
                            <p className="pt-2 text-[11.5px] font-medium text-[var(--blush-text)] tabular-nums">
                              +{overflowFlagged} additional flagged{' '}
                              {overflowFlagged === 1 ? 'marker' : 'markers'} in inspector
                            </p>
                          )}
                        </div>
                      ) : optimalAnalytes.length > 0 ? (
                        <div className="rounded-2xl bg-[var(--accent-wash)] border border-[var(--accent-border)] px-3.5 py-2.5 flex items-center gap-2 text-[12.5px] text-[var(--sage-text)]">
                          <CheckCircle2
                            className="w-4 h-4 text-[var(--primary)] shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            All {optimalAnalytes.length}{' '}
                            {optimalAnalytes.length === 1 ? 'marker' : 'markers'} within clinical
                            reference range
                          </span>
                        </div>
                      ) : (
                        <p className="text-[12.5px] text-[var(--text-muted)] py-1">
                          No extracted analytes recorded on this panel yet.
                        </p>
                      )}
                    </div>

                    {/* Clean Single-Line Optimal Footer + Inspect All Trigger */}
                    <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
                      <span
                        title={
                          optimalAnalytes.length > 0
                            ? `Optimal: ${optimalAnalytes
                                .map((a) => {
                                  const conv = convertBiomarkerReading(
                                    a.rawName,
                                    a.value,
                                    a.unit,
                                    a.low,
                                    a.high,
                                    prefs.labUnitSystem
                                  );
                                  return `${a.canonicalName} ${formatCompactValue(conv.value)}`;
                                })
                                .join(' · ')}`
                            : undefined
                        }
                        className="text-[11.5px] text-[var(--text-muted)] truncate tabular-nums min-w-0"
                      >
                        {optimalAnalytes.length > 0 ? (
                          <>
                            <span className="font-semibold text-[var(--text-secondary)]">
                              Optimal:
                            </span>{' '}
                            {optimalSummaryParts.join(' · ')}
                            {optimalOverflow > 0 ? ` · +${optimalOverflow}` : ''}
                          </>
                        ) : (
                          `${resolvedAnalytes.length} ${
                            resolvedAnalytes.length === 1 ? 'marker' : 'markers'
                          } on panel`
                        )}
                      </span>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectPatient(patientId)}
                          aria-label={`Open ${patientName}'s chart`}
                          className="min-h-[38px] inline-flex items-center gap-1 px-2.5 rounded-full text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                        >
                          <span>Chart</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedReportId(report.id)}
                          className="mc-press min-h-[38px] inline-flex items-center gap-1 px-3 text-[12px] font-semibold text-[var(--primary)] hover:opacity-80 transition-opacity cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] rounded-full"
                        >
                          <span>Inspect All</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            )}
            </PageTransitionContainer>
          )}
        </>
      )}

      {/* Slide-Over Lab Panel Inspector Drawer */}
      <SlideDrawer
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedReportId(null)}
        widthClassName="sm:max-w-lg"
        title={selectedEntry ? selectedEntry.patientName : 'Lab Panel Inspector'}
        subtitle={
          selectedEntry
            ? `${selectedEntry.report.file_name || 'Biochemical Lab Panel'} · ${formatReportDate(
                selectedEntry.report.report_date || selectedEntry.report.created_at
              )}`
            : undefined
        }
        badge={
          selectedEntry ? (
            <StatusPill tone={selectedEntry.isVerified ? 'positive' : 'caution'} dot>
              {selectedEntry.isVerified ? 'Verified' : 'Pending Review'}
            </StatusPill>
          ) : undefined
        }
        footer={
          selectedEntry ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {selectedEntry.report.status !== 'verified' ? (
                <button
                  type="button"
                  disabled={verifyingReportId === selectedEntry.report.id}
                  onClick={() => handleVerifyPanel(selectedEntry)}
                  className="mc-press inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-[var(--sage-fill)] hover:bg-[var(--accent-soft)] text-[var(--sage-text)] border border-[var(--accent-border)] text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  {verifyingReportId === selectedEntry.report.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {verifyingReportId === selectedEntry.report.id
                      ? 'Verifying…'
                      : 'Mark Verified'}
                  </span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--sage-text)]">
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                  <span>Verified panel</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  const pid = selectedEntry.patientId;
                  setSelectedReportId(null);
                  onSelectPatient(pid);
                }}
                className="mc-press inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold shadow-warm-xs transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <span>Open Full Chart</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : undefined
        }
      >
        {selectedEntry && (
          <div className="space-y-5">
            {/* Patient Header Block */}
            <div className="rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MonogramAvatar name={selectedEntry.patientName} size="md" />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                    {selectedEntry.patientName}
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)] truncate">
                    {formatStrawStage(selectedEntry.strawStage) || 'STRAW+10 stage unspecified'}
                  </p>
                  <p className="text-[11.5px] text-[var(--text-muted)] truncate tabular-nums mt-0.5">
                    {selectedEntry.report.file_name || 'Biochemical Lab Panel'} ·{' '}
                    {formatReportDate(
                      selectedEntry.report.report_date || selectedEntry.report.created_at
                    )}
                  </p>
                </div>
              </div>

              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-secondary)] shrink-0">
                {prefs.labUnitSystem === 'si' ? 'SI Units' : 'US Units'}
              </span>
            </div>

            {/* Compact Panel Telemetry Counters */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] px-3 py-2.5">
                <div className="text-[18px] font-semibold text-[var(--text-primary)] leading-tight tabular-nums">
                  {selectedEntry.resolvedAnalytes.length}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">Total markers</div>
              </div>
              <div
                className={`rounded-2xl border px-3 py-2.5 ${
                  selectedEntry.abnormalAnalytes.length > 0
                    ? 'bg-[var(--blush-fill)] border-[var(--urgent-border)]'
                    : 'bg-[var(--surface-tint)] border-[var(--border-hairline)]'
                }`}
              >
                <div
                  className={`text-[18px] font-semibold leading-tight tabular-nums ${
                    selectedEntry.abnormalAnalytes.length > 0
                      ? 'text-[var(--blush-text)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {selectedEntry.abnormalAnalytes.length}
                </div>
                <div
                  className={`text-[11px] ${
                    selectedEntry.abnormalAnalytes.length > 0
                      ? 'text-[var(--blush-text)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Out of range
                </div>
              </div>
              <div className="rounded-2xl bg-[var(--accent-wash)] border border-[var(--accent-border)] px-3 py-2.5">
                <div className="text-[18px] font-semibold text-[var(--sage-text)] leading-tight tabular-nums">
                  {selectedEntry.optimalAnalytes.length}
                </div>
                <div className="text-[11px] text-[var(--sage-text)]">Within range</div>
              </div>
            </div>

            {/* Full Analytes List */}
            {selectedEntry.resolvedAnalytes.length === 0 ? (
              <EmptyState
                compact
                icon={<FlaskConical className="w-5 h-5" aria-hidden="true" />}
                title="No analytes recorded"
                description="This laboratory upload does not contain individual extracted biomarker rows yet."
              />
            ) : (
              <div className="space-y-4">
                {selectedEntry.abnormalAnalytes.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--blush-text)] px-1">
                      Out of Range ({selectedEntry.abnormalAnalytes.length})
                    </h3>
                    <div className="rounded-2xl bg-[var(--card-bg)] border border-[var(--urgent-border)] px-4 divide-y divide-[var(--border-hairline)]">
                      {sortAbnormalForDisplay(selectedEntry.abnormalAnalytes).map((analyte) => (
                        <BiomarkerRangeBar
                          key={analyte.id}
                          variant="inline"
                          unitSystem={prefs.labUnitSystem}
                          name={analyte.rawName}
                          value={analyte.value}
                          unit={analyte.unit}
                          low={analyte.low}
                          high={analyte.high}
                          flag={analyte.flag}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {selectedEntry.optimalAnalytes.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] px-1">
                      Within Reference Range ({selectedEntry.optimalAnalytes.length})
                    </h3>
                    <div className="rounded-2xl bg-[var(--card-bg)] border border-[var(--border-hairline)] px-4 divide-y divide-[var(--border-hairline)]">
                      {[...selectedEntry.optimalAnalytes]
                        .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName))
                        .map((analyte) => (
                          <BiomarkerRangeBar
                            key={analyte.id}
                            variant="inline"
                            unitSystem={prefs.labUnitSystem}
                            name={analyte.rawName}
                            value={analyte.value}
                            unit={analyte.unit}
                            low={analyte.low}
                            high={analyte.high}
                            flag={analyte.flag}
                          />
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
