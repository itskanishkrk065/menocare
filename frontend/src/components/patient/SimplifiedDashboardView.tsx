import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Moon,
  Pill,
  Search,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import type { PatientOverviewResponse, ReportingPeriodDays } from '../../types/patientOverview';
import { scoreToSeverity } from '../../theme/overviewTokens';

interface SimplifiedDashboardViewProps {
  displayName: string;
  overview: PatientOverviewResponse;
  selectedDays: ReportingPeriodDays;
  onSelectDays: (days: ReportingPeriodDays) => void;
  hasCompletedCheckInToday: boolean;
  answeredTodayCount: number;
  totalQuestionsCount?: number;
  alertsCount: number;
  nextActionsCount: number;
  cycleDaysAgo: number | null;
  appointmentsCount: number;
  medications: any[];
  onOpenCheckIn: () => void;
  onOpenSymptomTrend: (code: string) => void;
  onOpenTab: (tab: string) => void;
}

const PERIOD_OPTIONS: ReportingPeriodDays[] = [7, 30, 60, 90];

export const SimplifiedDashboardView: React.FC<SimplifiedDashboardViewProps> = ({
  displayName,
  overview,
  selectedDays,
  onSelectDays,
  hasCompletedCheckInToday,
  answeredTodayCount,
  totalQuestionsCount = 13,
  alertsCount,
  nextActionsCount,
  cycleDaysAgo,
  appointmentsCount,
  medications,
  onOpenCheckIn,
  onOpenSymptomTrend,
  onOpenTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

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

  const filteredSymptoms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = overview.symptom_ranking.filter((s) => s.reported_days > 0 || s.assessed_days > 0);
    if (!q) return list;
    return list.filter((s) => s.name.toLowerCase().includes(q));
  }, [overview.symptom_ranking, searchQuery]);

  const greetingName = displayName && displayName !== 'there' ? `, ${displayName}` : '';

  return (
    <div className="space-y-6">
      {/* Top Greeting + 13-Question Check-in CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
            Welcome back{greetingName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] p-1"
            role="group"
            aria-label="Period"
          >
            {PERIOD_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDays(d)}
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
            <span>{hasCompletedCheckInToday ? 'Check-in Done' : 'Check-in'}</span>
          </button>
        </div>
      </div>

      {/* Row 1: Four KPI Cards */}
      <section aria-label="Metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
              {severity ? severity.label : 'Pending'}
            </span>
          </div>
          <Activity className="w-5 h-5 opacity-80 shrink-0" aria-hidden="true" />
        </div>

        <button
          type="button"
          onClick={onOpenCheckIn}
          className="text-left rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] flex items-start justify-between gap-3 transition-colors"
        >
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Check-in
            </span>
            <div className="font-serif text-3xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
              {hasCompletedCheckInToday ? 'Done' : `${Math.max(0, totalQuestionsCount - answeredTodayCount)}`}
            </div>
            <span className="text-xs font-medium text-[var(--primary)] mt-1.5 inline-block">
              {answeredTodayCount} / {totalQuestionsCount}
            </span>
          </div>
          <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
        </button>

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
              {medsLeftToday}
            </div>
            <span className="text-xs font-medium text-[var(--text-secondary)] mt-1.5 inline-block">
              {activeMedsCount > 0 ? `${medsLeftToday === 0 ? 'Complete' : 'Due'}` : 'None'}
            </span>
          </div>
          <Pill className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
        </button>

        <div className="rounded-2xl p-5 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Sleep
            </span>
            <div className="font-serif text-3xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
              {sleepStats ? `${sleepStats.reported_days}` : '—'}
            </div>
            <span className="text-xs font-medium text-[var(--text-secondary)] mt-1.5 inline-block">
              {sleepStats ? `${sleepStats.assessed_days} nights` : 'Nights'}
            </span>
          </div>
          <Moon className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
        </div>
      </section>

      {/* Row 2: Four Status Cards */}
      <section aria-label="Status" className="space-y-3">
        <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
          Status
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onOpenTab('insights')}
            className="text-left rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] space-y-2 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] text-xs font-bold inline-flex items-center justify-center">
                1
              </span>
              <span className="text-sm font-semibold text-[var(--text-primary)]">Observations</span>
            </div>
            <div className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {alertsCount}
            </div>
            <span className="text-xs text-[var(--text-secondary)] block">Notices</span>
          </button>

          <button
            type="button"
            onClick={onOpenCheckIn}
            className="text-left rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] space-y-2 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] text-xs font-bold inline-flex items-center justify-center">
                2
              </span>
              <span className="text-sm font-semibold text-[var(--text-primary)]">Actions</span>
            </div>
            <div className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {nextActionsCount}
            </div>
            <span className="text-xs text-[var(--text-secondary)] block">Pending</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('calendar')}
            className="text-left rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] space-y-2 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] text-xs font-bold inline-flex items-center justify-center">
                3
              </span>
              <span className="text-sm font-semibold text-[var(--text-primary)]">Cycle</span>
            </div>
            <div className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {cycleDaysAgo !== null ? `${cycleDaysAgo}d` : '—'}
            </div>
            <span className="text-xs text-[var(--text-secondary)] block">Last period</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('telehealth')}
            className="text-left rounded-2xl p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] space-y-2 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] text-xs font-bold inline-flex items-center justify-center">
                4
              </span>
              <span className="text-sm font-semibold text-[var(--text-primary)]">Visits</span>
            </div>
            <div className="font-serif text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {appointmentsCount}
            </div>
            <span className="text-xs text-[var(--text-secondary)] block">Scheduled</span>
          </button>
        </div>
      </section>

      {/* Row 3: Clean Symptoms Table */}
      <section aria-label="Symptoms" className="bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            Symptoms
          </h2>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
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
                <th className="py-3 px-4">Days</th>
                <th className="py-3 px-4">Trend</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--card-border)]">
              {filteredSymptoms.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-[var(--text-secondary)]">
                    No logs yet
                  </td>
                </tr>
              ) : (
                filteredSymptoms.map((s, idx) => (
                  <tr key={s.code} className="hover:bg-[var(--surface-hover)] transition-colors">
                    <td className="py-3.5 px-4 text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[var(--text-primary)]">
                      {s.name}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-primary)] tabular-nums">
                      {s.avg_intensity_across_assessed.toFixed(1)} / 4
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)] tabular-nums">
                      {s.reported_days} / {s.assessed_days}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                        {s.direction === 'improving'
                          ? 'Easing'
                          : s.direction === 'worsening'
                          ? 'Higher'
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
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
