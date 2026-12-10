import React, { useState, useEffect, useMemo } from 'react';
import {
  Video,
  Calendar,
  CheckCircle2,
  XCircle,
  PlusCircle,
  ExternalLink,
  Clock,
  ChevronLeft,
  ChevronRight,
  X,
  ArrowRight,
  LayoutList,
} from 'lucide-react';
import { api } from '../../api/client';

interface ConsultationsHubProps {
  initialFilter?: ConsultFilter;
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
  onSelectPatient,
  onOpenScheduleModal,
}) => {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<ConsultFilter>(initialFilter || 'all');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');

  const todayIso = getLocalTodayISO();
  const [cursorISO, setCursorISO] = useState<string>(todayIso);
  const [selectedDayISO, setSelectedDayISO] = useState<string | null>(todayIso);
  const [inspectedAppt, setInspectedAppt] = useState<any | null>(null);

  useEffect(() => {
    if (initialFilter) setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    loadAppointments();
  }, []);

  useEffect(() => {
    if (!inspectedAppt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedAppt(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectedAppt]);

  const loadAppointments = async () => {
    setIsLoading(true);
    try {
      const data = await api.listAppointments();
      setAppointments(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await api.updateAppointmentStatus(id, { status });
      await loadAppointments();
      if (inspectedAppt?.id === id) {
        setInspectedAppt((prev: any) => (prev ? { ...prev, status } : null));
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update appointment status.');
    }
  };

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

  const statusPillClass = (appt: any, isPastDue: boolean) => {
    if (isPastDue) return 'bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[#EBC2B7]';
    if (appt.status === 'confirmed') return 'bg-[var(--sage-fill)] text-[var(--sage-text)] border border-[#C7DFCD]';
    if (appt.status === 'completed' || appt.status === 'cancelled')
      return 'bg-[var(--sand-fill)] text-[var(--text-secondary)] border border-[var(--card-border)]';
    return 'bg-[var(--butter-fill)] text-[var(--butter-text)] border border-[var(--card-border)]';
  };

  const showFocusedTodayList = filter === 'today';

  return (
    <div
      className="bg-[var(--card-bg)] rounded-[26px] p-5 sm:p-6 border border-[var(--card-border)] space-y-6"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      {/* Top Icon-Led Header & Summary Badges (Aligned with CycleCalendarView) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--card-border)] pb-5">
        <div className="flex items-start gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] shrink-0">
            <Video className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-serif text-xl sm:text-2xl font-normal tracking-[-0.02em] text-[var(--text-primary)]">
              Consultations &amp; Clinic Calendar
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Manage telehealth visits, pending confirmations, and follow-up scheduling.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-[var(--sage-fill)] px-3.5 py-2 rounded-xl border border-[#C7DFCD] text-center">
            <div className="text-[11px] font-medium text-[var(--sage-text)]">Upcoming</div>
            <div className="font-sans text-base font-semibold text-[var(--sage-text)] tabular-nums">
              {categorized.upcoming.length}
            </div>
          </div>
          <div className="bg-[var(--peach-fill)] px-3.5 py-2 rounded-xl border border-[var(--peach-accent)] text-center">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">Past · Action</div>
            <div className="font-sans text-base font-semibold text-[var(--text-primary)] tabular-nums">
              {categorized.pastDue.length}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenScheduleModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white rounded-xl text-xs font-semibold transition-colors"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>Schedule Consultation</span>
          </button>
        </div>
      </div>

      {/* Filter Bar & Calendar View/Period Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `All (${appointments.length})` },
              { id: 'today', label: `Today (${categorized.today.length})` },
              { id: 'upcoming', label: `Upcoming (${categorized.upcoming.length})` },
              { id: 'past_due', label: `Past · Action Needed (${categorized.pastDue.length})` },
              { id: 'completed', label: `Completed (${categorized.completed.length})` },
              { id: 'cancelled', label: `Cancelled (${categorized.cancelled.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl font-medium transition-colors tabular-nums ${
                filter === tab.id
                  ? 'bg-[var(--primary)] text-white'
                  : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--card-border)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Segmented View Selector */}
          <div
            className="inline-flex bg-[var(--surface-secondary)] border border-[var(--card-border)] rounded-xl p-1"
            role="group"
            aria-label="Calendar view"
          >
            {(
              [
                { id: 'day', label: 'Day' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  setViewMode(v.id);
                  if (filter === 'today') setFilter('all');
                }}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  viewMode === v.id && !showFocusedTodayList
                    ? 'bg-[var(--primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {v.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                viewMode === 'list' && !showFocusedTodayList
                  ? 'bg-[var(--primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List</span>
            </button>
          </div>

          {viewMode !== 'list' && !showFocusedTodayList && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevPeriod}
                aria-label="Previous period"
                className="p-1.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[var(--text-primary)] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="min-w-[148px] text-center font-sans text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatPeriodLabel(viewMode, cursorISO)}
              </span>
              <button
                type="button"
                onClick={handleNextPeriod}
                aria-label="Next period"
                className="p-1.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[var(--text-primary)] transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--sage-fill)] text-[var(--sage-text)] border border-[#C7DFCD] hover:bg-[var(--primary)] hover:text-white transition-colors"
              >
                Today
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div className="p-12 text-center text-xs text-[var(--text-secondary)]">Loading consultations…</div>
      ) : showFocusedTodayList || viewMode === 'list' ? (
        <div className="space-y-3">
          {showFocusedTodayList && (
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[var(--primary)]">
                Today&apos;s Consultations ({todayIso})
              </span>
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  handleGoToday();
                }}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                Return to {viewMode} calendar →
              </button>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="rounded-2xl p-12 text-center bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-3">
              <Calendar className="w-8 h-8 text-[var(--primary)]/60 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                  {showFocusedTodayList
                    ? 'No appointments scheduled for today'
                    : 'No consultations match this filter'}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Schedule a new telehealth visit or switch filters to review past or upcoming appointments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenScheduleModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Schedule Consultation</span>
              </button>
            </div>
          ) : (
            filtered.map((appt) => {
              const dateStr = getApptDateKey(appt);
              const isPastDue =
                dateStr !== '' && dateStr < todayIso && (appt.status === 'pending' || appt.status === 'confirmed');
              return (
                <div
                  key={appt.id}
                  className="bg-[var(--surface-secondary)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => appt.patient_id && onSelectPatient?.(appt.patient_id)}
                        className="font-sans font-semibold text-[14px] text-[var(--text-primary)] hover:text-[var(--primary)] text-left"
                      >
                        {appt.patient_name || 'Patient'}
                      </button>
                      <span
                        className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium capitalize ${statusPillClass(
                          appt,
                          isPastDue
                        )}`}
                      >
                        {isPastDue ? 'Past · Action Needed' : appt.status}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="tabular-nums">{dateStr || 'Date pending'}</span>
                      <span>·</span>
                      <span className="truncate">{cleanReason(appt.reason)}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {appt.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(appt.id, 'confirmed')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--sage-fill)] text-[var(--sage-text)] hover:bg-[var(--primary)] hover:text-white transition-colors"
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
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]"
                          >
                            <Video className="w-3.5 h-3.5" />
                            <span>Join Video</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(appt.id, 'completed')}
                          className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--primary)]"
                        >
                          Mark Completed
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(appt.id, 'cancelled')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--blush-text)]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : viewMode === 'month' ? (
        /* Rounded Monthly Calendar Grid (Unified with CycleCalendarView) */
        <div className="space-y-4">
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-[var(--text-secondary)]">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {monthCells.map((cell) => {
              const isSelected = selectedDayISO === cell.iso;
              return (
                <div
                  key={cell.iso}
                  onClick={() => setSelectedDayISO(cell.iso)}
                  className={`min-h-[68px] sm:min-h-[96px] md:min-h-[112px] rounded-xl sm:rounded-2xl border p-1.5 sm:p-2.5 flex flex-col justify-between gap-1 cursor-pointer transition-all ${
                    cell.isToday
                      ? 'bg-[var(--sage-fill)] border-[var(--primary)] ring-1 ring-[var(--primary)]/30'
                      : !cell.inCurrentMonth
                      ? 'bg-[var(--surface-secondary)] opacity-40 border-transparent'
                      : isSelected
                      ? 'bg-[var(--surface-hover)] border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] border-[var(--card-border)] hover:border-[var(--primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums ${
                        cell.isToday
                          ? 'bg-[var(--primary)] text-white'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {cell.items.length > 0 && (
                      <span className="md:hidden w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
                    )}
                  </div>

                  {/* Desktop Appointment Previews */}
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
                          className={`w-full text-left px-2 py-1 rounded-lg text-[11px] font-medium truncate transition-opacity hover:opacity-90 ${statusPillClass(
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
                        className="text-[10px] font-semibold text-[var(--primary)] text-left px-1 hover:underline"
                      >
                        +{cell.items.length - 2} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Day Agenda Panel */}
          {selectedDayISO && (
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-sans text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatPeriodLabel('day', selectedDayISO)}
                  </h2>
                  {selectedDayISO === todayIso && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--sage-fill)] text-[var(--sage-text)]">
                      Today
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCursorISO(selectedDayISO);
                    setViewMode('day');
                  }}
                  className="text-xs font-semibold text-[var(--primary)] hover:underline"
                >
                  Open Day View →
                </button>
              </div>

              {(apptsByDate[selectedDayISO] || []).length === 0 ? (
                <div className="flex items-center justify-between gap-3 py-1 text-xs text-[var(--text-secondary)]">
                  <span>No consultations scheduled on this date.</span>
                  <button
                    type="button"
                    onClick={() => onOpenScheduleModal()}
                    className="font-semibold text-[var(--primary)] hover:underline"
                  >
                    + Schedule
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[var(--card-border)]">
                  {(apptsByDate[selectedDayISO] || []).map((appt) => {
                    const isPastDue =
                      selectedDayISO < todayIso &&
                      (appt.status === 'pending' || appt.status === 'confirmed');
                    return (
                      <div key={appt.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[var(--text-primary)] truncate">
                              {appt.patient_name || 'Patient'}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusPillClass(appt, isPastDue)}`}>
                              {isPastDue ? 'Past · Action' : appt.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                            {cleanReason(appt.reason)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectedAppt(appt)}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] font-medium text-[var(--text-primary)]"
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
        /* Rounded 7-Day Week View */
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
          {weekDays.map((day) => (
            <div
              key={day.iso}
              className={`min-h-[220px] rounded-2xl border p-3 flex flex-col gap-2.5 ${
                day.isToday
                  ? 'bg-[var(--sage-fill)]/70 border-[var(--primary)]'
                  : 'bg-[var(--surface-secondary)] border-[var(--card-border)]'
              }`}
            >
              <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {day.dayName}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                    day.isToday ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {day.monthShort} {day.dayNum}
                </span>
              </div>

              <div className="space-y-2 flex-1">
                {day.items.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]/60 pt-2">No visits</p>
                ) : (
                  day.items.map((appt) => {
                    const isPastDue =
                      day.iso < todayIso &&
                      (appt.status === 'pending' || appt.status === 'confirmed');
                    return (
                      <div
                        key={appt.id}
                        onClick={() => setInspectedAppt(appt)}
                        className="p-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] cursor-pointer space-y-1.5 transition-colors"
                      >
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {appt.patient_name || 'Patient'}
                        </div>
                        <span
                          className={`inline-block text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase ${statusPillClass(
                            appt,
                            isPastDue
                          )}`}
                        >
                          {isPastDue ? 'Past · Action' : appt.status}
                        </span>
                        <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                          {cleanReason(appt.reason)}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Rounded Day View */
        <div className="rounded-2xl bg-[var(--surface-secondary)] border border-[var(--card-border)] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
            <div className="flex items-center gap-2.5">
              <h2 className="font-sans text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatPeriodLabel('day', cursorISO)}
              </h2>
              {cursorISO === todayIso && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--sage-fill)] text-[var(--sage-text)]">
                  Today
                </span>
              )}
            </div>
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              {(apptsByDate[cursorISO] || []).length} scheduled
            </span>
          </div>

          {(apptsByDate[cursorISO] || []).length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Clock className="w-8 h-8 text-[var(--primary)]/50 mx-auto" aria-hidden="true" />
              <div>
                <p className="font-sans text-[15px] font-semibold text-[var(--text-primary)]">
                  No appointments on {formatPeriodLabel('day', cursorISO)}
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Your clinical schedule is open for this date.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenScheduleModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Schedule Consultation</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--card-border)]">
              {(apptsByDate[cursorISO] || []).map((appt) => {
                const isPastDue =
                  cursorISO < todayIso &&
                  (appt.status === 'pending' || appt.status === 'confirmed');
                return (
                  <div key={appt.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => appt.patient_id && onSelectPatient?.(appt.patient_id)}
                          className="font-sans text-[14px] font-semibold text-[var(--text-primary)] hover:text-[var(--primary)]"
                        >
                          {appt.patient_name || 'Patient'}
                        </button>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${statusPillClass(appt, isPastDue)}`}>
                          {isPastDue ? 'Past · Action Needed' : appt.status}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{cleanReason(appt.reason)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {appt.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(appt.id, 'confirmed')}
                          className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--sage-fill)] text-[var(--sage-text)]"
                        >
                          Confirm
                        </button>
                      )}
                      {(appt.status === 'confirmed' || appt.status === 'pending') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'completed')}
                            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)]"
                          >
                            Mark Completed
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(appt.id, 'cancelled')}
                            className="px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--blush-text)]"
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

      {/* Consultation Detail Drawer */}
      {inspectedAppt && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex justify-end"
          onClick={() => setInspectedAppt(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Consultation details"
            className="w-full max-w-md bg-[var(--card-bg)] h-full border-l border-[var(--card-border)] p-6 overflow-y-auto overscroll-contain flex flex-col justify-between gap-6 shadow-warm-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--card-border)] pb-4">
                <div>
                  <span className="text-xs font-medium text-[var(--primary)] tabular-nums">
                    {getApptDateKey(inspectedAppt)}
                  </span>
                  <h3 className="font-sans text-[18px] font-semibold text-[var(--text-primary)] mt-0.5">
                    {inspectedAppt.patient_name || 'Patient'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedAppt(null)}
                  aria-label="Close consultation details"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Status
                </span>
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize bg-[var(--sage-fill)] text-[var(--sage-text)]">
                    {inspectedAppt.status}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Reason &amp; Clinical Notes
                </span>
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                  {cleanReason(inspectedAppt.reason)}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--card-border)] space-y-2">
              <div className="flex flex-wrap gap-2">
                {inspectedAppt.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(inspectedAppt.id, 'confirmed')}
                    className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--primary)] text-white"
                  >
                    Confirm
                  </button>
                )}
                {(inspectedAppt.status === 'pending' || inspectedAppt.status === 'confirmed') && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(inspectedAppt.id, 'completed')}
                      className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--sage-fill)] text-[var(--sage-text)]"
                    >
                      Mark Completed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(inspectedAppt.id, 'cancelled')}
                      className="px-3 py-2 rounded-xl text-xs font-medium bg-[var(--blush-fill)] text-[var(--blush-text)]"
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
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:border-[var(--primary)] text-[var(--text-primary)]"
                >
                  <span>Open Patient Record</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
