import React from 'react';
import { Moon, Smile, Zap, Pill, Link2, ChevronRight } from 'lucide-react';
import type { DailyLifePatterns } from '../../types/patientOverview';

interface DailyLifeConnectionsCardProps {
  dailyLife: DailyLifePatterns;
  days: number;
  onOpenMedications: () => void;
}

export const DailyLifeConnectionsCard: React.FC<DailyLifeConnectionsCardProps> = ({
  dailyLife,
  days,
  onOpenMedications,
}) => {
  const { sleep, mood, energy, medications, co_occurrences } = dailyLife;

  return (
    <div className="bg-cream rounded-2xl p-4 sm:p-5 border border-[#E2DBD0] shadow-warm-sm space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-serif text-base font-semibold text-charcoal">
            Daily Patterns
          </h3>
          <p className="text-[11px] text-charcoal-muted">
            Sleep, mood, energy, and medications ({days}d)
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenMedications}
          className="text-xs font-semibold text-sage-dark hover:underline inline-flex items-center gap-0.5"
        >
          <span>Medications</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-ivory border border-[#E2DBD0]">
          <div className="flex items-center gap-1.5 text-[11px] text-charcoal-muted font-medium">
            <Moon className="w-3.5 h-3.5 text-lavender" aria-hidden="true" />
            <span>Sleep</span>
          </div>
          <div className="font-serif text-base font-bold text-charcoal mt-0.5">
            {sleep.assessed_days > 0 ? `${sleep.frequency_pct}% affected` : 'Not recorded'}
          </div>
          <div className="text-[11px] text-charcoal-muted">
            {sleep.reported_days > 0 ? `Avg ${sleep.avg_severity_when_reported}/4` : `${sleep.assessed_days}d recorded`}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-ivory border border-[#E2DBD0]">
          <div className="flex items-center gap-1.5 text-[11px] text-charcoal-muted font-medium">
            <Smile className="w-3.5 h-3.5 text-sage-dark" aria-hidden="true" />
            <span>Mood</span>
          </div>
          <div className="font-serif text-base font-bold text-charcoal mt-0.5">
            {mood.assessed_days > 0 ? `${mood.reporting_frequency_pct}% affected` : 'Not recorded'}
          </div>
          <div className="text-[11px] text-charcoal-muted">
            {mood.avg_severity_when_reported > 0 ? `Avg ${mood.avg_severity_when_reported}/4` : `${mood.assessed_days}d recorded`}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-ivory border border-[#E2DBD0]">
          <div className="flex items-center gap-1.5 text-[11px] text-charcoal-muted font-medium">
            <Zap className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Energy</span>
          </div>
          <div className="font-serif text-base font-bold text-charcoal mt-0.5">
            {energy.assessed_days > 0 ? `${energy.reporting_frequency_pct}% fatigued` : 'Not recorded'}
          </div>
          <div className="text-[11px] text-charcoal-muted">
            {energy.avg_severity_when_reported > 0 ? `Avg ${energy.avg_severity_when_reported}/4` : `${energy.assessed_days}d recorded`}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-ivory border border-[#E2DBD0]">
          <div className="flex items-center gap-1.5 text-[11px] text-charcoal-muted font-medium">
            <Pill className="w-3.5 h-3.5 text-teal" aria-hidden="true" />
            <span>Medications</span>
          </div>
          <div className="font-serif text-base font-bold text-charcoal mt-0.5">
            {medications.active_count === 0
              ? 'None active'
              : medications.adherence_pct !== null
              ? `${medications.adherence_pct}% taken`
              : '—'}
          </div>
          <div className="text-[11px] text-charcoal-muted">
            {medications.active_count === 0
              ? 'No prescriptions'
              : `${medications.taken_doses} taken · ${medications.confirmed_missed_doses} missed · ${medications.unrecorded_doses} unrecorded`}
          </div>
        </div>
      </div>

      {co_occurrences.length > 0 && (
        <div className="p-3 rounded-xl bg-ivory border border-sage/25 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-charcoal">
            <Link2 className="w-3.5 h-3.5 text-sage-dark" aria-hidden="true" />
            <span>Symptoms occurring together</span>
          </div>
          {co_occurrences.map((co, idx) => (
            <p key={idx} className="text-xs text-charcoal">
              {co.observation}{' '}
              <span className="text-charcoal-muted italic">
                (Observed pattern, not proof of causation.)
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
