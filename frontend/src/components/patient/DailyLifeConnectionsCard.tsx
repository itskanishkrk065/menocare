import React, { useState } from 'react';
import { Moon, Smile, Zap, Pill, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react';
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

export const DailyLifeConnectionsCard: React.FC<DailyLifeConnectionsCardProps> = ({
  dailyLife,
  days,
  onOpenMedications,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const { sleep, mood, energy, medications } = dailyLife;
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

  const medCaption =
    medications.active_count === 0
      ? 'No prescriptions'
      : `${medications.confirmed_missed_doses} missed before today`;

  return (
    <div
      className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-3"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileExpanded((v) => !v)}
          aria-expanded={mobileExpanded}
          className="md:pointer-events-none text-left flex items-center gap-2"
        >
          <div>
            <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
              Patterns in Your Health
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Sleep, mood, fatigue, and medications ({days}d)
            </p>
          </div>
          <span className="md:hidden text-[var(--text-secondary)]">
            {mobileExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenMedications}
          className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-0.5 shrink-0"
        >
          <span>Medications</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Collapsible on mobile, always expanded on desktop (md:grid) */}
      <div className={`${mobileExpanded ? 'grid' : 'hidden md:grid'} grid-cols-2 lg:grid-cols-4 gap-3`}>
        <div
          className="p-3 rounded-xl border border-[#D8CEEA]"
          style={{ backgroundColor: OVERVIEW_COLORS.lavenderFill }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: OVERVIEW_COLORS.lavenderText }}>
            <Moon className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.lavenderStrong }} aria-hidden="true" />
            <span className="truncate">Sleep disrupted</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {sleep.assessed_days > 0 ? `${sleep.reported_days} of ${sleep.assessed_days} days` : 'Not logged'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {sleepCaption}
          </div>
        </div>

        <div
          className="p-3 rounded-xl border border-[#EBDBA8]"
          style={{ backgroundColor: OVERVIEW_COLORS.butterFill }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: OVERVIEW_COLORS.butterText }}>
            <Smile className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.butterStrong }} aria-hidden="true" />
            <span className="truncate">Mood affected</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {mood.assessed_days > 0 ? `${moodDays} of ${mood.assessed_days} days` : 'Not logged'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {moodCaption}
          </div>
        </div>

        {/* Fatigue uses Physical blue consistently across symptom list, Patterns cards, and donut */}
        <div
          className="p-3 rounded-xl border border-[#C1D9E6]"
          style={{ backgroundColor: OVERVIEW_COLORS.powderBlueFill }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: OVERVIEW_COLORS.powderBlueText }}>
            <Zap className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.powderBlueStrong }} aria-hidden="true" />
            <span className="truncate">Fatigue</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {energy.assessed_days > 0 ? `${energyDays} of ${energy.assessed_days} days` : 'Not logged'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {energyCaption}
          </div>
        </div>

        <div
          className="p-3 rounded-xl border border-[#C7DFCD]"
          style={{ backgroundColor: OVERVIEW_COLORS.sageFill }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: OVERVIEW_COLORS.sageText }}>
            <Pill className="w-3.5 h-3.5 shrink-0" style={{ color: OVERVIEW_COLORS.sageStrong }} aria-hidden="true" />
            <span className="truncate">Medications taken</span>
          </div>
          <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
            {medications.active_count === 0 ? 'None active' : `${medications.taken_doses} doses`}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
            {medCaption}
          </div>
        </div>
      </div>
    </div>
  );
};
