import React, { useEffect, useState } from 'react';
import { api } from '../../../api/client';
import type { UnifiedState } from '../../../types/clinicalState';
import { OVERVIEW_COLORS } from '../../../theme/overviewTokens';
import { useEngineFeature } from '../../../features';

/**
 * What the engine can honestly tell a patient right now: one headline, one next step, and how
 * far she is from screening. Plain words only; the numbers stay with the clinician.
 * Renders nothing if the endpoint fails.
 */

export function PatientScreeningNote({ patientId, clientDate }: { patientId?: string; clientDate?: string }) {
  const [state, setState] = useState<UnifiedState | null>(null);
  const enabled = useEngineFeature('patient_note');

  useEffect(() => {
    if (!enabled) {
      setState(null);
      return;
    }
    let alive = true;
    api
      .getUnifiedState(patientId, clientDate)
      .then((response) => alive && setState((response?.unified_state as UnifiedState) ?? null))
      .catch(() => alive && setState(null));
    return () => {
      alive = false;
    };
  }, [enabled, patientId, clientDate]);

  if (!state) return null;

  const { gate, gate_count_days, gate_required_days } = state.reliability;
  const urgent = state.tier_a.length > 0;
  const summary = state.patient_summary;
  const locked = gate === 'locked' && !urgent;
  const progress = Math.max(0, Math.min(100, (gate_count_days / Math.max(1, gate_required_days)) * 100));

  return (
    <section aria-label="Where you stand" className="mc-studio-card p-4 sm:p-6 space-y-3">
      <div className="space-y-1">
        <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          {urgent ? summary.headline : locked ? 'Screening builds as you log.' : summary.headline}
        </h2>
        <p className="text-[13px] text-[var(--text-secondary)]">
          {urgent ? summary.message : locked ? 'Regular check-ins are what let patterns become visible.' : summary.message}
        </p>
      </div>

      {locked && (
        <div className="space-y-1.5">
          <div
            className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={gate_required_days}
            aria-valuenow={gate_count_days}
            aria-label="Days logged towards screening"
          >
            <div
              className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${progress}%`, backgroundColor: OVERVIEW_COLORS.sageStrong }}
            />
          </div>
          <p className="text-[12px] text-[var(--text-muted)]">
            {gate_count_days} of {gate_required_days} days logged. {gate_required_days - gate_count_days} more unlocks pattern
            screening.
          </p>
        </div>
      )}
    </section>
  );
}

export default PatientScreeningNote;
