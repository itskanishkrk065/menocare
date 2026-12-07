import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Eye,
  Flame,
  MessageSquare,
  Moon,
  Pill,
  Search,
  Stethoscope,
  TrendingDown,
  TrendingUp,
  Minus,
  Video,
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
import { scoreToSeverity } from '../../theme/overviewTokens';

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

  const activeMeds = useMemo(
    () => (medications || []).filter((m) => m.is_active !== false),
    [medications]
  );
  const activeMedsCount = activeMeds.length;
  const takenTodayCount = overview.daily_life.medications.taken_today_count;
  const medPct = activeMedsCount > 0 ? Math.min(100, Math.round((takenTodayCount / activeMedsCount) * 100)) : 0;

  const todayIso = new Date().toISOString().slice(0, 10);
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

  const chartSeries = useMemo(() => {
    const raw = overview.burden_series || [];
    return raw
      .filter((p) => typeof p.burden === 'number')
      .map((p) => ({
        date: p.date ? p.date.slice(5) : '',
        score: Number(p.burden),
      }));
  }, [overview.burden_series]);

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

  const checkInPct = Math.round((answeredTodayCount / totalQuestionsCount) * 100);

  return (
    <div className="space-y-6">
      {/* Top Clinical Pulse Hero Strip */}
      <section
        aria-label="Daily Pulse"
        className="rounded-3xl p-5 sm:p-6 bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                hasCompletedCheckInToday
                  ? 'bg-[var(--accent-soft)] text-[var(--primary)] border-[var(--accent-border)]'
                  : 'bg-[#FFF0EB] text-[#A94424] border-[#F3C5B6] dark:bg-[#2F1E18] dark:text-[#F4A184] dark:border-[#63382A]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {hasCompletedCheckInToday ? 'Check-in Complete' : 'Check-in Pending'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--card-border)]">
              <Flame className="w-3.5 h-3.5 text-[var(--accent-secondary)]" aria-hidden="true" />
              {streakDays}-day streak
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
            {greetingHeadline}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            className={`inline-flex rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] p-1 transition-opacity ${
              isLoadingPeriod ? 'opacity-70' : ''
            }`}
            role="group"
            aria-label="Reporting period"
          >
            {PERIOD_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDays(d)}
                aria-pressed={selectedDays === d}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  selectedDays === d
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenMrs}
            className="min-h-[42px] px-4 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <ClipboardList className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>MRS Assessment</span>
          </button>

          <button
            type="button"
            onClick={onOpenCheckIn}
            className="min-h-[42px] px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-2 shadow-warm-sm transition-colors"
          >
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            <span>
              {hasCompletedCheckInToday
                ? `Update (${answeredTodayCount}/${totalQuestionsCount})`
                : `Daily Check-in (${answeredTodayCount}/${totalQuestionsCount})`}
            </span>
          </button>
        </div>
      </section>

      {/* Bento Row 1: 8-Col Symptom Trajectory + 4-Col Care Team Stack */}
      <section aria-label="Health Trajectory and Care Team" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 8 Cols: Hero Daily Score + Real Trend Chart */}
        <div className="lg:col-span-8 rounded-3xl p-5 sm:p-6 bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-sm flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                Symptom Score · Last {selectedDays} Days
              </span>
              <div className="flex items-baseline gap-3">
                <span className="font-serif text-4xl sm:text-5xl font-bold text-[var(--text-primary)] tabular-nums">
                  {avgBurden !== null ? avgBurden : '—'}
                </span>
                <span className="text-base text-[var(--text-secondary)] font-medium">/ 24</span>
                {severity && (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)]">
                    {severity.label}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] block">
                  Check-in Progress
                </span>
                <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {answeredTodayCount} of {totalQuestionsCount} ({checkInPct}%)
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenReport}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Report</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="h-44 w-full pt-2">
            {chartSeries.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartSeries} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="expBurdenGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[0, 24]}
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--chart-tooltip-bg)',
                      color: 'var(--chart-tooltip-text)',
                      borderRadius: '12px',
                      border: 'none',
                      fontSize: '12px',
                    }}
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
              <div className="h-full rounded-2xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex items-center justify-center text-sm text-[var(--text-secondary)]">
                Log at least 2 check-ins to display your trend curve.
              </div>
            )}
          </div>
        </div>

        {/* Right 4 Cols: Appointments + Messages Stack */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Doctor Appointments */}
          <div className="flex-1 rounded-3xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-sm flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  Next Visit
                </span>
                {upcomingAppointment && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)] capitalize">
                    {upcomingAppointment.status || 'Scheduled'}
                  </span>
                )}
              </div>
              {upcomingAppointment ? (
                <p className="font-serif text-xl font-semibold text-[var(--text-primary)]">
                  {upcomingAppointment.requested_date || 'Scheduled Visit'}
                </p>
              ) : (
                <p className="text-sm font-medium text-[var(--text-secondary)]">
                  No upcoming appointments
                </p>
              )}
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenTelehealth}
                className="min-h-[36px] px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors"
              >
                Book Visit
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('telehealth')}
                className="min-h-[36px] px-3.5 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold transition-colors"
              >
                View All
              </button>
            </div>
          </div>

          {/* Care Team Messages */}
          <div className="flex-1 rounded-3xl p-5 bg-[var(--primary)] text-[var(--text-on-accent)] shadow-warm-sm flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider opacity-85 inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  Care Team Chat
                </span>
                {unreadFromDoctorCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--accent-secondary)] text-white">
                    {unreadFromDoctorCount} new
                  </span>
                )}
              </div>
              <p className="font-serif text-xl font-semibold flex items-center gap-2">
                <Stethoscope className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{doctorName || 'Dr. Ananya Sharma'}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenChat}
              className="min-h-[38px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors border border-white/20"
            >
              <span>Open Messages</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Bento Row 2: Medications Progress + Sleep & Cycle + Clinical Observations */}
      <section aria-label="Daily Care Cards" className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Medications Card */}
        <div className="rounded-3xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                <Pill className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                Medications
              </span>
              <span className="text-xs font-bold text-[var(--primary)] tabular-nums">
                {takenTodayCount} / {activeMedsCount} today
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                style={{ width: `${medPct}%` }}
              />
            </div>

            {activeMeds.length > 0 ? (
              <ul className="space-y-1.5">
                {activeMeds.slice(0, 2).map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[var(--surface-secondary)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)] truncate">
                      {m.name}
                    </span>
                    <span className="text-[var(--text-secondary)] shrink-0 inline-flex items-center gap-1">
                      {m.taken_today ? (
                        <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      ) : null}
                      {m.taken_today ? 'Taken' : 'Due'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">No active medications</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenTab('medications')}
            className="text-left text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1"
          >
            <span>Manage Medications</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Sleep & Cycle Card */}
        <div className="rounded-3xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              Sleep &amp; Cycle
            </span>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-[var(--surface-secondary)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Sleep Logged</span>
                <span className="font-serif text-xl font-bold text-[var(--text-primary)] tabular-nums">
                  {sleepStats ? `${sleepStats.reported_days}/${sleepStats.assessed_days}` : '—'}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--surface-secondary)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Last Period</span>
                <span className="font-serif text-xl font-bold text-[var(--text-primary)] tabular-nums">
                  {cycleSnapshot ? `${cycleSnapshot.daysSince}d ago` : '—'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenTab('calendar')}
            className="text-left text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1"
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Cycle Calendar</span>
          </button>
        </div>

        {/* Clinical Observations Card */}
        <div
          className="rounded-3xl p-5 border shadow-warm-sm flex flex-col justify-between gap-4"
          style={
            alerts.length > 0
              ? {
                  backgroundColor: 'var(--blush-fill, #FFF5F2)',
                  borderColor: 'var(--blush-accent, #F2C3B5)',
                }
              : {
                  backgroundColor: 'var(--card-bg)',
                  borderColor: 'var(--card-border)',
                }
          }
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span
                className={`text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 ${
                  alerts.length > 0
                    ? 'text-[var(--status-error)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Observations
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                  alerts.length > 0
                    ? 'bg-[var(--status-error)] text-white'
                    : 'bg-[var(--accent-soft)] text-[var(--primary)]'
                }`}
              >
                {alerts.length > 0 ? alerts.length : nextActions.length}
              </span>
            </div>

            {alerts.length > 0 ? (
              <p className="font-serif text-xl font-semibold text-[var(--status-error)]">
                Clinical pattern found
              </p>
            ) : (
              <p className="font-serif text-xl font-semibold text-[var(--text-primary)]">
                Logs look steady
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenTab('insights')}
            className={`text-left text-xs font-semibold hover:underline inline-flex items-center gap-1 ${
              alerts.length > 0
                ? 'text-[var(--status-error)]'
                : 'text-[var(--primary)]'
            }`}
          >
            <span>View Insights</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Bento Row 3: Symptom Explorer Table */}
      <section
        aria-label="Symptom Explorer"
        className="bg-[var(--card-bg)] rounded-3xl border border-[var(--card-border)] shadow-warm-sm overflow-hidden"
      >
        <div className="p-5 border-b border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            Symptoms · Last {selectedDays} Days
          </h2>

          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a symptom…"
              aria-label="Search symptoms"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--surface-secondary)] border-b border-[var(--card-border)] text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <tr>
                <th className="py-3 px-5">#</th>
                <th className="py-3 px-5">Symptom</th>
                <th className="py-3 px-5">Intensity</th>
                <th className="py-3 px-5">Frequency</th>
                <th className="py-3 px-5">Trend</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--card-border)]">
              {visibleSymptoms.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-5 text-center text-sm text-[var(--text-secondary)]">
                    No symptoms logged in this period yet.
                  </td>
                </tr>
              ) : (
                visibleSymptoms.map((s, idx) => {
                  const avg = s.avg_intensity_across_assessed;
                  const pct = Math.min(100, Math.round((avg / 4) * 100));
                  return (
                    <tr key={s.code} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="py-3.5 px-5 text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-5 font-semibold text-[var(--text-primary)]">
                        {s.name}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-16 h-1.5 rounded-full bg-[var(--surface-secondary)] overflow-hidden hidden sm:block">
                            <div
                              className="h-full rounded-full bg-[var(--primary)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[var(--text-primary)] font-semibold tabular-nums">
                            {avg.toFixed(1)} / 4
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            {intensityWord(avg)}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {s.reported_days} / {s.assessed_days} days
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                          {s.direction === 'improving' ? (
                            <TrendingDown className="w-3 h-3" aria-hidden="true" />
                          ) : s.direction === 'worsening' ? (
                            <TrendingUp className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3 h-3" aria-hidden="true" />
                          )}
                          {s.direction === 'improving'
                            ? 'Getting Better'
                            : s.direction === 'worsening'
                            ? 'Getting Worse'
                            : s.direction === 'stable'
                            ? 'Steady'
                            : 'New'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenSymptomTrend(s.code)}
                          className="min-h-[34px] px-3 rounded-xl bg-[var(--surface-secondary)] hover:bg-[var(--primary)] hover:text-[var(--text-on-accent)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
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
          <div className="px-5 py-3.5 border-t border-[var(--card-border)] bg-[var(--surface-secondary)] flex items-center justify-between">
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
