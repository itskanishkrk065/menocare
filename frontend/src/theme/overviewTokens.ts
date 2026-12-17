/**
 * Centralised Overview Color & Severity Tokens.
 * Backed by CSS variables in index.css so palette and contrast can be tuned in one place.
 */

export const OVERVIEW_COLORS = {
  pageBg: 'var(--page-bg, #F5EFE6)',
  cardBg: 'var(--card-bg, #FFFDF9)',
  cardBorder: 'var(--card-border, #E8DFD0)',
  textPrimary: 'var(--text-primary, #2B2F2A)',
  textSecondary: 'var(--text-secondary, #5C5C57)',
  primary: 'var(--primary, #4A5F43)',

  sageFill: 'var(--sage-fill, #E4EFE6)',
  sageStrong: 'var(--sage-strong, #5E8F6B)',
  sageText: 'var(--sage-text, #264A30)',

  blushFill: 'var(--blush-fill, #F8DDD6)',
  blushStrong: 'var(--blush-strong, #D98C7A)',
  blushText: 'var(--blush-text, #6E3528)',

  lavenderFill: 'var(--lavender-fill, #E6DFF2)',
  lavenderStrong: 'var(--lavender-strong, #8E7FB8)',
  lavenderText: 'var(--lavender-text, #463A66)',

  butterFill: 'var(--butter-fill, #F9ECC9)',
  butterStrong: 'var(--butter-strong, #E0B04F)',
  butterText: 'var(--butter-text, #634A12)',

  powderBlueFill: 'var(--powder-blue-fill, #DAE9F1)',
  powderBlueStrong: 'var(--powder-blue-strong, #6FA3BF)',
  powderBlueText: 'var(--powder-blue-text, #295066)',

  peachFill: 'var(--peach-fill, #FCEFE2)',
  peachAccent: 'var(--peach-accent, #E8A778)',

  sandFill: 'var(--sand-fill, #F1EADD)',
} as const;

export const SYMPTOM_GROUP_COLORS: Record<
  string,
  { fill: string; strong: string; text: string }
> = {
  Vasomotor: {
    fill: OVERVIEW_COLORS.blushFill,
    strong: OVERVIEW_COLORS.blushStrong,
    text: OVERVIEW_COLORS.blushText,
  },
  Sleep: {
    fill: OVERVIEW_COLORS.lavenderFill,
    strong: OVERVIEW_COLORS.lavenderStrong,
    text: OVERVIEW_COLORS.lavenderText,
  },
  'Mood & Mind': {
    fill: OVERVIEW_COLORS.butterFill,
    strong: OVERVIEW_COLORS.butterStrong,
    text: OVERVIEW_COLORS.butterText,
  },
  'Physical & Other': {
    fill: OVERVIEW_COLORS.powderBlueFill,
    strong: OVERVIEW_COLORS.powderBlueStrong,
    text: OVERVIEW_COLORS.powderBlueText,
  },
};

export interface SeverityMeta {
  label: 'None' | 'Mild' | 'Moderate' | 'Higher';
  fill: string;
  strong: string;
  text: string;
}

/**
 * Shared severity classification for both 0-24 daily symptom score and 0-4 symptom intensity.
 * Thresholds:
 * - 0-24 daily score: 0 to <8 = Mild (sage), 8 to <16 = Moderate (butter), 16-24 = Higher (blush)
 * - 0-4 individual symptom: 0 = None, >0 to <1.5 = Mild, 1.5 to <2.5 = Moderate, >=2.5 = Higher
 */
export function scoreToSeverity(score: number | null | undefined, scaleMax: 24 | 4 = 24): SeverityMeta {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return {
      label: 'Mild',
      fill: OVERVIEW_COLORS.sandFill,
      strong: OVERVIEW_COLORS.textSecondary,
      text: OVERVIEW_COLORS.textSecondary,
    };
  }
  if (scaleMax === 4) {
    if (score <= 0) {
      return { label: 'None', fill: OVERVIEW_COLORS.sandFill, strong: '#7A7870', text: OVERVIEW_COLORS.textSecondary };
    }
    if (score < 1.5) {
      return { label: 'Mild', fill: OVERVIEW_COLORS.sageFill, strong: OVERVIEW_COLORS.sageStrong, text: OVERVIEW_COLORS.sageText };
    }
    if (score < 2.5) {
      return { label: 'Moderate', fill: OVERVIEW_COLORS.butterFill, strong: OVERVIEW_COLORS.butterStrong, text: OVERVIEW_COLORS.butterText };
    }
    return { label: 'Higher', fill: OVERVIEW_COLORS.blushFill, strong: OVERVIEW_COLORS.blushStrong, text: OVERVIEW_COLORS.blushText };
  }
  if (score < 8) {
    return { label: 'Mild', fill: OVERVIEW_COLORS.sageFill, strong: OVERVIEW_COLORS.sageStrong, text: OVERVIEW_COLORS.sageText };
  }
  if (score < 16) {
    return { label: 'Moderate', fill: OVERVIEW_COLORS.butterFill, strong: OVERVIEW_COLORS.butterStrong, text: OVERVIEW_COLORS.butterText };
  }
  return { label: 'Higher', fill: OVERVIEW_COLORS.blushFill, strong: OVERVIEW_COLORS.blushStrong, text: OVERVIEW_COLORS.blushText };
}
