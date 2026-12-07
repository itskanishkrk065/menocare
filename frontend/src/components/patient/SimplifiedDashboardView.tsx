import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Eye,
  FileText,
  Flame,
  MessageSquare,
  Moon,
  Pill,
  Search,
  Stethoscope,
  Video,
} from 'lucide-react';
import type { PatientOverviewResponse, ReportingPeriodDays } from '../../types/patientOverview';
import { scoreToSeverity } from '../../theme/overviewTokens';

interface SimplifiedDashboardViewProps {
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
  appointments: any[];
  messages: any[];
  doctorName?: string | null;
  medications: any[];
  onOpenCheckIn: () => void;
  onOpenMrs: () => void;
  onOpenTelehealth: () => void;
  onOpenChat: () => void;
  onOpenReport: () => void;
  onOpenSymptomTrend: (code: string) => void;
  onOpenTab: (tab: string) => void;
}

const PERIOD_OPTIONS: ReportingPeriodDays[] = [7, 30, 60, 90];

function intensityWord(avg: number): string {
  if (avg >= 3.0) return 'Severe';
  if (avg >= 2.0) return 'Strong';
  if (avg >= 1.0) return 'Moderate';
  if (avg > 0) return 'Mild';
  return 'None';
}

export const SimplifiedDashboardView: React.FC<SimplifiedDashboardViewProps> = ({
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
  appointments,
  messages,
  doctorName,
  medications,
  onOpenCheckIn,
  onOpenMrs,
  onOpenTelehealth,
  onOpenChat,
  onOpenReport,
  onOpenSymptomTrend,
  onOpenTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllSymptoms, setShowAllSymptoms] = useState(false);

  const avgBurden = overview.overall_summary.avg_daily_burden;
  const severity = avgBurden !== null ? scoreToSeverity(avgBurden) : null;
  const sleepStats = useMemo(
    () =>
      overview.symptom_ranking.find(
        (s) => s.code === 'sleep_disturbance' || s.code === 'sleep'
      ) || null,
    [overview.symptom_ranking]
  );

  const activeMedsCount = medications.filter((m) => m.is_active !== false).length;
  const takenTodayCount = overview.daily_life.medications.taken_today_count;
  const medsLeftToday = Math.max(0, activeMedsCount - takenTodayCount);

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingAppointments = useMemo(
    () =>
      (appointments || []).filter((a) => {
        if (!a) return false;
        const st = String(a.status || '').toLowerCase();
        if (st === 'completed' || st === 'cancelled') return false;
        if (a.requested_date && String(a.requested_date).slice(0, 10) < todayIso) {
          return false;
        }
        return true;
      }),
    [appointments, todayIso]
  );
  const nextAppointment = upcomingAppointments[0] || null;

  const unreadFromDoctorCount = useMemo(
    () =>
      (messages || []).filter(
        (m) => m.sender_role === 'doctor' && m.is_read === false
      ).length,
    [messages]
  );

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
    return filteredSymptoms.slice(0, 6);
  }, [filteredSymptoms, searchQuery, showAllSymptoms]);

  const topAction = nextActions[0] || null;

  return (
    <div className="space-y-6">
      {/* Warm Title Card — Clean & Focused */}
      <div
        className="rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{
          background: 'var(--greeting-bg)',
          boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
        }}
      >
        <div className="space-y-2">
          <h1 className="font-serif text-2xl sm:text-3xl text-[var(--text-primary)] font-normal">
            {greetingHeadline}
          </h1>
          <div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                hasCompletedCheckInToday
                  ? 'bg-[#E4EFE6] text-[#264A30] border-[#C7DFCD]'
                  : 'bg-[#F8DDD6] text-[#6E3528] border-[#EBC2B7]'
              }`}
            >
              Today: {hasCompletedCheckInToday ? 'Complete' : 'Not Complete'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            className={`inline-flex rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] p-1 transition-opacity ${
              isLoadingPeriod ? 'opacity-70' : ''
            }`}
            role="group"
            aria-label="Period"
          >
            {PERIOD_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDays(d)}
                aria-pressed={selectedDays === d}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  selectedDays === d
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenCheckIn}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-sm font-semibold inline-flex items-center gap-2 shadow-warm-sm transition-colors"
          >
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            <span>{hasCompletedCheckInToday ? 'Update Check-in' : 'Start Check-in'}</span>
          </button>
        </div>
      </div>

      {/* Row 1: Four Clear KPI Cards */}
      <section aria-label="Health Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Score */}
        <div className="rounded-2xl p-5 bg-[var(--primary)] text-[var(--text-on-accent)] flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider opacity-85 block">
              Score
            </span>
            <div className="font-serif text-3xl font-bold mt-1 tabular-nums">
              {avgBurden !== null ? `${avgBurden}` : '—'}
              <span className="text-base font-normal opacity-80"> / 24</span>
            </div>
            <span className="text-xs font-medium mt-1.5 inline-block opacity-90">
              {severity ? `${severity.label}` : 'Pending'}
            </span>
          </div>
          <Activity className="w-5 h-5 opacity-80 shrink-0" aria-hidden="true" />
        </div>

        {/* 2. Check-in (Complete / Not Complete + Streak) */}
        <button
          type="button"
          onClick={onOpenCheckIn}
          className="text-left rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] flex items-start justify-between gap-3 transition-colors"
        >
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Check-in
            </span>
            <div
              className={`font-serif text-2xl font-bold mt-1 ${
                hasCompletedCheckInToday ? 'text-[var(--primary)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {hasCompletedCheckInToday ? 'Complete' : 'Not Complete'}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {answeredTodayCount} / {totalQuestionsCount}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--primary)]">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                {streakDays}-day streak
              </span>
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
        </button>

        {/* 3. Medications */}
        <button
          type="button"
          onClick={() => onOpenTab('medications')}
          className="text-left rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] flex items-start justify-between gap-3 transition-colors"
        >
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Medications
            </span>
            <div className="font-serif text-3xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
              {activeMedsCount}
            </div>
            <span className="text-xs font-medium text-[var(--text-secondary)] mt-1.5 inline-block">
              {activeMedsCount === 0
                ? 'None'
                : medsLeftToday === 0
                ? 'All taken today'
                : `${medsLeftToday} due today`}
            </span>
          </div>
          <Pill className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
        </button>

        {/* 4. Sleep */}
        <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Sleep
            </span>
            <div className="font-serif text-3xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
              {sleepStats ? `${sleepStats.reported_days}` : '—'}
              {sleepStats && (
                <span className="text-base font-normal text-[var(--text-secondary)]">
                  {' '}
                  / {sleepStats.assessed_days}
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-[var(--text-secondary)] mt-1.5 inline-block">
              {sleepStats
                ? `${intensityWord(sleepStats.avg_intensity_across_assessed)}`
                : 'No logs'}
            </span>
          </div>
          <Moon className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
        </div>
      </section>

      {/* Row 2: Care, Appointments, Messages & MRS Assessment */}
      <section aria-label="Care & Health Summary" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Observations */}
        <div
          className={`rounded-2xl p-5 border flex flex-col justify-between gap-3 ${
            alerts.length > 0
              ? 'bg-red-50/70 border-red-300/80 dark:bg-red-950/25 dark:border-red-800/60'
              : 'bg-[var(--card-bg)] border-[var(--card-border)]'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 ${
                  alerts.length > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <AlertCircle
                  className={`w-3.5 h-3.5 ${
                    alerts.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-[var(--primary)]'
                  }`}
                  aria-hidden="true"
                />
                Observations
              </span>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  alerts.length > 0 ? 'text-red-700 dark:text-red-400' : 'text-[var(--primary)]'
                }`}
              >
                {alerts.length > 0 ? alerts.length : nextActions.length}
              </span>
            </div>
            {alerts.length > 0 ? (
              <p className="text-sm font-semibold text-red-700 dark:text-red-400">
                Clinical pattern found
              </p>
            ) : (
              <p className="text-sm font-semibold text-[var(--text-primary)] line-clamp-2">
                {topAction
                  ? topAction.title || topAction.label || 'Next step ready'
                  : 'Logs steady'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('insights')}
            className={`text-left text-xs font-semibold hover:underline ${
              alerts.length > 0 ? 'text-red-700 dark:text-red-400' : 'text-[var(--primary)]'
            }`}
          >
            View Insights
          </button>
        </div>

        {/* Doctor Appointments — Upcoming Confirmed Only */}
        <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              Doctor Appointments
            </span>
            {nextAppointment ? (
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {nextAppointment.requested_date || 'Upcoming'}
              </p>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                No upcoming appointments
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenTelehealth}
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Book
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('telehealth')}
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              View All
            </button>
          </div>
        </div>

        {/* Messages — Clean, Zero Subtext */}
        <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                Messages
              </span>
              {unreadFromDoctorCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--primary)] text-[var(--text-on-accent)]">
                  {unreadFromDoctorCount} new
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Stethoscope className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span className="truncate">{doctorName || 'Dr. Ananya Sharma'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenChat}
            className="text-left text-xs font-semibold text-[var(--primary)] hover:underline"
          >
            Open Messages
          </button>
        </div>

        {/* MRS Assessment & Records */}
        <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
              <ClipboardList className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              MRS Assessment
            </span>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Menopause Rating Scale
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenMrs}
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              Take MRS
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('calendar')}
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
            >
              <Calendar className="w-3 h-3" aria-hidden="true" />
              Calendar
            </button>
            <button
              type="button"
              onClick={onOpenReport}
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
            >
              <FileText className="w-3 h-3" aria-hidden="true" />
              Report
            </button>
          </div>
        </div>
      </section>

      {/* Row 3: Clean Symptoms Table */}
      <section aria-label="Symptoms" className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            Your Symptoms (Last {selectedDays} Days)
          </h2>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a symptom..."
              aria-label="Search symptoms"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--surface-secondary)] border-b border-[var(--card-border)] text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <tr>
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">Symptom</th>
                <th className="py-3 px-4">Level</th>
                <th className="py-3 px-4">Days Logged</th>
                <th className="py-3 px-4">Trend</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--card-border)]">
              {visibleSymptoms.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-[var(--text-secondary)]">
                    No symptoms logged in this period yet.
                  </td>
                </tr>
              ) : (
                visibleSymptoms.map((s, idx) => {
                  const avg = s.avg_intensity_across_assessed;
                  return (
                    <tr key={s.code} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="py-3.5 px-4 text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[var(--text-primary)]">
                        {s.name}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                        <span className="font-semibold">{avg.toFixed(1)} / 4</span>
                        <span className="ml-2 text-xs text-[var(--text-secondary)]">
                          ({intensityWord(avg)})
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {s.reported_days} of {s.assessed_days} days
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                          {s.direction === 'improving'
                            ? 'Getting Better'
                            : s.direction === 'worsening'
                            ? 'Getting Worse'
                            : s.direction === 'stable'
                            ? 'Steady'
                            : 'New'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenSymptomTrend(s.code)}
                          className="min-h-[36px] px-3 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>View Trend</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!searchQuery.trim() && filteredSymptoms.length > 6 && (
          <div className="p-3.5 border-t border-[var(--card-border)] bg-[var(--surface-secondary)] flex items-center justify-between">
            <span className="text-xs text-[var(--text-secondary)]">
              Showing {visibleSymptoms.length} of {filteredSymptoms.length}
            </span>
            <button
              type="button"
              onClick={() => setShowAllSymptoms((v) => !v)}
              className="text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              {showAllSymptoms ? 'Show top 6' : `Show all (${filteredSymptoms.length})`}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
