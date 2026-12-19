import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Video,
  Calendar,
  CheckCircle2,
  XCircle,
  Plus,
  ExternalLink,
  Clock,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  LayoutList,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../api/client';
import { useIsMobile } from '../../mobile/useIsMobile';
import { PhoneMoreButton } from './PhoneMoreButton';
import {
  OpenCanvasHeader,
  MonogramAvatar,
  PageTransitionContainer,
  SegmentedControl,
  SlideDrawer,
  StatusPill,
  EmptyState,
  useToast,
} from '../shared';
import { buildTelehealthRoomUrl } from '../../utils/doctorPreferences';

interface ConsultationsHubProps {
  initialFilter?: ConsultFilter;
  /** Monotonic counter bumped by the parent shell whenever shared data mutates. */
  refreshKey?: number;
  /** Called after confirm / complete / cancel so every surface stays live-synced. */
  onStatusChanged?: () => void;
  /** Generic alias for `onStatusChanged` so parent shells can wire one mutation handler. */
  onMutated?: () => void;
  onSelectPatient?: (patientId: string) => void;
  onOpenScheduleModal: (patientId?: string) => void;
}

type ConsultFilter = 'all' | 'today' | 'upcoming' | 'past_due' | 'completed' | 'cancelled';
type CalendarViewMode = 'month' | 'week' | 'day' | 'list';

const cleanReason = (raw?: string | null): string =>
  (raw || 'Clinical consultation').replace(/^\[[A-Z0-9_]+\]\s*/i, '').trim();

function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getApptDateKey(appt: any): string {
  const raw = String(appt.requested_date || appt.date_time || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
    parsed.getDate()
  ).padStart(2, '0')}`;
}

function parseISODateUTC(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toISODateUTC(dt: Date): string {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function addDaysISO(iso: string, days: number): string {
  const dt = parseISODateUTC(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toISODateUTC(dt);
}

function addMonthsISO(iso: string, months: number): string {
  const dt = parseISODateUTC(iso);
  const targetMonth = dt.getUTCMonth() + months;
  const day = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(targetMonth);
  const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(day, maxDay));
  return toISODateUTC(dt);
}

function getMondayISO(iso: string): string {
  const dt = parseISODateUTC(iso);
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return toISODateUTC(dt);
}

function formatPeriodLabel(view: CalendarViewMode, cursorISO: string): string {
  const dt = parseISODateUTC(cursorISO);
  if (view === 'month') {
    return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  if (view === 'day') {
    return dt.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (view === 'week') {
    const startISO = getMondayISO(cursorISO);
    const endISO = addDaysISO(startISO, 6);
    const s = parseISODateUTC(startISO);
    const e = parseISODateUTC(endISO);
    const sameMonth = s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear();
    if (sameMonth) {
      const m = s.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
      return `${m} ${s.getUTCDate()}–${e.getUTCDate()}, ${s.getUTCFullYear()}`;
    }
    const sLabel = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const eLabel = e.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return `${sLabel} – ${eLabel}`;
  }
  return 'All Consultations';
}

export const ConsultationsHub: React.FC<ConsultationsHubProps> = ({
  initialFilter,
  refreshKey = 0,
  onStatusChanged,
  onMutated,
  onSelectPatient,
  onOpenScheduleModal,
}) => {
  const toast = useToast();
  // The phone frame has no bottom bar with a "+ Schedule" button of its own.
  const isMobile = useIsMobile();
  // The frame gives a scroll area only to pages it opens itself. Shown as a tab, this section
  // scrolls inside the space the frame leaves it; the space is measured, not assumed, because
  // what the frame puts above the section (padding, a banner) can change.
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!isMobile || !el) return;
    const fit = () => {
      const view = el.closest('.mc-mob-view');
      if (!view) return;
      let above = 0;
      for (let node: HTMLElement | null = el; node && node !== view; node = node.offsetParent as HTMLElement | null) {
        above += node.offsetTop;
      }
      el.style.height = `${Math.max(240, view.clientHeight - above)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    // The frame's wrapper changes height when something is added above the section.
    const watched = el.parentElement?.parentElement ?? null;
    const observer = watched && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (watched) observer?.observe(watched);
    return () => {
      window.removeEventListener('resize', fit);
      observer?.disconnect();
    };
  }, [isMobile]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ConsultFilter>(initialFilter || 'all');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');

  const todayIso = getLocalTodayISO();
  const [cursorISO, setCursorISO] = useState<string>(todayIso);
  const [selectedDayISO, setSelectedDayISO] = useState<string | null>(todayIso);
  const [inspectedAppt, setInspectedAppt] = useState<any | null>(null);

  // Request lifecycle guards + latest callback refs (no stale closures in async flows)
  const loadSeqRef = useRef(0);
  // Seq of the request currently responsible for the loading state (null = none)
  const loadingReqSeqRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onStatusChangedRef = useRef(onStatusChanged);
  onStatusChangedRef.current = onStatusChanged;
  const onMutatedRef = useRef(onMutated);
  onMutatedRef.current = onMutated;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (initialFilter) setFilter(initialFilter);
  }, [initialFilter]);

  const loadAppointments = useCallback(async (silent = false) => {
    const seq = ++loadSeqRef.current;
    if (!silent) {
      loadingReqSeqRef.current = seq;
      setIsLoading(true);
    }
    try {
      const data = await api.listAppointments();
      // A newer request already superseded this one — never let stale data win the race
      if (seq !== loadSeqRef.current || !mountedRef.current) return;
      setAppointments(Array.isArray(data) ? data : []);
      setLoadError(null);
    } catch (err: any) {
      if (seq !== loadSeqRef.current || !mountedRef.current) return;
      // Keep whatever is already on screen, but never disguise a failed load as "no results"
      console.error(err);
      setLoadError(err?.message || 'Could not load consultations. Please try again.');
    } finally {
      // The newest request always owns the loading flag — a silent live-sync reload can supersede
      // the initial load, and the skeleton must never stick.
      if (seq === loadSeqRef.current && mountedRef.current && loadingReqSeqRef.current !== null) {
        loadingReqSeqRef.current = null;
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  // Cross-tab live sync: refetch (silently) whenever the parent bumps `refreshKey`
  const lastRefreshKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (lastRefreshKeyRef.current === null) {
      lastRefreshKeyRef.current = refreshKey;
      return;
    }
    if (lastRefreshKeyRef.current === refreshKey) return;
    lastRefreshKeyRef.current = refreshKey;
    void loadAppointments(true);
  }, [refreshKey, loadAppointments]);

  const notifyStatusChanged = useCallback(() => {
    (onStatusChangedRef.current || onMutatedRef.current)?.();
  }, []);

  const handleUpdateStatus = useCallback(
    async (id: string, status: string) => {
      try {
        const appt = appointments.find((a) => a.id === id);
        // Confirming a visit must always yield a valid video room — reuse the existing
        // link or derive one from the doctor's configured telehealth URL template.
        const meetingLink =
          status === 'confirmed'
            ? appt?.meeting_link || buildTelehealthRoomUrl(appt?.patient_id || id)
            : undefined;
        await api.updateAppointmentStatus(id, { status, meeting_link: meetingLink });
        // Reflect the change immediately, then silently reconcile with the server (no loading flash)
        setAppointments((prev) =>
          prev.map((a) =>
            a.id === id ? { ...a, status, ...(meetingLink ? { meeting_link: meetingLink } : {}) } : a
          )
        );
        setInspectedAppt((prev: any) =>
          prev && prev.id === id
            ? { ...prev, status, meeting_link: meetingLink || prev.meeting_link }
            : prev
        );
        await loadAppointments(true);
        toast.success('Consultation updated', `Status changed to ${status}.`);
        notifyStatusChanged();
      } catch (err: any) {
        toast.error(err.message || 'Failed to update appointment status.');
      }
    },
    [appointments, loadAppointments, toast, notifyStatusChanged]
  );

  const categorized = useMemo(() => {
    const today = appointments.filter((a) => getApptDateKey(a) === todayIso && a.status !== 'cancelled');
    const upcoming = appointments.filter(
      (a) => getApptDateKey(a) >= todayIso && a.status !== 'cancelled' && a.status !== 'completed'
    );
    const pastDue = appointments.filter(
      (a) =>
        getApptDateKey(a) &&
        getApptDateKey(a) < todayIso &&
        (a.status === 'pending' || a.status === 'confirmed')
    );
    const completed = appointments.filter((a) => a.status === 'completed');
    const cancelled = appointments.filter((a) => a.status === 'cancelled');
    return { today, upcoming, pastDue, completed, cancelled };
  }, [appointments, todayIso]);

  const filtered = useMemo(() => {
    switch (filter) {
      case 'today':
        return categorized.today;
      case 'upcoming':
        return categorized.upcoming;
      case 'past_due':
        return categorized.pastDue;
      case 'completed':
        return categorized.completed;
      case 'cancelled':
        return categorized.cancelled;
      default:
        return appointments;
    }
  }, [filter, appointments, categorized]);

  const apptsByDate = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const a of filtered) {
      const k = getApptDateKey(a);
      if (!k) continue;
      if (!map[k]) map[k] = [];
      map[k].push(a);
    }
    return map;
  }, [filtered]);

  const monthCells = useMemo(() => {
    const cur = parseISODateUTC(cursorISO);
    const year = cur.getUTCFullYear();
    const month = cur.getUTCMonth();
    const firstOfMonthISO = toISODateUTC(new Date(Date.UTC(year, month, 1)));
    const gridStartISO = getMondayISO(firstOfMonthISO);
    return Array.from({ length: 42 }, (_, idx) => {
      const iso = addDaysISO(gridStartISO, idx);
      const dt = parseISODateUTC(iso);
      return {
        iso,
        dayNum: dt.getUTCDate(),
        inCurrentMonth: dt.getUTCMonth() === month,
        isToday: iso === todayIso,
        items: apptsByDate[iso] || [],
      };
    });
  }, [cursorISO, todayIso, apptsByDate]);

  const weekDays = useMemo(() => {
    const startISO = getMondayISO(cursorISO);
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysISO(startISO, i);
      const dt = parseISODateUTC(iso);
      return {
        iso,
        dayName: dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
        dayNum: dt.getUTCDate(),
        monthShort: dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
        isToday: iso === todayIso,
        items: apptsByDate[iso] || [],
      };
    });
  }, [cursorISO, todayIso, apptsByDate]);

  const handlePrevPeriod = () => {
    if (viewMode === 'month') setCursorISO((c) => addMonthsISO(c, -1));
    else if (viewMode === 'week') setCursorISO((c) => addDaysISO(c, -7));
    else if (viewMode === 'day') setCursorISO((c) => addDaysISO(c, -1));
  };

  const handleNextPeriod = () => {
    if (viewMode === 'month') setCursorISO((c) => addMonthsISO(c, 1));
    else if (viewMode === 'week') setCursorISO((c) => addDaysISO(c, 7));
    else if (viewMode === 'day') setCursorISO((c) => addDaysISO(c, 1));
  };

  const handleGoToday = () => {
    setCursorISO(todayIso);
    setSelectedDayISO(todayIso);
  };

  const calendarChipClass = (appt: any, isPastDue: boolean) => {
    if (isPastDue) return 'bg-[var(--blush-fill)] text-[var(--blush-text)]';
    if (appt.status === 'confirmed') return 'bg-[var(--sage-fill)] text-[var(--sage-text)]';
    if (appt.status === 'completed' || appt.status === 'cancelled')
      return 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]';
    return 'bg-[var(--butter-fill)] text-[var(--butter-text)]';
  };

  const getStatusTone = (appt: any, isPastDue: boolean) => {
    if (isPastDue) return 'urgent' as const;
    if (appt.status === 'confirmed') return 'positive' as const;
    if (appt.status === 'completed' || appt.status === 'cancelled') return 'neutral' as const;
    return 'caution' as const;
  };

  const showFocusedTodayList = filter === 'today';
  const inspectedDateKey = inspectedAppt ? getApptDateKey(inspectedAppt) : '';
  const inspectedIsPastDue = Boolean(
    inspectedAppt &&
      inspectedDateKey &&
      inspectedDateKey < todayIso &&
      (inspectedAppt.status === 'pending' || inspectedAppt.status === 'confirmed')
  );

  return (
    <div
      ref={rootRef}
      // On a phone: a scroll area of its own (sized above), with room for the floating tab bar.
      className={`space-y-5 w-full ${isMobile ? 'overflow-y-auto overscroll-contain pb-28' : ''}`}
    >
      {/* Open-Canvas Header with KPI Chips & Schedule CTA */}
      <OpenCanvasHeader
        title="Consultations"
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="positive" dot className="tabular-nums">
              {categorized.upcoming.length} upcoming
            </StatusPill>
            {categorized.pastDue.length > 0 && (
              <StatusPill tone="urgent" dot className="tabular-nums">
                {categorized.pastDue.length} past due
              </StatusPill>
            )}
          </div>
        }
        actions={
          <>
            {/* Below lg the desktop layout relies on the DoctorBottomNav "+ Schedule" button. The phone
                frame has none, so there this header button is the one way to schedule a visit. */}
            <button
              type="button"
              onClick={() => onOpenScheduleModal()}
              className={`${isMobile ? 'inline-flex' : 'hidden lg:inline-flex'} h-10 items-center gap-1.5 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[13px] font-semibold transition-colors mc-press cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Schedule</span>
            </button>
            {/* The frame shows this section without a bar, so the "More" menu lives in this header,
                at the right end as on every other screen. */}
            <span className="ml-auto inline-flex">
              <PhoneMoreButton />
            </span>
          </>
        }
      />

      {/* Honest load-error banner when refresh fails with cached items still visible */}
      {loadError && !isLoading && appointments.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--urgent-border)] bg-[var(--blush-fill)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle className="w-4 h-4 text-[var(--blush-text)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[var(--blush-text)]">
                Couldn&apos;t refresh consultations
              </p>
              <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                {loadError} — showing the last successfully loaded schedule.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAppointments()}
            className="shrink-0 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-full bg-[var(--card-bg)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-[12.5px] font-semibold hover:bg-[var(--surface-secondary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Luminous Floating Studio Card for Calendar & Agenda */}
      <div className="mc-studio-card p-4 sm:p-6 space-y-5">
        {/* Filter Strip & View Controls */}
        <div className="space-y-3.5">
          <SegmentedControl<ConsultFilter>
            ariaLabel="Consultation status filters"
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All', badge: appointments.length },
              { value: 'today', label: 'Today', badge: categorized.today.length },
              { value: 'upcoming', label: 'Upcoming', badge: categorized.upcoming.length },
              { value: 'past_due', label: 'Past Due', badge: categorized.pastDue.length },
              { value: 'completed', label: 'Completed', badge: categorized.completed.length },
              { value: 'cancelled', label: 'Cancelled', badge: categorized.cancelled.length },
            ]}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-hairline)]">
            <SegmentedControl<CalendarViewMode>
              size="sm"
              ariaLabel="Calendar view"
              value={viewMode}
              onChange={(next) => {
                setViewMode(next);
                if (next !== 'list' && filter === 'today') setFilter('all');
              }}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
                { value: 'list', label: 'List', icon: <LayoutList className="w-3.5 h-3.5" /> },
              ]}
            />

            {viewMode !== 'list' && !showFocusedTodayList && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevPeriod}
                  aria-label="Previous period"
                  className="min-w-[40px] min-h-[40px] rounded-full hover:bg-[var(--surface-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="min-w-[104px] sm:min-w-[148px] text-center font-sans text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatPeriodLabel(viewMode, cursorISO)}
                </span>
                <button
                  type="button"
                  onClick={handleNextPeriod}
                  aria-label="Next period"
                  className="min-w-[40px] min-h-[40px] rounded-full hover:bg-[var(--surface-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleGoToday}
                  className="ml-1 min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] transition-colors cursor-pointer"
                >
                  Today
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Main Content */}
        {isLoading ? (
          <div className="py-14 text-center text-[13px] text-[var(--text-muted)]">
            Loading consultations…
          </div>
        ) : loadError && appointments.length === 0 ? (
          /* Initial load failed: never fall through to a fake "No consultations match" state */
          <div
            role="alert"
            className="rounded-2xl border border-[var(--urgent-border)] bg-[var(--blush-fill)] p-6 sm:p-8 text-center space-y-3"
          >
            <AlertCircle className="w-7 h-7 text-[var(--blush-text)] mx-auto" aria-hidden="true" />
            <p className="text-[14px] font-semibold text-[var(--blush-text)]">
              Couldn&apos;t load consultations
            </p>
            <p className="text-[12.5px] text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => void loadAppointments()}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-full bg-[var(--card-bg)] border border-[var(--urgent-border)] text-[var(--blush-text)] hover:bg-[var(--surface-secondary)] text-[12.5px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <PageTransitionContainer pageKey={showFocusedTodayList ? 'today-list' : viewMode}>
          {showFocusedTodayList || viewMode === 'list' ? (
          <div className="space-y-3">
            {showFocusedTodayList && (
              <div className="flex items-center justify-between pb-1">
                <span className="text-[12.5px] font-semibold text-[var(--primary)] tabular-nums">
                  Today ({todayIso})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    handleGoToday();
                  }}
                  className="text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                >
                  Return to {viewMode} view →
                </button>
              </div>
            )}

            {filtered.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-5 h-5" aria-hidden="true" />}
                title={
                  showFocusedTodayList
                    ? 'No consultations scheduled for today'
                    : 'No consultations match this filter'
                }
                description="Schedule a telehealth visit or switch filters to review other appointments."
                action={
                  <button
                    type="button"
                    onClick={() => onOpenScheduleModal()}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--primary)] text-[var(--text-on-accent)] hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Schedule</span>
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {filtered.map((appt) => {
                  const dateStr = getApptDateKey(appt);
                  const isPastDue =
                    dateStr !== '' &&
                    dateStr < todayIso &&
                    (appt.status === 'pending' || appt.status === 'confirmed');
                  return (
                    <div
                      key={appt.id}
                      className="py-4 first:pt-1 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MonogramAvatar name={appt.patient_name || 'Patient'} size="sm" />
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => appt.patient_id && onSelectPatient?.(appt.patient_id)}
                              className="font-sans font-semibold text-[14px] text-[var(--text-primary)] hover:text-[var(--primary)] text-left cursor-pointer"
                            >
                              {appt.patient_name || 'Patient'}
                            </button>
                            <StatusPill
                              tone={getStatusTone(appt, isPastDue)}
                              dot
                              className="capitalize"
                            >
                              {isPastDue ? 'Past due' : appt.status}
                            </StatusPill>
                          </div>
                          <p className="text-[12.5px] text-[var(--text-secondary)] flex items-center gap-1.5">
                            <span className="tabular-nums text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                              {dateStr || 'Date pending'}
                            </span>
                            <span className="text-[var(--card-border)]">·</span>
                            <span className="truncate">{cleanReason(appt.reason)}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {appt.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'confirmed')}
                            className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-medium bg-[var(--accent-soft)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirm</span>
                          </button>
                        )}
                        {(appt.status === 'confirmed' || appt.status === 'pending') && (
                          <>
                            {appt.meeting_link && (
                              <a
                                href={appt.meeting_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--primary)] text-[var(--text-on-accent)] hover:bg-[var(--primary-hover)] transition-colors"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Join</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(appt.id, 'completed')}
                              className="min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-medium border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)] transition-colors cursor-pointer"
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(appt.id, 'cancelled')}
                              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--blush-text)] transition-colors cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Cancel</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : viewMode === 'month' ? (
          /* Luminous Monthly Calendar Grid */
          <div className="space-y-5">
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[11.5px] font-medium text-[var(--text-muted)]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {monthCells.map((cell) => {
                const isSelected = selectedDayISO === cell.iso;
                return (
                  <div
                    key={cell.iso}
                    role="button"
                    tabIndex={0}
                    aria-label={formatPeriodLabel('day', cell.iso)}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedDayISO(cell.iso)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDayISO(cell.iso);
                      }
                    }}
                    className={`min-h-[54px] sm:min-h-[92px] md:min-h-[108px] rounded-2xl border p-1.5 sm:p-2 flex flex-col justify-between gap-1 cursor-pointer transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                      !cell.inCurrentMonth
                        ? isSelected
                          ? 'bg-[var(--surface-tint)] border-[var(--primary)] opacity-100'
                          : 'bg-[var(--surface-panel)] opacity-45 border-transparent hover:opacity-75'
                        : cell.isToday
                        ? 'bg-[var(--accent-wash)] border-[var(--accent-border)]'
                        : 'bg-[var(--card-bg)] border-[var(--border-hairline)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)]'
                    } ${
                      isSelected
                        ? 'ring-2 ring-[var(--primary)] border-[var(--primary)]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[12px] font-semibold tabular-nums ${
                          cell.isToday
                            ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {cell.items.length > 0 && (
                        <span className="md:hidden w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
                      )}
                    </div>

                    <div className="hidden md:flex flex-col gap-1 flex-1 mt-1">
                      {cell.items.slice(0, 2).map((appt) => {
                        const isPastDue =
                          cell.iso < todayIso &&
                          (appt.status === 'pending' || appt.status === 'confirmed');
                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspectedAppt(appt);
                            }}
                            className={`w-full text-left px-2 py-0.5 rounded-lg text-[11px] font-medium truncate transition-opacity hover:opacity-90 cursor-pointer ${calendarChipClass(
                              appt,
                              isPastDue
                            )}`}
                          >
                            {appt.patient_name || 'Patient'}
                          </button>
                        );
                      })}
                      {cell.items.length > 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDayISO(cell.iso);
                            setViewMode('day');
                            setCursorISO(cell.iso);
                          }}
                          className="text-[10.5px] font-semibold text-[var(--primary)] text-left px-1 hover:underline cursor-pointer"
                        >
                          +{cell.items.length - 2} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Day Agenda (Unboxed Hairline Section) */}
            {selectedDayISO && (
              <div className="pt-5 border-t border-[var(--border-hairline)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatPeriodLabel('day', selectedDayISO)}
                    </h2>
                    {selectedDayISO === todayIso && (
                      <StatusPill tone="accent">Today</StatusPill>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCursorISO(selectedDayISO);
                      setViewMode('day');
                    }}
                    className="text-[12px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    Day view →
                  </button>
                </div>

                {(apptsByDate[selectedDayISO] || []).length === 0 ? (
                  <div className="flex items-center justify-between gap-3 py-1 text-[13px] text-[var(--text-secondary)]">
                    <span>No consultations scheduled on this date.</span>
                    <button
                      type="button"
                      onClick={() => onOpenScheduleModal()}
                      className="font-semibold text-[var(--primary)] hover:underline cursor-pointer shrink-0 whitespace-nowrap text-right"
                    >
                      + Schedule
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {(apptsByDate[selectedDayISO] || []).map((appt) => {
                      const isPastDue =
                        selectedDayISO < todayIso &&
                        (appt.status === 'pending' || appt.status === 'confirmed');
                      return (
                        <div
                          key={appt.id}
                          className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3 text-[13px]"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <MonogramAvatar name={appt.patient_name || 'Patient'} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-[var(--text-primary)] truncate">
                                  {appt.patient_name || 'Patient'}
                                </span>
                                <StatusPill
                                  tone={getStatusTone(appt, isPastDue)}
                                  dot
                                  className="capitalize"
                                >
                                  {isPastDue ? 'Past due' : appt.status}
                                </StatusPill>
                              </div>
                              <p className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                                {cleanReason(appt.reason)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspectedAppt(appt)}
                            className="shrink-0 min-h-[38px] px-3 py-1.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[12px] font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            Details
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : viewMode === 'week' ? (
          /* 7-Day Week View */
          <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
            {weekDays.map((day) => (
              <div
                key={day.iso}
                className={`min-h-[220px] rounded-2xl border p-3 flex flex-col gap-2.5 ${
                  day.isToday
                    ? 'bg-[var(--accent-wash)] border-[var(--accent-border)]'
                    : 'bg-[var(--card-bg)] border-[var(--border-hairline)]'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    {day.dayName}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11.5px] font-semibold tabular-nums ${
                      day.isToday
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {day.monthShort} {day.dayNum}
                  </span>
                </div>

                <div className="space-y-2 flex-1">
                  {day.items.length === 0 ? (
                    <p className="text-[11.5px] text-[var(--text-muted)] opacity-70 pt-2">Open</p>
                  ) : (
                    day.items.map((appt) => {
                      const isPastDue =
                        day.iso < todayIso &&
                        (appt.status === 'pending' || appt.status === 'confirmed');
                      return (
                        <button
                          key={appt.id}
                          type="button"
                          onClick={() => setInspectedAppt(appt)}
                          className="w-full text-left p-2.5 rounded-xl border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] cursor-pointer space-y-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isPastDue
                                  ? 'bg-[var(--blush-strong)]'
                                  : appt.status === 'confirmed'
                                  ? 'bg-[var(--sage-strong)]'
                                  : 'bg-[var(--butter-strong)]'
                              }`}
                            />
                            <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                              {appt.patient_name || 'Patient'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                            {cleanReason(appt.reason)}
                          </p>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Day View */
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2.5">
                <h2 className="font-sans text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatPeriodLabel('day', cursorISO)}
                </h2>
                {cursorISO === todayIso && <StatusPill tone="accent">Today</StatusPill>}
              </div>
              <span className="text-[12.5px] text-[var(--text-muted)] tabular-nums">
                {(apptsByDate[cursorISO] || []).length} scheduled
              </span>
            </div>

            {(apptsByDate[cursorISO] || []).length === 0 ? (
              <EmptyState
                icon={<Clock className="w-5 h-5" aria-hidden="true" />}
                title={`No appointments on ${formatPeriodLabel('day', cursorISO)}`}
                description="Your clinical schedule is open for this date."
                action={
                  <button
                    type="button"
                    onClick={() => onOpenScheduleModal()}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--primary)] text-[var(--text-on-accent)] hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Schedule</span>
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {(apptsByDate[cursorISO] || []).map((appt) => {
                  const isPastDue =
                    cursorISO < todayIso &&
                    (appt.status === 'pending' || appt.status === 'confirmed');
                  return (
                    <div
                      key={appt.id}
                      className="py-4 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MonogramAvatar name={appt.patient_name || 'Patient'} size="sm" />
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => appt.patient_id && onSelectPatient?.(appt.patient_id)}
                              className="font-sans text-[14px] font-semibold text-[var(--text-primary)] hover:text-[var(--primary)] cursor-pointer"
                            >
                              {appt.patient_name || 'Patient'}
                            </button>
                            <StatusPill
                              tone={getStatusTone(appt, isPastDue)}
                              dot
                              className="capitalize"
                            >
                              {isPastDue ? 'Past due' : appt.status}
                            </StatusPill>
                          </div>
                          <p className="text-[12.5px] text-[var(--text-secondary)]">
                            {cleanReason(appt.reason)}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {appt.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'confirmed')}
                            className="min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-medium bg-[var(--accent-soft)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] transition-colors cursor-pointer"
                          >
                            Confirm
                          </button>
                        )}
                        {(appt.status === 'confirmed' || appt.status === 'pending') && (
                          <>
                            {appt.meeting_link && (
                              <a
                                href={appt.meeting_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--primary)] text-[var(--text-on-accent)] hover:bg-[var(--primary-hover)] transition-colors"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Join</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(appt.id, 'completed')}
                              className="min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-medium border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)] cursor-pointer"
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(appt.id, 'cancelled')}
                              className="min-h-[38px] px-2.5 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--blush-text)] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}
          </PageTransitionContainer>
        )}
      </div>

      {/* Consultation Detail Drawer */}
      <SlideDrawer
        open={Boolean(inspectedAppt)}
        onClose={() => setInspectedAppt(null)}
        title={inspectedAppt?.patient_name || 'Patient'}
        subtitle={inspectedDateKey || 'Date pending'}
        badge={
          inspectedAppt ? (
            <StatusPill tone={getStatusTone(inspectedAppt, inspectedIsPastDue)} dot className="capitalize">
              {inspectedIsPastDue ? 'Past due' : inspectedAppt.status}
            </StatusPill>
          ) : undefined
        }
        footer={
          inspectedAppt ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {inspectedAppt.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(inspectedAppt.id, 'confirmed')}
                    className="flex-1 min-h-[40px] px-4 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] transition-colors cursor-pointer"
                  >
                    Confirm
                  </button>
                )}
                {(inspectedAppt.status === 'pending' || inspectedAppt.status === 'confirmed') && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(inspectedAppt.id, 'completed')}
                      className="flex-1 min-h-[40px] px-4 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] transition-colors cursor-pointer"
                    >
                      Mark Completed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(inspectedAppt.id, 'cancelled')}
                      className="min-h-[40px] px-3.5 py-2 rounded-full text-[12.5px] font-medium bg-[var(--blush-fill)] text-[var(--blush-text)] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>

              {inspectedAppt.patient_id && onSelectPatient && (
                <button
                  type="button"
                  onClick={() => {
                    const pid = inspectedAppt.patient_id;
                    setInspectedAppt(null);
                    onSelectPatient(pid);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-[12.5px] font-semibold border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <span>Open Patient Chart</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {inspectedAppt && (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">
                Reason &amp; Clinical Notes
              </span>
              <p className="text-[14px] text-[var(--text-primary)] leading-relaxed">
                {cleanReason(inspectedAppt.reason)}
              </p>
            </div>

            {inspectedAppt.meeting_link &&
              (inspectedAppt.status === 'confirmed' || inspectedAppt.status === 'pending') && (
                <div className="pt-3 border-t border-[var(--border-hairline)]">
                  <a
                    href={inspectedAppt.meeting_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-[13px] font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] transition-colors"
                  >
                    <Video className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Join Video Visit</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
};
