import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, Info } from 'lucide-react';
import { formatLocalISO, getLocalTodayISO } from '../calendar/MenoCalendarGrid';
import { StatusPill } from '../StatusPill';

/* -------------------------------------------------------------------------- */
/* 1. StudioCard — Luminous borderless 24px floating card                     */
/* -------------------------------------------------------------------------- */
export type StudioCardFinish = 'default' | 'sage' | 'sand' | 'terracotta' | 'eucalyptus';

export function StudioCard({
  children,
  className = '',
  interactive = false,
  padding = 'p-6',
  finish = 'default',
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  padding?: string;
  finish?: StudioCardFinish;
}) {
  const finishClass = finish !== 'default' ? `mc-finish-${finish}` : '';
  return (
    <div
      className={`mc-studio-card ${finishClass} ${interactive ? 'mc-studio-card-interactive' : ''} ${padding} ${className}`}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. OpenCanvasHeader — Editorial title resting directly on the open canvas  */
/* -------------------------------------------------------------------------- */
export function OpenCanvasHeader({
  title,
  subtitle,
  meta,
  actions,
  className = '',
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={`flex flex-col md:flex-row md:items-end justify-between gap-4 pb-1 ${className}`}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-[28px] sm:text-[34px] font-normal tracking-[-0.025em] leading-[1.12] text-[var(--text-primary)]">
            {title}
          </h1>
          {meta}
        </div>
        {subtitle && (
          <div className="text-[13.5px] text-[var(--text-secondary)] flex flex-wrap items-center gap-2">
            {subtitle}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. AnimatedNumber — Smooth GPU-friendly KPI count-up (reduced-motion safe) */
/* -------------------------------------------------------------------------- */
export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
  durationMs = 380,
  className = '',
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}) {
  const safeVal = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState<number>(safeVal);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      (document.documentElement.getAttribute('data-motion') === 'reduced' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (reduced || durationMs <= 0) {
      setDisplay(safeVal);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const from = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (safeVal - from) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(safeVal);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeVal, durationMs]);

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString();
  const targetLabel = `${prefix}${decimals > 0 ? safeVal.toFixed(decimals) : Math.round(safeVal)}${suffix}`;

  return (
    <span aria-label={targetLabel} className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. HatchedProgressBar — Tactile diagonal-hatched capsule progress bar      */
/* -------------------------------------------------------------------------- */
export type HatchedTone = 'primary' | 'soft' | 'urgent' | 'caution';

export function HatchedProgressBar({
  valuePct,
  tone = 'primary',
  heightClassName = 'h-3.5',
  className = '',
  ariaLabel,
}: {
  valuePct: number;
  tone?: HatchedTone;
  heightClassName?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(valuePct)));
  const fillClass =
    tone === 'urgent'
      ? 'mc-hatched-urgent'
      : tone === 'caution'
      ? 'mc-hatched-caution'
      : tone === 'soft'
      ? 'mc-hatched-soft'
      : 'mc-hatched-primary';

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
      className={`w-full ${heightClassName} rounded-full bg-[var(--surface-secondary)] overflow-hidden p-[2px] ${className}`}
    >
      <div
        className={`h-full rounded-full mc-bar-grow-x ${fillClass}`}
        style={{ width: `${clamped > 0 ? Math.max(clamped, 8) : 0}%` }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. RadialArcGauge — Animated SVG rounded-cap progress ring                 */
/* -------------------------------------------------------------------------- */
export function RadialArcGauge({
  valuePct,
  size = 84,
  strokeWidth = 8,
  color = 'var(--primary)',
  trackColor = 'var(--surface-secondary)',
  centerLabel,
  centerSublabel,
  className = '',
}: {
  valuePct: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  centerLabel?: React.ReactNode;
  centerSublabel?: React.ReactNode;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke-dashoffset 520ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />
      </svg>
      {(centerLabel !== undefined || centerSublabel !== undefined) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          {centerLabel !== undefined && (
            <span className="font-sans text-[15px] font-semibold text-[var(--text-primary)] leading-none tabular-nums">
              {centerLabel}
            </span>
          )}
          {centerSublabel !== undefined && (
            <span className="text-[10px] text-[var(--text-muted)] mt-0.5 leading-none">
              {centerSublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. MiniSparkline — Crisp inline SVG silk sparkline with soft gradient fill */
/* -------------------------------------------------------------------------- */
export function MiniSparkline({
  values,
  width = 88,
  height = 28,
  stroke = 'var(--primary)',
  className = '',
}: {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
  className?: string;
}) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const id = useMemo(() => `mcSpark_${Math.random().toString(36).slice(2, 8)}`, []);

  if (clean.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <line
          x1="2"
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke="var(--border-strong)"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          opacity="0.6"
        />
      </svg>
    );
  }

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const range = Math.max(max - min, 1);
  const pad = 3;
  const pts = clean.map((v, i) => {
    const x = pad + (i / (clean.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return { x, y };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${height} L ${pts[0].x.toFixed(1)} ${height} Z`;
  const last = pts[pts.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${className}`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.24" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${id})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mc-line-draw"
      />
      <circle cx={last.x} cy={last.y} r="2.6" fill={stroke} />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. BiomarkerRangeBar — Streamlined Apple Health / Function Health gauge    */
/* -------------------------------------------------------------------------- */
export function BiomarkerRangeBar({
  name,
  value,
  unit = '',
  low,
  high,
  flag,
  subtitle,
  compact = false,
  variant = 'inline',
  unitSystem = 'conventional',
}: {
  name: string;
  value: number;
  unit?: string;
  low?: number | null;
  high?: number | null;
  flag?: string | null;
  subtitle?: string;
  compact?: boolean;
  variant?: 'inline' | 'detailed';
  unitSystem?: 'conventional' | 'si';
}) {
  const rawVal = Number(value);
  const converted =
    unitSystem === 'si' && Number.isFinite(rawVal)
      ? (() => {
          const key = name.trim().toLowerCase();
          const r = (n: number, d = 1) => Number(n.toFixed(d));
          const sc = (f: number, u: string, d = 1) => ({
            v: r(rawVal * f, d),
            u,
            lo: typeof low === 'number' ? r(low * f, d) : low,
            hi: typeof high === 'number' ? r(high * f, d) : high,
          });
          if (key.includes('estradiol') || key === 'e2') return sc(3.671, 'pmol/L', 0);
          if (key.includes('testosterone')) return sc(0.0347, 'nmol/L', 2);
          if (key.includes('hemoglobin') || key === 'hb') return sc(10, 'g/L', 0);
          if (key.includes('free t4') || key === 'ft4') return sc(12.87, 'pmol/L', 1);
          if (key === 'amh' || key.includes('anti-mullerian')) return sc(7.14, 'pmol/L', 2);
          if (key.includes('ferritin')) return { v: rawVal, u: 'µg/L', lo: low, hi: high };
          if (key.includes('vitamin d') || key.includes('25-oh')) return sc(2.496, 'nmol/L', 0);
          if (key.includes('fsh') || key === 'lh') return { v: rawVal, u: 'IU/L', lo: low, hi: high };
          return { v: rawVal, u: unit, lo: low, hi: high };
        })()
      : { v: rawVal, u: unit, lo: low, hi: high };

  const numVal = converted.v;
  const dispUnit = converted.u;
  const dispLow = converted.lo;
  const dispHigh = converted.hi;

  const hasRange =
    typeof dispLow === 'number' &&
    typeof dispHigh === 'number' &&
    Number.isFinite(dispLow) &&
    Number.isFinite(dispHigh) &&
    dispHigh > dispLow;

  const normFlag = String(flag || '').toLowerCase();
  const isHigh =
    normFlag === 'high' || normFlag === 'elevated' || (hasRange && numVal > dispHigh!);
  const isLow = normFlag === 'low' || (hasRange && numVal < dispLow!);
  const isAbnormal = isHigh || isLow;

  let pinPct = 50;
  if (hasRange) {
    const span = dispHigh! - dispLow!;
    const minTrack = dispLow! - span * 0.45;
    const maxTrack = dispHigh! + span * 0.45;
    pinPct = ((numVal - minTrack) / Math.max(maxTrack - minTrack, 0.001)) * 100;
    pinPct = Math.max(4, Math.min(96, pinPct));
  } else if (isHigh) {
    pinPct = 86;
  } else if (isLow) {
    pinPct = 14;
  }

  const statusLabel = isHigh ? 'High' : isLow ? 'Low' : 'Optimal';
  const pinColor = isAbnormal ? 'var(--status-error)' : 'var(--primary)';
  const isInline = variant === 'inline' || compact;

  return (
    <div className={isInline ? 'py-2.5 space-y-1.5' : 'py-3 space-y-2'}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0 flex items-baseline gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: pinColor }}
              aria-hidden="true"
            />
            <span
              className={`font-semibold truncate ${
                isInline ? 'text-[13px]' : 'text-[13.5px]'
              } ${isAbnormal ? 'text-[var(--blush-text)]' : 'text-[var(--text-primary)]'}`}
            >
              {name}
            </span>
          </div>
          {isInline && hasRange && (
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              Ref {dispLow}–{dispHigh}
            </span>
          )}
          {subtitle && !isInline && (
            <p className="w-full text-[11.5px] text-[var(--text-muted)] pl-3.5 mt-0.5 leading-snug">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-sans text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums">
            {Number.isFinite(numVal) ? numVal : '—'}
            {dispUnit && (
              <span className="text-[11px] font-normal text-[var(--text-muted)] ml-1">
                {dispUnit}
              </span>
            )}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
              isAbnormal
                ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                : 'bg-[var(--accent-soft)] text-[var(--primary)]'
            }`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Slim Horizontal Reference Range Track */}
      <div className="pl-3.5 space-y-1">
        <div className="relative h-1.5 rounded-full bg-[var(--surface-secondary)] overflow-visible">
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 rounded-full"
            style={{
              left: '24%',
              width: '52%',
              backgroundColor: 'color-mix(in srgb, var(--primary) 22%, transparent)',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[var(--card-bg)] shadow-warm-xs transition-[left] duration-300"
            style={{
              left: `${pinPct}%`,
              backgroundColor: pinColor,
            }}
          />
        </div>

        {!isInline && hasRange && (
          <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)] tabular-nums">
            <span>Low</span>
            <span>
              Reference: {dispLow}–{dispHigh} {dispUnit}
            </span>
            <span>High</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 8. BotanicalWatermark — Subtle custom SVG eucalyptus sprig for focal card  */
/* -------------------------------------------------------------------------- */
export function BotanicalWatermark({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 180"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M195 168C162 138 134 98 112 36"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.34"
      />
      <path
        d="M158 132C126 134 102 118 98 94C122 92 146 106 158 132Z"
        fill="currentColor"
        opacity="0.16"
      />
      <path
        d="M138 98C104 94 82 74 82 48C108 50 130 70 138 98Z"
        fill="currentColor"
        opacity="0.22"
      />
      <path
        d="M120 62C96 54 84 34 90 14C110 22 122 40 120 62Z"
        fill="currentColor"
        opacity="0.18"
      />
      <path
        d="M168 138C188 116 206 96 204 72C182 82 168 108 168 138Z"
        fill="currentColor"
        opacity="0.2"
      />
      <path
        d="M144 102C168 82 184 58 176 32C154 44 142 72 144 102Z"
        fill="currentColor"
        opacity="0.15"
      />
      <path
        d="M174 166C146 154 114 150 74 156"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.24"
      />
      <ellipse
        cx="94"
        cy="144"
        rx="20"
        ry="10"
        transform="rotate(-14 94 144)"
        fill="currentColor"
        opacity="0.14"
      />
      <ellipse
        cx="60"
        cy="158"
        rx="16"
        ry="8"
        transform="rotate(8 60 158)"
        fill="currentColor"
        opacity="0.12"
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* 9. MiniWeekStrip — MindBridge-inspired 7-day horizontal strip              */
/* -------------------------------------------------------------------------- */
const SHORT_DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

export function MiniWeekStrip({
  selectedIso,
  onSelectIso,
  eventDates = [],
  referenceDate,
}: {
  selectedIso: string;
  onSelectIso?: (iso: string) => void;
  eventDates?: string[];
  referenceDate?: Date;
}) {
  const todayIso = getLocalTodayISO();
  const eventSet = useMemo(() => new Set(eventDates.map((d) => String(d).slice(0, 10))), [eventDates]);

  const weekDays = useMemo(() => {
    const base = referenceDate ? new Date(referenceDate) : new Date();
    const mondayOffset = (base.getDay() + 6) % 7;
    const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - mondayOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const iso = formatLocalISO(d);
      return {
        iso,
        dayLabel: SHORT_DAYS[i],
        dayNum: d.getDate(),
        isToday: iso === todayIso,
        hasEvent: eventSet.has(iso),
      };
    });
  }, [referenceDate, todayIso, eventSet]);

  return (
    <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label="Current week">
      {weekDays.map((day) => {
        const isSelected = selectedIso === day.iso;
        return (
          <button
            key={day.iso}
            type="button"
            onClick={() => onSelectIso?.(day.iso)}
            aria-pressed={isSelected}
            className="flex flex-col items-center gap-1.5 py-1 rounded-xl hover:bg-[var(--surface-tint)] transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-[var(--text-muted)]">{day.dayLabel}</span>
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center text-[12.5px] font-semibold tabular-nums transition-colors ${
                isSelected
                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-xs'
                  : day.isToday
                  ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {day.dayNum}
            </span>
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                day.hasEvent
                  ? isSelected
                    ? 'bg-[var(--primary)] opacity-100'
                    : 'bg-[var(--accent-secondary)] opacity-90'
                  : 'opacity-0'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 10. BotanicalBarChart — Rounded bars + hatched ghosts + collision-free tip */
/* -------------------------------------------------------------------------- */
export interface BotanicalBarDatum {
  label: string;
  value: number;
  maxValue?: number;
  detail?: string;
}

const AXIS_FONT_PX = 11;
const AXIS_MOBILE_FONT_PX = 10;
const AXIS_MIN_FONT_PX = 9.5;

interface AxisLabelFit {
  text: string;
  fontSize: string;
  truncate: boolean;
}

/**
 * Shortens an axis label that cannot fit its column, so a bar is never labelled "Nov …":
 * "Nov 12" → "12", "September" → "Sep". Returns null when no shorter form is safe.
 */
function toConciseAxisLabel(label: string): string | null {
  const trimmed = label.trim();
  const wordThenNumber = trimmed.match(/^[A-Za-z]{3,9}\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/);
  if (wordThenNumber) return wordThenNumber[1];
  const numberThenWord = trimmed.match(/^(\d{1,2})(?:st|nd|rd|th)?[-\s][A-Za-z]{3,9}$/);
  if (numberThenWord) return numberThenWord[1];
  const longWord = trimmed.match(/^[A-Za-z]{4,9}$/);
  if (longWord) return trimmed.slice(0, 3);
  return null;
}

/** Picks how a label should render so it fits `allowedWidth` without an awkward ellipsis. */
function resolveAxisLabel(
  label: string,
  naturalWidth: number,
  allowedWidth: number,
  baseFontPx: number
): AxisLabelFit {
  if (!Number.isFinite(naturalWidth) || naturalWidth <= allowedWidth) {
    return { text: label, fontSize: `${baseFontPx}px`, truncate: false };
  }
  // 1) Keep the full label on a slightly smaller type size.
  const shrunkFont = (baseFontPx * allowedWidth) / naturalWidth;
  if (shrunkFont >= AXIS_MIN_FONT_PX) {
    const rounded = Math.floor(shrunkFont * 2) / 2;
    return { text: label, fontSize: `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}px`, truncate: false };
  }
  // 2) Fall back to a concise form; ellipsis is only a last-resort safety net.
  const concise = toConciseAxisLabel(label);
  if (concise) return { text: concise, fontSize: `${baseFontPx}px`, truncate: true };
  return { text: label, fontSize: `${AXIS_MIN_FONT_PX}px`, truncate: true };
}

function sameLabelFits(a: AxisLabelFit[] | null, b: AxisLabelFit[]): boolean {
  if (!a || a.length !== b.length) return false;
  return b.every(
    (fit, i) => fit.text === a[i].text && fit.fontSize === a[i].fontSize && fit.truncate === a[i].truncate
  );
}

export function BotanicalBarChart({
  data,
  maxScale = 24,
  valueUnit = '/24',
  heightPx = 186,
  emptyLabel = 'No recent entries recorded yet.',
  barColor,
}: {
  data: BotanicalBarDatum[];
  maxScale?: number;
  valueUnit?: string;
  heightPx?: number;
  emptyLabel?: string;
  barColor?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [labelFits, setLabelFits] = useState<AxisLabelFit[] | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  /** Measures each label against its (narrow) column and picks a form that fits cleanly. */
  const measureAxisLabels = useCallback(() => {
    const root = rootRef.current;
    const current = dataRef.current;
    const grid = root?.querySelector<HTMLElement>('[data-bar-grid]');
    const firstColumn = grid?.querySelector<HTMLElement>('[data-bar-column]');
    if (!root || !grid || !firstColumn || !current || current.length === 0) return;

    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    // A label may spill into half of each neighbouring gutter without touching its neighbour.
    const allowedWidth = firstColumn.clientWidth + gap - 2;
    if (allowedWidth <= 0) return;

    const baseFontPx =
      typeof window !== 'undefined' && window.innerWidth < 640
        ? AXIS_MOBILE_FONT_PX
        : AXIS_FONT_PX;

    const probe = document.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;pointer-events:none;';
    probe.style.fontSize = `${baseFontPx}px`;
    probe.style.fontWeight = '500';
    root.appendChild(probe);
    try {
      const next = current.map((d) => {
        probe.textContent = d.label;
        return resolveAxisLabel(d.label, probe.getBoundingClientRect().width, allowedWidth, baseFontPx);
      });
      setLabelFits((prev) => (sameLabelFits(prev, next) ? prev : next));
    } finally {
      probe.remove();
    }
  }, []);

  const labelsKey = (data || []).map((d) => d.label).join('\u0001');

  // Measure before paint so labels never flash truncated on first render.
  useLayoutEffect(() => {
    measureAxisLabels();
  }, [labelsKey, measureAxisLabels]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => measureAxisLabels());
      resizeObserver.observe(root);
    }
    window.addEventListener('resize', measureAxisLabels);

    // Web-font metrics can change label widths once Figtree finishes loading.
    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) measureAxisLabels();
    });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measureAxisLabels);
    };
  }, [measureAxisLabels]);

  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-2xl bg-[var(--surface-tint)] text-[13px] text-[var(--text-muted)]"
        style={{ height: `${heightPx}px` }}
      >
        {emptyLabel}
      </div>
    );
  }

  const safeMax = Math.max(maxScale, ...data.map((d) => d.value), 1);
  const ticks = [safeMax, Math.round(safeMax * 0.66), Math.round(safeMax * 0.33), 0];
  const activeDatum = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div ref={rootRef} className="relative select-none space-y-2">
      {/* Dedicated inline hover readout strip — NEVER overlaps card header pills! */}
      <div className="h-5 flex items-center justify-end text-[11.5px] tabular-nums">
        {activeDatum ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] font-semibold mc-animate-fade">
            <span>{activeDatum.label}</span>
            <span>·</span>
            <span>
              {activeDatum.value}
              {valueUnit}
            </span>
          </span>
        ) : (
          <span className="text-[var(--text-muted)] text-[11px]">Tap or hover a bar</span>
        )}
      </div>

      <div className="flex gap-3" style={{ height: `${Math.max(120, heightPx - 28)}px` }}>
        {/* Minimal Y-axis ticks */}
        <div className="flex flex-col justify-between pb-6 text-[11px] text-[var(--text-muted)] tabular-nums text-right w-7 shrink-0">
          {ticks.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>

        {/* Columns */}
        <div
          data-bar-grid
          className="flex-1 grid gap-2 sm:gap-3 items-end pb-6 relative"
          style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}
        >
          {/* Whisper horizontal reference lines */}
          <div className="pointer-events-none absolute inset-0 bottom-6 flex flex-col justify-between">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="w-full border-b border-dashed"
                style={{ borderColor: 'var(--chart-grid)', opacity: i === 3 ? 0.9 : 0.45 }}
              />
            ))}
          </div>

          {data.map((d, idx) => {
            const pct = Math.max(0, Math.min(100, (d.value / safeMax) * 100));
            const ghostPct = Math.min(100, Math.max(pct + 18, 42));
            const isHovered = hoveredIdx === idx;
            const dimmed = hoveredIdx !== null && !isHovered;
            const fillStart = barColor || 'var(--primary)';
            const fit = labelFits && labelFits.length === data.length ? labelFits[idx] : null;
            return (
              <div
                key={`${d.label}-${idx}`}
                data-bar-column
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(idx)}
                tabIndex={0}
                aria-label={`${d.label}: ${d.value}${valueUnit}`}
                className="relative h-full flex flex-col justify-end items-center group outline-none cursor-pointer"
              >
                <div
                  className="w-full max-w-[40px] rounded-t-xl rounded-b-md relative flex items-end overflow-hidden transition-opacity duration-150"
                  style={{ height: `${ghostPct}%`, opacity: dimmed ? 0.62 : 1 }}
                >
                  <div className="absolute inset-0 mc-hatched-ghost rounded-t-xl" />
                  <div
                    className="relative w-full rounded-t-xl rounded-b-md mc-bar-grow-y transition-[transform,filter] duration-150"
                    style={{
                      height: `${ghostPct > 0 ? Math.min(100, (pct / ghostPct) * 100) : 0}%`,
                      background: isHovered
                        ? fillStart
                        : `linear-gradient(180deg, ${fillStart} 0%, color-mix(in srgb, ${fillStart} 70%, var(--accent-tertiary)) 100%)`,
                      minHeight: d.value > 0 ? '8px' : '0px',
                    }}
                  />
                </div>

                <span
                  className={`absolute -bottom-6 whitespace-nowrap text-[10px] sm:text-[11px] font-medium text-[var(--text-muted)] tabular-nums ${
                    !fit || fit.truncate ? 'max-w-full truncate' : ''
                  }`}
                  style={fit ? { fontSize: fit.fontSize } : undefined}
                >
                  {fit ? fit.text : d.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 11. EligibilityProgressBanner — 30-Day Clinical Data Collection Progress    */
/* -------------------------------------------------------------------------- */
/**
 * Canonical 30-day clinical data-collection eligibility. Mirrors the backend
 * `evaluate_observation_eligibility()` payload: only unique calendar days with all 6 core
 * symptom codes answered count toward the diagnostic baseline.
 */
export interface DiagnosticEligibility {
  required_observation_days: number;
  valid_observation_days: number;
  incomplete_observation_days: number;
  total_logged_days: number;
  days_remaining: number;
  progress_pct: number;
  is_eligible: boolean;
  eligibility_status: 'eligible' | 'incomplete_data' | 'insufficient_data' | string;
  message?: string;
}

export interface EligibilityProgressBannerProps {
  /** Eligibility payload (canonical or partial). Renders nothing when no day count is available. */
  eligibility?: Partial<DiagnosticEligibility> | null;
  /** Opens today's check-in — shows the optional CTA button while collecting. */
  onStartCheckIn?: () => void;
  /** Alias of `onStartCheckIn`, kept so call sites that pass `onAction` keep working. */
  onAction?: () => void;
  /** Custom label for the optional CTA button (defaults to "Start Today’s Check-in"). */
  actionLabel?: string;
  /** Denser variant for modals and report headers; hides the long clinical explanation. */
  compact?: boolean;
  /** Quiet context prefix — e.g. the patient's name when shown inside the clinician portal. */
  subjectLabel?: string;
  className?: string;
}

const DEFAULT_DIAGNOSTIC_BASELINE_DAYS = 30;

interface NormalizedDiagnosticEligibility {
  requiredDays: number;
  validDays: number;
  incompleteDays: number;
  totalLoggedDays: number;
  daysRemaining: number;
  progressPct: number;
  isEligible: boolean;
}

function toNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
}

/**
 * Tolerantly normalizes a backend eligibility payload. Returns `null` when no observation-day
 * count is present so callers never render invented progress.
 */
function normalizeDiagnosticEligibility(
  raw: Partial<DiagnosticEligibility> | null | undefined
): NormalizedDiagnosticEligibility | null {
  if (!raw || typeof raw !== 'object') return null;

  const validDays = toNonNegativeInt(raw.valid_observation_days);
  if (validDays === null) return null;

  const required = toNonNegativeInt(raw.required_observation_days);
  const requiredDays = required !== null && required > 0 ? required : DEFAULT_DIAGNOSTIC_BASELINE_DAYS;
  const incompleteDays = toNonNegativeInt(raw.incomplete_observation_days) ?? 0;
  const progressPct = Math.max(
    0,
    Math.min(
      100,
      typeof raw.progress_pct === 'number' && Number.isFinite(raw.progress_pct)
        ? raw.progress_pct
        : (validDays / requiredDays) * 100
    )
  );

  return {
    requiredDays,
    validDays,
    incompleteDays,
    totalLoggedDays: toNonNegativeInt(raw.total_logged_days) ?? validDays + incompleteDays,
    daysRemaining: toNonNegativeInt(raw.days_remaining) ?? Math.max(0, requiredDays - validDays),
    progressPct,
    isEligible: typeof raw.is_eligible === 'boolean' ? raw.is_eligible : validDays >= requiredDays,
  };
}

const dayWord = (count: number) => (count === 1 ? 'day' : 'days');

/**
 * Shared Patient + Doctor portal banner for the 30-day clinical data-collection gate.
 * While collecting: a calm progress card with an explicit "no premature conclusions / red flags
 * stay live from Day 1" explanation. Once met: a compact positive micro-strip.
 */
export function EligibilityProgressBanner({
  eligibility,
  onStartCheckIn,
  onAction,
  actionLabel,
  compact = false,
  subjectLabel,
  className = '',
}: EligibilityProgressBannerProps) {
  const data = normalizeDiagnosticEligibility(eligibility);
  if (!data) return null;

  const { requiredDays, validDays, incompleteDays, daysRemaining, progressPct, isEligible } = data;

  if (isEligible) {
    return (
      <div
        aria-label={`${requiredDays}-day diagnostic baseline met with ${validDays} valid days`}
        className={`inline-flex flex-wrap items-center gap-x-2 gap-y-1.5 ${className}`}
      >
        <StatusPill tone="positive" dot className="py-1 px-3">
          {requiredDays}-Day Diagnostic Baseline Met
        </StatusPill>
        <span className="text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
          ({validDays} valid {dayWord(validDays)})
        </span>
      </div>
    );
  }

  const startCheckIn = onStartCheckIn ?? onAction;
  const hasOnlyIncompleteDays = validDays === 0 && incompleteDays > 0;
  const lead = hasOnlyIncompleteDays
    ? `No complete observation days yet — ${incompleteDays} incomplete ${dayWord(incompleteDays)} logged. Longer-term pattern screening unlocks at ${requiredDays} complete days.`
    : `${validDays} of ${requiredDays} complete observation ${dayWord(requiredDays)} recorded. Longer-term pattern screening unlocks once all ${requiredDays} complete days are collected.`;

  return (
    <section
      aria-label={`${requiredDays}-Day Clinical Data Collection Progress`}
      className={`mc-studio-card mc-finish-sage ${
        compact ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 sm:p-6 space-y-4'
      } ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {requiredDays}-Day Clinical Data Collection Progress
            </h2>
            <StatusPill tone="accent" dot>
              Collecting data
            </StatusPill>
          </div>
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {subjectLabel && (
              <>
                <span className="font-semibold text-[var(--text-primary)]">{subjectLabel}</span>
                {' · '}
              </>
            )}
            {lead}
          </p>
        </div>

        <div className="shrink-0 sm:text-right">
          <div className="font-sans text-[28px] font-semibold tracking-[-0.025em] leading-none text-[var(--text-primary)] tabular-nums">
            {Math.round(progressPct)}%
          </div>
          <div className="text-[11.5px] text-[var(--text-muted)] mt-1 tabular-nums">
            {daysRemaining > 0
              ? `${daysRemaining} ${dayWord(daysRemaining)} to go`
              : 'Complete days recorded'}
          </div>
        </div>
      </div>

      <HatchedProgressBar
        valuePct={progressPct}
        tone="primary"
        heightClassName="h-3"
        ariaLabel={`${requiredDays}-day clinical data collection: ${validDays} of ${requiredDays} valid days logged`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--border-hairline)] text-[11.5px] font-semibold text-[var(--text-primary)] tabular-nums">
          {validDays} / {requiredDays} valid days logged
        </span>
        {incompleteDays > 0 && (
          <span className="inline-flex items-start gap-1.5 px-2.5 py-1 rounded-full bg-[var(--butter-fill)] border border-[var(--caution-border)] text-[11.5px] font-medium text-[var(--butter-text)] leading-snug">
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
            <span>
              Incomplete days don’t count toward the {requiredDays}-day diagnostic baseline (
              {incompleteDays} {incompleteDays === 1 ? 'excluded' : 'total'})
            </span>
          </span>
        )}
      </div>

      {!compact && (
        <p className="pt-3 border-t border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] leading-relaxed">
          A complete day means all 6 core symptoms were logged in one daily check-in. Acute safety
          red flags remain active from Day 1; chronic differential screening unlocks at{' '}
          {requiredDays} complete observation days.
        </p>
      )}

      {startCheckIn && (
        <div
          className={`flex justify-end ${
            compact ? '' : 'pt-3 border-t border-[var(--border-hairline)]'
          }`}
        >
          <button
            type="button"
            onClick={startCheckIn}
            className="mc-press min-h-[40px] px-4 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{actionLabel || 'Start Today’s Check-in'}</span>
          </button>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 12. MonogramAvatar — Consistent botanical tinted circular initials         */
/* -------------------------------------------------------------------------- */
const AVATAR_TONES = [
  { bg: 'var(--accent-soft)', text: 'var(--primary)' },
  { bg: 'var(--peach-fill)', text: 'var(--blush-text)' },
  { bg: 'var(--lavender-fill)', text: 'var(--lavender-text)' },
  { bg: 'var(--powder-blue-fill)', text: 'var(--powder-blue-text)' },
  { bg: 'var(--butter-fill)', text: 'var(--butter-text)' },
];

export function MonogramAvatar({
  name,
  size = 'md',
  active = false,
  className = '',
}: {
  name?: string | null;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
}) {
  const cleaned = (name || 'M').replace(/^dr\.?\s+/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : cleaned.slice(0, 2).toUpperCase() || 'M';

  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) hash = (hash * 31 + cleaned.charCodeAt(i)) | 0;
  const tone = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-[11px]'
      : size === 'lg'
      ? 'w-12 h-12 text-[15px]'
      : 'w-10 h-10 text-[12.5px]';

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full font-semibold flex items-center justify-center shrink-0 transition-colors ${className}`}
      style={
        active
          ? { backgroundColor: 'var(--primary)', color: 'var(--text-on-accent)' }
          : { backgroundColor: tone.bg, color: tone.text }
      }
    >
      {initials}
    </span>
  );
}
