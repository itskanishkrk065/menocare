import React from 'react';
import { Moon, Smile, Zap, Pill, Link2, ChevronRight } from 'lucide-react';
import type { DailyLifePatterns } from '../../types/patientOverview';
import { OVERVIEW_COLORS, scoreToSeverity } from '../../theme/overviewTokens';

interface DailyLifeConnectionsCardProps {
  dailyLife: DailyLifePatterns;
  days: number;
  onOpenMedications: () => void;
}

function countFromPct(pct: number, assessedDays: number): number {
  if (assessedDays <= 0) return 0;
  return Math.round((pct / 100) * assessedDays);
}

/** Extracts two numeric /4 comparisons if observation matches "avg X/4 on ... compared with Y/4" */
function parseCoOccurrenceBars(observation: string): { withVal: number; withoutVal: number } | null {
  const matches = observation.match(/(\d+(?:\.\d+)?)\/4/g);
  if (!matches || matches.length < 2) return null;
  const withVal = parseFloat(matches[0].replace('/4', ''));
  const withoutVal = parseFloat(matches[1].replace('/4', ''));
  if (!Number.isFinite(withVal) || !Number.isFinite(withoutVal)) return null;
  return { withVal, withoutVal };
}

export const DailyLifeConnectionsCard: React.FC<DailyLifeConnectionsCardProps> = ({
  dailyLife,
  days,
  onOpenMedications,
}) => {
  const { sleep, mood, energy, medications, co_occurrences } = dailyLife;
  const moodDays = countFromPct(mood.reporting_frequency_pct, mood.assessed_days);
  const energyDays = countFromPct(energy.reporting_frequency_pct, energy.assessed_days);

  const sleepCaption =
    sleep.reported_days > 0
      ? `${scoreToSeverity(sleep.avg_severity_when_reported, 4).label} when disrupted`
      : `${sleep.assessed_days} ${sleep.assessed_days === 1 ? 'day' : 'days'} logged`;

  const moodCaption =
    mood.assessed_days > 0
      ? `${mood.assessed_days} ${mood.assessed_days === 1 ? 'day' : 'days'} logged`
      : 'No recent logs';

  const energyCaption =
    energy.assessed_days > 0
      ? `${energy.assessed_days} ${energy.assessed_days === 1 ? 'day' : 'days'} logged`
      : 'No recent logs';

  return (
    <div
      className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] space-y-4"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
            Patterns in Your Health
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Sleep, mood, energy, and medications ({days}d)
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenMedications}
          className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-0.5"
        >
          <span>Medications</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 4 uniform cards: label on top, short value, one-line caption */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="p-3.5 rounded-xl border border-[#D8CEEA]"
          style={{ backgroundColor: OVERVIEW_COLORS.lavenderFill }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: OVERVIEW_COLORS.lavenderText }}>
            <Moon className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.lavenderStrong }} aria-hidden="true" />
            <span className="truncate">Sleep</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {sleep.assessed_days > 0 ? `${sleep.reported_days} of ${sleep.assessed_days} days` : 'Not logged'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {sleepCaption}
          </div>
        </div>

        <div
          className="p-3.5 rounded-xl border border-[#EBDBA8]"
          style={{ backgroundColor: OVERVIEW_COLORS.butterFill }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: OVERVIEW_COLORS.butterText }}>
            <Smile className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.butterStrong }} aria-hidden="true" />
            <span className="truncate">Mood</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {mood.assessed_days > 0 ? `${moodDays} of ${mood.assessed_days} days` : 'Not logged'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {moodCaption}
          </div>
        </div>

        <div
          className="p-3.5 rounded-xl border border-[#EBC2B7]"
          style={{ backgroundColor: OVERVIEW_COLORS.blushFill }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: OVERVIEW_COLORS.blushText }}>
            <Zap className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.blushStrong }} aria-hidden="true" />
            <span className="truncate">Energy</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {energy.assessed_days > 0 ? `${energyDays} of ${energy.assessed_days} days` : 'Not logged'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {energyCaption}
          </div>
        </div>

        <div
          className="p-3.5 rounded-xl border border-[#C1D9E6]"
          style={{ backgroundColor: OVERVIEW_COLORS.powderBlueFill }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: OVERVIEW_COLORS.powderBlueText }}>
            <Pill className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.powderBlueStrong }} aria-hidden="true" />
            <span className="truncate">Medications</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {medications.active_count === 0 ? 'None active' : `${medications.taken_doses} doses taken`}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {medications.active_count === 0
              ? 'No prescriptions'
              : `${medications.confirmed_missed_doses} missed before today`}
          </div>
        </div>
      </div>

      {co_occurrences.length > 0 && (
        <div className="p-4 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Link2 className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Symptoms occurring together</span>
          </div>
          {co_occurrences.map((co, idx) => {
            const bars = parseCoOccurrenceBars(co.observation);
            return (
              <div key={idx} className="space-y-2">
                {bars && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--text-primary)] font-medium">
                        <span>Days with night sweats</span>
                        <span className="tabular-nums font-semibold">{bars.withVal}/4</span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--card-border)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, (bars.withVal / 4) * 100)}%`,
                            backgroundColor: OVERVIEW_COLORS.lavenderStrong,
                          }}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--text-secondary)] font-medium">
                        <span>Days without</span>
                        <span className="tabular-nums font-semibold">{bars.withoutVal}/4</span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--card-border)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, (bars.withoutVal / 4) * 100)}%`,
                            backgroundColor: OVERVIEW_COLORS.sageStrong,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
                <p className="text-xs text-[var(--text-primary)]">
                  {co.observation}{' '}
                  <span className="text-[var(--text-secondary)] italic">
                    Pattern noticed in your logs — not proof of causation.
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
