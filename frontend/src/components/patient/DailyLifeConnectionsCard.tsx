import React, { useState } from 'react';
import { Moon, Smile, Zap, Pill, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react';
import type {
  DailyLifePatterns,
  SymptomRankingItem,
  TimeSeriesPoint,
} from '../../types/patientOverview';
import { OVERVIEW_COLORS, scoreToSeverity } from '../../theme/overviewTokens';

interface DailyLifeConnectionsCardProps {
  dailyLife: DailyLifePatterns;
  timeSeries?: Record<string, TimeSeriesPoint[]>;
  symptomRanking?: SymptomRankingItem[];
  days: number;
  onOpenMedications: () => void;
}

function countFromPct(pct: number, assessedDays: number): number {
  if (assessedDays <= 0) return 0;
  return Math.round((pct / 100) * assessedDays);
}

const STRIP_DAYS = 31;

const PatternDotStrip: React.FC<{
  points?: TimeSeriesPoint[];
  strongColor: string;
}> = ({ points, strongColor }) => {
  if (!points || points.length === 0) return null;
  const recent = points.slice(-STRIP_DAYS);
  const padCount = Math.max(0, STRIP_DAYS - recent.length);
  const padded: (TimeSeriesPoint | null)[] = [
    ...Array.from({ length: padCount }, () => null),
    ...recent,
  ];
  return (
    <div className="grid grid-cols-6 gap-1.5 w-max pt-2" aria-hidden="true">
      {padded.map((pt, idx) => {
        if (!pt) {
          return (
            <span
              key={`pad-${idx}`}
              title="No check-in"
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: 'var(--card-border)', opacity: 0.45 }}
            />
          );
        }
        const isMissing = pt.intensity === null || pt.intensity === undefined;
        const isAffected = !isMissing && (pt.intensity ?? 0) > 0;
        return (
          <span
            key={pt.date}
            title={`${pt.date}: ${isMissing ? 'No check-in' : isAffected ? 'Affected' : 'Not affected'}`}
            className="w-2.5 h-2.5 rounded-full"
            style={
              isMissing
                ? { backgroundColor: 'var(--card-border)', opacity: 0.45 }
                : isAffected
                ? { backgroundColor: strongColor }
                : { border: `1px solid ${strongColor}`, backgroundColor: 'transparent' }
            }
          />
        );
      })}
    </div>
  );
};

const CORE_CODES = new Set(['SL_SQ', 'PS_MD', 'PH_FT']);

function styleForGroup(group: SymptomRankingItem['group']) {
  if (group === 'Vasomotor') {
    return {
      bg: OVERVIEW_COLORS.peachFill,
      border: '#E9C6B8',
      text: OVERVIEW_COLORS.blushText,
      strong: OVERVIEW_COLORS.blushStrong,
    };
  }
  if (group === 'Sleep') {
    return {
      bg: OVERVIEW_COLORS.lavenderFill,
      border: '#D8CEEA',
      text: OVERVIEW_COLORS.lavenderText,
      strong: OVERVIEW_COLORS.lavenderStrong,
    };
  }
  if (group === 'Mood & Mind') {
    return {
      bg: OVERVIEW_COLORS.butterFill,
      border: '#EBDBA8',
      text: OVERVIEW_COLORS.butterText,
      strong: OVERVIEW_COLORS.butterStrong,
    };
  }
  return {
    bg: OVERVIEW_COLORS.powderBlueFill,
    border: '#C1D9E6',
    text: OVERVIEW_COLORS.powderBlueText,
    strong: OVERVIEW_COLORS.powderBlueStrong,
  };
}

export const DailyLifeConnectionsCard: React.FC<DailyLifeConnectionsCardProps> = ({
  dailyLife,
  timeSeries = {},
  symptomRanking = [],
  days,
  onOpenMedications,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [showOtherSymptoms, setShowOtherSymptoms] = useState(false);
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
      className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-3 flex flex-col"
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
          className="p-3 rounded-xl border border-[#D8CEEA] flex flex-col justify-between"
          style={{ backgroundColor: OVERVIEW_COLORS.lavenderFill }}
        >
          <div>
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
          <PatternDotStrip points={timeSeries['SL_SQ']} strongColor={OVERVIEW_COLORS.lavenderStrong} />
        </div>

        <div
          className="p-3 rounded-xl border border-[#EBDBA8] flex flex-col justify-between"
          style={{ backgroundColor: OVERVIEW_COLORS.butterFill }}
        >
          <div>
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
          <PatternDotStrip points={timeSeries['PS_MD']} strongColor={OVERVIEW_COLORS.butterStrong} />
        </div>

        <div
          className="p-3 rounded-xl border border-[#C1D9E6] flex flex-col justify-between"
          style={{ backgroundColor: OVERVIEW_COLORS.powderBlueFill }}
        >
          <div>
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
          <PatternDotStrip points={timeSeries['PH_FT']} strongColor={OVERVIEW_COLORS.powderBlueStrong} />
        </div>

        <div
          className="p-3 rounded-xl border border-[#C7DFCD] flex flex-col justify-between"
          style={{ backgroundColor: OVERVIEW_COLORS.sageFill }}
        >
          <div>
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
          {/* TODO: Daily medication log time-series not in overview payload */}
          <div className="text-[10px] text-[var(--text-secondary)] pt-1.5">
            {medications.active_count > 0 ? `${medications.active_count} active` : 'No active'}
          </div>
        </div>
      </div>

      <div className={`${mobileExpanded ? 'flex' : 'hidden md:flex'} flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)] pt-1 border-t border-[var(--card-border)]`}>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#5C5C57]" />
            <span>Affected</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full border border-[#5C5C57]" />
            <span>Not affected</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[var(--card-border)] opacity-60" />
            <span>No check-in</span>
          </span>
          <span className="text-[var(--text-secondary)]">· 31-day view</span>
        </div>

        {symptomRanking.some((s) => !CORE_CODES.has(s.code) && s.reported_days > 0) && (
          <button
            type="button"
            onClick={() => setShowOtherSymptoms((v) => !v)}
            aria-expanded={showOtherSymptoms}
            className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1"
          >
            <span>
              {showOtherSymptoms
                ? 'Hide other symptoms'
                : `Show all ${symptomRanking.filter((s) => !CORE_CODES.has(s.code) && s.reported_days > 0).length} other affected symptoms`}
            </span>
            {showOtherSymptoms ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {showOtherSymptoms && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {symptomRanking
            .filter((s) => !CORE_CODES.has(s.code) && s.reported_days > 0)
            .map((sym) => {
              const palette = styleForGroup(sym.group);
              return (
                <div
                  key={sym.code}
                  className="p-3 rounded-xl border flex flex-col justify-between"
                  style={{ backgroundColor: palette.bg, borderColor: palette.border }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: palette.text }}>
                      <span className="truncate">{sym.name}</span>
                      <span className="text-[10px] opacity-80 shrink-0">{sym.group}</span>
                    </div>
                    <div className="font-serif text-base font-bold text-[var(--text-primary)] mt-1 truncate">
                      {sym.reported_days} of {sym.assessed_days} days
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                      {scoreToSeverity(sym.avg_severity_when_reported, 4).label} when reported
                    </div>
                  </div>
                  <PatternDotStrip points={timeSeries[sym.code]} strongColor={palette.strong} />
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
