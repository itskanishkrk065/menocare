import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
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
  Clock,
  ShieldAlert,
  FileText,
  Video,
  CheckCircle2,
  Users,
  CalendarCheck,
  ClipboardList,
} from 'lucide-react';
import { OVERVIEW_COLORS } from '../theme/overviewTokens';
import type { DashboardComponentSize } from '../dashboard/types';

export interface DoctorDrillDown {
  tab: 'patients' | 'consultations' | 'diagnostics' | 'messages' | 'overview';
  stage?: string;
  priority?: 'all' | 'attention' | 'stable';
  ageBand?: string;
  consultFilter?: 'all' | 'today' | 'upcoming' | 'past_due' | 'completed' | 'cancelled';
}

export interface DoctorWidgetRenderProps {
  widgetId: string;
  data: any;
  patients: any[];
  alerts: any[];
  appointments: any[];
  activityFeed: any[];
  patientNameMap: Record<string, string>;
  size?: DashboardComponentSize;
  widthUnits?: number;
  heightUnits?: number;
  onDrillDown: (target: DoctorDrillDown) => void;
  onSelectPatient: (patientId: string) => void;
  onInspectAlert: (alert: any) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: OVERVIEW_COLORS.cardBg,
  borderColor: OVERVIEW_COLORS.cardBorder,
  borderRadius: '10px',
  fontSize: '12px',
  color: OVERVIEW_COLORS.textPrimary,
};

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

interface DonutWidgetProps {
  items: { name: string; value: number; color: string; drill?: DoctorDrillDown }[];
  centerLabel: string;
  onSegmentClick?: (item: any) => void;
}

const DonutWithLegend: React.FC<DonutWidgetProps> = ({
  items,
  centerLabel,
  onSegmentClick,
}) => {
  const [activeSlice, setActiveSlice] = useState<string | null>(null);
  const total = items.reduce((acc, it) => acc + it.value, 0);
  const nonZero = items.filter((it) => it.value > 0);

  if (total === 0) {
    return (
      <div className="h-[170px] flex items-center justify-center text-xs text-[var(--text-secondary)]">
        No recorded data available.
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 h-full">
      <div className="relative w-40 h-40 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={nonZero}
              dataKey="value"
              nameKey="name"
              innerRadius={48}
              outerRadius={70}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
              onMouseEnter={(_, idx) => setActiveSlice(nonZero[idx]?.name ?? null)}
              onMouseLeave={() => setActiveSlice(null)}
              onClick={(entry) => onSegmentClick?.(entry)}
              className={onSegmentClick ? 'cursor-pointer' : ''}
            >
              {nonZero.map((entry, idx) => (
                <Cell
                  key={entry.name || idx}
                  fill={entry.color}
                  fillOpacity={activeSlice && activeSlice !== entry.name ? 0.32 : 1}
                  stroke={OVERVIEW_COLORS.cardBg}
                  strokeWidth={2}
                  className="motion-safe:transition-opacity motion-safe:duration-150"
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(val: any, name: any) => {
                const pct = total > 0 ? Math.round((Number(val) / total) * 100) : 0;
                return [`${val} (${pct}%)`, name];
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-sans text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums leading-none">
            {total}
          </span>
          <span className="text-[11px] font-medium text-[var(--text-muted)] mt-1">{centerLabel}</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2 min-w-0">
        {items.map((it) => {
          const pct = total > 0 ? Math.round((it.value / total) * 100) : 0;
          const isHighlighted = activeSlice === it.name;
          const isDimmed = activeSlice !== null && !isHighlighted;
          return (
            <button
              key={it.name}
              type="button"
              disabled={!onSegmentClick && !it.drill}
              onMouseEnter={() => it.value > 0 && setActiveSlice(it.name)}
              onMouseLeave={() => setActiveSlice(null)}
              onFocus={() => it.value > 0 && setActiveSlice(it.name)}
              onBlur={() => setActiveSlice(null)}
              onClick={() => onSegmentClick?.(it)}
              className={`w-full text-left py-1.5 px-2.5 rounded-lg motion-safe:transition-all disabled:hover:bg-transparent space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/50 ${
                isHighlighted
                  ? 'bg-[var(--surface-soft)] ring-1 ring-[var(--primary)]/35'
                  : 'hover:bg-[var(--surface-soft)]'
              } ${isDimmed ? 'opacity-65' : 'opacity-100'}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: it.color }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[var(--text-primary)] truncate">{it.name}</span>
                </span>
                <span className="text-[var(--text-secondary)] tabular-nums shrink-0">
                  <strong className="font-semibold text-[var(--text-primary)]">{it.value}</strong> · {pct}%
                </span>
              </div>
              <div className="h-1 w-full rounded-full bg-[var(--surface-soft)] overflow-hidden">
                <div
                  className="h-full rounded-full motion-safe:transition-all"
                  style={{ width: `${Math.max(pct, it.value > 0 ? 4 : 0)}%`, backgroundColor: it.color }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const DoctorWidgetRenderer: React.FC<DoctorWidgetRenderProps> = ({
  widgetId,
  data,
  patients,
  alerts,
  appointments,
  activityFeed,
  patientNameMap,
  size = 'M',
  widthUnits,
  heightUnits,
  onDrillDown,
  onSelectPatient,
  onInspectAlert,
}) => {
  const [selectedBiomarker, setSelectedBiomarker] = useState<'FSH' | 'Estradiol' | 'Hemoglobin' | 'Ferritin'>('FSH');
  const [queueTab, setQueueTab] = useState<'pending' | 'urgent' | 'reviewed'>('pending');
  const [hoveredStage, setHoveredStage] = useState<string | null>(null);

  const todayISO = getLocalTodayISO();
  const qm = data?.quick_metrics || {};
  const effectiveSize: DashboardComponentSize =
    typeof widthUnits === 'number'
      ? widthUnits >= 9
        ? 'L'
        : widthUnits >= 5
        ? 'M'
        : 'S'
      : size;

  const isTallKpi = typeof heightUnits === 'number' && heightUnits >= 11;
  const isWideKpi = typeof widthUnits === 'number' && widthUnits >= 6;

  // Individual First-Class KPI Card Widgets (Minimal, Neutral + Restrained Semantic Accents)
  if (widgetId === 'doc_kpi_total_patients') {
    const val = qm.total_patients ?? patients.length;
    const newMonth = qm.new_patients_this_month ?? 0;
    const stages = (data?.stage_distribution || []).slice(0, 3);
    return (
      <button
        type="button"
        onClick={() => onDrillDown({ tab: 'patients' })}
        className="w-full h-full text-left rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] bg-[var(--card-bg)] hover:border-[var(--primary)]/60 transition-all flex flex-col justify-between gap-3"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      >
        <div className="flex items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <span className="text-[13px] font-semibold text-[var(--text-primary)] block leading-snug">
              Total Patients
            </span>
            <span className="text-xs text-[var(--text-secondary)] block mt-0.5">
              Active linked cohort
            </span>
          </div>
          <span className="w-8 h-8 rounded-lg bg-[var(--sage-fill)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3 w-full">
          <div className="flex items-baseline gap-3">
            <span className="font-sans text-[40px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums leading-none">
              {val}
            </span>
            {effectiveSize !== 'S' && (
              <span className="text-xs font-medium text-[var(--sage-text)] bg-[var(--sage-fill)] px-2.5 py-0.5 rounded-full tabular-nums">
                {newMonth} new this month
              </span>
            )}
          </div>

          {isWideKpi && stages.length > 0 && (
            <div className="hidden sm:flex flex-wrap items-center gap-1.5">
              {stages.map((st: any) => (
                <span
                  key={st.key || st.label}
                  className="px-2.5 py-1 rounded-full bg-[var(--surface-soft)] border border-[var(--card-border)] text-[11px] font-medium text-[var(--text-secondary)] tabular-nums"
                >
                  {st.label}: <strong className="text-[var(--text-primary)]">{st.count}</strong>
                </span>
              ))}
            </div>
          )}

          <span className="text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1 shrink-0">
            <span>Directory</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>

        {effectiveSize === 'L' && !isWideKpi && stages.length > 0 && (
          <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-wrap gap-2 w-full">
            {stages.map((st: any) => (
              <span
                key={st.key || st.label}
                className="px-2.5 py-0.5 rounded-full bg-[var(--surface-soft)] text-[11px] font-medium text-[var(--text-secondary)] tabular-nums"
              >
                {st.label}: {st.count}
              </span>
            ))}
          </div>
        )}
      </button>
    );
  }

  if (widgetId === 'doc_kpi_attention') {
    const val = qm.patients_needing_attention ?? 0;
    const emergency = qm.emergency_priority_patients ?? 0;
    const pendingObs = alerts.filter((a) => !a.is_acknowledged_by_doctor).length;
    const hasAttention = val > 0;
    const attentionBreakdown = (data?.patients_requiring_attention || []) as { priority: string; count: number }[];
    return (
      <button
        type="button"
        onClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })}
        className="w-full h-full text-left rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] bg-[var(--card-bg)] hover:border-[var(--primary)]/60 transition-all flex flex-col justify-between gap-4"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      >
        <div className="flex items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <span className="text-[13px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5 leading-snug">
              {hasAttention && (
                <span className="w-2 h-2 rounded-full bg-[var(--blush-strong)] shrink-0" aria-hidden="true" />
              )}
              <span>Patients Needing Attention</span>
            </span>
            <span className="text-xs text-[var(--text-secondary)] block mt-0.5 tabular-nums">
              {pendingObs} unreviewed observations
            </span>
          </div>
          <span
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              hasAttention
                ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                : 'bg-[var(--surface-soft)] text-[var(--primary)]'
            }`}
          >
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-3 w-full">
          <span
            className={`font-sans font-semibold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums leading-none ${
              isTallKpi ? 'text-[52px]' : 'text-[40px]'
            }`}
          >
            {val}
          </span>
          {effectiveSize !== 'S' && !isTallKpi && (
            <span
              className={`text-xs font-medium px-2.5 py-0.5 rounded-full tabular-nums ${
                emergency > 0
                  ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                  : 'bg-[var(--surface-soft)] text-[var(--text-secondary)]'
              }`}
            >
              {emergency} emergency priority
            </span>
          )}
          {!isTallKpi && (
            <span className="text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1 shrink-0">
              <span>Triage</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          )}
        </div>

        {(isTallKpi || effectiveSize === 'L') && (
          <div className="space-y-3 w-full">
            {attentionBreakdown.length > 0 && (
              <div className="rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] p-3 space-y-2">
                {attentionBreakdown.map((p) => {
                  const isEm = String(p.priority).toLowerCase() === 'emergency';
                  const pct = val > 0 ? Math.round((p.count / val) * 100) : 0;
                  return (
                    <div key={p.priority} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-medium text-[var(--text-primary)]">{p.priority}</span>
                        <span className="text-[var(--text-secondary)]">
                          <strong className="font-semibold text-[var(--text-primary)]">{p.count}</strong> · {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--card-bg)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(pct, p.count > 0 ? 6 : 0)}%`,
                            backgroundColor: isEm ? 'var(--blush-strong)' : 'var(--butter-strong)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {isTallKpi && (
              <div className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] flex items-center justify-between text-xs font-semibold">
                <span className="tabular-nums opacity-90 font-medium">
                  {emergency} emergency · {pendingObs} pending
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span>Open Triage Queue</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </div>
            )}
          </div>
        )}
      </button>
    );
  }

  if (widgetId === 'doc_kpi_upcoming_visits') {
    const val = qm.upcoming_appointments ?? 0;
    const todayCnt = qm.todays_appointments ?? 0;
    const pastAction = appointments.filter((a) => {
      const d = String(a.requested_date || '').slice(0, 10);
      return d && d < todayISO && a.status !== 'cancelled' && a.status !== 'completed';
    }).length;
    return (
      <button
        type="button"
        onClick={() => onDrillDown({ tab: 'consultations', consultFilter: 'upcoming' })}
        className="w-full h-full text-left rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] bg-[var(--card-bg)] hover:border-[var(--primary)]/60 transition-all flex flex-col justify-between gap-3"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      >
        <div className="flex items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <span className="text-[13px] font-semibold text-[var(--text-primary)] block leading-snug">
              Upcoming Appointments
            </span>
            <span className="text-xs text-[var(--text-secondary)] block mt-0.5 tabular-nums">
              {todayCnt} scheduled today
            </span>
          </div>
          <span className="w-8 h-8 rounded-lg bg-[var(--surface-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <CalendarCheck className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-end justify-between gap-3 w-full">
          <span className="font-sans text-[40px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums leading-none">
            {val}
          </span>
          {effectiveSize !== 'S' && pastAction > 0 && (
            <span className="text-xs font-medium text-[var(--butter-text)] bg-[var(--butter-fill)] px-2.5 py-0.5 rounded-full tabular-nums">
              {pastAction} past action needed
            </span>
          )}
          <span className="text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1 shrink-0">
            <span>Calendar</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>

        {effectiveSize === 'L' && (
          <div className="pt-2.5 border-t border-[var(--card-border)] flex items-center justify-between text-xs text-[var(--text-secondary)] w-full">
            <span>Telehealth &amp; in-clinic schedule</span>
            <span className="tabular-nums">{pastAction} awaiting completion</span>
          </div>
        )}
      </button>
    );
  }

  if (widgetId === 'doc_kpi_followups') {
    const val = qm.pending_followups ?? 0;
    const overdue = qm.overdue_followups ?? 0;
    const hasOverdue = overdue > 0;
    return (
      <button
        type="button"
        onClick={() => onDrillDown({ tab: 'consultations' })}
        className="w-full h-full text-left rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] bg-[var(--card-bg)] hover:border-[var(--primary)]/60 transition-all flex flex-col justify-between gap-3"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      >
        <div className="flex items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <span className="text-[13px] font-semibold text-[var(--text-primary)] block leading-snug">
              Pending Follow-ups
            </span>
            <span
              className={`text-xs block mt-0.5 tabular-nums ${
                hasOverdue ? 'text-[var(--blush-text)] font-medium' : 'text-[var(--text-secondary)]'
              }`}
            >
              {overdue} overdue
            </span>
          </div>
          <span
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              hasOverdue
                ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                : 'bg-[var(--surface-soft)] text-[var(--primary)]'
            }`}
          >
            <ClipboardList className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-end justify-between gap-3 w-full">
          <span className="font-sans text-[40px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums leading-none">
            {val}
          </span>
          {effectiveSize !== 'S' && (
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Due today: 0
            </span>
          )}
          <span className="text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1 shrink-0">
            <span>Review</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </div>

        {effectiveSize === 'L' && (
          <div className="pt-2.5 border-t border-[var(--card-border)] text-xs text-[var(--text-secondary)] w-full">
            No dedicated follow-up due-date records in backend schema.
          </div>
        )}
      </button>
    );
  }

  // 1. Practice Snapshot (Editorial Primary Strip + Secondary Chips)
  if (widgetId === 'doc_quick_metrics') {
    const primary = [
      { label: 'Total Patients', value: qm.total_patients ?? patients.length, target: { tab: 'patients' as const } },
      { label: 'Patients Needing Attention', value: qm.patients_needing_attention ?? 0, target: { tab: 'patients' as const, priority: 'attention' as const } },
      { label: 'Upcoming Appointments', value: qm.upcoming_appointments ?? 0, target: { tab: 'consultations' as const, consultFilter: 'upcoming' as const } },
      { label: 'Pending Follow-ups', value: qm.pending_followups ?? 0, target: { tab: 'consultations' as const } },
    ];
    const secondary = [
      { label: 'Emergency priority', value: qm.emergency_priority_patients ?? 0, target: { tab: 'patients' as const, priority: 'attention' as const } },
      { label: 'Today visits', value: qm.todays_appointments ?? 0, target: { tab: 'consultations' as const, consultFilter: 'today' as const } },
      { label: 'New this month', value: qm.new_patients_this_month ?? 0, target: { tab: 'patients' as const } },
      { label: 'Unread messages', value: qm.unread_patient_messages ?? 0, target: { tab: 'messages' as const } },
      { label: 'Reports awaiting review', value: qm.reports_awaiting_review ?? 0, target: { tab: 'diagnostics' as const } },
    ];
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--card-border)]">
          {primary.map((m, idx) => (
            <button
              key={m.label}
              type="button"
              onClick={() => onDrillDown(m.target)}
              className={`text-left py-1.5 ${idx > 0 ? 'lg:pl-5' : ''} ${idx < primary.length - 1 ? 'lg:pr-5' : ''} hover:opacity-80 transition-opacity`}
            >
              <div className="text-xs text-[var(--text-muted)]">{m.label}</div>
              <div className="font-sans text-3xl font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">
                {m.value}
              </div>
            </button>
          ))}
        </div>
        <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-wrap items-center gap-2">
          {secondary.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onDrillDown(s.target)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)] text-[11px] text-[var(--text-secondary)] transition-colors tabular-nums"
            >
              <span>{s.label}:</span>
              <strong className="font-semibold text-[var(--text-primary)]">{s.value}</strong>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // A. Menopausal Stage Distribution
  if (widgetId === 'doc_stage_distribution') {
    const raw = data?.stage_distribution || [];
    const total = raw.reduce((acc: number, r: any) => acc + (r.count || 0), 0);
    if (total === 0) {
      return (
        <div className="h-full min-h-[160px] flex items-center justify-center text-xs text-[var(--text-secondary)]">
          No menopausal stage data available.
        </div>
      );
    }
    const activeStageObj = raw.find((r: any) => (r.key || r.label) === hoveredStage);
    return (
      <div className="flex flex-col justify-between h-full gap-4">
        {/* Proportional stacked cohort bar with interactive hover/focus highlight */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
              {activeStageObj ? activeStageObj.label : 'Cohort distribution'}
            </span>
            <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
              {activeStageObj
                ? `${activeStageObj.count} (${total > 0 ? Math.round((activeStageObj.count / total) * 100) : 0}%)`
                : `${total} patients`}
            </span>
          </div>
          <div className="h-3 w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--surface-soft)]">
            {raw.map((r: any, idx: number) => {
              const stageId = r.key || r.label;
              const pct = (r.count / total) * 100;
              if (pct <= 0) return null;
              const isDimmed = hoveredStage !== null && hoveredStage !== stageId;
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
                  style={{ width: `${pct}%`, backgroundColor: PALETTE[idx % PALETTE.length] }}
                  className={`h-full motion-safe:transition-opacity focus:outline-none ${
                    isDimmed ? 'opacity-35' : 'opacity-100'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Interactive stage rows */}
        <div className="space-y-2 flex-1">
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
                className={`w-full text-left p-2 rounded-xl motion-safe:transition-all space-y-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/50 ${
                  isHighlighted
                    ? 'bg-[var(--surface-soft)] ring-1 ring-[var(--primary)]/35'
                    : 'hover:bg-[var(--surface-soft)]'
                } ${isDimmed ? 'opacity-65' : 'opacity-100'}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: color }} aria-hidden="true" />
                    <span className="font-medium text-[var(--text-primary)] truncate">{r.label}</span>
                  </span>
                  <span className="text-[var(--text-secondary)] tabular-nums shrink-0">
                    <strong className="font-semibold text-[var(--text-primary)]">{r.count}</strong> · {pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--surface-soft)] overflow-hidden">
                  <div className="h-full rounded-full motion-safe:transition-all" style={{ width: `${Math.max(pct, r.count > 0 ? 4 : 0)}%`, backgroundColor: color }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // B. Clinical Status Distribution
  if (widgetId === 'doc_clinical_status') {
    const raw = data?.clinical_status_distribution || [];
    const items = raw.map((r: any) => ({
      name: r.status,
      value: r.count,
      color: CLINICAL_STATUS_COLORS[r.status] || '#8E9F86',
    }));
    return (
      <DonutWithLegend
        items={items}
        centerLabel="cohort"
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

  // C. Patient Age Distribution
  if (widgetId === 'doc_age_distribution') {
    const raw = data?.age_distribution || [];
    return (
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={raw} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
            <XAxis dataKey="band" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} patients`, 'Count']} />
            <Bar
              dataKey="count"
              fill="#5B6F54"
              radius={[6, 6, 0, 0]}
              className="cursor-pointer"
              onClick={(entry: any) => onDrillDown({ tab: 'patients', ageBand: entry?.band })}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // D. Patient Growth
  if (widgetId === 'doc_patient_growth') {
    const raw = data?.patient_growth || [];
    return (
      <div className="h-[180px] w-full">
        {raw.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-charcoal-muted">
            No registration timestamps recorded.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={raw} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} linked`, 'New Patients']} />
              <Bar
                dataKey="count"
                fill="#7A9B96"
                radius={[6, 6, 0, 0]}
                className="cursor-pointer"
                onClick={() => onDrillDown({ tab: 'patients' })}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    );
  }

  // E. Clinical Review Status
  if (widgetId === 'doc_review_status') {
    const raw = data?.review_status || [];
    const colorMap: Record<string, string> = { Pending: '#D9A760', Urgent: '#BA1A1A', Reviewed: '#5B6F54' };
    const items = raw.map((r: any) => ({
      name: r.status,
      value: r.count,
      color: colorMap[r.status] || '#8E9F86',
    }));
    return <DonutWithLegend items={items} centerLabel="reviews" onSegmentClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })} />;
  }

  // F. Patients Requiring Attention (deduplicated)
  if (widgetId === 'doc_patients_attention') {
    const raw = data?.patients_requiring_attention || [];
    const colorMap: Record<string, string> = { Emergency: '#BA1A1A', Urgent: '#C0564B', Warning: '#D9A760' };
    return (
      <div className="h-[170px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={raw} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="priority" width={78} tick={{ fontSize: 11, fill: 'var(--text-primary)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} unique patients`, 'Patients']} />
            <Bar
              dataKey="count"
              radius={[0, 6, 6, 0]}
              barSize={18}
              className="cursor-pointer"
              onClick={() => onDrillDown({ tab: 'patients', priority: 'attention' })}
            >
              {raw.map((e: any) => (
                <Cell key={e.priority} fill={colorMap[e.priority] || '#5B6F54'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // G. Follow-up Status
  if (widgetId === 'doc_followup_status') {
    const items = data?.followup_status?.items || [];
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {items.map((it: any) => (
            <div key={it.status} className="p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)]">
              <div className="text-[11px] text-charcoal-muted">{it.status}</div>
              <div className="font-sans text-xl font-semibold text-[var(--text-primary)] tabular-nums">{it.count}</div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-charcoal-muted">
          No dedicated follow-up due-date records exist in the backend schema.
        </p>
      </div>
    );
  }

  // H. Laboratory Review Status
  if (widgetId === 'doc_lab_review_status') {
    const raw = data?.lab_review_status || [];
    const colorMap: Record<string, string> = { 'Needs Review': '#D9A760', 'New Reports': '#7A9B96', Reviewed: '#5B6F54' };
    const items = raw.map((r: any) => ({ name: r.status, value: r.count, color: colorMap[r.status] || '#8E9F86' }));
    return <DonutWithLegend items={items} centerLabel="reports" onSegmentClick={() => onDrillDown({ tab: 'diagnostics' })} />;
  }

  // I. Check-in Participation (Hero Engagement Rate + Real-Data Sparkline + Status Tiles)
  if (widgetId === 'doc_checkin_participation') {
    const raw = data?.checkin_participation || [];
    const trend = Array.isArray(data?.engagement_trend) ? data.engagement_trend : [];
    const colorMap: Record<string, string> = { Active: '#5B6F54', Intermittent: '#7A9B96', Inactive: '#D9A760', Unclassified: '#C5BEB3' };
    const total = raw.reduce((acc: number, r: any) => acc + (r.count || 0), 0);
    const activeCount = raw
      .filter((r: any) => r.category === 'Active' || r.category === 'Intermittent')
      .reduce((acc: number, r: any) => acc + (r.count || 0), 0);
    const engagedPct = total > 0 ? Math.round((activeCount / total) * 100) : 0;

    if (total === 0) {
      return (
        <div className="h-full min-h-[160px] flex items-center justify-center text-xs text-[var(--text-secondary)]">
          No check-in participation data available.
        </div>
      );
    }

    return (
      <div className="flex flex-col justify-between h-full gap-3">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="font-sans text-3xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums leading-none">
                {engagedPct}%
              </span>
              <span className="text-xs font-medium text-[var(--text-secondary)]">engaged</span>
            </div>
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              {activeCount} of {total} patients
            </span>
          </div>
          <div className="h-2 w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--surface-soft)]">
            {raw.map((r: any) => {
              const pct = (r.count / total) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={r.category}
                  title={`${r.category}: ${r.count} (${Math.round(pct)}%)`}
                  style={{ width: `${pct}%`, backgroundColor: colorMap[r.category] || '#8E9F86' }}
                  className="h-full"
                />
              );
            })}
          </div>
        </div>

        {trend.length >= 2 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>Daily active check-ins</span>
              <span className="tabular-nums">{trend.length}d logged</span>
            </div>
            <div className="h-11 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    labelFormatter={(v) => String(v)}
                    formatter={(v: any) => [`${v} unique patients`, 'Logged']}
                  />
                  <Area
                    type="monotone"
                    dataKey="unique_patients"
                    stroke="#5B6F54"
                    fill="#5B6F54"
                    fillOpacity={0.14}
                    strokeWidth={1.75}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {raw.map((r: any) => {
            const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
            const c = colorMap[r.category] || '#8E9F86';
            return (
              <button
                key={r.category}
                type="button"
                onClick={() => onDrillDown({ tab: 'patients' })}
                className="text-left p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)]/50 transition-colors"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c }} aria-hidden="true" />
                  <span className="truncate">{r.category}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between tabular-nums">
                  <span className="font-sans text-lg font-semibold text-[var(--text-primary)]">{r.count}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">{pct}%</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // J. Patient Engagement Over Time
  if (widgetId === 'doc_engagement_trend') {
    const raw = data?.engagement_trend || [];
    return (
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={raw} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} minTickGap={22} />
            <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} unique patients`, 'Logged']} />
            <Area type="monotone" dataKey="unique_patients" stroke="#5B6F54" fill="#5B6F54" fillOpacity={0.2} strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // K. Medication Adherence
  if (widgetId === 'doc_medication_adherence') {
    const raw = data?.medication_adherence || [];
    const colorMap: Record<string, string> = { 'High (≥80%)': '#5B6F54', 'Moderate (50–79%)': '#D9A760', 'Low (<50%)': '#BA1A1A', 'Insufficient Data': '#C5BEB3' };
    const items = raw.map((r: any) => ({ name: r.category, value: r.count, color: colorMap[r.category] || '#8E9F86' }));
    return <DonutWithLegend items={items} centerLabel="patients" onSegmentClick={() => onDrillDown({ tab: 'patients' })} />;
  }

  // L. Patient-Reported Symptom Progress
  if (widgetId === 'doc_symptom_progress') {
    const raw = data?.symptom_progress || [];
    const colorMap: Record<string, string> = { Improved: '#5B6F54', 'No Meaningful Change': '#7A9B96', Worsened: '#B85D51', 'Insufficient Data': '#C5BEB3' };
    return (
      <div className="h-[175px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={raw} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" horizontal={false} />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="category" width={128} tick={{ fontSize: 11, fill: 'var(--text-primary)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} patients`, 'Period Shift']} />
            <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={16} className="cursor-pointer" onClick={() => onDrillDown({ tab: 'patients' })}>
              {raw.map((e: any) => (
                <Cell key={e.category} fill={colorMap[e.category] || '#8E9F86'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // M. Biomarker Monitoring
  if (widgetId === 'doc_biomarker_monitoring') {
    const series = data?.biomarkers?.[selectedBiomarker] || [];
    const refLow = series.find((s: any) => s.ref_low != null)?.ref_low;
    const refHigh = series.find((s: any) => s.ref_high != null)?.ref_high;
    const unit = series[0]?.unit || '';

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(['FSH', 'Estradiol', 'Hemoglobin', 'Ferritin'] as const).map((bm) => (
            <button
              key={bm}
              type="button"
              onClick={() => setSelectedBiomarker(bm)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                selectedBiomarker === bm
                  ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                  : 'bg-[var(--surface-soft)] text-charcoal-muted border-[var(--card-border)] hover:text-charcoal'
              }`}
            >
              {bm} ({(data?.biomarkers?.[bm] || []).length})
            </button>
          ))}
        </div>

        <div className="h-[170px] w-full">
          {series.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-charcoal-muted">
              No {selectedBiomarker} measurements recorded.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
                {refLow != null && refHigh != null && (
                  <ReferenceArea y1={refLow} y2={refHigh} fill="#5B6F54" fillOpacity={0.08} />
                )}
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v: any, _n: any, props: any) => [
                    `${v} ${unit} (${props.payload.patient_name})`,
                    selectedBiomarker,
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#5B6F54"
                  strokeWidth={2}
                  dot={{ r: 4, fill: '#5B6F54', cursor: 'pointer' }}
                  onClick={(e: any) => {
                    if (e?.payload?.patient_id) onSelectPatient(e.payload.patient_id);
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    );
  }

  // N. Menstrual & Bleeding Patterns
  if (widgetId === 'doc_bleeding_patterns') {
    const raw = data?.bleeding_patterns || [];
    const items = raw.map((r: any, i: number) => ({
      name: r.status,
      value: r.count,
      color: PALETTE[i % PALETTE.length],
    }));
    return <DonutWithLegend items={items} centerLabel="events" onSegmentClick={() => onDrillDown({ tab: 'patients' })} />;
  }

  // O. Symptom Severity Profile (Stacked Bar)
  if (widgetId === 'doc_symptom_severity_profile') {
    const raw = data?.symptom_severity_profile || [];
    return (
      <div className="h-[190px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={raw} layout="vertical" margin={{ top: 4, right: 12, left: 12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="symptom" width={92} tick={{ fontSize: 11, fill: 'var(--text-primary)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="none" stackId="a" fill="#E2DBD0" name="None (0)" />
            <Bar dataKey="mild" stackId="a" fill="#8E9F86" name="Mild (1)" />
            <Bar dataKey="moderate" stackId="a" fill="#D9A760" name="Moderate (2)" />
            <Bar dataKey="severe" stackId="a" fill="#B85D51" name="Severe (3–4)" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // P. Symptom Pattern Heatmap
  if (widgetId === 'doc_symptom_heatmap') {
    const hm = data?.symptom_heatmap || { dates: [], symptoms: [], cells: [] };
    const cellMap = useMemo(() => {
      const m: Record<string, number | null> = {};
      for (const c of hm.cells || []) m[`${c.symptom}|${c.date}`] = c.avg;
      return m;
    }, [hm]);

    if (!hm.dates?.length) {
      return <div className="py-8 text-center text-xs text-charcoal-muted">No heatmap entries in window.</div>;
    }

    const cellStyle = (val: number | null | undefined): React.CSSProperties => {
      if (val == null) return { backgroundColor: 'transparent', border: '1px dashed var(--card-border)' };
      if (val < 0.5) return { backgroundColor: OVERVIEW_COLORS.sandFill };
      if (val < 1.5) return { backgroundColor: OVERVIEW_COLORS.sageFill };
      if (val < 2.5) return { backgroundColor: OVERVIEW_COLORS.butterFill };
      return { backgroundColor: OVERVIEW_COLORS.blushFill };
    };

    return (
      <div className="space-y-2 overflow-x-auto">
        <div className="min-w-[520px] space-y-1.5">
          {hm.symptoms.map((sym: string) => (
            <div key={sym} className="flex items-center gap-2">
              <span className="w-24 text-[11px] text-[var(--text-primary)] truncate shrink-0">{sym}</span>
              <div className="flex-1 grid gap-1" style={{ gridTemplateColumns: `repeat(${hm.dates.length}, minmax(0, 1fr))` }}>
                {hm.dates.map((dt: string) => {
                  const v = cellMap[`${sym}|${dt}`];
                  return (
                    <div
                      key={dt}
                      title={`${sym} · ${dt}: ${v != null ? `${v}/4` : 'Missing check-in'}`}
                      className="h-5 rounded"
                      style={cellStyle(v)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)] pt-1 pl-26">
            <span>{hm.dates[0]?.slice(5)}</span>
            <span>Dashed = Missing · Sand = 0 · Blush = ≥2.5/4</span>
            <span>{hm.dates[hm.dates.length - 1]?.slice(5)}</span>
          </div>
        </div>
      </div>
    );
  }

  // Q. Appointment Distribution
  if (widgetId === 'doc_appointment_distribution') {
    const raw = data?.appointment_distribution || [];
    const colorMap: Record<string, string> = {
      Upcoming: '#5B6F54',
      Completed: '#7A9B96',
      Cancelled: '#C5BEB3',
      'Missed / Past Action': '#D9A760',
    };
    const items = raw.map((r: any) => ({ name: r.status, value: r.count, color: colorMap[r.status] || '#8E9F86' }));
    return <DonutWithLegend items={items} centerLabel="visits" onSegmentClick={() => onDrillDown({ tab: 'consultations' })} />;
  }

  // R. Consultation Activity
  if (widgetId === 'doc_consultation_activity') {
    const raw = data?.consultation_activity || [];
    return (
      <div className="h-[160px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={raw} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--card-border)" vertical={false} />
            <XAxis dataKey="period" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [`${v} completed`, 'Consultations']} />
            <Bar dataKey="completed" fill="#5B6F54" radius={[6, 6, 0, 0]} className="cursor-pointer" onClick={() => onDrillDown({ tab: 'consultations', consultFilter: 'completed' })} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // T. Outstanding Clinical Workload
  if (widgetId === 'doc_outstanding_workload') {
    const raw = data?.outstanding_workload || [];
    return (
      <div className="space-y-2">
        {raw.map((item: any) => (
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
            className="w-full flex items-center justify-between p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)] transition-colors text-xs"
          >
            <span className="text-charcoal font-medium">{item.task}</span>
            <span className="font-sans text-lg font-semibold text-[var(--text-primary)] tabular-nums">
              {item.count}
            </span>
          </button>
        ))}
      </div>
    );
  }

  // Clinical Review Queue Widget
  if (widgetId === 'doc_clinical_queue') {
    const pending = alerts.filter((a) => !a.is_acknowledged_by_doctor);
    const urgent = pending.filter((a) => ['urgent', 'emergency', 'high'].includes(String(a.severity_level || '').toLowerCase()));
    const reviewed = alerts.filter((a) => a.is_acknowledged_by_doctor);
    const list = queueTab === 'urgent' ? urgent : queueTab === 'reviewed' ? reviewed : pending;

    return (
      <div className="flex flex-col h-full gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'pending', label: `Pending (${pending.length})` },
                { id: 'urgent', label: `Urgent (${urgent.length})` },
                { id: 'reviewed', label: `Reviewed (${reviewed.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setQueueTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                  queueTab === t.id
                    ? 'bg-[var(--primary)] text-white'
                    : 'bg-[var(--surface-soft)] text-[var(--text-secondary)] border border-[var(--card-border)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            Showing {Math.min(list.length, 6)} of {list.length}
          </span>
        </div>

        {list.length === 0 ? (
          <div className="flex-1 min-h-[160px] flex items-center justify-center rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] p-6 text-center text-xs text-[var(--text-secondary)]">
            No clinical observations in this filter.
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--card-border)] pr-1">
            {list.slice(0, 6).map((al) => {
              const sev = String(al.severity_level || 'review').toLowerCase();
              const isEm = sev === 'emergency';
              const isUrg = sev === 'urgent' || sev === 'high';
              const pName = al.patient_name || patientNameMap[al.patient_id] || 'Patient';
              return (
                <div
                  key={al.id}
                  onClick={() => onInspectAlert(al)}
                  className="py-3.5 px-2.5 rounded-xl border-l-2 border-transparent hover:border-[var(--primary)] hover:bg-[var(--surface-soft)] cursor-pointer motion-safe:transition-colors flex items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        isEm ? 'bg-[var(--blush-strong)]' : isUrg ? 'bg-[var(--butter-strong)]' : 'bg-[var(--sage-strong)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                          {pName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize shrink-0 ${
                            isEm
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : isUrg
                              ? 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                              : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                          }`}
                        >
                          {sev}
                        </span>
                      </div>
                      <p className="text-[13px] text-[var(--text-secondary)] leading-snug line-clamp-1">
                        {al.condition_name}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectAlert(al);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <span>Inspect</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Upcoming Appointments Widget
  if (widgetId === 'doc_upcoming_appointments') {
    const active = appointments.filter((a) => a.status !== 'cancelled' && a.status !== 'completed');
    const upcoming = active.filter((a) => String(a.requested_date || '').slice(0, 10) >= todayISO);
    const pastAction = active.filter((a) => {
      const d = String(a.requested_date || '').slice(0, 10);
      return d && d < todayISO;
    });

    return (
      <div className="flex flex-col justify-between h-full gap-4">
        {upcoming.length === 0 ? (
          <div className="space-y-3 flex-1">
            <div className="rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] p-4 space-y-1.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                No upcoming visits scheduled
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                0 appointments for today ({todayISO}) or upcoming dates.
              </p>
            </div>
            {pastAction.length > 0 && (
              <button
                type="button"
                onClick={() => onDrillDown({ tab: 'consultations', consultFilter: 'past_due' })}
                className="w-full text-left text-xs font-medium text-[var(--butter-text)] bg-[var(--butter-fill)] border border-[var(--card-border)] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 hover:opacity-90 transition-opacity"
              >
                <span className="inline-flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{pastAction.length} past-date visits awaiting completion</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[var(--card-border)] flex-1 overflow-y-auto">
            {upcoming.slice(0, 4).map((ap) => (
              <div key={ap.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {ap.patient_name || patientNameMap[ap.patient_id] || 'Patient'}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">
                    {String(ap.requested_date || '').slice(0, 10)} · {sanitizeText(ap.reason)}
                  </div>
                </div>
                {ap.meeting_link ? (
                  <a href={ap.meeting_link} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0">
                    <Video className="w-3.5 h-3.5" /> Join
                  </a>
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
                )}
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-[var(--card-border)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onDrillDown({ tab: 'consultations' })}
            className="w-full py-2 px-3.5 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold hover:opacity-90 motion-safe:transition-opacity inline-flex items-center justify-center gap-1.5"
          >
            <span>Open Full Calendar</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // Recent Patient Activity Widget (Subtle Vertical Timeline Rail)
  if (widgetId === 'doc_recent_activity') {
    if (activityFeed.length === 0) {
      return (
        <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
          No recent patient activity recorded.
        </div>
      );
    }
    return (
      <div className="relative pl-5 ml-2 border-l border-[var(--card-border)] max-h-[260px] overflow-y-auto pr-1 space-y-1">
        {activityFeed.slice(0, 8).map((item) => (
          <div
            key={item.id}
            onClick={() => item.patient_id && onSelectPatient(item.patient_id)}
            className="relative py-2.5 px-3 rounded-xl hover:bg-[var(--surface-soft)] cursor-pointer motion-safe:transition-colors flex items-center justify-between gap-4"
          >
            <span
              className="absolute -left-[25px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[var(--card-bg)] border-2 border-[var(--primary)]/70"
              aria-hidden="true"
            />
            <div className="min-w-0 text-[13px] truncate">
              <span className="font-semibold text-[var(--text-primary)]">
                {item.patient_name || patientNameMap[item.patient_id] || 'Patient'}
              </span>
              <span className="text-[var(--text-secondary)] ml-2">{sanitizeText(item.title)}</span>
            </div>
            <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
              {item.timestamp || item.created_at || '—'}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return <div className="text-xs text-charcoal-muted">Widget unavailable.</div>;
};
