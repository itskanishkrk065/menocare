/**
 * Maps the many names a symptom is logged under to one code, so a trend can be followed.
 *
 * Kept apart from the dashboard view so the view (and the charting library it pulls in) can be
 * loaded only when it is shown, while this small lookup stays available at once.
 */

export const CANONICAL_SYMPTOM_ALIASES: Record<string, string> = {
  CORE_VM_HF: 'VM_HF',
  CORE_VM_NS: 'VM_NS',
  CORE_SL_DIS: 'SL_SQ',
  CORE_PS_MOOD: 'PS_MD',
  CORE_PS_ANX: 'PS_AX',
  CORE_PH_FAT: 'PH_FT',
  SO_FT: 'PH_FT',
  MD_AN: 'PS_AX',
  MD_MS: 'PS_MD',
  SL_IN: 'SL_SQ',
  SL_NW: 'ROT_SL_EMA',
  SO_JA: 'ROT_MSK_JNT',
  CG_BF: 'ROT_COG_FOG',
  UG_VD: 'ROT_URO_DRY',
};

export function toCanonicalSymptomCode(code?: string | null): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  return CANONICAL_SYMPTOM_ALIASES[trimmed] || CANONICAL_SYMPTOM_ALIASES[trimmed.toUpperCase()] || trimmed;
}
