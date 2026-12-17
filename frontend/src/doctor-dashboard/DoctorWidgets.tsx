import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
} from 'recharts';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  Clock,
  Video,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { OVERVIEW_COLORS } from '../theme/overviewTokens';
import {
  AnimatedNumber,
  BotanicalGoalCelebration,
  NumberOdometer,
  AvatarFanOut,
  HatchedProgressBar,
  RadialArcGauge,
  MiniSparkline,
  BotanicalWatermark,
  MiniWeekStrip,
  BotanicalBarChart,
  MonogramAvatar,
  SegmentedControl,
  StatusPill,
  MENO_TOOLTIP_CONTENT_STYLE,
  MENO_TOOLTIP_LABEL_STYLE,
  MENO_TOOLTIP_ITEM_STYLE,
  MENO_GRID_PROPS,
  MENO_AXIS_TICK,
  type BotanicalBarDatum,
  type HatchedTone,
} from '../components/shared';
import type { DashboardComponentSize } from '../dashboard/types';
import {
  DoctorWidgetSurface,
  DoctorWidgetHeader,
  DoctorWidgetActionLink,
  resolveWidgetFinish,
} from './DoctorWidgetPrimitives';

export interface DoctorDrillDown {
  tab: 'patients' | 'consultations' | 'diagnostics' | 'messages' | 'overview';
  stage?: string;
  priority?: 'all' | 'attention' | 'stable';
  ageBand?: string;
  consultFilter?: 'all' | 'today' | 'upcoming' | 'past_due' | 'completed' | 'cancelled';
}

export interface DoctorWidgetRenderProps {
  widgetId: string;
  ctx?: any;
  defaultQueueTab?: 'pending' | 'urgent';
  data: any;
  patients: any[];
  alerts: any[];
  appointments: any[];
  activityFeed: any[];
  patientNameMap: Record<string, string>;
  size?: DashboardComponentSize;
  widthUnits?: number;
  heightUnits?: number;
  appearance?: Record<string, any>;
  onDrillDown: (target: DoctorDrillDown) => void;
  onSelectPatient: (patientId: string) => void;
  onInspectAlert: (alert: any) => void;
  onScheduleMeeting?: () => void;
}

const PALETTE = [
  OVERVIEW_COLORS.sageStrong,
  OVERVIEW_COLORS.powderBlueStrong,
  OVERVIEW_COLORS.peachAccent,
  OVERVIEW_COLORS.lavenderStrong,
  OVERVIEW_COLORS.butterStrong,
  OVERVIEW_COLORS.blushStrong,
];

const CLINICAL_STATUS_COLORS: Record<string, string> = {
  Stable: OVERVIEW_COLORS.sageStrong,
  Low: OVERVIEW_COLORS.powderBlueStrong,
  Moderate: OVERVIEW_COLORS.butterStrong,
  High: OVERVIEW_COLORS.peachAccent,
  Emergency: OVERVIEW_COLORS.blushStrong,
  Unclassified: OVERVIEW_COLORS.sandFill,
};

function sanitizeText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/\b\d{1,3}%\s*Confidence[:.\-\s]*/gi, '')
    .replace(/\(\s*\d{1,3}%?\.?\s*\)/g, '')
    .replace(/^\[[A-Z0-9_]+\]\s*/i, '')
    .replace(/\.{2,}/g, '.')
    .trim();
}

function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addDaysISO(baseIso: string, days: number): string {
  const parsed = parseLocalISODate(baseIso) || new Date();
  const next = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + days);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

function parseLocalISODate(iso?: string | null): Date | null {
  if (!iso) return null;
  const match = String(iso).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return '—';
  const local = parseLocalISODate(raw);
  if (local) {
    return local.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return String(raw).slice(0, 10);
}

function formatBarDateLabel(iso: string, useWeekday: boolean): string {
  const local = parseLocalISODate(iso);
  if (!local) return String(iso).slice(5);
  return useWeekday
    ? local.toLocaleDateString('en-US', { weekday: 'short' })
    : local.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function severityRank(sev?: string | null): number {
  const s = String(sev || '').toLowerCase();
  if (s === 'emergency') return 0;
  if (s === 'urgent') return 1;
  if (s === 'high') return 2;
  if (s === 'warning' || s === 'moderate') return 3;
  return 4;
}

/* -------------------------------------------------------------------------- */
/* Top-level Specialty Subcomponents (Hooks-safe across all renders)          */
/* -------------------------------------------------------------------------- */

interface SymptomHeatmapData {
  dates?: string[];
  symptoms?: string[];
  cells?: Array<{ symptom: string; date: string; avg: number | null }>;
}

const HEAT_LEVELS: Array<{
  label: string;
  swatchStyle: React.CSSProperties;
}> = [
  {
    label: 'Calm',
    swatchStyle: { backgroundColor: 'color-mix(in srgb, var(--primary) 16%, var(--surface-secondary))' },
  },
  {
    label: 'Mild',
    swatchStyle: { backgroundColor: 'color-mix(in srgb, var(--primary) 42%, var(--surface-secondary))' },
  },
  {
    label: 'Moderate',
    swatchStyle: { backgroundColor: 'color-mix(in srgb, var(--butter-strong) 56%, var(--card-bg))' },
  },
  {
    label: 'Elevated',
    swatchStyle: { backgroundColor: 'color-mix(in srgb, var(--peach-accent) 72%, var(--card-bg))' },
  },
  {
    label: 'Severe',
    swatchStyle: { backgroundColor: 'var(--blush-strong)' },
  },
];

function getHeatTileStyle(val: number | null | undefined): React.CSSProperties {
  if (val == null) {
    return {
      backgroundColor: 'transparent',
      border: '1px dashed color-mix(in srgb, var(--border-strong) 70%, transparent)',
    };
  }
  if (val < 0.5) return HEAT_LEVELS[0].swatchStyle;
  if (val < 1.5) return HEAT_LEVELS[1].swatchStyle;
  if (val < 2.3) return HEAT_LEVELS[2].swatchStyle;
  if (val < 3.1) return HEAT_LEVELS[3].swatchStyle;
  return HEAT_LEVELS[4].swatchStyle;
}

function getHeatSeverityLabel(val: number | null | undefined): string {
  if (val == null) return 'No log';
  if (val < 0.5) return 'Calm';
  if (val < 1.5) return 'Mild';
  if (val < 2.3) return 'Moderate';
  if (val < 3.1) return 'Elevated';
  return 'Severe';
}

const SymptomHeatmapWidget: React.FC<{ heatmap?: SymptomHeatmapData }> = ({ heatmap }) => {
  const hm = heatmap || { dates: [], symptoms: [], cells: [] };
  const [hoveredCell, setHoveredCell] = useState<{
    symptom: string;
    date: string;
    val: number | null | undefined;
  } | null>(null);

  const cellMap = useMemo(() => {
    const m: Record<string, number | null> = {};
    for (const c of hm.cells || []) m[`${c.symptom}|${c.date}`] = c.avg;
    return m;
  }, [hm]);

  if (!hm.dates?.length || !hm.symptoms?.length) {
    return (
      <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-[var(--text-muted)]">
        No heatmap entries recorded in this window.
      </div>
    );
  }

  const dates = hm.dates;
  const symptoms = hm.symptoms;

  return (
    <div className="flex flex-col justify-between h-full gap-3">
      {/* Top-right collision-free interactive hover readout pill */}
      <div className="flex items-center justify-between gap-2 min-h-[26px]">
        <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
          {formatShortDate(dates[0])} – {formatShortDate(dates[dates.length - 1])}
        </span>
        {hoveredCell ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[11.5px] font-semibold tabular-nums mc-animate-fade">
            <span className="truncate max-w-[120px]">{hoveredCell.symptom}</span>
            <span aria-hidden="true">·</span>
            <span>{formatShortDate(hoveredCell.date)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {hoveredCell.val != null
                ? `${hoveredCell.val.toFixed(1)}/4 (${getHeatSeverityLabel(hoveredCell.val)})`
                : 'No log'}
            </span>
          </span>
        ) : (
          <span className="text-[11px] text-[var(--text-muted)]">
            Tap or hover tiles to inspect daily intensity
          </span>
        )}
      </div>

      {/* Oura/GitHub-style rounded tile matrix */}
      <div className="overflow-x-auto flex-1 flex flex-col justify-center">
        <div className="min-w-[440px] space-y-2">
          {symptoms.map((sym: string) => (
            <div key={sym} className="flex items-center gap-3">
              <span className="w-24 text-[11.5px] font-medium text-[var(--text-primary)] truncate shrink-0">
                {sym}
              </span>
              <div
                className="flex-1 grid gap-1.5"
                style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}
              >
                {dates.map((dt: string) => {
                  const v = cellMap[`${sym}|${dt}`];
                  const isActive =
                    hoveredCell?.symptom === sym && hoveredCell?.date === dt;
                  return (
                    <button
                      key={dt}
                      type="button"
                      onMouseEnter={() => setHoveredCell({ symptom: sym, date: dt, val: v })}
                      onMouseLeave={() => setHoveredCell(null)}
                      onFocus={() => setHoveredCell({ symptom: sym, date: dt, val: v })}
                      onBlur={() => setHoveredCell(null)}
                      aria-label={`${sym} on ${formatShortDate(dt)}: ${
                        v != null ? `${v.toFixed(1)} out of 4` : 'Missing check-in'
                      }`}
                      className={`h-5 w-full rounded-[6px] transition-transform duration-150 cursor-pointer focus:outline-none ${
                        isActive
                          ? 'scale-110 ring-2 ring-[var(--primary)] z-10'
                          : 'hover:scale-110'
                      }`}
                      style={getHeatTileStyle(v)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Calibrated 5-level botanical → butter → terracotta legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-[4px] inline-block border border-dashed border-[var(--border-strong)]"
            aria-hidden="true"
          />
          <span>No log</span>
        </span>
        <div className="inline-flex items-center gap-1.5">
          <span>Calm</span>
          {HEAT_LEVELS.map((lvl) => (
            <span
              key={lvl.label}
              title={lvl.label}
              className="w-3.5 h-3.5 rounded-[4px] inline-block"
              style={lvl.swatchStyle}
              aria-hidden="true"
            />
          ))}
          <span>Severe</span>
        </div>
      </div>
    </div>
  );
};

interface RadialDistItem {
  name: string;
  value: number;
  color: string;
  hatchedTone?: HatchedTone;
  drill?: DoctorDrillDown;
}

interface RadialDistributionCardProps {
  items: RadialDistItem[];
  unitLabel: string;
  primaryMatch?: (name: string) => boolean;
  primarySublabel?: string;
  compact?: boolean;
  onSegmentClick?: (item: RadialDistItem) => void;
}

const RadialDistributionCard: React.FC<RadialDistributionCardProps> = ({
  items,
  unitLabel,
  primaryMatch,
  primarySublabel,
  compact = false,
  onSegmentClick,
}) => {
  const [activeName, setActiveName] = useState<string | null>(null);
  const total = items.reduce((acc, it) => acc + it.value, 0);

  if (total === 0) {
    return (
      <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-[var(--text-muted)]">
        No recorded data available.
      </div>
    );
  }

  const activeItem = activeName ? items.find((i) => i.name === activeName) || null : null;

  const primaryItems = primaryMatch ? items.filter((i) => primaryMatch(i.name)) : [];
  const defaultFocusItem =
    primaryItems.length > 0
      ? null
      : [...items].sort((a, b) => b.value - a.value)[0] || items[0];

  const defaultSum =
    primaryItems.length > 0
      ? primaryItems.reduce((acc, i) => acc + i.value, 0)
      : defaultFocusItem?.value || 0;

  const displayPct = activeItem
    ? Math.round((activeItem.value / total) * 100)
    : Math.round((defaultSum / total) * 100);

  const displayColor = activeItem
    ? activeItem.color
    : primaryItems[0]?.color || defaultFocusItem?.color || 'var(--primary)';

  const displaySublabel = activeItem
    ? activeItem.name.length > 13
      ? `${activeItem.name.slice(0, 12)}…`
      : activeItem.name
    : primarySublabel ||
      (defaultFocusItem
        ? defaultFocusItem.name.length > 13
          ? `${defaultFocusItem.name.slice(0, 12)}…`
          : defaultFocusItem.name
        : unitLabel);

  return (
    <div
      className={`flex ${
        compact ? 'flex-col' : 'flex-col sm:flex-row'
      } items-center gap-5 h-full justify-between`}
    >
      <div className="flex flex-col items-center gap-1.5 shrink-0">
        <RadialArcGauge
          valuePct={displayPct}
          size={compact ? 102 : 118}
          strokeWidth={compact ? 9 : 10}
          color={displayColor}
          centerLabel={
            <AnimatedNumber
              value={displayPct}
              suffix="%"
              className="text-[20px] font-semibold tracking-[-0.02em]"
            />
          }
          centerSublabel={displaySublabel}
        />
        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
          <strong className="font-semibold text-[var(--text-primary)]">{total}</strong> {unitLabel}
        </span>
      </div>

      <div className="flex-1 w-full space-y-1.5 min-w-0">
        {items.map((it) => {
          const pct = total > 0 ? Math.round((it.value / total) * 100) : 0;
          const isHighlighted = activeName === it.name;
          const isDimmed = activeName !== null && !isHighlighted;
          const clickable = Boolean(onSegmentClick || it.drill);
          return (
            <button
              key={it.name}
              type="button"
              disabled={!clickable}
              onMouseEnter={() => setActiveName(it.name)}
              onMouseLeave={() => setActiveName(null)}
              onFocus={() => setActiveName(it.name)}
              onBlur={() => setActiveName(null)}
              onClick={() => onSegmentClick?.(it)}
              className={`w-full min-h-[40px] text-left py-1.5 px-2.5 rounded-xl motion-safe:transition-[background-color,opacity,box-shadow] disabled:cursor-default space-y-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                clickable ? 'cursor-pointer' : ''
              } ${
                isHighlighted
                  ? 'bg-[var(--surface-secondary)] ring-1 ring-[var(--accent-border)]'
                  : 'hover:bg-[var(--surface-secondary)]'
              } ${isDimmed ? 'opacity-60' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: it.color }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[var(--text-primary)] truncate">{it.name}</span>
                </span>
                <span className="text-[var(--text-secondary)] tabular-nums shrink-0 text-[11.5px]">
                  <strong className="font-semibold text-[var(--text-primary)]">{it.value}</strong> · {pct}%
                </span>
              </div>
              {it.hatchedTone ? (
                <HatchedProgressBar
                  valuePct={pct}
                  tone={it.hatchedTone}
                  heightClassName="h-2"
                  ariaLabel={`${it.name}: ${pct}%`}
                />
              ) : (
                <div className="h-2 w-full rounded-full bg-[var(--surface-secondary)] overflow-hidden p-[1.5px]">
                  <div
                    className="h-full rounded-full mc-bar-grow-x"
                    style={{
                      width: `${it.value > 0 ? Math.max(pct, 6) : 0}%`,
                      backgroundColor: it.color,
                    }}
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface BiomarkerMonitoringWidgetProps {
  biomarkers?: Record<string, any[]>;
  compact?: boolean;
  onSelectPatient: (patientId: string) => void;
}

const BIOMARKER_REF_FALLBACKS: Record<
  'FSH' | 'Estradiol' | 'Hemoglobin' | 'Ferritin',
  { low: number; high: number; unit: string }
> = {
  FSH: { low: 3.5, high: 12.5, unit: 'mIU/mL' },
  Estradiol: { low: 30, high: 120, unit: 'pg/mL' },
  Hemoglobin: { low: 12.0, high: 15.5, unit: 'g/dL' },
  Ferritin: { low: 15, high: 150, unit: 'ng/mL' },
};

const BiomarkerMonitoringWidget: React.FC<BiomarkerMonitoringWidgetProps> = ({
  biomarkers,
  compact = false,
  onSelectPatient,
}) => {
  const [selectedBiomarker, setSelectedBiomarker] = useState<
    'FSH' | 'Estradiol' | 'Hemoglobin' | 'Ferritin'
  >('FSH');
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [isNarrowChart, setIsNarrowChart] = useState<boolean>(() =>
    compact || (typeof window !== 'undefined' ? window.innerWidth < 640 : false)
  );

  useEffect(() => {
    const el = chartContainerRef.current;
    const updateWidth = () => {
      const w = el?.getBoundingClientRect().width || (typeof window !== 'undefined' ? window.innerWidth : 800);
      setIsNarrowChart(compact || w < 440);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined' && el) {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [compact]);

  const rawSeries = useMemo(
    () => (biomarkers?.[selectedBiomarker] || []) as any[],
    [biomarkers, selectedBiomarker]
  );

  const fallbackRef = BIOMARKER_REF_FALLBACKS[selectedBiomarker];
  const refLow =
    (rawSeries.find((s) => s.ref_low != null)?.ref_low as number | undefined) ??
    fallbackRef.low;
  const refHigh =
    (rawSeries.find((s) => s.ref_high != null)?.ref_high as number | undefined) ??
    fallbackRef.high;
  const unit = rawSeries[0]?.unit || fallbackRef.unit;

  const series = useMemo(() => {
    const distinctDates = new Set(rawSeries.map((pt) => String(pt.date || '').slice(0, 10)));
    const usePatientAxis = rawSeries.length > 1 && distinctDates.size < rawSeries.length;
    const maxAxisChars = isNarrowChart ? 9 : 10;
    return rawSeries.map((pt, idx) => {
      const pname = String(pt.patient_name || `Patient ${idx + 1}`).trim();
      const shortName = pname.split(/\s+/).slice(0, 2).join(' ');
      const label = usePatientAxis
        ? shortName.length > maxAxisChars
          ? `${shortName.slice(0, Math.max(1, maxAxisChars - 1))}…`
          : shortName
        : formatShortDate(String(pt.date || ''));
      return {
        ...pt,
        xLabel: label,
        value: Number(pt.value),
      };
    });
  }, [rawSeries, isNarrowChart]);

  const outlierCount = useMemo(() => {
    return series.filter((pt) => {
      const v = Number(pt.value);
      return v < refLow || v > refHigh;
    }).length;
  }, [series, refLow, refHigh]);

  const gradId = `mcBioLine_${selectedBiomarker}`;
  const chartHeight = compact ? 168 : 210;

  return (
    <div className="flex flex-col justify-between h-full gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {(['FSH', 'Estradiol', 'Hemoglobin', 'Ferritin'] as const).map((bm) => {
            const count = (biomarkers?.[bm] || []).length;
            const active = selectedBiomarker === bm;
            return (
              <button
                key={bm}
                type="button"
                onClick={() => setSelectedBiomarker(bm)}
                className={`min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer tabular-nums ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-xs'
                    : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {bm}
                {count > 0 && (
                  <span className={`ml-1 ${active ? 'opacity-80' : 'text-[var(--text-muted)]'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[10.5px] font-semibold tabular-nums">
            <span
              className="w-2 h-2 rounded-[2px]"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--primary) 28%, transparent)',
                border: '1px solid color-mix(in srgb, var(--primary) 55%, transparent)',
              }}
              aria-hidden="true"
            />
            <span>
              Ref {refLow}–{refHigh} {unit}
            </span>
          </span>
          {outlierCount > 0 && (
            <StatusPill tone="urgent" dot>
              {outlierCount} out of range
            </StatusPill>
          )}
        </div>
      </div>

      <div ref={chartContainerRef} className="w-full" style={{ height: `${chartHeight}px` }}>
        {series.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
            No {selectedBiomarker} measurements recorded yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={chartHeight}>
            <LineChart data={series} margin={{ top: 12, right: 28, left: -10, bottom: 8 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.06} />
                </linearGradient>
              </defs>
              <CartesianGrid {...MENO_GRID_PROPS} />
              <ReferenceArea
                y1={refLow}
                y2={refHigh}
                fill={`url(#${gradId})`}
                stroke="var(--primary)"
                strokeOpacity={0.32}
                strokeDasharray="3 3"
                ifOverflow="extendDomain"
              />
              <XAxis
                dataKey="xLabel"
                tick={{ ...MENO_AXIS_TICK, fontSize: 10.5 }}
                axisLine={false}
                tickLine={false}
                interval={0}
                padding={{ left: 12, right: 20 }}
              />
              <YAxis tick={{ ...MENO_AXIS_TICK, fontSize: 10.5 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={MENO_TOOLTIP_CONTENT_STYLE}
                labelStyle={MENO_TOOLTIP_LABEL_STYLE}
                itemStyle={MENO_TOOLTIP_ITEM_STYLE}
                labelFormatter={(_l, payload) => {
                  const pt = payload?.[0]?.payload;
                  if (!pt) return '';
                  return `${pt.patient_name || 'Patient'} · ${formatShortDate(String(pt.date || ''))}`;
                }}
                formatter={(v: any) => {
                  const num = Number(v);
                  const out = num < refLow || num > refHigh;
                  return [
                    `${v} ${unit} (${out ? 'Out of range' : 'Optimal'})`,
                    selectedBiomarker,
                  ];
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--primary)"
                strokeWidth={2.2}
                isAnimationActive={false}
                activeDot={{ r: 6, stroke: 'var(--card-bg)', strokeWidth: 2, fill: 'var(--primary)' }}
                dot={(dotProps: any) => {
                  const { cx, cy, payload, index } = dotProps;
                  if (typeof cx !== 'number' || typeof cy !== 'number') {
                    return <g key={`bio-empty-${index}`} />;
                  }
                  const val = Number(payload?.value);
                  const isOutlier = val < refLow || val > refHigh;
                  return (
                    <g
                      key={`bio-dot-${index}`}
                      className="cursor-pointer"
                      onClick={() => {
                        if (payload?.patient_id) onSelectPatient(payload.patient_id);
                      }}
                    >
                      {isOutlier && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={9}
                          fill="var(--status-error)"
                          fillOpacity={0.22}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isOutlier ? 5 : 4}
                        fill={isOutlier ? 'var(--status-error)' : 'var(--primary)'}
                        stroke="var(--card-bg)"
                        strokeWidth={2}
                      />
                    </g>
                  );
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

interface SeverityRow {
  symptom: string;
  none?: number;
  mild?: number;
  moderate?: number;
  severe?: number;
}

const SymptomSeverityProfileWidget: React.FC<{
  rows: SeverityRow[];
  onDrillDown: (target: DoctorDrillDown) => void;
}> = ({ rows, onDrillDown }) => {
  const [hoveredSymptom, setHoveredSymptom] = useState<string | null>(null);

  if (!rows || rows.length === 0) {
    return (
      <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-[var(--text-muted)]">
        No symptom severity responses recorded in this window.
      </div>
    );
  }

  const activeRow = rows.find((r) => r.symptom === hoveredSymptom) || null;

  return (
    <div className="flex flex-col justify-between h-full gap-3">
      <div className="flex items-center justify-between gap-2 min-h-[24px]">
        <span className="text-[11.5px] text-[var(--text-muted)]">
          Moderate–severe symptom burden
        </span>
        {activeRow ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[11px] font-semibold tabular-nums mc-animate-fade">
            <span>None {activeRow.none ?? 0}</span>
            <span>·</span>
            <span>Mild {activeRow.mild ?? 0}</span>
            <span>·</span>
            <span>Mod {activeRow.moderate ?? 0}</span>
            <span>·</span>
            <span>Sev {activeRow.severe ?? 0}</span>
          </span>
        ) : (
          <span className="text-[11px] text-[var(--text-muted)]">Hover row for full split</span>
        )}
      </div>

      <div className="space-y-2.5 flex-1 overflow-y-auto pr-0.5">
        {rows.slice(0, 6).map((r) => {
          const none = Number(r.none || 0);
          const mild = Number(r.mild || 0);
          const mod = Number(r.moderate || 0);
          const sev = Number(r.severe || 0);
          const total = none + mild + mod + sev;
          const burdenPct = total > 0 ? Math.round(((mod + sev) / total) * 100) : 0;
          const severePct = total > 0 ? Math.round((sev / total) * 100) : 0;
          const tone: HatchedTone =
            severePct >= 25 ? 'urgent' : burdenPct >= 40 ? 'caution' : burdenPct > 0 ? 'primary' : 'soft';
          const isHighlighted = hoveredSymptom === r.symptom;
          return (
            <button
              key={r.symptom}
              type="button"
              onMouseEnter={() => setHoveredSymptom(r.symptom)}
              onMouseLeave={() => setHoveredSymptom(null)}
              onFocus={() => setHoveredSymptom(r.symptom)}
              onBlur={() => setHoveredSymptom(null)}
              onClick={() => onDrillDown({ tab: 'patients' })}
              className={`w-full text-left py-1.5 px-2 rounded-xl space-y-1.5 transition-colors cursor-pointer ${
                isHighlighted
                  ? 'bg-[var(--surface-secondary)]'
                  : 'hover:bg-[var(--surface-secondary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-medium text-[var(--text-primary)] truncate">{r.symptom}</span>
                <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                  {sev > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--blush-fill)] text-[var(--blush-text)] text-[10px] font-semibold">
                      {sev} severe
                    </span>
                  )}
                  <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                    {burdenPct}%
                  </span>
                </div>
              </div>
              <HatchedProgressBar
                valuePct={burdenPct}
                tone={tone}
                heightClassName="h-2.5"
                ariaLabel={`${r.symptom} moderate to severe burden: ${burdenPct}%`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Main Doctor Widget Renderer (All 27 Studio-Crafted Widgets)                */
/* -------------------------------------------------------------------------- */

export const DoctorWidgetRenderer: React.FC<DoctorWidgetRenderProps> = ({
  widgetId,
  ctx,
  defaultQueueTab,
  data,
  patients,
  alerts,
  appointments,
  activityFeed,
  patientNameMap,
  widthUnits,
  heightUnits,
  appearance,
  onDrillDown,
  onSelectPatient,
  onInspectAlert,
  onScheduleMeeting,
}) => {
  const resolvedDefaultQueueTab: 'pending' | 'urgent' =
    defaultQueueTab === 'urgent' || ctx?.__doctor?.defaultQueueTab === 'urgent'
      ? 'urgent'
      : 'pending';
  const [queueTab, setQueueTab] = useState<'pending' | 'urgent' | 'reviewed'>(
    resolvedDefaultQueueTab
  );
  const [hoveredStage, setHoveredStage] = useState<string | null>(null);
  const [selectedWeekDate, setSelectedWeekDate] = useState<string | null>(null);

  useEffect(() => {
    setQueueTab(resolvedDefaultQueueTab);
  }, [resolvedDefaultQueueTab]);

  const todayISO = getLocalTodayISO();
  const qm = data?.quick_metrics || {};
  const isTallFocal = typeof heightUnits !== 'number' || heightUnits >= 13;
  const isCompactWidth = typeof widthUnits === 'number' && widthUnits <= 4;

  /* ------------------------------------------------------------------------ */
  /* 1. KPI: Active Cohort (Botanical Sage Finish + AnimatedNumber + Radial)  */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_kpi_total_patients') {
    const val = qm.total_patients ?? patients.length;
    const newMonth = qm.new_patients_this_month ?? 0;
    const allStages = (data?.stage_distribution || []) as Array<{
      key?: string;
      label: string;
      count: number;
    }>;
    const nonZeroStages = allStages.filter((st) => (st.count ?? 0) > 0);
    const topStages = (nonZeroStages.length > 0 ? nonZeroStages : allStages).slice(0, 2);

    const checkinRaw = (data?.checkin_participation || []) as Array<{
      category: string;
      count: number;
    }>;
    const checkinTotal = checkinRaw.reduce((a, r) => a + (r.count || 0), 0);
    const activeCheckins = checkinRaw
      .filter((r) => r.category === 'Active' || r.category === 'Intermittent')
      .reduce((a, r) => a + (r.count || 0), 0);
    const engagedPct =
      checkinTotal > 0
        ? Math.round((activeCheckins / checkinTotal) * 100)
        : val > 0 && topStages[0]
        ? Math.round((topStages[0].count / val) * 100)
        : 0;
    const arcLabel = checkinTotal > 0 ? 'engaged' : 'primary';

    return (
      <DoctorWidgetSurface
        interactive
        finish="sage"
        appearance={appearance}
        onClick={() => onDrillDown({ tab: 'patients' })}
        ariaLabel="Active Cohort"
      >
        <DoctorWidgetHeader
          title="Active Cohort"
          action={<DoctorWidgetActionLink label="Directory" />}
        />

        <div className="flex items-center justify-between gap-3 w-full">
          <div className="space-y-2 min-w-0">
            <div className="font-sans text-[38px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <NumberOdometer value={val} />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusPill tone="positive">+{newMonth} this month</StatusPill>
              {patients.length > 0 && (
                <AvatarFanOut
                  items={patients.slice(0, 6).map((p: any, idx: number) => ({
                    id: String(p.patient_id || p.id || idx),
                    name: String(p.full_name || p.patient_name || 'Patient'),
                  }))}
                  maxVisible={4}
                  renderAvatar={(item) => <MonogramAvatar name={item.name} size="sm" />}
                />
              )}
            </div>
          </div>
          <RadialArcGauge
            valuePct={engagedPct}
            size={76}
            strokeWidth={7}
            color="var(--primary)"
            centerLabel={<AnimatedNumber value={engagedPct} suffix="%" className="text-[13px]" />}
            centerSublabel={arcLabel}
          />
        </div>

        <div className="space-y-1.5 w-full pt-2 border-t border-[var(--border-hairline)]">
          {topStages.length > 0 ? (
            topStages.map((st) => (
              <div
                key={st.key || st.label}
                className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Check className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <span className="truncate">{st.label}</span>
                </span>
                <strong className="font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                  {st.count}
                </strong>
              </div>
            ))
          ) : (
            <div className="flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
              <Check className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span>Linked clinical panel</span>
            </div>
          )}
        </div>
      </DoctorWidgetSurface>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 2. KPI: Needs Attention (Terracotta Hero Triage + Hatched + Top Urgent)  */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_kpi_attention') {
    const val = qm.patients_needing_attention ?? 0;
    const totalPatients = qm.total_patients ?? patients.length;
    const emergency = qm.emergency_priority_patients ?? 0;
    const attentionBreakdown = (data?.patients_requiring_attention || []) as {
      priority: string;
      count: number;
    }[];
    const urgentFromBreakdown = attentionBreakdown
      .filter((p) => ['emergency', 'urgent'].includes(String(p.priority).toLowerCase()))
      .reduce((acc, p) => acc + (Number(p.count) || 0), 0);
    const urgentCount = Math.max(emergency, urgentFromBreakdown);
    const attentionPct = totalPatients > 0 ? Math.round((val / totalPatients) * 100) : 0;

    const topUrgentAlerts = alerts
      .filter((a) => !a.is_acknowledged_by_doctor)
      .sort((a, b) => severityRank(a.severity_level) - severityRank(b.severity_level))
      .slice(0, 2);

    const defaultFinish = urgentCount > 0 ? 'terracotta' : val > 0 ? 'sand' : 'default';
    const showPreviewRows = isTallFocal && topUrgentAlerts.length > 0;

    return (
      <DoctorWidgetSurface
        interactive={!showPreviewRows}
        onClick={
          !showPreviewRows
            ? () => onDrillDown({ tab: 'patients', priority: 'attention' })
            : undefined
        }
        finish={defaultFinish}
        appearance={appearance}
        ariaLabel="Needs Attention"
        className={showPreviewRows ? 'mc-studio-card-interactive' : ''}
      >
        <DoctorWidgetHeader
          title="Needs Attention"
          action={
            showPreviewRows ? (
              <button
                type="button"
                onClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })}
                className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>Triage</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              <DoctorWidgetActionLink label="Triage" />
            )
          }
        />

        <div className="space-y-2.5 w-full">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-sans text-[40px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <NumberOdometer value={val} />
            </span>
            {urgentCount > 0 ? (
              <StatusPill tone="urgent" dot>
                {urgentCount} urgent
              </StatusPill>
            ) : val > 0 ? (
              <StatusPill tone="caution" dot>
                {val} to review
              </StatusPill>
            ) : (
              <StatusPill tone="positive" dot>
                All clear
              </StatusPill>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)] tabular-nums">
              <span className="truncate">
                {totalPatients > 0
                  ? `${val} of ${totalPatients} active patients`
                  : 'No active patients yet'}
              </span>
              <span className="font-semibold text-[var(--text-primary)]">{attentionPct}%</span>
            </div>
            <HatchedProgressBar
              valuePct={attentionPct}
              tone={urgentCount > 0 ? 'urgent' : val > 0 ? 'caution' : 'primary'}
              ariaLabel="Share of active patients needing attention"
            />
          </div>
        </div>

        {showPreviewRows && (
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1 w-full">
            {topUrgentAlerts.map((al) => {
              const pName = al.patient_name || patientNameMap[al.patient_id] || 'Patient';
              const sev = String(al.severity_level || 'review').toLowerCase();
              const isHighUrg = sev === 'emergency' || sev === 'urgent' || sev === 'high';
              return (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onInspectAlert(al)}
                  className="group/row w-full text-left py-1.5 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-secondary)] transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <MonogramAvatar name={pName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                        {pName}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {al.condition_name}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isHighUrg ? 'bg-[var(--blush-strong)]' : 'bg-[var(--butter-strong)]'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        )}
      </DoctorWidgetSurface>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 3. KPI: Upcoming Visits (Warm Sand + AnimatedNumber + MiniSparkline)     */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_kpi_upcoming_visits') {
    const val = qm.upcoming_appointments ?? 0;
    const todayCnt = qm.todays_appointments ?? 0;
    const activeAppts = appointments.filter(
      (a) => a.status !== 'cancelled' && a.status !== 'completed'
    );
    const upcomingSorted = activeAppts
      .filter((a) => String(a.requested_date || '').slice(0, 10) >= todayISO)
      .sort((a, b) =>
        String(a.requested_date || '').localeCompare(String(b.requested_date || ''))
      );
    const nextAppt = upcomingSorted[0];
    const pastAction = activeAppts.filter((a) => {
      const d = String(a.requested_date || '').slice(0, 10);
      return d && d < todayISO;
    }).length;
    const visitsBarPct =
      val > 0
        ? todayCnt > 0
          ? Math.max(24, Math.min(100, Math.round((todayCnt / val) * 100)))
          : Math.min(88, Math.max(20, val * 16))
        : 0;

    const next7DayCounts = Array.from({ length: 7 }, (_, offset) => {
      const iso = addDaysISO(todayISO, offset);
      return upcomingSorted.filter(
        (a) => String(a.requested_date || '').slice(0, 10) === iso
      ).length;
    });

    return (
      <DoctorWidgetSurface
        interactive
        finish="sand"
        appearance={appearance}
        onClick={() => onDrillDown({ tab: 'consultations', consultFilter: 'upcoming' })}
        ariaLabel="Upcoming Visits"
      >
        <DoctorWidgetHeader
          title="Upcoming Visits"
          action={<DoctorWidgetActionLink label="Calendar" />}
        />

        <div className="flex items-end justify-between gap-3 w-full">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-sans text-[38px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <NumberOdometer value={val} />
            </span>
            <StatusPill tone="positive">{todayCnt} today</StatusPill>
          </div>
          <MiniSparkline values={next7DayCounts} width={78} height={28} stroke="var(--primary)" />
        </div>

        <div className="space-y-2 w-full">
          <p className="text-[12.5px] text-[var(--text-secondary)] truncate tabular-nums">
            {nextAppt
              ? `Next: ${
                  nextAppt.patient_name || patientNameMap[nextAppt.patient_id] || 'Patient'
                } · ${formatShortDate(nextAppt.requested_date)}`
              : pastAction > 0
              ? `${pastAction} past visit${pastAction === 1 ? '' : 's'} awaiting completion`
              : 'Schedule open for bookings'}
          </p>
          <HatchedProgressBar
            valuePct={visitsBarPct}
            tone="soft"
            ariaLabel="Upcoming consultations load"
          />
        </div>
      </DoctorWidgetSurface>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 4. KPI: Pending Follow-ups (Deep Eucalyptus Botanical Focal Card)        */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_kpi_followups') {
    const pendingFollowups = qm.pending_followups ?? 0;
    const overdue = qm.overdue_followups ?? 0;
    const unreviewedObs = alerts.filter((a) => !a.is_acknowledged_by_doctor).length;
    const labsAwaiting = qm.reports_awaiting_review ?? 0;
    const unreadMsgs = qm.unread_patient_messages ?? 0;
    const displayCount = pendingFollowups > 0 ? pendingFollowups : unreviewedObs;

    const resolvedFinish = resolveWidgetFinish(appearance, 'eucalyptus');
    const isEucalyptus = resolvedFinish === 'eucalyptus';

    return (
      <DoctorWidgetSurface
        finish="eucalyptus"
        appearance={appearance}
        ariaLabel="Pending Follow-ups"
        className="relative overflow-hidden"
      >
        <BotanicalWatermark
          className={`w-44 h-36 absolute -bottom-3 -right-4 ${
            isEucalyptus ? 'text-[var(--text-on-accent)] opacity-90' : 'text-[var(--primary)] opacity-30'
          }`}
        />

        <div className="relative z-10 space-y-2">
          <h3 className="font-sans text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] opacity-90 leading-snug">
            Pending Follow-ups
          </h3>
          <div className="font-sans text-[42px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none pt-1">
            <AnimatedNumber value={displayCount} />
          </div>
          <p className="text-[13px] text-[var(--text-secondary)] leading-snug">
            {pendingFollowups > 0
              ? overdue > 0
                ? `${overdue} overdue · Open Review Queue`
                : 'Open Review Queue'
              : unreviewedObs > 0
              ? `${unreviewedObs} screening note${unreviewedObs === 1 ? '' : 's'} ready`
              : 'All caught up'}
          </p>
        </div>

        {isTallFocal && (
          <div className="relative z-10 space-y-2 pt-3 border-t border-[var(--border-hairline)] text-[12.5px]">
            <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)] tabular-nums">
              <span className="truncate">Labs awaiting review</span>
              <strong className="font-semibold text-[var(--text-primary)]">
                <NumberOdometer value={labsAwaiting} />
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)] tabular-nums">
              <span className="truncate">Unread messages</span>
              <strong className="font-semibold text-[var(--text-primary)]">
                <NumberOdometer value={unreadMsgs} />
              </strong>
            </div>
          </div>
        )}

        <div className="relative z-10 pt-1">
          <button
            type="button"
            onClick={() =>
              onDrillDown(
                pendingFollowups > 0
                  ? { tab: 'consultations' }
                  : { tab: 'patients', priority: 'attention' }
              )
            }
            style={
              isEucalyptus
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 16%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--text-on-accent) 26%, transparent)',
                  }
                : undefined
            }
            className={`w-full py-2.5 px-4 rounded-full border backdrop-blur-sm text-[12.5px] font-semibold transition-all mc-press inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              isEucalyptus
                ? 'text-[var(--text-on-accent)] hover:opacity-95'
                : 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)] hover:bg-[var(--primary-hover)]'
            }`}
          >
            <span>Review Queue</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </DoctorWidgetSurface>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 5. Practice Snapshot (Tonal Gradient Metric Tiles + Status Chips)        */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_quick_metrics') {
    const attentionVal = qm.patients_needing_attention ?? 0;
    const primary = [
      {
        label: 'Total Patients',
        value: qm.total_patients ?? patients.length,
        finishClass: 'mc-finish-sage',
        target: { tab: 'patients' as const },
      },
      {
        label: 'Needs Attention',
        value: attentionVal,
        finishClass: attentionVal > 0 ? 'mc-finish-terracotta' : 'mc-finish-sage',
        target: { tab: 'patients' as const, priority: 'attention' as const },
      },
      {
        label: 'Upcoming Visits',
        value: qm.upcoming_appointments ?? 0,
        finishClass: 'mc-finish-sand',
        target: { tab: 'consultations' as const, consultFilter: 'upcoming' as const },
      },
      {
        label: 'Pending Follow-ups',
        value: qm.pending_followups ?? 0,
        finishClass: 'bg-[var(--surface-secondary)]',
        target: { tab: 'consultations' as const },
      },
    ];
    const secondary = [
      {
        label: 'Emergency',
        value: qm.emergency_priority_patients ?? 0,
        target: { tab: 'patients' as const, priority: 'attention' as const },
      },
      {
        label: 'Today visits',
        value: qm.todays_appointments ?? 0,
        target: { tab: 'consultations' as const, consultFilter: 'today' as const },
      },
      {
        label: 'New this month',
        value: qm.new_patients_this_month ?? 0,
        target: { tab: 'patients' as const },
      },
      {
        label: 'Unread messages',
        value: qm.unread_patient_messages ?? 0,
        target: { tab: 'messages' as const },
      },
      {
        label: 'Labs awaiting review',
        value: qm.reports_awaiting_review ?? 0,
        target: { tab: 'diagnostics' as const },
      },
    ];
    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {primary.map((m) => (
            <button
              key={m.label}
              type="button"
              onClick={() => onDrillDown(m.target)}
              className={`group text-left px-4 py-3 rounded-2xl border border-[var(--border-hairline)] hover:border-[var(--accent-border)] transition-all cursor-pointer ${m.finishClass}`}
            >
              <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-[var(--text-secondary)]">
                <span className="truncate">{m.label}</span>
                <ArrowRight
                  className="w-3 h-3 text-[var(--primary)] opacity-0 group-hover:opacity-100 motion-safe:transition-all group-hover:translate-x-0.5 shrink-0"
                  aria-hidden="true"
                />
              </div>
              <div className="font-sans text-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-tight mt-0.5">
                <AnimatedNumber value={m.value} />
              </div>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {secondary.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onDrillDown(s.target)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--primary)] transition-colors tabular-nums cursor-pointer"
            >
              <span>{s.label}</span>
              <strong className="font-semibold text-[var(--text-primary)]">{s.value}</strong>
            </button>
          ))}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 6. Menopausal Stage Distribution (Proportional Capsule + Hover Expand)   */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_stage_distribution') {
    const raw = data?.stage_distribution || [];
    const total = raw.reduce((acc: number, r: any) => acc + (r.count || 0), 0);
    if (total === 0) {
      return (
        <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-[var(--text-muted)]">
          No menopausal stage data available.
        </div>
      );
    }
    const activeStageObj = raw.find((r: any) => (r.key || r.label) === hoveredStage);
    return (
      <div className="flex flex-col justify-between h-full gap-4">
        {/* Proportional multi-segment rounded capsule bar with smooth hover expansion */}
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-secondary)] truncate">
              {activeStageObj ? activeStageObj.label : 'Cohort distribution'}
            </span>
            <span className="text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
              {activeStageObj ? (
                <>
                  {activeStageObj.count} (
                  {total > 0 ? Math.round((activeStageObj.count / total) * 100) : 0}%)
                </>
              ) : (
                <>
                  <AnimatedNumber value={total} /> patients
                </>
              )}
            </span>
          </div>

          <div className="w-full rounded-full flex items-center gap-1 bg-[var(--surface-secondary)] p-0.5">
            {raw.map((r: any, idx: number) => {
              const stageId = r.key || r.label;
              const pct = (r.count / total) * 100;
              if (pct <= 0) return null;
              const isHovered = hoveredStage === stageId;
              const isDimmed = hoveredStage !== null && !isHovered;
              return (
                <button
                  key={stageId}
                  type="button"
                  aria-label={`${r.label}: ${r.count} patients (${Math.round(pct)}%)`}
                  title={`${r.label}: ${r.count} (${Math.round(pct)}%)`}
                  onMouseEnter={() => setHoveredStage(stageId)}
                  onMouseLeave={() => setHoveredStage(null)}
                  onFocus={() => setHoveredStage(stageId)}
                  onBlur={() => setHoveredStage(null)}
                  onClick={() => onDrillDown({ tab: 'patients', stage: r.key })}
                  style={{
                    width: `${Math.max(pct, 4)}%`,
                    backgroundColor: PALETTE[idx % PALETTE.length],
                  }}
                  className={`h-3.5 rounded-full motion-safe:transition-[transform,opacity] duration-150 cursor-pointer focus:outline-none ${
                    isHovered ? 'scale-y-[1.2] shadow-warm-xs z-10' : ''
                  } ${isDimmed ? 'opacity-35' : 'opacity-100'}`}
                />
              );
            })}
          </div>
        </div>

        {/* Interactive 1-click drill-down legend rows */}
        <div className="space-y-1.5 flex-1">
          {raw.map((r: any, idx: number) => {
            const stageId = r.key || r.label;
            const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
            const color = PALETTE[idx % PALETTE.length];
            const isHighlighted = hoveredStage === stageId;
            const isDimmed = hoveredStage !== null && !isHighlighted;
            return (
              <button
                key={stageId}
                type="button"
                onMouseEnter={() => setHoveredStage(stageId)}
                onMouseLeave={() => setHoveredStage(null)}
                onFocus={() => setHoveredStage(stageId)}
                onBlur={() => setHoveredStage(null)}
                onClick={() => onDrillDown({ tab: 'patients', stage: r.key })}
                className={`w-full min-h-[40px] text-left py-2 px-2.5 rounded-xl motion-safe:transition-[background-color,opacity,box-shadow] space-y-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  isHighlighted
                    ? 'bg-[var(--surface-secondary)] ring-1 ring-[var(--accent-border)]'
                    : 'hover:bg-[var(--surface-secondary)]'
                } ${isDimmed ? 'opacity-60' : 'opacity-100'}`}
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      {r.label}
                    </span>
                  </span>
                  <span className="text-[var(--text-secondary)] tabular-nums shrink-0 text-[11.5px]">
                    <strong className="font-semibold text-[var(--text-primary)]">{r.count}</strong> ·{' '}
                    {pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                  <div
                    className="h-full rounded-full mc-bar-grow-x"
                    style={{
                      width: `${Math.max(pct, r.count > 0 ? 5 : 0)}%`,
                      backgroundColor: color,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 7. Clinical Status Distribution (RadialArcGauge + Hatched Breakdown)     */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_clinical_status') {
    const raw = data?.clinical_status_distribution || [];
    const toneMap: Record<string, HatchedTone> = {
      Stable: 'primary',
      Low: 'soft',
      Moderate: 'caution',
      High: 'urgent',
      Emergency: 'urgent',
    };
    const items: RadialDistItem[] = raw.map((r: any) => ({
      name: r.status,
      value: r.count,
      color: CLINICAL_STATUS_COLORS[r.status] || 'var(--sage-strong)',
      hatchedTone: toneMap[r.status],
    }));
    return (
      <RadialDistributionCard
        items={items}
        unitLabel="patients"
        primaryMatch={(n) => n === 'Stable'}
        primarySublabel="stable"
        compact={isCompactWidth}
        onSegmentClick={(it) =>
          onDrillDown({
            tab: 'patients',
            priority:
              it.name === 'Emergency' || it.name === 'High' || it.name === 'Moderate'
                ? 'attention'
                : it.name === 'Stable'
                ? 'stable'
                : 'all',
          })
        }
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 8. Patient Age Distribution (BotanicalBarChart + Drill-down Chips)       */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_age_distribution') {
    const raw = (data?.age_distribution || []) as Array<{ band: string; count: number }>;
    const total = raw.reduce((a, r) => a + (Number(r.count) || 0), 0);
    const peak = [...raw].sort((a, b) => (b.count || 0) - (a.count || 0))[0];
    const barData: BotanicalBarDatum[] = raw.map((r) => ({
      label: r.band,
      value: Number(r.count || 0),
    }));
    const barMax = Math.max(4, ...barData.map((b) => b.value));

    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={total} />
            </span>
            {peak && peak.count > 0 && (
              <StatusPill tone="accent">Peak {peak.band}</StatusPill>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDrillDown({ tab: 'patients' })}
            className="text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Cohort</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 flex flex-col justify-center">
          <BotanicalBarChart
            data={barData}
            maxScale={barMax}
            valueUnit=" pts"
            heightPx={160}
            emptyLabel="No age distribution recorded yet."
          />
        </div>

        {raw.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {raw
              .filter((r) => r.count > 0)
              .slice(0, 5)
              .map((r) => (
                <button
                  key={r.band}
                  type="button"
                  onClick={() => onDrillDown({ tab: 'patients', ageBand: r.band })}
                  className="px-2 py-0.5 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--accent-soft)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--primary)] transition-colors tabular-nums cursor-pointer"
                >
                  {r.band}: <strong className="text-[var(--text-primary)]">{r.count}</strong>
                </button>
              ))}
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 9. Patient Growth (BotanicalBarChart + Monthly Delta Header)             */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_patient_growth') {
    const raw = (data?.patient_growth || []) as Array<{ month: string; count: number }>;
    const totalAdded = raw.reduce((a, r) => a + (Number(r.count) || 0), 0);
    const latest = raw[raw.length - 1];
    const barData: BotanicalBarDatum[] = raw.slice(-8).map((r) => ({
      label: r.month,
      value: Number(r.count || 0),
    }));
    const barMax = Math.max(4, ...barData.map((b) => b.value));

    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={totalAdded} prefix="+" />
            </span>
            {latest && (
              <StatusPill tone="positive">
                +{latest.count} in {latest.month}
              </StatusPill>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDrillDown({ tab: 'patients' })}
            className="text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Directory</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 flex flex-col justify-center">
          <BotanicalBarChart
            data={barData}
            maxScale={barMax}
            valueUnit=" linked"
            heightPx={164}
            barColor="var(--chart-3)"
            emptyLabel="No registration timestamps recorded."
          />
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 10. Clinical Review Status (RadialArcGauge + Hatched Breakdown)          */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_review_status') {
    const raw = data?.review_status || [];
    const colorMap: Record<string, string> = {
      Pending: 'var(--butter-strong)',
      Urgent: 'var(--status-error)',
      Reviewed: 'var(--chart-1)',
    };
    const toneMap: Record<string, HatchedTone> = {
      Pending: 'caution',
      Urgent: 'urgent',
      Reviewed: 'primary',
    };
    const items: RadialDistItem[] = raw.map((r: any) => ({
      name: r.status,
      value: r.count,
      color: colorMap[r.status] || 'var(--sage-strong)',
      hatchedTone: toneMap[r.status],
    }));
    return (
      <RadialDistributionCard
        items={items}
        unitLabel="reviews"
        primaryMatch={(n) => n === 'Reviewed'}
        primarySublabel="reviewed"
        compact={isCompactWidth}
        onSegmentClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 11. Attention Priority (Luminous Tonal Card + Hatched Hairline Rows)     */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_patients_attention') {
    const raw = (data?.patients_requiring_attention || []) as Array<{
      priority: string;
      count: number;
    }>;
    const totalUnique = raw.reduce((acc, r) => acc + (Number(r.count) || 0), 0);
    const toneMap: Record<string, HatchedTone> = {
      Emergency: 'urgent',
      Urgent: 'urgent',
      Warning: 'caution',
    };
    const dotMap: Record<string, string> = {
      Emergency: 'var(--status-error)',
      Urgent: 'var(--blush-strong)',
      Warning: 'var(--butter-strong)',
    };

    return (
      <div className="flex flex-col justify-between h-full gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[34px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={totalUnique} />
            </span>
            <StatusPill tone={totalUnique > 0 ? 'urgent' : 'positive'} dot>
              {totalUnique > 0 ? 'Unique patients flagged' : 'No active flags'}
            </StatusPill>
          </div>
          <button
            type="button"
            onClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })}
            className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Open Triage</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] flex-1 flex flex-col justify-center">
          {raw.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--text-muted)]">
              No priority observations recorded.
            </div>
          ) : (
            raw.map((row) => {
              const cnt = Number(row.count || 0);
              const pct = totalUnique > 0 ? Math.round((cnt / totalUnique) * 100) : 0;
              return (
                <button
                  key={row.priority}
                  type="button"
                  onClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })}
                  className="group w-full text-left py-2.5 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-secondary)] transition-colors space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: dotMap[row.priority] || 'var(--primary)' }}
                        aria-hidden="true"
                      />
                      <span>{row.priority}</span>
                    </span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      <strong className="font-semibold text-[var(--text-primary)]">
                        <AnimatedNumber value={cnt} />
                      </strong>{' '}
                      · {pct}%
                    </span>
                  </div>
                  <HatchedProgressBar
                    valuePct={pct}
                    tone={toneMap[row.priority] || 'soft'}
                    heightClassName="h-2"
                    ariaLabel={`${row.priority} priority patients: ${cnt}`}
                  />
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 12. Follow-up Status (Luminous Tonal Card + Hatched Hairline Rows)       */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_followup_status') {
    if (data?.followup_status?.supported === false) {
      return (
        <div className="flex flex-col justify-between h-full gap-4">
          <div className="flex items-center justify-between gap-2">
            <StatusPill tone="neutral">Not configured</StatusPill>
            <button
              type="button"
              onClick={() => onDrillDown({ tab: 'consultations' })}
              className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Schedule</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-h-[120px] rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] p-4 flex flex-col items-center justify-center text-center gap-1.5">
            <Clock className="w-5 h-5 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-[13px] font-semibold text-[var(--text-primary)]">
              Follow-up due-date tracking not yet configured
            </p>
            <p className="text-[11.5px] text-[var(--text-muted)] max-w-[260px] leading-relaxed">
              Manage upcoming clinical check-ins and completed visits from Consultations.
            </p>
          </div>
        </div>
      );
    }

    const items = (data?.followup_status?.items || []) as Array<{
      status: string;
      count: number;
    }>;
    const total = items.reduce((acc, it) => acc + (Number(it.count) || 0), 0);

    return (
      <div className="flex flex-col justify-between h-full gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[34px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={total} />
            </span>
            <StatusPill tone={total > 0 ? 'caution' : 'positive'}>
              {total > 0 ? 'Scheduled tasks' : 'Queue clear'}
            </StatusPill>
          </div>
          <button
            type="button"
            onClick={() => onDrillDown({ tab: 'consultations' })}
            className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Schedule</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] flex-1">
          {items.map((it) => {
            const cnt = Number(it.count || 0);
            const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
            const lower = String(it.status || '').toLowerCase();
            const tone: HatchedTone = lower.includes('overdue')
              ? 'urgent'
              : lower.includes('pending') || lower.includes('due')
              ? 'caution'
              : 'primary';
            return (
              <div key={it.status} className="py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {it.status}
                  </span>
                  <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                    <AnimatedNumber value={cnt} />
                  </span>
                </div>
                <HatchedProgressBar
                  valuePct={pct}
                  tone={tone}
                  heightClassName="h-2"
                  ariaLabel={`${it.status}: ${cnt}`}
                />
              </div>
            );
          })}
        </div>

        {total === 0 && (
          <p className="text-[11.5px] text-[var(--text-muted)]">
            No follow-up due dates scheduled yet.
          </p>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 13. Lab Reviews (RadialArcGauge + Hatched Breakdown)                     */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_lab_review_status') {
    const raw = data?.lab_review_status || [];
    const colorMap: Record<string, string> = {
      'Needs Review': 'var(--butter-strong)',
      'New Reports': 'var(--chart-3)',
      Reviewed: 'var(--chart-1)',
    };
    const toneMap: Record<string, HatchedTone> = {
      'Needs Review': 'caution',
      'New Reports': 'soft',
      Reviewed: 'primary',
    };
    const items: RadialDistItem[] = raw.map((r: any) => ({
      name: r.status,
      value: r.count,
      color: colorMap[r.status] || 'var(--sage-strong)',
      hatchedTone: toneMap[r.status],
    }));
    return (
      <RadialDistributionCard
        items={items}
        unitLabel="reports"
        primaryMatch={(n) => n === 'Reviewed'}
        primarySublabel="reviewed"
        compact={isCompactWidth}
        onSegmentClick={() => onDrillDown({ tab: 'diagnostics' })}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 14. Weekly Check-ins (Hero BotanicalBarChart + AnimatedNumber)           */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_checkin_participation') {
    const raw = (data?.checkin_participation || []) as Array<{
      category: string;
      count: number;
    }>;
    const trend = Array.isArray(data?.engagement_trend) ? data.engagement_trend : [];
    const colorMap: Record<string, string> = {
      Active: 'var(--primary)',
      Intermittent: 'var(--accent-tertiary)',
      Inactive: 'var(--butter-strong)',
      Unclassified: 'var(--border-strong)',
    };
    const total = raw.reduce((acc, r) => acc + (r.count || 0), 0);
    const activeCount = raw
      .filter((r) => r.category === 'Active' || r.category === 'Intermittent')
      .reduce((acc, r) => acc + (r.count || 0), 0);
    const engagedPct = total > 0 ? Math.round((activeCount / total) * 100) : 0;

    if (total === 0 && trend.length === 0) {
      return (
        <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-[var(--text-muted)]">
          No check-in participation data yet.
        </div>
      );
    }

    const recentTrend = trend.slice(-7);
    const firstDt = recentTrend.length > 0 ? parseLocalISODate(recentTrend[0].date) : null;
    const lastDt =
      recentTrend.length > 0
        ? parseLocalISODate(recentTrend[recentTrend.length - 1].date)
        : null;
    const spanDays =
      firstDt && lastDt
        ? Math.round((lastDt.getTime() - firstDt.getTime()) / (1000 * 60 * 60 * 24))
        : 99;
    const useWeekday = spanDays <= 6;

    const barData: BotanicalBarDatum[] =
      recentTrend.length > 0
        ? recentTrend.map((pt: any) => ({
            label: formatBarDateLabel(String(pt.date || ''), useWeekday),
            value: Number(pt.unique_patients || 0),
          }))
        : raw
            .filter((r) => r.category !== 'Unclassified' || (r.count || 0) > 0)
            .map((r) => ({
              label: r.category === 'Intermittent' ? 'Partial' : r.category,
              value: Number(r.count || 0),
            }));

    const cohortSize = Math.max(total, qm.total_patients ?? patients.length, 4);
    const barMax = Math.max(cohortSize, ...barData.map((d) => d.value), 4);
    const legendItems = raw.filter(
      (r) => r.category !== 'Unclassified' || (r.count || 0) > 0
    );

    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[34px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={engagedPct} suffix="%" />
            </span>
            <StatusPill tone="positive">
              {activeCount} of {total} active
            </StatusPill>
          </div>
          {recentTrend.length > 0 && (
            <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
              Last {recentTrend.length}d
            </span>
          )}
        </div>

        <div className="flex-1 flex flex-col justify-center">
          <BotanicalBarChart
            data={barData}
            maxScale={barMax}
            valueUnit={recentTrend.length > 0 ? ' logged' : ' pts'}
            heightPx={156}
            emptyLabel="No recent check-ins recorded yet."
          />
        </div>

        {legendItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 pt-1 text-[12px] text-[var(--text-secondary)]">
            {legendItems.map((r) => (
              <button
                key={r.category}
                type="button"
                onClick={() => onDrillDown({ tab: 'patients' })}
                className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors tabular-nums cursor-pointer"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: colorMap[r.category] || 'var(--primary)' }}
                  aria-hidden="true"
                />
                <span>{r.category}</span>
                <strong className="font-semibold text-[var(--text-primary)]">{r.count}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 15. Patient Engagement Over Time (Gradient Silk Curve + KPI Delta Pill)  */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_engagement_trend') {
    const raw = (data?.engagement_trend || []) as Array<{
      date: string;
      unique_patients: number;
    }>;
    const values = raw.map((r) => Number(r.unique_patients || 0));
    const avgDaily =
      values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;
    const peakVal = values.length > 0 ? Math.max(...values) : 0;

    const mid = Math.floor(values.length / 2);
    const firstAvg =
      mid > 0 ? values.slice(0, mid).reduce((a, b) => a + b, 0) / mid : 0;
    const secondSlice = values.slice(mid);
    const secondAvg =
      secondSlice.length > 0
        ? secondSlice.reduce((a, b) => a + b, 0) / secondSlice.length
        : 0;
    const deltaPct =
      firstAvg > 0 ? Math.round(((secondAvg - firstAvg) / firstAvg) * 100) : 0;

    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={avgDaily} decimals={1} />
            </span>
            <span className="text-[12px] text-[var(--text-muted)]">avg / day</span>
          </div>
          <div className="flex items-center gap-1.5">
            {peakVal > 0 && <StatusPill tone="neutral">Peak {peakVal}</StatusPill>}
            {values.length >= 4 && (
              <StatusPill
                tone={deltaPct > 5 ? 'positive' : deltaPct < -5 ? 'caution' : 'neutral'}
              >
                {deltaPct > 5 ? (
                  <TrendingUp className="w-3 h-3" aria-hidden="true" />
                ) : deltaPct < -5 ? (
                  <TrendingDown className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Minus className="w-3 h-3" aria-hidden="true" />
                )}
                <span>
                  {deltaPct > 0 ? `+${deltaPct}%` : deltaPct < 0 ? `${deltaPct}%` : 'Steady'}
                </span>
              </StatusPill>
            )}
          </div>
        </div>

        <div className="w-full" style={{ height: '176px' }}>
          {raw.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
              No daily engagement logs in window.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={176}>
              <AreaChart data={raw} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="mcEngagementSilk" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.34} />
                    <stop offset="85%" stopColor="var(--chart-1)" stopOpacity={0.04} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid {...MENO_GRID_PROPS} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => formatShortDate(String(v))}
                  tick={{ ...MENO_AXIS_TICK, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ ...MENO_AXIS_TICK, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={MENO_TOOLTIP_CONTENT_STYLE}
                  labelStyle={MENO_TOOLTIP_LABEL_STYLE}
                  itemStyle={MENO_TOOLTIP_ITEM_STYLE}
                  labelFormatter={(l) => formatShortDate(String(l))}
                  formatter={(v: any) => [`${v} unique patients`, 'Logged']}
                />
                <Area
                  type="monotone"
                  dataKey="unique_patients"
                  stroke="var(--chart-1)"
                  fill="url(#mcEngagementSilk)"
                  strokeWidth={2.4}
                  activeDot={{
                    r: 5,
                    fill: 'var(--chart-1)',
                    stroke: 'var(--card-bg)',
                    strokeWidth: 2,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 16. Medication Adherence (RadialArcGauge + Hatched Breakdown)            */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_medication_adherence') {
    const raw = data?.medication_adherence || [];
    const colorMap: Record<string, string> = {
      'High (≥80%)': 'var(--chart-1)',
      'Moderate (50–79%)': 'var(--butter-strong)',
      'Low (<50%)': 'var(--status-error)',
      'Insufficient Data': 'var(--border-strong)',
    };
    const toneMap: Record<string, HatchedTone> = {
      'High (≥80%)': 'primary',
      'Moderate (50–79%)': 'caution',
      'Low (<50%)': 'urgent',
      'Insufficient Data': 'soft',
    };
    const items: RadialDistItem[] = raw.map((r: any) => ({
      name: r.category,
      value: r.count,
      color: colorMap[r.category] || 'var(--sage-strong)',
      hatchedTone: toneMap[r.category],
    }));
    return (
      <RadialDistributionCard
        items={items}
        unitLabel="patients"
        primaryMatch={(n) => n.startsWith('High')}
        primarySublabel="high adh."
        compact={isCompactWidth}
        onSegmentClick={() => onDrillDown({ tab: 'patients' })}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 17. Symptom Progress (Animated HatchedProgressBar Comparison Rows)       */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_symptom_progress') {
    const raw = (data?.symptom_progress || []) as Array<{
      category: string;
      count: number;
    }>;
    const total = raw.reduce((a, r) => a + (Number(r.count) || 0), 0);
    const improved = raw.find((r) => r.category === 'Improved')?.count ?? 0;
    const improvedPct = total > 0 ? Math.round((improved / total) * 100) : 0;

    const toneMap: Record<string, HatchedTone> = {
      Improved: 'primary',
      'No Meaningful Change': 'soft',
      Worsened: 'urgent',
      'Insufficient Data': 'caution',
    };

    if (total === 0) {
      return (
        <div className="flex-1 min-h-[160px] flex items-center justify-center text-xs text-[var(--text-muted)]">
          No symptom trend comparison available yet.
        </div>
      );
    }

    return (
      <div className="flex flex-col justify-between h-full gap-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[30px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={improvedPct} suffix="%" />
            </span>
            <StatusPill tone="positive">{improved} improved</StatusPill>
          </div>
          <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
            {total} evaluated
          </span>
        </div>

        <div className="space-y-2.5 flex-1">
          {raw.map((row) => {
            const cnt = Number(row.count || 0);
            const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
            return (
              <button
                key={row.category}
                type="button"
                onClick={() => onDrillDown({ tab: 'patients' })}
                className="w-full text-left py-1 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-secondary)] transition-colors space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {row.category}
                  </span>
                  <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums shrink-0">
                    <strong className="font-semibold text-[var(--text-primary)]">{cnt}</strong> ·{' '}
                    {pct}%
                  </span>
                </div>
                <HatchedProgressBar
                  valuePct={pct}
                  tone={toneMap[row.category] || 'soft'}
                  heightClassName="h-2.5"
                  ariaLabel={`${row.category}: ${cnt} patients (${pct}%)`}
                />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 18. Biomarker Monitoring (Shaded Reference Band + Outlier Halo Dots)     */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_biomarker_monitoring') {
    return (
      <BiomarkerMonitoringWidget
        biomarkers={data?.biomarkers}
        compact={isCompactWidth}
        onSelectPatient={onSelectPatient}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 19. Menstrual & Bleeding Patterns (RadialArcGauge + Proportional Bars)   */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_bleeding_patterns') {
    const raw = data?.bleeding_patterns || [];
    const items: RadialDistItem[] = raw.map((r: any, i: number) => ({
      name: r.status,
      value: r.count,
      color: PALETTE[i % PALETTE.length],
    }));
    return (
      <RadialDistributionCard
        items={items}
        unitLabel="events"
        compact={isCompactWidth}
        onSegmentClick={() => onDrillDown({ tab: 'patients' })}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 20. Symptom Severity Profile (Animated HatchedProgressBar Rows + Badges) */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_symptom_severity_profile') {
    return (
      <SymptomSeverityProfileWidget
        rows={(data?.symptom_severity_profile || []) as SeverityRow[]}
        onDrillDown={onDrillDown}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 21. Symptom Pattern Heatmap (Oura-style Rounded Tile Matrix)             */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_symptom_heatmap') {
    return <SymptomHeatmapWidget heatmap={data?.symptom_heatmap} />;
  }

  /* ------------------------------------------------------------------------ */
  /* 22. Visit Breakdown / Appointment Distribution (RadialArcGauge)          */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_appointment_distribution') {
    const raw = data?.appointment_distribution || [];
    const colorMap: Record<string, string> = {
      Upcoming: 'var(--chart-1)',
      Completed: 'var(--chart-3)',
      Cancelled: 'var(--border-strong)',
      'Missed / Past Action': 'var(--butter-strong)',
    };
    const toneMap: Record<string, HatchedTone> = {
      Upcoming: 'primary',
      Completed: 'soft',
      Cancelled: 'soft',
      'Missed / Past Action': 'caution',
    };
    const items: RadialDistItem[] = raw.map((r: any) => ({
      name: r.status,
      value: r.count,
      color: colorMap[r.status] || 'var(--sage-strong)',
      hatchedTone: toneMap[r.status],
    }));
    return (
      <RadialDistributionCard
        items={items}
        unitLabel="visits"
        primaryMatch={(n) => n === 'Upcoming' || n === 'Completed'}
        primarySublabel="active"
        compact={isCompactWidth}
        onSegmentClick={() => onDrillDown({ tab: 'consultations' })}
      />
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 23. Consultation Activity / Completed Visits (BotanicalBarChart)         */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_consultation_activity') {
    const raw = (data?.consultation_activity || []) as Array<{
      period: string;
      completed: number;
    }>;
    // Backend returns cumulative buckets (7d, 30d, 90d) — use largest window (90d) to avoid triple-counting
    const largestBucket =
      raw.find((r) => String(r.period).toLowerCase() === '90d') ||
      raw[raw.length - 1] ||
      null;
    const maxVal = raw.reduce((acc, r) => Math.max(acc, Number(r.completed) || 0), 0);
    const headlineCompleted = largestBucket
      ? Math.max(Number(largestBucket.completed) || 0, maxVal)
      : maxVal;
    const headlinePeriod = largestBucket?.period || '90d';
    const barData: BotanicalBarDatum[] = raw.map((r) => ({
      label: r.period,
      value: Number(r.completed || 0),
    }));
    const barMax = Math.max(4, ...barData.map((b) => b.value));

    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={headlineCompleted} />
            </span>
            <StatusPill tone="positive">completed ({headlinePeriod})</StatusPill>
          </div>
          <button
            type="button"
            onClick={() =>
              onDrillDown({ tab: 'consultations', consultFilter: 'completed' })
            }
            className="text-[11.5px] font-medium text-[var(--text-muted)] hover:text-[var(--primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>History</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 flex flex-col justify-center">
          <BotanicalBarChart
            data={barData}
            maxScale={barMax}
            valueUnit=" visits"
            heightPx={156}
            emptyLabel="No completed consultations yet."
          />
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 24. Open Workload (Luminous Tonal Card + Hatched Hairline Ledger)        */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_outstanding_workload') {
    const raw = (data?.outstanding_workload || []) as Array<{
      task: string;
      count: number;
    }>;
    const totalItems = raw.reduce((acc, item) => acc + (Number(item.count) || 0), 0);

    return (
      <div className="flex flex-col justify-between h-full gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans text-[34px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
              <AnimatedNumber value={totalItems} />
            </span>
            <StatusPill tone={totalItems > 0 ? 'caution' : 'positive'}>
              {totalItems > 0 ? 'Open items' : 'All caught up'}
            </StatusPill>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] flex-1 flex flex-col justify-center">
          {raw.map((item) => {
            const cnt = Number(item.count || 0);
            const pct = totalItems > 0 ? Math.round((cnt / totalItems) * 100) : 0;
            const tone: HatchedTone = item.task.includes('Alert') || item.task.includes('Urgent')
              ? 'urgent'
              : item.task.includes('Report')
              ? 'caution'
              : 'primary';
            return (
              <button
                key={item.task}
                type="button"
                onClick={() =>
                  onDrillDown({
                    tab: item.task.includes('Report')
                      ? 'diagnostics'
                      : item.task.includes('Message')
                      ? 'messages'
                      : 'patients',
                  })
                }
                className="group w-full text-left py-2.5 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-secondary)] transition-colors space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {item.task}
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0 tabular-nums">
                    <strong className="font-semibold text-[var(--text-primary)]">
                      <AnimatedNumber value={cnt} />
                    </strong>
                    <ArrowRight
                      className="w-3.5 h-3.5 text-[var(--primary)] opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-hidden="true"
                    />
                  </span>
                </div>
                <HatchedProgressBar
                  valuePct={pct}
                  tone={tone}
                  heightClassName="h-2"
                  ariaLabel={`${item.task}: ${cnt}`}
                />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 25. Clinical Review Queue (Borderless Studio Ledger + Segmented Tabs)    */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_clinical_queue') {
    const pending = alerts.filter((a) => !a.is_acknowledged_by_doctor);
    const urgent = pending.filter((a) =>
      ['urgent', 'emergency', 'high'].includes(String(a.severity_level || '').toLowerCase())
    );
    const reviewed = alerts.filter((a) => a.is_acknowledged_by_doctor);
    const list = queueTab === 'urgent' ? urgent : queueTab === 'reviewed' ? reviewed : pending;

    return (
      <div className="flex flex-col h-full gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl<'pending' | 'urgent' | 'reviewed'>
            size="sm"
            ariaLabel="Filter clinical observations"
            value={queueTab}
            onChange={setQueueTab}
            options={[
              { value: 'pending', label: 'Pending', badge: pending.length },
              { value: 'urgent', label: 'Urgent', badge: urgent.length },
              { value: 'reviewed', label: 'Reviewed', badge: reviewed.length },
            ]}
          />
          <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
            <AnimatedNumber value={list.length} /> total
          </span>
        </div>

        {list.length === 0 ? (
          <BotanicalGoalCelebration
            size="compact"
            title={queueTab === 'reviewed' ? 'No reviewed observations yet' : 'All caught up'}
            subtitle={
              queueTab === 'reviewed'
                ? 'Observations you acknowledge will appear here.'
                : 'No unreviewed clinical observations in this filter.'
            }
            className="flex-1 min-h-[150px]"
          />
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)] -mx-2 px-2">
            {list.slice(0, 6).map((al) => {
              const sev = String(al.severity_level || 'review').toLowerCase();
              const isEm = sev === 'emergency';
              const isUrg = sev === 'urgent' || sev === 'high';
              const pName = al.patient_name || patientNameMap[al.patient_id] || 'Patient';
              const sevLabel = sev.charAt(0).toUpperCase() + sev.slice(1);
              return (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onInspectAlert(al)}
                  className={`group w-full text-left py-3 px-2.5 pl-3 rounded-2xl border-l-[3px] hover:bg-[var(--surface-secondary)] transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                    isEm || isUrg
                      ? 'border-l-[var(--blush-strong)]'
                      : 'border-l-[var(--butter-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <MonogramAvatar name={pName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                        {pName}
                      </div>
                      <p className="text-[12.5px] text-[var(--text-secondary)] leading-snug truncate">
                        {al.condition_name}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <StatusPill
                      tone={isEm ? 'urgent' : isUrg ? 'caution' : 'positive'}
                      dot
                    >
                      {sevLabel}
                    </StatusPill>
                    <span className="text-[12px] font-medium text-[var(--primary)] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100 transition-opacity inline-flex items-center gap-1">
                      <span className="hidden sm:inline">Review</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 26. Upcoming Appointments (Interactive MiniWeekStrip + Monogram Rows)    */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_upcoming_appointments') {
    const active = appointments.filter(
      (a) => a.status !== 'cancelled' && a.status !== 'completed'
    );
    const eventDates = active
      .map((a) => String(a.requested_date || '').slice(0, 10))
      .filter(Boolean);
    const upcoming = active
      .filter((a) => String(a.requested_date || '').slice(0, 10) >= todayISO)
      .sort((a, b) =>
        String(a.requested_date || '').localeCompare(String(b.requested_date || ''))
      );
    const pastAction = active.filter((a) => {
      const d = String(a.requested_date || '').slice(0, 10);
      return d && d < todayISO;
    });

    const displayedVisits = selectedWeekDate
      ? active.filter((a) => String(a.requested_date || '').slice(0, 10) === selectedWeekDate)
      : upcoming;

    return (
      <div className="flex flex-col justify-between h-full gap-3.5">
        <div className="space-y-3 flex-1 min-h-0 flex flex-col">
          <MiniWeekStrip
            selectedIso={selectedWeekDate || todayISO}
            onSelectIso={(iso) => setSelectedWeekDate((prev) => (prev === iso ? null : iso))}
            eventDates={eventDates}
          />

          {selectedWeekDate && (
            <div className="flex items-center justify-between text-[11.5px] text-[var(--text-muted)] px-0.5">
              <span>{formatShortDate(selectedWeekDate)}</span>
              <button
                type="button"
                onClick={() => setSelectedWeekDate(null)}
                className="font-medium text-[var(--primary)] hover:underline cursor-pointer"
              >
                Show all
              </button>
            </div>
          )}

          {displayedVisits.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2.5 py-2">
              <p className="text-[12.5px] text-[var(--text-muted)]">
                {selectedWeekDate
                  ? `No consultations on ${formatShortDate(selectedWeekDate)}`
                  : 'No upcoming visits scheduled'}
              </p>
              {!selectedWeekDate && pastAction.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onDrillDown({ tab: 'consultations', consultFilter: 'past_due' })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium bg-[var(--butter-fill)] text-[var(--butter-text)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    {pastAction.length} past visit{pastAction.length === 1 ? '' : 's'} to wrap up
                  </span>
                  <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)] -mx-2 px-2">
              {displayedVisits.slice(0, 4).map((ap) => {
                const pName = ap.patient_name || patientNameMap[ap.patient_id] || 'Patient';
                const reason = sanitizeText(ap.reason);
                return (
                  <div
                    key={ap.id}
                    className="py-2.5 px-2 rounded-2xl hover:bg-[var(--surface-secondary)] transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MonogramAvatar name={pName} size="sm" />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                          {pName}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-muted)] truncate tabular-nums">
                          {formatShortDate(ap.requested_date)}
                          {reason ? ` · ${reason}` : ''}
                        </div>
                      </div>
                    </div>
                    {ap.meeting_link ? (
                      <a
                        href={ap.meeting_link}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Video className="w-3 h-3" aria-hidden="true" />
                        <span>Join</span>
                      </a>
                    ) : (
                      <CheckCircle2
                        className="w-4 h-4 text-[var(--primary)] shrink-0 opacity-80"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            onScheduleMeeting ? onScheduleMeeting() : onDrillDown({ tab: 'consultations' })
          }
          className="w-full py-2.5 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold transition-colors mc-press inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Schedule consultation</span>
        </button>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 27. Recent Patient Activity (Responsive Studio Borderless Ledger)        */
  /* ------------------------------------------------------------------------ */
  if (widgetId === 'doc_recent_activity') {
    if (activityFeed.length === 0) {
      return (
        <div className="flex-1 min-h-[140px] flex items-center justify-center text-[13px] text-[var(--text-muted)]">
          No recent patient activity recorded.
        </div>
      );
    }
    const useTwoCols = typeof widthUnits !== 'number' || widthUnits >= 8;
    return (
      <div
        className={`grid grid-cols-1 ${
          useTwoCols ? 'lg:grid-cols-2 gap-x-8' : ''
        } gap-y-1 max-h-[280px] sm:max-h-[240px] overflow-y-auto -mx-2 px-2`}
      >
        {activityFeed.slice(0, useTwoCols ? 8 : 6).map((item) => {
          const pName = item.patient_name || patientNameMap[item.patient_id] || 'Patient';
          const eventTitle = sanitizeText(item.title);
          const dateLabel = formatShortDate(item.timestamp || item.created_at);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => item.patient_id && onSelectPatient(item.patient_id)}
              className="group w-full text-left py-2.5 px-2.5 rounded-2xl hover:bg-[var(--surface-secondary)] transition-colors flex items-start sm:items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <div className="mt-0.5 sm:mt-0 shrink-0">
                  <MonogramAvatar name={pName} size="sm" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[13px] leading-snug line-clamp-2">
                    <span className="font-semibold text-[var(--text-primary)]">{pName}</span>
                    {eventTitle && (
                      <span className="text-[var(--text-secondary)] ml-1.5">{eventTitle}</span>
                    )}
                  </div>
                  <span className="block sm:hidden text-[11.5px] text-[var(--text-muted)] tabular-nums">
                    {dateLabel}
                  </span>
                </div>
              </div>
              <span className="hidden sm:inline text-[12px] text-[var(--text-muted)] tabular-nums shrink-0">
                {dateLabel}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return <div className="text-xs text-[var(--text-muted)]">Widget unavailable.</div>;
};
