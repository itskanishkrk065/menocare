import type {
  AppearanceMode,
  AccentPalette,
  TextScale,
  DisplayDensity,
  MotionPreference,
  ExperienceSettings,
} from '../types/personalisation';
import { PALETTE_MAP } from '../theme/palettes';

export function getActiveChartSeries(palette: AccentPalette, mode: AppearanceMode): [string, string, string, string, string, string] {
  const def = PALETTE_MAP[palette] || PALETTE_MAP.sage;
  return resolveEffectiveTheme(mode) === 'dark' ? def.darkChartSeries : def.chartSeries;
}

export interface VisualPreferences {
  appearance_mode: AppearanceMode;
  accent_palette: AccentPalette;
  text_scale: TextScale;
  display_density: DisplayDensity;
  motion_preference: MotionPreference;
  experience_settings?: Partial<ExperienceSettings>;
}

export const DEFAULT_VISUAL_PREFERENCES: VisualPreferences = {
  appearance_mode: 'light',
  accent_palette: 'sage',
  text_scale: 'standard',
  display_density: 'comfortable',
  motion_preference: 'standard',
};

const CACHE_KEY = 'menocare_visual_prefs_v1';

export function resolveEffectiveTheme(mode: AppearanceMode): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyVisualPreferences(prefs: Partial<VisualPreferences>, persistCache = true): void {
  if (typeof document === 'undefined') return;
  const merged: VisualPreferences = {
    ...DEFAULT_VISUAL_PREFERENCES,
    ...prefs,
  };

  const root = document.documentElement;
  const effectiveTheme = resolveEffectiveTheme(merged.appearance_mode);
  root.setAttribute('data-theme', effectiveTheme);
  root.classList.toggle('dark', effectiveTheme === 'dark');
  root.setAttribute('data-accent', merged.accent_palette);
  root.setAttribute('data-text-scale', merged.text_scale);
  root.setAttribute('data-density', merged.display_density);

  // Sync browser chrome theme-color with active canvas
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const computedBg = getComputedStyle(root).getPropertyValue('--page-bg').trim();
    metaTheme.setAttribute('content', computedBg || (effectiveTheme === 'dark' ? '#0E1513' : '#F7F6F2'));
  }

  const osReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.setAttribute(
    'data-motion',
    merged.motion_preference === 'reduced' || osReduced ? 'reduced' : 'standard'
  );

  const exp = prefs.experience_settings || {};
  root.setAttribute('data-font', exp.font_family || 'default');
  root.setAttribute('data-layout-size', exp.layout_size || 'medium');
  root.setAttribute('data-line-spacing', exp.line_spacing || 'standard');
  root.setAttribute('data-reading-width', exp.reading_width || 'standard');
  root.setAttribute('data-focus-reading', exp.focus_reading_mode ? 'true' : 'false');
  root.setAttribute('data-high-contrast', exp.high_contrast ? 'true' : 'false');
  root.setAttribute('data-reduced-color', exp.reduced_color_intensity ? 'true' : 'false');
  root.setAttribute('data-colorblind', exp.colorblind_palette ? 'true' : 'false');
  root.setAttribute('data-large-charts', exp.larger_chart_labels ? 'true' : 'false');
  root.setAttribute('data-clear-focus', exp.clearer_focus_borders ? 'true' : 'false');
  root.setAttribute('data-large-controls', exp.larger_controls ? 'true' : 'false');
  root.setAttribute('data-simplify', exp.simplify_experience ? 'true' : 'false');

  if (persistCache) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage errors
    }
  }
}

export function initThemeFromCache(): void {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      applyVisualPreferences(JSON.parse(raw), false);
      return;
    }
  } catch {
    // ignore
  }
  applyVisualPreferences(DEFAULT_VISUAL_PREFERENCES, false);
}
