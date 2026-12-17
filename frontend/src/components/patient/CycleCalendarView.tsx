import React, { useMemo, useState } from 'react';
import { Droplet, Activity, Flame, CalendarClock } from 'lucide-react';
import { translateStage } from '../../utils/terminology';
import type { CyclePrediction } from '../../types/patientOverview';
import {
  buildMonthMatrix,
  getLocalTodayISO,
  MenoCalendarHeader,
  WEEKDAY_LABELS,
} from '../shared/calendar/MenoCalendarGrid';
import { SlideDrawer, StatusPill } from '../shared';

interface CycleCalendarViewProps {
  history: any[];
  strawStage?: string;
  cyclePrediction?: CyclePrediction | null;
  onSelectDate?: (date: string) => void;
}

function formatShortCalendarDate(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const CANONICAL_SYMPTOM_NAMES: Record<string, string> = {
  // Core 6 symptoms (canonical, adaptive CORE_*, and legacy aliases)
  VM_HF: 'Hot Flashes',
  CORE_VM_HF: 'Hot Flashes',
  VM_NS: 'Night Sweats',
  CORE_VM_NS: 'Night Sweats',
  SL_SQ: 'Sleep Disruption',
  CORE_SL_DIS: 'Sleep Disruption',
  SL_IN: 'Sleep Disruption',
  PS_MD: 'Mood Changes',
  CORE_PS_MOOD: 'Mood Changes',
  MD_MS: 'Mood Changes',
  PS_AX: 'Anxiety & Tension',
  CORE_PS_ANX: 'Anxiety & Tension',
  MD_AN: 'Anxiety & Tension',
  PH_FT: 'Fatigue & Low Energy',
  CORE_PH_FAT: 'Fatigue & Low Energy',
  SO_FT: 'Fatigue & Low Energy',
  // All 18 rotating symptoms + legacy aliases
  ROT_COG_FOG: 'Brain Fog',
  CG_BF: 'Brain Fog',
  ROT_COG_MEM: 'Memory Lapses',
  ROT_PS_IRR: 'Irritability',
  ROT_PS_CONF: 'Emotional Overwhelm',
  ROT_SL_EMA: 'Early Awakening',
  SL_NW: 'Early Awakening',
  ROT_VAS_DIZ: 'Dizziness & Lightheadedness',
  ROT_MSK_JNT: 'Joint Discomfort',
  SO_JA: 'Joint Discomfort',
  ROT_MSK_BCK: 'Back & Pelvic Ache',
  ROT_URO_DRY: 'Vaginal Dryness',
  UG_VD: 'Vaginal Dryness',
  ROT_URO_URG: 'Urinary Urgency',
  ROT_URO_PAIN: 'Pelvic or Urogenital Discomfort',
  ROT_CAR_PAL: 'Heart Palpitations',
  ROT_SKN_DRY: 'Skin Changes',
  ROT_GAS_BLT: 'Abdominal Bloating',
  ROT_SEX_LIB: 'Libido & Intimacy Changes',
  ROT_NEU_HA: 'Headaches & Migraines',
  ROT_THY_CHL: 'Cold Sensitivity',
  ROT_MET_APP: 'Appetite & Cravings',
};

function isNonSymptomMetadataCode(code: string): boolean {
  const upper = code.trim().toUpperCase();
  if (!upper || upper.startsWith('_')) return true;
  if (upper === 'CORE_BL_STAT') return true;
  if (upper.startsWith('ADAPT_') || upper.startsWith('MRS_')) return true;
  return false;
}

function getCanonicalSymptomLabel(code: string, val: any): string {
  const upper = code.trim().toUpperCase();
  if (CANONICAL_SYMPTOM_NAMES[code]) return CANONICAL_SYMPTOM_NAMES[code];
  if (CANONICAL_SYMPTOM_NAMES[upper]) return CANONICAL_SYMPTOM_NAMES[upper];
  const explicit = typeof val?.label === 'string' && val.label.trim()
    ? val.label.trim()
    : typeof val?.name === 'string' && val.name.trim()
    ? val.name.trim()
    : '';
  if (explicit) return explicit;
  return code
    .replace(/^(CORE_|ROT_|ADAPT_)/i, '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getHotFlashInfo(record: any): { intensity: number; frequency: number } {
  if (!record) return { intensity: 0, frequency: 0 };
  const resp = record.responses || {};
  const vm = resp.VM_HF || resp.CORE_VM_HF;
  const intensity = Number(vm?.intensity ?? record.hot_flashes_intensity ?? 0) || 0;
  const frequency = Number(vm?.frequency ?? vm?.frequency_count ?? record.hot_flashes ?? 0) || 0;
  return { intensity, frequency };
}

function getPelvicPain(record: any): number | null {
  const val = record?.bleeding?.pelvic_pain_intensity ?? record?.pelvic_pain_intensity;
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isNaN(num) ? null : num;
}

export const CycleCalendarView: React.FC<CycleCalendarViewProps> = ({
  history,
  strawStage = 'early_transition',
  cyclePrediction,
  onSelectDate,
}) => {
  const [currentMonthDate, setCurrentMonthDate] = useState<Date>(() => new Date());
  const [selectedIso, setSelectedIso] = useState<string | null>(null);

  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();

  const historyMap = useMemo(() => {
    const map = new Map<string, any>();
    history.forEach((h) => {
      const key = String(h?.date || h?.assessment_date || '').slice(0, 10);
      if (key) map.set(key, h);
    });
    return map;
  }, [history]);

  const monthCells = useMemo(() => buildMonthMatrix(year, month), [year, month]);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
        new Date(year, month, 1)
      ),
    [year, month]
  );

  // Days since last recorded bleeding (using local calendar dates)
  const { daysSinceLastBleed, hasAnyBleed } = useMemo(() => {
    const bleedKeys = history
      .filter((h) => h?.bleeding?.status && h.bleeding.status !== 'none')
      .map((h) => String(h.date || h.assessment_date || '').slice(0, 10))
      .filter(Boolean)
      .sort((a, b) => (a < b ? 1 : -1));

    if (bleedKeys.length === 0) return { daysSinceLastBleed: null, hasAnyBleed: false };
    const latestParts = bleedKeys[0].split('-').map(Number);
    const latest = new Date(latestParts[0], latestParts[1] - 1, latestParts[2]);
    const todayParts = getLocalTodayISO().split('-').map(Number);
    const today = new Date(todayParts[0], todayParts[1] - 1, todayParts[2]);
    const diffDays = Math.max(0, Math.round((today.getTime() - latest.getTime()) / 86400000));
    return { daysSinceLastBleed: diffDays, hasAnyBleed: true };
  }, [history]);

  const selectedRecord = selectedIso ? historyMap.get(selectedIso) || null : null;

  const formattedSelectedDate = useMemo(() => {
    if (!selectedIso) return '';
    const [y, m, d] = selectedIso.split('-').map(Number);
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(y, m - 1, d));
  }, [selectedIso]);

  const isPredictedWindowDay = (iso: string): boolean => {
    if (
      !cyclePrediction ||
      !cyclePrediction.is_applicable ||
      !cyclePrediction.predicted_window_start ||
      !cyclePrediction.predicted_window_end
    ) {
      return false;
    }
    return (
      iso >= cyclePrediction.predicted_window_start &&
      iso <= cyclePrediction.predicted_window_end
    );
  };

  const getCellToneClass = (cell: { iso: string; inCurrentMonth: boolean; isToday: boolean }) => {
    if (!cell.inCurrentMonth) {
      return 'bg-[var(--surface-tint)] border-transparent opacity-40 hover:opacity-75';
    }
    const rec = historyMap.get(cell.iso);
    const flow = rec?.bleeding?.status;
    if (flow === 'spotting') {
      return 'bg-[var(--peach-fill)] border-[var(--caution-border)] text-[var(--text-primary)]';
    }
    if (flow === 'light') {
      return 'bg-[var(--blush-fill)] border-[var(--urgent-border)] text-[var(--blush-text)]';
    }
    if (flow === 'normal') {
      return 'bg-[var(--blush-fill)] border-[var(--blush-strong)] text-[var(--blush-text)]';
    }
    if (flow === 'heavy') {
      return 'bg-[var(--blush-fill)] border-2 border-[var(--status-error)] text-[var(--blush-text)]';
    }
    if (isPredictedWindowDay(cell.iso)) {
      return 'bg-[var(--peach-fill)] border border-dashed border-[var(--urgent-border)] text-[var(--text-primary)]';
    }
    if (cell.isToday) {
      return 'bg-[var(--accent-wash)] border-[var(--accent-border)]';
    }
    return 'bg-[var(--surface-tint)] border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]';
  };

  return (
    <div className="mc-studio-card p-3 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header & Cycle KPIs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 sm:pb-5 border-b border-[var(--border-hairline)]">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-full bg-[var(--peach-fill)] text-[var(--blush-text)] flex items-center justify-center shrink-0">
            <Droplet className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
              Cycle &amp; Symptom Calendar
            </h2>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
              Cycle lengths, flow intensity, and daily symptoms by month.
            </p>
          </div>
        </div>

        <div className="flex items-center divide-x divide-[var(--border-hairline)]">
          <div className="pr-4 sm:pr-5">
            <span className="text-[11.5px] font-medium text-[var(--text-muted)] block">
              Since Last Bleeding
            </span>
            <span className="font-sans text-[17px] font-semibold text-[var(--text-primary)] tabular-nums mt-0.5 block">
              {!hasAnyBleed
                ? 'None recorded'
                : daysSinceLastBleed === 0
                ? 'Logged today'
                : `${daysSinceLastBleed} ${daysSinceLastBleed === 1 ? 'day' : 'days'}`}
            </span>
          </div>
          <div className="pl-4 sm:pl-5">
            <span className="text-[11.5px] font-medium text-[var(--text-muted)] block">
              Menopause Stage
            </span>
            <span className="font-sans text-[17px] font-semibold text-[var(--primary)] mt-0.5 block">
              {translateStage(strawStage, 'patient')}
            </span>
          </div>
        </div>
      </div>

      {/* Next Predicted Period Banner */}
      {cyclePrediction && (
        <div
          aria-label="Next Predicted Period"
          className="rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[var(--peach-fill)] text-[var(--blush-text)] flex items-center justify-center shrink-0 mt-0.5">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Next Predicted Period
                </span>
                {cyclePrediction.status === 'predicted' || cyclePrediction.status === 'expected_soon' ? (
                  <StatusPill tone="accent" dot className="tabular-nums text-[11px]">
                    {cyclePrediction.days_until_predicted_start != null && cyclePrediction.days_until_predicted_start > 0
                      ? `In ${cyclePrediction.days_until_predicted_start} ${cyclePrediction.days_until_predicted_start === 1 ? 'day' : 'days'}`
                      : 'Expected soon'}
                  </StatusPill>
                ) : cyclePrediction.status === 'overdue' ? (
                  <StatusPill tone="caution" dot className="tabular-nums text-[11px]">
                    {cyclePrediction.days_overdue}d past estimate
                  </StatusPill>
                ) : (
                  <StatusPill tone="neutral" className="text-[11px]">
                    {cyclePrediction.status === 'not_applicable_postmenopause'
                      ? 'Postmenopause'
                      : cyclePrediction.status === 'not_applicable_surgical'
                      ? 'Not applicable'
                      : cyclePrediction.status === 'masked_by_hormonal_therapy'
                      ? 'Hormonal therapy'
                      : 'Needs more cycle data'}
                  </StatusPill>
                )}
              </div>
              <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                {cyclePrediction.message}
              </p>
              {cyclePrediction.clinical_notes && cyclePrediction.clinical_notes.length > 0 && (
                <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
                  {cyclePrediction.clinical_notes[0]}
                </p>
              )}
            </div>
          </div>

          {cyclePrediction.predicted_next_start && (
            <div className="shrink-0 sm:text-right pl-12 sm:pl-0">
              <div className="font-sans text-[18px] font-semibold text-[var(--text-primary)] tabular-nums leading-tight">
                {formatShortCalendarDate(cyclePrediction.predicted_next_start)}
              </div>
              {cyclePrediction.predicted_window_start && cyclePrediction.predicted_window_end && (
                <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums mt-0.5">
                  Window: {formatShortCalendarDate(cyclePrediction.predicted_window_start)} –{' '}
                  {formatShortCalendarDate(cyclePrediction.predicted_window_end)}
                </div>
              )}
              {cyclePrediction.estimated_cycle_length_days != null && (
                <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  ~{Math.round(cyclePrediction.estimated_cycle_length_days)}d avg cycle
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Unified Calendar Navigation */}
      <MenoCalendarHeader
        label={monthLabel}
        onPrev={() => setCurrentMonthDate(new Date(year, month - 1, 1))}
        onToday={() => {
          const now = new Date();
          setCurrentMonthDate(now);
          setSelectedIso(getLocalTodayISO());
        }}
        onNext={() => setCurrentMonthDate(new Date(year, month + 1, 1))}
      />

      {/* Monday-First 6x7 Calendar Grid (inline so cells stay tap-sized on 360px phones) */}
      <div className="space-y-1.5 sm:space-y-2 -mx-1.5 sm:mx-0">
        <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[11px] sm:text-[11.5px] font-semibold text-[var(--text-muted)]">
          {WEEKDAY_LABELS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label={`${monthLabel} cycle calendar`}>
          {monthCells.map((cell) => {
            const rec = historyMap.get(cell.iso);
            const flow = rec?.bleeding?.status;
            const hasBleedFlow = Boolean(flow && flow !== 'none');
            const hf = rec ? getHotFlashInfo(rec) : { intensity: 0, frequency: 0 };
            const hasHotFlashes = hf.intensity > 0 || hf.frequency > 0;
            const hasCheckIn = Boolean(rec) && Object.keys(rec.responses || {}).length > 0;
            const isSelected = selectedIso === cell.iso;
            const cellAriaParts = [String(cell.dayNum)];
            if (hasBleedFlow) cellAriaParts.push(`${flow} flow`);
            if (hasHotFlashes) cellAriaParts.push('hot flashes logged');
            if (hasCheckIn) cellAriaParts.push('check-in logged');

            return (
              <button
                key={cell.iso}
                type="button"
                aria-pressed={isSelected}
                aria-label={cellAriaParts.join(', ')}
                onClick={() => {
                  setSelectedIso(cell.iso);
                  onSelectDate?.(cell.iso);
                }}
                className={`relative min-w-0 overflow-hidden min-h-[44px] sm:min-h-[88px] flex flex-col items-center justify-center sm:items-stretch sm:justify-between gap-0.5 rounded-xl border p-1 sm:p-2 text-center sm:text-left transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${getCellToneClass(cell)} ${
                  isSelected ? 'ring-2 ring-[var(--primary)] border-[var(--primary)] shadow-warm-sm' : ''
                }`}
              >
                {/* Header row: centered day number on phones; number + droplet side-by-side from sm */}
                <span className="flex w-full items-center justify-center sm:justify-between gap-1">
                  <span
                    className={`inline-flex items-center justify-center min-w-[24px] min-h-[24px] px-1 rounded-full text-[12px] font-semibold tabular-nums shrink-0 ${
                      cell.isToday ? 'bg-[var(--primary)] text-[var(--text-on-accent)]' : ''
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {hasBleedFlow ? (
                    <Droplet
                      className="hidden sm:block w-3.5 h-3.5 text-[var(--status-error)] fill-current shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <span className="hidden sm:block w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>

                {/* Phone indicators: crisp 6px dots stacked under the day number (no icon bleed) */}
                <span className="flex sm:hidden items-center justify-center gap-1 h-2.5">
                  {hasBleedFlow && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  {hasHotFlashes && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[var(--butter-strong)] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  {hasCheckIn && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[var(--primary)] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </span>

                {/* sm+ body: flow label + symptom dots */}
                <span className="hidden sm:flex items-center gap-1.5 flex-wrap pt-1">
                  {hasBleedFlow && (
                    <span className="text-[10.5px] font-semibold capitalize text-[var(--blush-text)] truncate">
                      {flow}
                    </span>
                  )}
                  {hasHotFlashes && (
                    <span
                      className="w-2 h-2 rounded-full bg-[var(--butter-strong)] shrink-0"
                      title="Hot flashes logged"
                    />
                  )}
                  {hasCheckIn && (
                    <span
                      className="w-2 h-2 rounded-full bg-[var(--primary)] shrink-0"
                      title="Daily check-in completed"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[var(--text-secondary)] pt-4 border-t border-[var(--border-hairline)]">
        <span className="font-semibold text-[var(--text-primary)]">Legend:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[var(--peach-fill)] border border-[var(--caution-border)]" />
          Spotting
        </span>
        {cyclePrediction?.predicted_window_start && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[var(--peach-fill)] border border-dashed border-[var(--urgent-border)]" />
            Predicted period
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[var(--blush-fill)] border border-[var(--urgent-border)]" />
          Light / Normal Flow
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-[var(--blush-strong)] border border-[var(--status-error)]" />
          Heavy Flow
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--butter-strong)]" />
          Vasomotor Logged
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--primary)]" />
          Check-in Logged
        </span>
      </div>

      {/* Unified Slide-Over Day Inspection Drawer (matching Doctor ConsultationsHub) */}
      <SlideDrawer
        open={Boolean(selectedIso)}
        onClose={() => setSelectedIso(null)}
        title={formattedSelectedDate || selectedIso || 'Day Summary'}
        subtitle={selectedRecord ? 'Recorded daily check-in and cycle telemetry' : 'No check-in logged for this date'}
        badge={
          selectedIso === getLocalTodayISO() ? (
            <StatusPill tone="accent">Today</StatusPill>
          ) : undefined
        }
      >
        {!selectedRecord ? (
          <div className="p-6 rounded-2xl bg-[var(--surface-tint)] border border-dashed border-[var(--border-subtle)] text-center space-y-2">
            <Activity className="w-8 h-8 text-[var(--text-muted)] mx-auto" aria-hidden="true" />
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">No entries on this day</p>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Complete a daily check-in to build your personal cycle and symptom record.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Bleeding / Flow</span>
                <span className="text-[14px] font-semibold text-[var(--text-primary)] capitalize mt-0.5 block">
                  {selectedRecord.bleeding?.status && selectedRecord.bleeding.status !== 'none'
                    ? selectedRecord.bleeding.status
                    : 'None recorded'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Pelvic Pain / Cramps</span>
                <span className="text-[14px] font-semibold text-[var(--text-primary)] tabular-nums mt-0.5 block">
                  {getPelvicPain(selectedRecord) !== null ? `${getPelvicPain(selectedRecord)} / 4` : 'None reported'}
                </span>
              </div>
            </div>

            {(() => {
              const hf = getHotFlashInfo(selectedRecord);
              return (
                <div className="p-4 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Flame className="w-4 h-4 text-[var(--butter-strong)] shrink-0" aria-hidden="true" />
                    <div>
                      <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                        Hot Flashes &amp; Vasomotor
                      </span>
                      <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                        Intensity {hf.intensity}/4 · {hf.frequency} {hf.frequency === 1 ? 'episode' : 'episodes'}
                      </span>
                    </div>
                  </div>
                  <StatusPill tone={hf.intensity >= 3 ? 'urgent' : hf.intensity > 0 ? 'caution' : 'positive'}>
                    {hf.intensity === 0 ? 'None' : hf.intensity >= 3 ? 'Elevated' : 'Mild–Mod'}
                  </StatusPill>
                </div>
              );
            })()}

            {(() => {
              const deduped = new Map<string, { code: string; label: string; intensity: number | null; fallbackText: string }>();
              Object.entries(selectedRecord.responses || {}).forEach(([code, val]: [string, any]) => {
                if (isNonSymptomMetadataCode(code)) return;
                const label = getCanonicalSymptomLabel(code, val);
                const rawIntensity = typeof val === 'number' ? val : val?.intensity;
                const intensity =
                  typeof rawIntensity === 'number' && Number.isFinite(rawIntensity)
                    ? rawIntensity
                    : null;
                const fallbackText = val?.text_response || val?.frequency_label || 'Logged';
                const existing = deduped.get(label);
                if (
                  !existing ||
                  (intensity !== null && (existing.intensity === null || intensity > existing.intensity))
                ) {
                  deduped.set(label, { code, label, intensity, fallbackText });
                }
              });
              const loggedSymptomEntries = Array.from(deduped.values());
              return loggedSymptomEntries.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-[12px] font-semibold text-[var(--text-muted)]">
                    Logged Symptom Ratings
                  </h3>
                  <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--card-bg)] overflow-hidden">
                    {loggedSymptomEntries.map((entry) => (
                      <div key={entry.code} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {entry.label}
                        </span>
                        <span
                          className={`font-semibold tabular-nums shrink-0 ${
                            entry.intensity === 0 ? 'text-[var(--text-muted)]' : 'text-[var(--primary)]'
                          }`}
                        >
                          {entry.intensity !== null ? `${entry.intensity} / 4` : entry.fallbackText}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null;
            })()}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
