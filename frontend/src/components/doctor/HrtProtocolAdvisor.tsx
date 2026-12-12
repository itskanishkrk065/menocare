import React, { useEffect, useState } from 'react';
import {
  ClipboardCheck,
  FileCheck,
  Stethoscope,
} from 'lucide-react';
import { api } from '../../api/client';
import { StatusPill, useToast } from '../shared';

interface HrtProtocolAdvisorProps {
  patient: any;
  patientDetails?: any;
  onApplyProtocolToSoap?: (planText: string) => void;
}

interface HrtSafetyFlags {
  hasUterus: boolean;
  hasHistoryBreastCancer: boolean;
  hasHistoryDvt: boolean;
  hasActiveLiverDisease: boolean;
  hasMigraineWithAura: boolean;
  hasUnexplainedBleeding: boolean;
  /** Raw patient-declared condition labels that drove the pre-filled flags (for clinician transparency) */
  declaredConditions: string[];
}

const NEGATED_HISTORY_VALUE = /^(n|no|f|false|none|null|undefined|n\/a|na|negative|unknown|not known|not sure|denies|denied|0)$/;

/**
 * Interprets a stored surgical-history field. Registration can persist booleans, 0/1 or
 * free text ("yes", "2019", "total abdominal …") — any affirmative, non-negated value counts.
 */
function isSurgicalFlagTrue(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (typeof val === 'number') return Number.isFinite(val) && val > 0;
  if (typeof val === 'string') {
    const norm = val.trim().toLowerCase();
    if (!norm) return false;
    return !NEGATED_HISTORY_VALUE.test(norm);
  }
  return false;
}

/** Normalizes the registration `prior_conditions` payload into a flat list of strings. */
function normalizeConditionStrings(raw: unknown): string[] {
  const toStrings = (value: unknown): string[] => {
    if (value == null) return [];
    if (typeof value === 'string') return [value];
    if (typeof value === 'number' || typeof value === 'boolean') return [String(value)];
    if (typeof value === 'object') {
      const rec = value as Record<string, unknown>;
      const label = rec.name ?? rec.label ?? rec.condition ?? rec.title ?? rec.value;
      if (label != null && typeof label !== 'object') return [String(label)];
      return Object.values(rec).filter((v): v is string => typeof v === 'string');
    }
    return [];
  };

  if (Array.isArray(raw)) {
    return raw.flatMap(toStrings).map((s) => s.trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function toSearchText(value: string): string {
  return value.toLowerCase().replace(/[_\-/]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Contraindication keyword patterns matched against patient-declared history strings. */
const CONTRAINDICATION_PATTERNS = {
  breastOrEndometrialCancer:
    /(?:breast|endometrial|uterine)\b[^,;]*(?:cancer|carcinoma|malignan)|hormone\s*(?:sensitive|responsive|dependent)\s*(?:cancer|carcinoma|malignan)|history of (?:breast|endometrial)/,
  dvtOrClot: /\bdvt\b|blood\s*clot|venous\s*thrombo|\bvte\b|thromboemboli|pulmonary\s*embol|\bpe\s+history|clotting\s*disorder/,
  liverDisease: /\bliver\b|hepatic|cirrho/,
  hysterectomy: /hysterectomy|surgical menopause/,
  unexplainedBleeding:
    /(unexplained|abnormal|post\s*menopausal|postmenopausal)\s*(vaginal|\bvaginal\b)?\s*bleeding/,
} as const;

function isMigraineWithAuraText(text: string): boolean {
  return /\bmigraine/.test(text) && /\baura\b/.test(text) && !/(?:without|no|sans)\s+aura/.test(text);
}

function deriveInitialHrtFlags(source: any): HrtSafetyFlags {
  const sh =
    source?.surgical_history && typeof source.surgical_history === 'object' ? source.surgical_history : {};
  const declaredConditions = normalizeConditionStrings(
    sh.prior_conditions ?? source?.prior_conditions ?? source?.medical_history?.prior_conditions
  );
  const declaredText = declaredConditions.map(toSearchText);

  const matches = (pattern: RegExp): boolean => declaredText.some((text) => pattern.test(text));
  const matchedLabels = (pattern: RegExp): string[] =>
    declaredConditions.filter((_, idx) => pattern.test(declaredText[idx]));

  const declaredMigraineWithAura = declaredText.some(isMigraineWithAuraText);

  const hasHysterectomy =
    isSurgicalFlagTrue(sh.hysterectomy) || matches(CONTRAINDICATION_PATTERNS.hysterectomy);
  const hasHistoryBreastCancer =
    isSurgicalFlagTrue(
      sh.breast_cancer_history ??
        sh.has_breast_cancer_history ??
        sh.history_breast_cancer ??
        sh.breast_cancer
    ) || matches(CONTRAINDICATION_PATTERNS.breastOrEndometrialCancer);
  const hasHistoryDvt =
    isSurgicalFlagTrue(
      sh.dvt_history ??
        sh.vte_history ??
        sh.vte_risk ??
        sh.has_vte_risk ??
        sh.history_dvt ??
        sh.dvt_pe_history ??
        sh.blood_clots
    ) || matches(CONTRAINDICATION_PATTERNS.dvtOrClot);
  const hasActiveLiverDisease =
    isSurgicalFlagTrue(
      sh.active_liver_disease ??
        sh.liver_disease ??
        sh.has_active_liver_disease ??
        sh.hepatic_disease
    ) || matches(CONTRAINDICATION_PATTERNS.liverDisease);
  const hasMigraineWithAura =
    isSurgicalFlagTrue(sh.migraine_with_aura ?? sh.has_migraine_with_aura ?? sh.migraine_aura) ||
    declaredMigraineWithAura;
  const hasUnexplainedBleeding =
    isSurgicalFlagTrue(
      sh.unexplained_bleeding ?? sh.has_unexplained_bleeding ?? sh.postmenopausal_bleeding
    ) || matches(CONTRAINDICATION_PATTERNS.unexplainedBleeding);

  // Collect the declared labels that actually drove a safety flag (hysterectomy only affects uterine status)
  const sourceLabels = new Set<string>([
    ...matchedLabels(CONTRAINDICATION_PATTERNS.breastOrEndometrialCancer),
    ...matchedLabels(CONTRAINDICATION_PATTERNS.dvtOrClot),
    ...matchedLabels(CONTRAINDICATION_PATTERNS.liverDisease),
    ...matchedLabels(CONTRAINDICATION_PATTERNS.hysterectomy),
    ...matchedLabels(CONTRAINDICATION_PATTERNS.unexplainedBleeding),
    ...declaredConditions.filter((_, idx) => isMigraineWithAuraText(declaredText[idx])),
  ]);

  return {
    hasUterus: !hasHysterectomy,
    hasHistoryBreastCancer,
    hasHistoryDvt,
    hasActiveLiverDisease,
    hasMigraineWithAura,
    hasUnexplainedBleeding,
    declaredConditions: Array.from(sourceLabels),
  };
}

export const HrtProtocolAdvisor: React.FC<HrtProtocolAdvisorProps> = ({
  patient,
  patientDetails,
  onApplyProtocolToSoap,
}) => {
  const toast = useToast();
  const resolvedPatient = patientDetails || patient;
  const resolvedPatientKey = resolvedPatient?.patient_id || resolvedPatient?.id || '';
  const initialFlags = deriveInitialHrtFlags(resolvedPatient);

  const [hasUterus, setHasUterus] = useState<boolean>(initialFlags.hasUterus);
  const [vasomotorSeverity, setVasomotorSeverity] = useState<number>(3);
  const [hasHistoryBreastCancer, setHasHistoryBreastCancer] = useState<boolean>(
    initialFlags.hasHistoryBreastCancer
  );
  const [hasHistoryDvt, setHasHistoryDvt] = useState<boolean>(initialFlags.hasHistoryDvt);
  const [hasMigraineWithAura, setHasMigraineWithAura] = useState<boolean>(
    initialFlags.hasMigraineWithAura
  );
  const [hasActiveLiverDisease, setHasActiveLiverDisease] = useState<boolean>(
    initialFlags.hasActiveLiverDisease
  );
  const [hasUnexplainedBleeding, setHasUnexplainedBleeding] = useState<boolean>(
    initialFlags.hasUnexplainedBleeding
  );
  const [declaredSourceConditions, setDeclaredSourceConditions] = useState<string[]>(
    initialFlags.declaredConditions
  );

  const [evaluation, setEvaluation] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);

  // Re-hydrate initial checkboxes whenever the patient or the *content* of their medical history
  // changes. Keying on a serialized snapshot (not object identity) stops live roster refreshes from
  // wiping clinician edits mid-review.
  const historySnapshotKey = JSON.stringify({
    // Patient key is embedded so switching between two patients with identical history always re-hydrates
    _patient: resolvedPatientKey,
    surgical_history: resolvedPatient?.surgical_history ?? null,
    prior_conditions: resolvedPatient?.prior_conditions ?? null,
    medical_history: resolvedPatient?.medical_history?.prior_conditions
      ? { prior_conditions: resolvedPatient.medical_history.prior_conditions }
      : null,
  });
  useEffect(() => {
    const next = deriveInitialHrtFlags(JSON.parse(historySnapshotKey));
    setHasUterus(next.hasUterus);
    setHasHistoryBreastCancer(next.hasHistoryBreastCancer);
    setHasHistoryDvt(next.hasHistoryDvt);
    setHasMigraineWithAura(next.hasMigraineWithAura);
    setHasActiveLiverDisease(next.hasActiveLiverDisease);
    setHasUnexplainedBleeding(next.hasUnexplainedBleeding);
    setDeclaredSourceConditions(next.declaredConditions);
    setEvaluation(null);
  }, [historySnapshotKey]);

  const handleEvaluate = async () => {
    setIsLoading(true);
    try {
      const res = await api.evaluateHrtAdvisor({
        has_uterus: hasUterus,
        straw_stage: resolvedPatient?.straw_stage || 'late_transition',
        age: resolvedPatient?.age || 49,
        vasomotor_severity: vasomotorSeverity,
        has_breast_cancer_history: hasHistoryBreastCancer,
        has_vte_risk: hasHistoryDvt,
        has_active_liver_disease: hasActiveLiverDisease,
        has_migraine_with_aura: hasMigraineWithAura,
        has_unexplained_bleeding: hasUnexplainedBleeding,
      });
      setEvaluation(res);
      toast.success('Clinical safety check complete');
    } catch (err: any) {
      toast.error('Could not evaluate clinical protocol', err?.message || 'Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleApplyToSoap = () => {
    if (!evaluation) return;
    const planText =
      `[NAMS/BMS CLINICAL PROTOCOL: ${evaluation.protocol_name}]\n` +
      (evaluation.estrogen_regimen ? `• Estrogen: ${evaluation.estrogen_regimen}\n` : '') +
      (evaluation.progestogen_regimen ? `• Progestogen: ${evaluation.progestogen_regimen}\n` : '') +
      (evaluation.non_hormonal_first_line ? `• Targeted Therapy: ${evaluation.non_hormonal_first_line}\n` : '') +
      `• Bone Density Support: ${evaluation.bone_density_support}\n` +
      `• Follow-up: Clinical review at ${evaluation.follow_up_weeks} weeks.`;

    if (onApplyProtocolToSoap) {
      onApplyProtocolToSoap(planText);
      setAppliedToast(true);
      toast.success('Protocol inserted into SOAP plan');
      setTimeout(() => setAppliedToast(false), 3000);
    }
  };

  return (
    <div className="mc-studio-card p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] shrink-0">
              <Stethoscope className="w-5 h-5" aria-hidden="true" />
            </span>
            <h3 className="text-[15px] font-sans font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
              Hormone Therapy Clinical Guide (NAMS / BMS Guidelines)
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1.5">
            Evidence-based decision support evaluating hormone options, uterine status, and cardiovascular safety.
          </p>
        </div>

        <button
          type="button"
          onClick={handleEvaluate}
          disabled={isLoading}
          className="mc-press min-h-[40px] sm:min-h-0 sm:h-9 px-4 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] rounded-full text-xs font-semibold transition-colors shadow-warm-sm disabled:opacity-50 inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
        >
          <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
          <span>{isLoading ? 'Evaluating…' : 'Run Clinical Safety Check'}</span>
        </button>
      </div>

      {/* Patient Clinical Profile Variables Form */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-[var(--surface-tint)] rounded-2xl border border-[var(--border-hairline)] text-xs">
        <div className="space-y-3">
          <span className="font-semibold text-[var(--text-primary)] uppercase tracking-wider block text-[11px]">
            Anatomical &amp; Symptom Parameters
          </span>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[var(--card-bg)] rounded-xl border border-[var(--border-subtle)]">
            <span className="font-semibold text-[var(--text-primary)]">Uterine Status</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setHasUterus(true)}
                aria-pressed={hasUterus}
                className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-full font-semibold text-xs transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer ${
                  hasUterus
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                }`}
              >
                Intact Uterus
              </button>
              <button
                type="button"
                onClick={() => setHasUterus(false)}
                aria-pressed={!hasUterus}
                className={`min-h-[36px] sm:min-h-0 px-3 py-1 rounded-full font-semibold text-xs transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer ${
                  !hasUterus
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                }`}
              >
                Hysterectomy
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[var(--text-primary)] mb-1.5">
              Vasomotor Peak Severity (0 to 4)
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {[0, 1, 2, 3, 4].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setVasomotorSeverity(sev)}
                  aria-pressed={vasomotorSeverity === sev}
                  className={`min-h-[40px] sm:min-h-0 py-1.5 rounded-xl border font-semibold text-xs tabular-nums transition-colors outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer ${
                    vasomotorSeverity === sev
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)] shadow-warm-xs'
                      : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Contraindication & Risk Toggles */}
        <div className="space-y-3">
          <span className="font-semibold text-[var(--text-primary)] uppercase tracking-wider block text-[11px]">
            Contraindication &amp; Safety Flags
          </span>

          <div className="space-y-2">
            {declaredSourceConditions.length > 0 && (
              <p className="text-[11.5px] leading-relaxed text-[var(--butter-text)] bg-[var(--butter-fill)] border border-[var(--caution-border)] rounded-xl px-3 py-2">
                <span className="font-semibold">Pre-filled from patient-declared history:</span>{' '}
                {declaredSourceConditions.join(' · ')}. Confirm these with the patient before relying on them.
              </p>
            )}
            {[
              {
                label: 'Prior Breast Cancer / Hormone Sensitive Malignancy',
                val: hasHistoryBreastCancer,
                set: setHasHistoryBreastCancer,
              },
              {
                label: 'Elevated VTE / Pulmonary Embolism Risk',
                val: hasHistoryDvt,
                set: setHasHistoryDvt,
              },
              {
                label: 'Migraine with Focal Neurological Aura',
                val: hasMigraineWithAura,
                set: setHasMigraineWithAura,
              },
              {
                label: 'Active Unexplained Vaginal Bleeding',
                val: hasUnexplainedBleeding,
                set: setHasUnexplainedBleeding,
              },
              {
                label: 'Severe Active Hepatic Dysfunction',
                val: hasActiveLiverDisease,
                set: setHasActiveLiverDisease,
              },
            ].map((flag, idx) => (
              <label
                key={idx}
                className={`min-h-[44px] flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  flag.val
                    ? 'bg-[var(--blush-fill)] border-[var(--urgent-border)] text-[var(--blush-text)] font-semibold'
                    : 'bg-[var(--card-bg)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <span className="text-[11.5px] leading-snug">{flag.label}</span>
                <input
                  type="checkbox"
                  checked={flag.val}
                  onChange={(e) => flag.set(e.target.checked)}
                  className="rounded accent-[var(--blush-strong)] shrink-0"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Evaluation Results Output */}
      {evaluation && (
        <div className="p-5 rounded-2xl bg-[var(--surface-tint)] border border-[var(--accent-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
            <div>
              <span className="text-[10.5px] font-semibold text-[var(--primary)] uppercase tracking-wider">
                Recommended Treatment Protocol
              </span>
              <h4 className="font-sans text-base font-semibold text-[var(--text-primary)] mt-0.5">
                {evaluation.protocol_name}
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={evaluation.is_hrt_eligible ? 'positive' : 'caution'} dot>
                {evaluation.is_hrt_eligible ? 'HRT Indicated' : 'Non-Hormonal Protocol'}
              </StatusPill>

              {onApplyProtocolToSoap && (
                <button
                  type="button"
                  onClick={handleApplyToSoap}
                  className="mc-press h-8 px-3.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] rounded-full text-xs font-semibold transition-colors shadow-warm-xs inline-flex items-center gap-1.5 outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{appliedToast ? 'Inserted' : 'Insert to SOAP Plan'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
            {evaluation.estrogen_regimen && (
              <div className="p-3.5 bg-[var(--card-bg)] rounded-xl border border-[var(--border-hairline)] space-y-1">
                <span className="text-[10.5px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block">
                  Estrogen Formulation
                </span>
                <p className="font-semibold text-[var(--text-primary)] leading-snug">
                  {evaluation.estrogen_regimen}
                </p>
              </div>
            )}

            {evaluation.progestogen_regimen && (
              <div className="p-3.5 bg-[var(--card-bg)] rounded-xl border border-[var(--border-hairline)] space-y-1">
                <span className="text-[10.5px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block">
                  Progestogen Endometrial Protection
                </span>
                <p className="font-semibold text-[var(--text-primary)] leading-snug">
                  {evaluation.progestogen_regimen}
                </p>
              </div>
            )}

            {evaluation.non_hormonal_first_line && (
              <div className="md:col-span-2 p-3.5 bg-[var(--butter-fill)] rounded-xl border border-[var(--caution-border)] space-y-1">
                <span className="text-[10.5px] font-semibold text-[var(--butter-text)] uppercase tracking-wider block">
                  Targeted Vasomotor Therapy
                </span>
                <p className="font-semibold text-[var(--text-primary)] leading-snug">
                  {evaluation.non_hormonal_first_line}
                </p>
              </div>
            )}
          </div>

          <div className="p-3.5 bg-[var(--card-bg)] rounded-xl border border-[var(--border-hairline)] space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-primary)] block">
              Clinical Rationale &amp; Monitoring
            </span>
            <p className="text-[var(--text-secondary)] leading-relaxed text-[12px]">
              {evaluation.clinical_rationale}
            </p>
            <div className="text-[11px] text-[var(--primary)] font-semibold pt-1 tabular-nums">
              Recommended follow-up interval: {evaluation.follow_up_weeks} weeks.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
