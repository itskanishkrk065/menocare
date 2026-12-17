import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ClipboardCheck,
  ClipboardList,
  Flame,
  MessageSquare,
  Minus,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PatientOverviewResponse, ReportingPeriodDays } from '../../types/patientOverview';
import type { DiagnosticEligibility } from './PatientInsightsView';
import { scoreToSeverity } from '../../theme/overviewTokens';
import {
  BotanicalWatermark,
  CelestialGreetingBadge,
  HatchedProgressBar,
  MiniWeekStrip,
  MonogramAvatar,
  OpenCanvasHeader,
  SegmentedControl,
  StatusPill,
  TextDecode,
  MENO_TOOLTIP_CONTENT_STYLE,
  MENO_TOOLTIP_LABEL_STYLE,
  MENO_TOOLTIP_ITEM_STYLE,
  MENO_GRID_PROPS,
  MENO_AXIS_TICK,
} from '../shared';
import type { StatusTone } from '../shared';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';
import { usePersonalQuirks } from '../../utils/personalQuirks';

interface ExperimentalDashboardViewProps {
  greetingHeadline: string;
  overview: PatientOverviewResponse;
  selectedDays: ReportingPeriodDays;
  onSelectDays: (days: ReportingPeriodDays) => void;
  isLoadingPeriod?: boolean;
  hasCompletedCheckInToday: boolean;
  answeredTodayCount: number;
  totalQuestionsCount?: number;
  streakDays: number;
  alerts: any[];
  nextActions: any[];
  cycleSnapshot: { lastDate: string; daysSince: number } | null;
  appointments: any[];
  messages: any[];
  doctorName?: string | null;
  medications: any[];
  /** Symptom drilled down from another tab (e.g. Symptoms & Factors). Drives the Symptom Explorer highlight. */
  selectedSymptomCode?: string | null;
  /** 30-day clinical data-collection eligibility (overview.diagnostic_eligibility or differential.eligibility). */
  eligibility?: DiagnosticEligibility | null;
  /** @deprecated Prefer `eligibility`. Kept for backwards compatibility. */
  diagnosticEligibility?: DiagnosticEligibility | null;
  onOpenCheckIn: () => void;
  onOpenMrs: () => void;
  onOpenTelehealth: () => void;
  onOpenChat: () => void;
  onOpenReport: () => void;
  onOpenSymptomTrend: (code: string) => void;
  onOpenTab: (tab: string) => void;
  onOpenInsights?: () => void;
  onSelectSymptom?: (code: string | null) => void;
}

const PERIOD_OPTIONS: ReportingPeriodDays[] = [7, 30, 60, 90];

const DEFAULT_REQUIRED_OBSERVATION_DAYS = 30;

/**
 * Legacy / adaptive-core codes -> canonical symptom codes used by `overview.symptom_ranking`
 * (mirrors the backend CODE_ALIASES map) so cross-tab drill-downs resolve to the right trend.
 */
const CANONICAL_SYMPTOM_ALIASES: Record<string, string> = {
  CORE_VM_HF: 'VM_HF',
  CORE_VM_NS: 'VM_NS',
  CORE_SL_DIS: 'SL_SQ',
  CORE_PS_MOOD: 'PS_MD',
  CORE_PS_ANX: 'PS_AX',
  CORE_PH_FAT: 'PH_FT',
  SO_FT: 'PH_FT',
  MD_AN: 'PS_AX',
  MD_MS: 'PS_MD',
  SL_IN: 'SL_SQ',
  SL_NW: 'ROT_SL_EMA',
  SO_JA: 'ROT_MSK_JNT',
  CG_BF: 'ROT_COG_FOG',
  UG_VD: 'ROT_URO_DRY',
};

export function toCanonicalSymptomCode(code?: string | null): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  return CANONICAL_SYMPTOM_ALIASES[trimmed] || CANONICAL_SYMPTOM_ALIASES[trimmed.toUpperCase()] || trimmed;
}

function intensityWord(avg: number): string {
  if (avg >= 3.0) return 'Severe';
  if (avg >= 2.0) return 'Strong';
  if (avg >= 1.0) return 'Moderate';
  if (avg > 0) return 'Mild';
  return 'None';
}

function severityToTone(label: string): StatusTone {
  if (label === 'Higher') return 'urgent';
  if (label === 'Moderate') return 'caution';
  if (label === 'Mild') return 'positive';
  return 'neutral';
}

function formatAppointmentDate(iso?: string | null): string {
  if (!iso) return 'Scheduled Visit';
  const cleaned = String(iso).slice(0, 10);
  const parsed = new Date(`${cleaned}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

/** Tolerantly normalizes a backend eligibility payload; returns null when no real day count exists. */
function normalizeEligibility(raw?: DiagnosticEligibility | null) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.valid_observation_days !== 'number' || !Number.isFinite(raw.valid_observation_days)) {
    return null;
  }
  const validDays = Math.max(0, Math.floor(raw.valid_observation_days));
  const requiredRaw = raw.required_observation_days;
  const requiredDays =
    typeof requiredRaw === 'number' && Number.isFinite(requiredRaw) && requiredRaw > 0
      ? Math.floor(requiredRaw)
      : DEFAULT_REQUIRED_OBSERVATION_DAYS;
  const isEligible =
    typeof raw.is_eligible === 'boolean' ? raw.is_eligible : validDays >= requiredDays;
  const rawPct = raw.progress_pct;
  const progressPct =
    typeof rawPct === 'number' && Number.isFinite(rawPct) ? rawPct : (validDays / requiredDays) * 100;
  const rawRemaining = raw.days_remaining;
  const daysRemaining =
    typeof rawRemaining === 'number' && Number.isFinite(rawRemaining)
      ? Math.max(0, Math.floor(rawRemaining))
      : Math.max(0, requiredDays - validDays);
  return {
    validDays,
    requiredDays,
    isEligible,
    daysRemaining,
    progressPct: Math.max(0, Math.min(100, progressPct)),
  };
}

/** Comfortable tap area for inline text actions: generous on touch, compact from `sm` up. */
const INLINE_ACTION_CLASS =
  'inline-flex items-center gap-1.5 rounded-full min-h-[40px] sm:min-h-[32px] py-1.5 px-2.5 transition-colors cursor-pointer';

export const ExperimentalDashboardView: React.FC<ExperimentalDashboardViewProps> = ({
  greetingHeadline,
  overview,
  selectedDays,
  onSelectDays,
  isLoadingPeriod = false,
  hasCompletedCheckInToday,
  answeredTodayCount,
  totalQuestionsCount = 13,
  streakDays,
  alerts,
  nextActions,
  cycleSnapshot,
  appointments,
  messages,
  doctorName,
  medications,
  selectedSymptomCode,
  eligibility,
  diagnosticEligibility,
  onOpenCheckIn,
  onOpenMrs,
  onOpenTelehealth,
  onOpenChat,
  onOpenReport,
  onOpenSymptomTrend,
  onOpenTab,
  onOpenInsights,
  onSelectSymptom,
}) => {
  const todayIso = getLocalTodayISO();
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllSymptoms, setShowAllSymptoms] = useState(false);
  const [selectedTrendCode, setSelectedTrendCode] = useState<string | null>(() =>
    toCanonicalSymptomCode(selectedSymptomCode)
  );
  const [selectedWeekIso, setSelectedWeekIso] = useState<string>(todayIso);
  const trendCardRef = useRef<HTMLDivElement | null>(null);

  const eligibilitySummary = useMemo(
    () => normalizeEligibility(eligibility ?? diagnosticEligibility ?? null),
    [eligibility, diagnosticEligibility]
  );

  // Cross-tab drill-down: whenever the parent selection changes, mirror it into the
  // Symptom Explorer so the requested symptom trend is actually highlighted.
  useEffect(() => {
    setSelectedTrendCode(toCanonicalSymptomCode(selectedSymptomCode));
  }, [selectedSymptomCode]);

  const canonicalScore = overview.canonical_symptom_score ?? null;
  const avgBurden =
    canonicalScore !== null
      ? canonicalScore.score
      : overview.overall_summary.avg_daily_burden;
  const isInconsistentScore =
    canonicalScore?.status === 'inconsistent_recent_data' ||
    canonicalScore?.status === 'stale_data';
  const isBuildingBaseline =
    canonicalScore?.status === 'building_baseline' ||
    canonicalScore?.status === 'no_data';
  const severity = avgBurden !== null ? scoreToSeverity(avgBurden) : null;
  const cyclePrediction = overview.cycle_prediction ?? null;

  const formatShortIso = (iso?: string | null) => {
    if (!iso) return '—';
    const parts = iso.slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  };

  const sleepStats = useMemo(() => {
    const fromRanking = overview.symptom_ranking.find(
      (s) => s.code === 'SL_SQ' || s.code === 'sleep_disturbance' || s.code === 'sleep'
    );
    if (fromRanking && fromRanking.assessed_days > 0) return fromRanking;
    const fromDaily = overview?.daily_life?.sleep;
    if (fromDaily && fromDaily.assessed_days > 0) return fromDaily;
    return fromRanking || fromDaily || null;
  }, [overview.symptom_ranking, overview?.daily_life?.sleep]);

  const activeMeds = useMemo(
    () => (medications || []).filter((m) => m.is_active !== false),
    [medications]
  );
  const activeMedsCount = activeMeds.length;
  const takenTodayCount = overview.daily_life.medications.taken_today_count;
  const medPct =
    activeMedsCount > 0
      ? Math.min(100, Math.round((takenTodayCount / activeMedsCount) * 100))
      : 0;

  const upcomingAppointment = useMemo(
    () =>
      (appointments || []).find((a) => {
        if (!a) return false;
        const st = String(a.status || '').toLowerCase();
        if (st === 'completed' || st === 'cancelled') return false;
        if (a.requested_date && String(a.requested_date).slice(0, 10) < todayIso) {
          return false;
        }
        return true;
      }) || null,
    [appointments, todayIso]
  );

  const unreadFromDoctorCount = useMemo(
    () =>
      (messages || []).filter(
        (m) => m.sender_role === 'doctor' && m.is_read === false
      ).length,
    [messages]
  );

  const loggedWeekDates = useMemo(
    () =>
      (overview.burden_series || [])
        .filter(
          (p) =>
            p.date &&
            (p.status === 'complete' ||
              p.status === 'incomplete' ||
              typeof p.burden === 'number')
        )
        .map((p) => p.date),
    [overview.burden_series]
  );

  const selectedDayLog = useMemo(
    () => (overview.burden_series || []).find((p) => p.date === selectedWeekIso) || null,
    [overview.burden_series, selectedWeekIso]
  );

  const activeSymptomTrend = useMemo(
    () =>
      selectedTrendCode
        ? overview.symptom_ranking.find((s) => s.code === selectedTrendCode) || null
        : null,
    [overview.symptom_ranking, selectedTrendCode]
  );

  const chartSeries = useMemo(() => {
    if (activeSymptomTrend) {
      const pts = overview.time_series?.[activeSymptomTrend.code] || [];
      return pts
        .filter((p) => typeof p.intensity === 'number')
        .map((p) => ({
          date: p.date ? p.date.slice(5) : '',
          score: Number(p.intensity),
        }));
    }
    const raw = overview.burden_series || [];
    return raw
      .filter((p) => typeof p.burden === 'number')
      .map((p) => ({
        date: p.date ? p.date.slice(5) : '',
        score: Number(p.burden),
      }));
  }, [activeSymptomTrend, overview.time_series, overview.burden_series]);

  const filteredSymptoms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = overview.symptom_ranking.filter(
      (s) => s.reported_days > 0 || s.assessed_days > 0
    );
    if (!q) return list;
    return list.filter((s) => s.name.toLowerCase().includes(q));
  }, [overview.symptom_ranking, searchQuery]);

  const visibleSymptoms = useMemo(() => {
    if (searchQuery.trim() || showAllSymptoms) return filteredSymptoms;
    const topSix = filteredSymptoms.slice(0, 6);
    if (selectedTrendCode && !topSix.some((s) => s.code === selectedTrendCode)) {
      const selectedItem = filteredSymptoms.find((s) => s.code === selectedTrendCode);
      if (selectedItem) return [...topSix, selectedItem];
    }
    return topSix;
  }, [filteredSymptoms, searchQuery, showAllSymptoms, selectedTrendCode]);

  const scrollToTrendCard = () => {
    // `scroll-mt` on the card keeps its title clear of the sticky mobile app bar
    trendCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleViewSymptomTrend = (code: string) => {
    const canonical = toCanonicalSymptomCode(code) ?? code;
    onSelectSymptom?.(canonical);
    onOpenSymptomTrend?.(canonical);
    if (onOpenInsights) {
      onOpenInsights();
      return;
    }
    setSelectedTrendCode(canonical);
    scrollToTrendCard();
  };

  const handleClearSymptomTrend = () => {
    setSelectedTrendCode(null);
    onSelectSymptom?.(null);
  };

  const activeChartMax = activeSymptomTrend ? 4 : 24;
  const activeSymptomSeverity = activeSymptomTrend
    ? scoreToSeverity(activeSymptomTrend.avg_intensity_across_assessed, 4)
    : null;

  const selectedDayStatusText = useMemo(() => {
    if (selectedDayLog && typeof selectedDayLog.burden === 'number') {
      return `Logged · ${selectedDayLog.burden} / 24`;
    }
    if (selectedDayLog?.status === 'complete') return 'Check-in logged';
    if (selectedWeekIso === todayIso) {
      return hasCompletedCheckInToday ? 'Check-in complete' : 'Check-in pending';
    }
    return 'No check-in recorded';
  }, [selectedDayLog, selectedWeekIso, todayIso, hasCompletedCheckInToday]);

  const [quirks, updateQuirks] = usePersonalQuirks();
  const [editingIntention, setEditingIntention] = useState(false);
  const [draftIntention, setDraftIntention] = useState('');

  const bannerTintClass =
    quirks.bannerMood === 'mist'
      ? 'rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[var(--accent-wash)] to-transparent border border-[var(--border-hairline)]'
      : quirks.bannerMood === 'sand'
      ? 'rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[var(--peach-fill)]/45 to-transparent border border-[var(--border-hairline)]'
      : quirks.bannerMood === 'twilight'
      ? 'rounded-3xl p-4 sm:p-5 bg-gradient-to-br from-[var(--lavender-fill)]/45 to-transparent border border-[var(--border-hairline)]'
      : '';

  const milestoneBadge =
    overview.period.logged_days >= 30
      ? '30+ days logged ✨'
      : overview.period.logged_days >= 14
      ? '14-day milestone ✨'
      : overview.period.logged_days >= 7
      ? '7-day milestone ✨'
      : null;

  return (
    <div className="space-y-4 sm:space-y-7">
      {/* Open-Canvas Hero Header */}
      <div className={bannerTintClass}>
      <OpenCanvasHeader
        className="gap-3 md:gap-4"
        title={
          <span className="inline-flex items-center gap-2.5">
            <TextDecode
              text={
                quirks.customGreetingName
                  ? greetingHeadline.replace(/,\s*[^.!?]+/, `, ${quirks.customGreetingName}`)
                  : greetingHeadline
              }
            />
            <CelestialGreetingBadge />
          </span>
        }
        subtitle={
          <>
            <StatusPill tone={hasCompletedCheckInToday ? 'positive' : 'caution'} dot>
              {hasCompletedCheckInToday ? 'Check-in complete' : 'Check-in pending'}
            </StatusPill>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] tabular-nums">
              <Flame
                className="w-3.5 h-3.5 text-[var(--accent-secondary)]"
                aria-hidden="true"
              />
              {streakDays > 0
                ? `${streakDays}-day streak`
                : overview.period.logged_days > 0
                ? 'Welcome back · log when ready'
                : 'Ready when you are'}
            </span>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <span className="tabular-nums">
              {overview.period.logged_days} of {selectedDays} days
            </span>
            {milestoneBadge && (
              <>
                <span className="text-[var(--border-strong)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11.5px] font-semibold text-[var(--primary)]">
                  {milestoneBadge}
                </span>
              </>
            )}
          </>
        }
        actions={
          <div className="flex flex-col md:flex-row md:items-center gap-2 w-full md:w-auto">
            {/* Row 1: reporting period + MRS stay aligned on a single row down to 360px */}
            <div className="flex items-center gap-2 min-w-0">
              <SegmentedControl<ReportingPeriodDays>
                options={PERIOD_OPTIONS.map((d) => ({ value: d, label: `${d}d` }))}
                value={selectedDays}
                onChange={onSelectDays}
                ariaLabel="Reporting period"
                size="sm"
                className={`shrink-0 ${isLoadingPeriod ? 'opacity-70 transition-opacity' : ''}`}
              />

              <button
                type="button"
                onClick={onOpenMrs}
                className="mc-press min-h-[44px] md:min-h-0 md:h-10 flex-1 md:flex-none min-w-0 px-3 sm:px-4 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-warm-xs cursor-pointer"
                style={{ border: '1px solid var(--mc-studio-border)' }}
              >
                <ClipboardList
                  className="w-3.5 h-3.5 text-[var(--primary)] shrink-0"
                  aria-hidden="true"
                />
                <span className="sm:hidden">Assessment</span>
                <span className="hidden sm:inline">MRS Assessment</span>
              </button>
            </div>

            {/* Row 2 (phones): the primary check-in action gets its own full-width row */}
            <button
              type="button"
              onClick={onOpenCheckIn}
              className="lg:hidden mc-press min-h-[44px] md:min-h-0 md:h-10 w-full md:w-auto px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 shadow-warm-sm transition-colors cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {hasCompletedCheckInToday
                  ? `Update Check-in (${answeredTodayCount}/${totalQuestionsCount})`
                  : 'Daily Check-in'}
              </span>
            </button>
          </div>
        }
      />
      </div>

      {/* Zeigarnik "Today's Care Loop" Micro-Checklist + Inline Intention */}
      <div
        aria-label="Today's Care Loop"
        className="flex flex-wrap items-center gap-2 text-[12px]"
      >
        {!editingIntention ? (
          <button
            type="button"
            onClick={() => {
              setDraftIntention(quirks.intentionOrMotto || '');
              setEditingIntention(true);
            }}
            className="mc-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--accent-wash)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer order-last"
            title="Personalize your daily intention"
          >
            <span>
              {quirks.intentionOrMotto
                ? `“${quirks.intentionOrMotto}”`
                : '+ Set daily intention'}
            </span>
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateQuirks({ intentionOrMotto: draftIntention.trim() });
              setEditingIntention(false);
            }}
            className="inline-flex items-center gap-1.5 order-last"
          >
            <input
              type="text"
              value={draftIntention}
              onChange={(e) => setDraftIntention(e.target.value)}
              placeholder="e.g., Calm evenings & steady sleep"
              autoFocus
              maxLength={60}
              className="h-7 px-3 rounded-full bg-[var(--card-bg)] border border-[var(--accent-border)] text-[12px] text-[var(--text-primary)] focus:outline-none w-56"
            />
            <button
              type="submit"
              className="h-7 px-2.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[11px] font-semibold cursor-pointer"
            >
              Save
            </button>
          </form>
        )}
        <span className="font-semibold text-[var(--text-muted)] mr-1">Today’s Care Loop:</span>
        <button
          type="button"
          onClick={onOpenCheckIn}
          className={`mc-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full border transition-colors cursor-pointer ${
            hasCompletedCheckInToday
              ? 'bg-[var(--sage-fill)] border-[var(--accent-border)] text-[var(--sage-text)] font-semibold'
              : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--primary)] font-medium'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              hasCompletedCheckInToday ? 'bg-[var(--primary)]' : 'bg-[var(--accent-secondary)]'
            }`}
            aria-hidden="true"
          />
          <span>{hasCompletedCheckInToday ? 'Check-in logged ✓' : '1. Daily Check-in'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const activeCount = medications.filter((m) => m?.is_active !== false).length;
            const takenCount = medications.filter((m) => m?.is_active !== false && m?.taken_today).length;
            if (activeCount > 0 && takenCount < activeCount) {
              onOpenTab('medications');
            } else if (onOpenInsights) {
              onOpenInsights();
            } else {
              onOpenTab('insights');
            }
          }}
          className={`mc-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full border transition-colors cursor-pointer ${
            medications.filter((m) => m?.is_active !== false).length > 0 &&
            medications.filter((m) => m?.is_active !== false && m?.taken_today).length >=
              medications.filter((m) => m?.is_active !== false).length
              ? 'bg-[var(--sage-fill)] border-[var(--accent-border)] text-[var(--sage-text)] font-semibold'
              : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--primary)] font-medium'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              medications.filter((m) => m?.is_active !== false).length > 0 &&
              medications.filter((m) => m?.is_active !== false && m?.taken_today).length >=
                medications.filter((m) => m?.is_active !== false).length
                ? 'bg-[var(--primary)]'
                : 'bg-[var(--border-strong)]'
            }`}
            aria-hidden="true"
          />
          <span>
            {(() => {
              const activeCount = medications.filter((m) => m?.is_active !== false).length;
              const takenCount = medications.filter((m) => m?.is_active !== false && m?.taken_today).length;
              if (activeCount > 0) {
                return takenCount >= activeCount
                  ? `Meds taken (${takenCount}/${activeCount}) ✓`
                  : `2. Meds (${takenCount}/${activeCount})`;
              }
              return '2. Review Insights →';
            })()}
          </span>
        </button>
      </div>

      {/* MindBridge-Grade 8/4 Asymmetric Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start mc-stagger">
        {/* LEFT 8 COLUMNS */}
        <div className="lg:col-span-8 space-y-4 sm:space-y-6 mc-stagger">
          {/* 1. Symptom Score Card */}
          <section
            ref={trendCardRef}
            aria-label="Symptom Score"
            className="mc-studio-card p-4 sm:p-6 space-y-3.5 sm:space-y-5 scroll-mt-20"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5 sm:space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                    {activeSymptomTrend ? activeSymptomTrend.name : 'Symptom Score'}
                  </h2>
                  {activeSymptomTrend && (
                    <button
                      type="button"
                      onClick={handleClearSymptomTrend}
                      className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[32px] py-1.5 px-2.5 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] text-[11.5px] font-semibold transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                      <span>Overall</span>
                    </button>
                  )}
                </div>

                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-sans text-[32px] sm:text-[36px] font-semibold tracking-[-0.025em] text-[var(--text-primary)] tabular-nums leading-none">
                    {activeSymptomTrend
                      ? activeSymptomTrend.avg_intensity_across_assessed.toFixed(1)
                      : avgBurden !== null
                      ? avgBurden
                      : '—'}
                  </span>
                  <span className="text-[14px] text-[var(--text-muted)] font-medium tabular-nums">
                    / {activeChartMax}
                  </span>
                  {activeSymptomTrend && activeSymptomSeverity ? (
                    <StatusPill tone={severityToTone(activeSymptomSeverity.label)}>
                      {activeSymptomSeverity.label}
                    </StatusPill>
                  ) : isInconsistentScore ? (
                    <StatusPill tone="caution" dot>
                      Inconsistent data
                    </StatusPill>
                  ) : isBuildingBaseline ? (
                    <StatusPill tone="neutral" dot>
                      Not enough data
                    </StatusPill>
                  ) : (
                    severity && (
                      <StatusPill tone={severityToTone(severity.label)}>
                        {severity.label}
                      </StatusPill>
                    )
                  )}
                  <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                    {activeSymptomTrend
                      ? `${selectedDays}-day history`
                      : `Graph: ${selectedDays}-day history`}
                  </span>
                </div>

                {!activeSymptomTrend && (isInconsistentScore || isBuildingBaseline) && canonicalScore?.message && (
                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    {canonicalScore.message}
                    {canonicalScore.last_known_score && (
                      <span className="text-[var(--text-muted)]">
                        {' '}
                        (Last recorded: {canonicalScore.last_known_score.score}/24 on{' '}
                        {formatShortIso(canonicalScore.last_known_score.as_of_date)})
                      </span>
                    )}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenReport}
                className="mc-press shrink-0 min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Report</span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-[var(--primary)]"
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="h-40 sm:h-48 w-full">
              {chartSeries.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chartSeries}
                    margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="expBurdenGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid {...MENO_GRID_PROPS} />
                    <XAxis
                      dataKey="date"
                      tick={MENO_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={[0, activeChartMax]}
                      tick={MENO_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={MENO_TOOLTIP_CONTENT_STYLE}
                      labelStyle={MENO_TOOLTIP_LABEL_STYLE}
                      itemStyle={MENO_TOOLTIP_ITEM_STYLE}
                      formatter={(value: any) => [
                        `${value} / ${activeChartMax}`,
                        activeSymptomTrend ? activeSymptomTrend.name : 'Symptom score',
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      stroke="var(--primary)"
                      strokeWidth={2.5}
                      fill="url(#expBurdenGrad)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full rounded-2xl bg-[var(--surface-tint)] flex items-center justify-center text-[13px] text-[var(--text-muted)] px-6 text-center">
                  {activeSymptomTrend
                    ? `Log at least 2 check-ins for ${activeSymptomTrend.name} to see its trend.`
                    : 'Log at least 2 check-ins to display your trend curve.'}
                </div>
              )}
            </div>
          </section>

          {/* 2. Balanced 2-Col Row: Medications + Sleep & Cycle */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {/* Medications Card */}
            <section
              aria-label="Medications"
              className="mc-studio-card p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
            >
              <div className="space-y-3.5 sm:space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                    Medications
                  </h2>
                  <span className="text-[12.5px] font-semibold text-[var(--primary)] tabular-nums">
                    {takenTodayCount} / {activeMedsCount} today
                  </span>
                </div>

                <HatchedProgressBar
                  valuePct={medPct}
                  tone="primary"
                  ariaLabel="Today's medication progress"
                />

                {activeMeds.length > 0 ? (
                  <ul className="divide-y divide-[var(--border-hairline)]">
                    {activeMeds.slice(0, 3).map((m) => (
                      <li
                        key={m.id}
                        className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3 text-[13px]"
                      >
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {m.name}
                        </span>
                        <span
                          className={`text-[12px] font-semibold shrink-0 inline-flex items-center gap-1 ${
                            m.taken_today
                              ? 'text-[var(--primary)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {m.taken_today && (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {m.taken_today ? 'Taken' : 'Due'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-[var(--text-muted)]">
                    No active medications logged.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenTab('medications')}
                className={`self-start ${INLINE_ACTION_CLASS} -mx-2.5 text-[12.5px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] hover:text-[var(--text-primary)]`}
              >
                <span>Manage medications</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </section>

            {/* Sleep & Cycle Card */}
            <section
              aria-label="Sleep and Cycle"
              className="mc-studio-card p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
            >
              <div className="space-y-4 sm:space-y-5">
                <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  Sleep &amp; Cycle
                </h2>

                <div className="grid grid-cols-2 divide-x divide-[var(--border-hairline)]">
                  <div className="pr-3 sm:pr-4 space-y-1">
                    <span className="text-[12px] text-[var(--text-muted)] block">
                      Sleep Logged
                    </span>
                    <span className="font-sans text-[28px] sm:text-[32px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums leading-tight block">
                      {sleepStats && sleepStats.assessed_days > 0
                        ? `${sleepStats.reported_days}/${sleepStats.assessed_days}`
                        : '—'}
                    </span>
                    <span className="text-[11.5px] text-[var(--text-muted)] block tabular-nums">
                      Last {selectedDays} days
                    </span>
                  </div>

                  <div className="pl-4 sm:pl-5 space-y-1">
                    <span className="text-[12px] text-[var(--text-muted)] block">
                      {cyclePrediction?.predicted_next_start
                        ? 'Next Predicted Period'
                        : 'Last Period'}
                    </span>
                    <span className="font-sans text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums leading-tight block">
                      {cyclePrediction?.predicted_next_start
                        ? formatShortIso(cyclePrediction.predicted_next_start)
                        : cycleSnapshot
                        ? `${cycleSnapshot.daysSince}d`
                        : '—'}
                    </span>
                    <span className="text-[11.5px] text-[var(--text-muted)] block tabular-nums">
                      {cyclePrediction?.predicted_next_start
                        ? cyclePrediction.status === 'overdue'
                          ? `${cyclePrediction.days_overdue}d past estimate`
                          : cyclePrediction.days_until_predicted_start != null &&
                            cyclePrediction.days_until_predicted_start > 0
                          ? `In ${cyclePrediction.days_until_predicted_start}d · ~${Math.round(
                              cyclePrediction.estimated_cycle_length_days || 28
                            )}d cycle`
                          : 'Expected soon'
                        : cyclePrediction && !cyclePrediction.is_applicable
                        ? cyclePrediction.status === 'not_applicable_postmenopause'
                          ? 'Postmenopause'
                          : cyclePrediction.status === 'masked_by_hormonal_therapy'
                          ? 'Hormonal therapy'
                          : 'Not applicable'
                        : cycleSnapshot
                        ? 'Days ago'
                        : 'Log ≥2 periods'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenTab('calendar')}
                className={`self-start ${INLINE_ACTION_CLASS} -mx-2.5 text-[12.5px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] hover:text-[var(--text-primary)]`}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Cycle Calendar</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </section>
          </div>

          {/* 3. Symptoms Explorer Card */}
          <section
            aria-label="Symptom Explorer"
            className="mc-studio-card p-4 sm:p-6 space-y-3.5 sm:space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  Symptoms
                </h2>
                <span className="text-[12px] font-medium text-[var(--text-muted)] tabular-nums">
                  {filteredSymptoms.length} in {selectedDays}d
                </span>
              </div>

              <div className="relative w-full sm:w-56">
                <Search
                  className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find a symptom…"
                  aria-label="Search symptoms"
                  className="w-full h-10 sm:h-9 pl-9 pr-3.5 rounded-full bg-[var(--surface-tint)] text-[13px] text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-border)] focus:bg-[var(--card-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                />
              </div>
            </div>

            {visibleSymptoms.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
                No symptoms logged in this period yet.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {visibleSymptoms.map((s) => {
                  const avg = s.avg_intensity_across_assessed;
                  const pct = Math.min(100, Math.round((avg / 4) * 100));
                  const isViewingTrend = activeSymptomTrend?.code === s.code;
                  const trendTone: StatusTone =
                    s.direction === 'improving'
                      ? 'positive'
                      : s.direction === 'worsening'
                      ? 'urgent'
                      : s.direction === 'stable'
                      ? 'neutral'
                      : 'info';
                  return (
                    <div
                      key={s.code}
                      className={`py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 transition-colors ${
                        isViewingTrend
                          ? 'bg-[var(--accent-wash)] -mx-2.5 px-2.5 rounded-xl'
                          : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-semibold text-[13.5px] text-[var(--text-primary)] truncate">
                          {s.name}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] tabular-nums">
                          {s.reported_days} of {s.assessed_days} days · {intensityWord(avg)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:gap-4 shrink-0">
                        <div className="flex items-center gap-2.5">
                          <div className="w-16 h-1.5 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--primary)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums w-12 text-right">
                            {avg.toFixed(1)}/4
                          </span>
                        </div>

                        <StatusPill tone={trendTone}>
                          {s.direction === 'improving' ? (
                            <TrendingDown className="w-3 h-3" aria-hidden="true" />
                          ) : s.direction === 'worsening' ? (
                            <TrendingUp className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3 h-3" aria-hidden="true" />
                          )}
                          {s.direction === 'improving'
                            ? 'Improving'
                            : s.direction === 'worsening'
                            ? 'Higher'
                            : s.direction === 'stable'
                            ? 'Steady'
                            : 'New'}
                        </StatusPill>

                        <button
                          type="button"
                          onClick={() => handleViewSymptomTrend(s.code)}
                          aria-pressed={isViewingTrend}
                          className={`${INLINE_ACTION_CLASS} flex-1 sm:flex-none justify-center text-[12px] font-semibold ${
                            isViewingTrend
                              ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-sm'
                              : 'bg-[var(--surface-tint)] text-[var(--primary)] hover:bg-[var(--accent-wash)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span>{isViewingTrend ? 'Viewing' : 'View trend'}</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!searchQuery.trim() && filteredSymptoms.length > 6 && (
              <div className="pt-2 sm:pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[12px]">
                <span className="text-[var(--text-muted)] tabular-nums">
                  Showing {visibleSymptoms.length} of {filteredSymptoms.length}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllSymptoms((v) => !v)}
                  className={`${INLINE_ACTION_CLASS} font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] hover:text-[var(--text-primary)]`}
                >
                  {showAllSymptoms ? 'Show top 6' : `Show all (${filteredSymptoms.length})`}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT 4 COLUMNS */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-6 mc-stagger">
          {/* 1. This Week & Next Visit Card */}
          <section
            aria-label="This Week and Next Visit"
            className="mc-studio-card p-4 sm:p-6 space-y-4 sm:space-y-5"
          >
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  This Week
                </h2>
                <span className="text-[11.5px] font-medium text-[var(--text-muted)] tabular-nums text-right">
                  {selectedDayStatusText}
                </span>
              </div>

              <MiniWeekStrip
                selectedIso={selectedWeekIso}
                onSelectIso={setSelectedWeekIso}
                eventDates={loggedWeekDates}
              />
            </div>

            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-muted)]">
                    Next Visit
                  </span>
                  {upcomingAppointment && (
                    <StatusPill tone="accent" className="capitalize">
                      {upcomingAppointment.status || 'Scheduled'}
                    </StatusPill>
                  )}
                </div>
                {upcomingAppointment ? (
                  <p className="font-sans text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatAppointmentDate(upcomingAppointment.requested_date)}
                  </p>
                ) : (
                  <p className="text-[13.5px] text-[var(--text-secondary)]">
                    No upcoming visit scheduled
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 sm:gap-3">
                <button
                  type="button"
                  onClick={onOpenTelehealth}
                  className="mc-press min-h-[44px] sm:min-h-0 sm:h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold transition-colors cursor-pointer"
                >
                  Book visit
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('telehealth')}
                  className={`${INLINE_ACTION_CLASS} -mx-2.5 sm:mx-0 text-[12.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)] hover:bg-[var(--accent-wash)]`}
                >
                  <span>All visits</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          {/* 2. Single Focal Deep Eucalyptus Gradient Card: Care Team Chat */}
          <section
            aria-label="Care Team Chat"
            className="relative overflow-hidden rounded-[24px] p-5 sm:p-6 text-[var(--text-on-accent)] space-y-4 sm:space-y-5"
            style={{
              background:
                'linear-gradient(145deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 78%, #0E2B25) 100%)',
              boxShadow: 'var(--mc-studio-shadow)',
            }}
          >
            <BotanicalWatermark className="absolute -bottom-4 -right-4 w-44 h-36 text-current opacity-85" />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] opacity-90 inline-flex items-center gap-2">
                  <MessageSquare className="w-4 h-4" aria-hidden="true" />
                  Care Team Chat
                </h2>
                {unreadFromDoctorCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--butter-fill)] text-[var(--butter-text)] tabular-nums">
                    {unreadFromDoctorCount} new
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <MonogramAvatar
                  name={doctorName || 'Care Team'}
                  size="md"
                  className="ring-2 ring-[var(--ring-soft)]"
                />
                <div className="min-w-0">
                  <p className="font-sans text-[17px] font-semibold leading-snug truncate">
                    {doctorName || 'Your Care Team'}
                  </p>
                  <p className="text-[12px] opacity-80">Direct clinical messaging</p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenChat}
                className="mc-press w-full min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-full text-[12.5px] font-semibold inline-flex items-center justify-center gap-2 backdrop-blur-md transition-opacity hover:opacity-95 cursor-pointer"
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--text-on-accent) 16%, transparent)',
                  border:
                    '1px solid color-mix(in srgb, var(--text-on-accent) 26%, transparent)',
                  color: 'var(--text-on-accent)',
                }}
              >
                <span>Open Messages</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* 3. Observations Card */}
          <section
            aria-label="Clinical Observations"
            className="mc-studio-card p-4 sm:p-6 space-y-3.5 sm:space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Observations
              </h2>
              <StatusPill
                tone={alerts.length > 0 ? 'urgent' : 'positive'}
                dot
                className="tabular-nums"
              >
                {alerts.length > 0 ? `${alerts.length} flagged` : 'Steady'}
              </StatusPill>
            </div>

            <div className="space-y-1">
              <p className="font-sans text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                {alerts.length > 0 ? 'Pattern to review' : 'Logs look steady'}
              </p>
              <p className="text-[12.5px] text-[var(--text-secondary)]">
                {alerts.length > 0
                  ? `${alerts.length} clinical ${alerts.length === 1 ? 'observation' : 'observations'} surfaced from recent logs.`
                  : nextActions.length > 0
                  ? `${nextActions.length} gentle ${nextActions.length === 1 ? 'suggestion' : 'suggestions'} available.`
                  : 'No clinical patterns flagged in this window.'}
              </p>
            </div>

            {eligibilitySummary && !eligibilitySummary.isEligible && (
              <div
                aria-label={`${eligibilitySummary.requiredDays}-day baseline progress`}
                className="pt-3 border-t border-[var(--border-hairline)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {eligibilitySummary.requiredDays}-day baseline
                  </span>
                  <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                    {eligibilitySummary.validDays} / {eligibilitySummary.requiredDays} valid days
                  </span>
                </div>
                <HatchedProgressBar
                  valuePct={eligibilitySummary.progressPct}
                  tone="primary"
                  heightClassName="h-1.5"
                  ariaLabel={`${eligibilitySummary.validDays} of ${eligibilitySummary.requiredDays} valid observation days`}
                />
                <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                  {eligibilitySummary.daysRemaining} more complete{' '}
                  {eligibilitySummary.daysRemaining === 1 ? 'day' : 'days'} with all 6 core symptoms unlocks full pattern screening.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => (onOpenInsights ? onOpenInsights() : onOpenTab('insights'))}
              className={`${INLINE_ACTION_CLASS} -mx-2.5 text-[12.5px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] hover:text-[var(--text-primary)]`}
            >
              <span>View Insights</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
