import type React from 'react';

export type BorderWidthOption = 'none' | 'thin' | 'medium' | 'thick';
export type BorderStyleOption = 'solid' | 'dashed' | 'dotted';
export type BorderColorMode = 'default' | 'accent' | 'secondary' | 'custom';
export type CornerRadiusOption = 'sm' | 'md' | 'lg' | 'xl';
export type ShadowOption = 'none' | 'subtle' | 'prominent';
export type VisualEmphasisOption = 'subtle' | 'standard' | 'prominent';

export interface ComponentAppearanceConfig {
  highlight: boolean;
  borderWidth: BorderWidthOption;
  borderStyle: BorderStyleOption;
  borderColorMode: BorderColorMode;
  customBorderColor?: string;
  cornerRadius: CornerRadiusOption;
  shadow: ShadowOption;
  emphasis: VisualEmphasisOption;
}

export const DEFAULT_COMPONENT_APPEARANCE: ComponentAppearanceConfig = {
  highlight: false,
  borderWidth: 'thin',
  borderStyle: 'solid',
  borderColorMode: 'default',
  customBorderColor: '#4D6B53',
  cornerRadius: 'lg',
  shadow: 'subtle',
  emphasis: 'standard',
};

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidHexColor(value: string | undefined | null): boolean {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function normalizeAppearanceConfig(
  raw?: Partial<ComponentAppearanceConfig> | null
): ComponentAppearanceConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_COMPONENT_APPEARANCE };
  }
  return {
    highlight: Boolean(raw.highlight),
    borderWidth:
      raw.borderWidth && ['none', 'thin', 'medium', 'thick'].includes(raw.borderWidth)
        ? raw.borderWidth
        : DEFAULT_COMPONENT_APPEARANCE.borderWidth,
    borderStyle:
      raw.borderStyle && ['solid', 'dashed', 'dotted'].includes(raw.borderStyle)
        ? raw.borderStyle
        : DEFAULT_COMPONENT_APPEARANCE.borderStyle,
    borderColorMode:
      raw.borderColorMode && ['default', 'accent', 'secondary', 'custom'].includes(raw.borderColorMode)
        ? raw.borderColorMode
        : DEFAULT_COMPONENT_APPEARANCE.borderColorMode,
    customBorderColor: isValidHexColor(raw.customBorderColor)
      ? raw.customBorderColor!.toUpperCase()
      : DEFAULT_COMPONENT_APPEARANCE.customBorderColor,
    cornerRadius:
      raw.cornerRadius && ['sm', 'md', 'lg', 'xl'].includes(raw.cornerRadius)
        ? raw.cornerRadius
        : DEFAULT_COMPONENT_APPEARANCE.cornerRadius,
    shadow:
      raw.shadow && ['none', 'subtle', 'prominent'].includes(raw.shadow)
        ? raw.shadow
        : DEFAULT_COMPONENT_APPEARANCE.shadow,
    emphasis:
      raw.emphasis && ['subtle', 'standard', 'prominent'].includes(raw.emphasis)
        ? raw.emphasis
        : DEFAULT_COMPONENT_APPEARANCE.emphasis,
  };
}

export function isDefaultAppearance(cfg?: Partial<ComponentAppearanceConfig> | null): boolean {
  const n = normalizeAppearanceConfig(cfg);
  return (
    n.highlight === DEFAULT_COMPONENT_APPEARANCE.highlight &&
    n.borderWidth === DEFAULT_COMPONENT_APPEARANCE.borderWidth &&
    n.borderStyle === DEFAULT_COMPONENT_APPEARANCE.borderStyle &&
    n.borderColorMode === DEFAULT_COMPONENT_APPEARANCE.borderColorMode &&
    n.cornerRadius === DEFAULT_COMPONENT_APPEARANCE.cornerRadius &&
    n.shadow === DEFAULT_COMPONENT_APPEARANCE.shadow &&
    n.emphasis === DEFAULT_COMPONENT_APPEARANCE.emphasis
  );
}

const BORDER_WIDTH_PX: Record<BorderWidthOption, string> = {
  none: '0px',
  thin: '1px',
  medium: '2px',
  thick: '3px',
};

const RADIUS_PX: Record<CornerRadiusOption, string> = {
  sm: '0.5rem',
  md: '0.75rem',
  lg: '1rem',
  xl: '1.5rem',
};

const SHADOW_VALUE: Record<ShadowOption, string> = {
  none: 'none',
  subtle: '0 1px 3px 0 rgba(0, 0, 0, 0.06)',
  prominent: '0 10px 26px -6px rgba(0, 0, 0, 0.16)',
};

export function resolveAppearanceBorderColor(cfg: ComponentAppearanceConfig): string {
  if (cfg.borderColorMode === 'accent') return 'var(--primary)';
  if (cfg.borderColorMode === 'secondary') return 'var(--accent-secondary)';
  if (cfg.borderColorMode === 'custom' && isValidHexColor(cfg.customBorderColor)) {
    return cfg.customBorderColor!;
  }
  if (cfg.highlight) return 'var(--primary)';
  return 'var(--card-border)';
}

export function getAppearanceContainerStyle(
  raw?: Partial<ComponentAppearanceConfig> | null
): React.CSSProperties {
  const cfg = normalizeAppearanceConfig(raw);
  const hasCustom = !isDefaultAppearance(cfg);
  if (!hasCustom) {
    return {};
  }

  const borderColor = resolveAppearanceBorderColor(cfg);
  const borderWidth = cfg.borderWidth === 'none' ? '0px' : BORDER_WIDTH_PX[cfg.borderWidth];
  const borderStyle = cfg.borderWidth === 'none' ? 'none' : cfg.borderStyle;

  const baseShadow = SHADOW_VALUE[cfg.shadow];
  const highlightRing = cfg.highlight
    ? `0 0 0 2px color-mix(in srgb, ${borderColor} 28%, transparent)`
    : '';
  const boxShadow =
    highlightRing && baseShadow !== 'none'
      ? `${highlightRing}, ${baseShadow}`
      : highlightRing || baseShadow;

  const style: React.CSSProperties = {
    borderRadius: RADIUS_PX[cfg.cornerRadius],
    borderWidth,
    borderStyle,
    borderColor: cfg.borderWidth === 'none' ? 'transparent' : borderColor,
    boxShadow,
  };

  if (cfg.emphasis === 'subtle') {
    style.opacity = 0.92;
  } else if (cfg.emphasis === 'prominent' || cfg.highlight) {
    style.backgroundColor = 'var(--surface-elevated, var(--card-bg))';
  }

  return style;
}

/**
 * Checks whether a custom hex colour has reasonable visibility (avoids near-white or near-black extremes).
 */
export function getCustomColorContrastWarning(hex: string | undefined): string | null {
  if (!isValidHexColor(hex)) {
    return 'Enter a valid 6-digit hex colour (e.g. #4D6B53).';
  }
  const clean = hex!.slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum > 0.92) {
    return 'Very light custom colours may be hard to see in Light Mode.';
  }
  if (lum < 0.06) {
    return 'Very dark custom colours may be hard to see in Dark Mode.';
  }
  return null;
}
