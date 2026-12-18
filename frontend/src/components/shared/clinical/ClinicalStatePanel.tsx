import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, Stethoscope } from 'lucide-react';
import { api } from '../../../api/client';
import type { ConditionEvidence, FeedbackOutcome, UnifiedState } from '../../../types/clinicalState';
import { OVERVIEW_COLORS } from '../../../theme/overviewTokens';
import { useEngineFeature } from '../../../features';

/**
 * Clinician view of the unified clinical state: data quality, safety flags, the stage derived
 * from the patient's records, and each condition's evidence broken into its parts, with a
 * verdict control so the clinician's judgement becomes training data.
 * Additive only: if the endpoint fails or is empty, nothing renders.
 */

const STATUS_LABEL: Record<string, string> = {
  safety_flag: 'Safety flag',
  confirmed_by_test: 'Confirmed by test',
  ruled_out_for_now: 'Ruled out for now',
  not_tested: 'Not tested',
  indeterminate: 'Inconclusive lab',
  screening_pattern: 'Strong pattern',
  possible_pattern: 'Possible pattern',
  below_threshold: 'Below threshold',
  not_screened: 'Not screened yet',
  not_applicable: 'Not applicable',
};

type Tone = 'blush' | 'butter' | 'sage' | 'neutral';

const STATUS_TONE: Record<string, Tone> = {
  safety_flag: 'blush',
  confirmed_by_test: 'butter',
  ruled_out_for_now: 'sage',
  screening_pattern: 'butter',
  possible_pattern: 'neutral',
  not_tested: 'neutral',
  indeterminate: 'neutral',
};

const TONE_STYLE: Record<Tone, React.CSSProperties> = {
  blush: { backgroundColor: OVERVIEW_COLORS.blushFill, color: OVERVIEW_COLORS.blushText },
  butter: { backgroundColor: OVERVIEW_COLORS.butterFill, color: OVERVIEW_COLORS.butterText },
  sage: { backgroundColor: OVERVIEW_COLORS.sageFill, color: OVERVIEW_COLORS.sageText },
  neutral: { backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' },
};

const QUIET_STATUSES = new Set(['below_threshold', 'not_screened', 'not_applicable']);
const VERDICTS: Array<{ outcome: FeedbackOutcome; label: string }> = [
  { outcome: 'confirmed', label: 'Confirmed' },
  { outcome: 'ruled_out', label: 'Ruled out' },
  { outcome: 'false_alarm', label: 'False alarm' },
  { outcome: 'not_applicable', label: 'Not applicable' },
];

const percent = (value: number) => `${Math.round(value * 100)}%`;
const signed = (value: number) => `${value >= 0 ? '+' : '\u2212'}${Math.abs(value).toFixed(2)}`;

function reliabilityLabel(score: number): string {
  if (score >= 0.85) return 'Trustworthy log';
  if (score >= 0.65) return 'Thinner log';
  return 'Sparse log';
}

function gateLabel(state: UnifiedState): string {
  const { gate, gate_count_days, gate_required_days } = state.reliability;
  if (gate === 'open') return 'Screening open';
  if (gate === 'degraded') return 'Screening provisional';
  if (gate === 'paused') return 'Screening paused';
  return `Screening locked \u00b7 ${gate_count_days} of ${gate_required_days} days`;
}

function formatDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function TermChip({ label, value }: { label: string; value: number }) {
  if (Math.abs(value) < 0.005) return null;
  const negative = value < 0;
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-medium tabular-nums"
      style={negative ? TONE_STYLE.blush : TONE_STYLE.sage}
    >
      {label} {signed(value)}
    </span>
  );
}

export function ClinicalStatePanel({ patientId, clientDate }: { patientId?: string; clientDate?: string }) {
  const [state, setState] = useState<UnifiedState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const enabled = useEngineFeature('doctor_evidence');

  const load = useCallback(() => {
    if (!enabled) {
      setState(null);
      return () => {};
    }
    let alive = true;
    api
      .getUnifiedState(patientId, clientDate)
      .then((response) => {
        if (!alive) return;
        if (response?.unified_state) {
          setState(response.unified_state as UnifiedState);
          setFailed(false);
        } else {
          setFailed(true);
        }
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [enabled, patientId, clientDate]);

  useEffect(() => load(), [load]);

  const send = useCallback(
    async (code: string, outcome: FeedbackOutcome) => {
      if (!state?.patient_id || busy) return;
      setBusy(`${code}:${outcome}`);
      try {
        await api.submitFeedback({ patient_id: state.patient_id, condition_code: code, outcome });
      } catch {
        /* the verdict could not be saved; the panel simply stays as it was */
      } finally {
        setBusy(null);
        load();
      }
    },
    [state, busy, load],
  );

  if (!enabled || failed || !state) return null;

  const visible = state.conditions.filter((c) => !QUIET_STATUSES.has(c.status) || c.testing_recommended);
  const stage = state.stage;
  const stageMismatch = stage.agreement === 'adjacent' || stage.agreement === 'disagree';
  const feedbackReviews = state.feedback?.reviews ?? 0;

  return (
    <section aria-label="Clinical evidence" className="mc-studio-card p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div className="flex items-start gap-2.5">
          <Stethoscope className="w-4 h-4 mt-1 text-[var(--primary)]" aria-hidden="true" />
          <div>
            <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Clinical evidence
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              As of {formatDate(state.as_of)}. Evidence scores, not diagnoses; calibrated on no real outcomes yet.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11.5px] font-medium"
            style={state.reliability.gate === 'open' || state.reliability.gate === 'degraded' ? TONE_STYLE.sage : TONE_STYLE.neutral}
          >
            {gateLabel(state)}
          </span>
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11.5px] font-medium" style={TONE_STYLE.neutral}>
            {reliabilityLabel(state.reliability.reliability_score)}
            {state.reliability.reporting_bias_suspected ? ' \u00b7 logs mostly bad days' : ''}
          </span>
        </div>
      </div>

      {state.tier_a.length > 0 && (
        <ul className="space-y-2" aria-label="Safety flags">
          {state.tier_a.map((flag) => (
            <li key={flag.code} className="p-3 rounded-xl" style={{ backgroundColor: OVERVIEW_COLORS.blushFill }}>
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" style={{ color: OVERVIEW_COLORS.blushText }} aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-[13px] font-semibold" style={{ color: OVERVIEW_COLORS.blushText }}>
                    {flag.title}
                  </p>
                  <p className="text-[12.5px] text-[var(--text-secondary)]">{flag.evidence}</p>
                  <p className="text-[12.5px] text-[var(--text-secondary)]">{flag.recommended_action}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {stage.stage_label && (
        <p className="text-[12.5px] text-[var(--text-secondary)]">
          <span className="font-medium text-[var(--text-primary)]">Stage from records:</span> {stage.stage_label}
          {' ('}
          {stage.confidence}
          {' confidence)'}
          {stageMismatch && stage.notes.length > 0 ? ` \u00b7 ${stage.notes[stage.notes.length - 1]}` : ''}
          {stage.poi_suspected ? ' \u00b7 FSH raised twice with long amenorrhoea under 40: consider POI work-up.' : ''}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="text-[13px] text-[var(--text-muted)] py-1">
          {state.reliability.gate === 'open' || state.reliability.gate === 'degraded'
            ? 'No condition stands out from the current evidence.'
            : 'Symptom screening is paused, so no pattern is being assessed right now. Verified lab results still appear here; flags raised earlier stay in the priority list until reviewed.'}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border-hairline)]">
          {visible.map((condition: ConditionEvidence) => {
            const recorded = state.feedback?.by_condition?.[condition.code]?.outcomes ?? {};
            return (
              <li key={condition.code} className="py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">{condition.name}</span>
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-medium"
                      style={TONE_STYLE[STATUS_TONE[condition.status] ?? 'neutral']}
                    >
                      {STATUS_LABEL[condition.status] ?? condition.status}
                    </span>
                    {condition.testing_recommended && (
                      <span className="text-[11.5px] text-[var(--text-muted)]">test worth discussing</span>
                    )}
                  </div>
                  <span className="text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                    {percent(condition.p)} evidence
                    {condition.band_high - condition.band_low > 0.01
                      ? ` (range ${percent(condition.band_low)} to ${percent(condition.band_high)})`
                      : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <TermChip label="Symptoms" value={condition.symptom_logit} />
                  <TermChip label="Labs" value={condition.objective_logit} />
                  <TermChip label="Rule-out" value={condition.lab_logit} />
                  {condition.legacy_criteria.slice(0, 2).map((criterion) => (
                    <span key={criterion} className="text-[11.5px] text-[var(--text-muted)]">
                      {criterion}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5" aria-label={`Your verdict on ${condition.name}`}>
                  <span className="text-[11.5px] text-[var(--text-muted)] mr-1">Your verdict:</span>
                  {VERDICTS.map(({ outcome, label }) => {
                    const active = recorded[outcome] > 0;
                    const working = busy === `${condition.code}:${outcome}`;
                    return (
                      <button
                        key={outcome}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => send(condition.code, outcome)}
                        aria-pressed={active}
                        className="min-h-[36px] px-2.5 rounded-xl text-[12px] font-semibold border transition-colors motion-reduce:transition-none disabled:opacity-60"
                        style={{
                          backgroundColor: active ? 'var(--primary)' : 'transparent',
                          borderColor: active ? 'var(--primary)' : 'var(--border-hairline)',
                          color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {working ? 'Saving\u2026' : label}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {feedbackReviews > 0 && (
        <p className="text-[11.5px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-hairline)]">
          {feedbackReviews} verdict{feedbackReviews === 1 ? '' : 's'} recorded for this patient. They are reported alongside the
          model; nothing is refitted automatically.
        </p>
      )}
    </section>
  );
}

export default ClinicalStatePanel;
