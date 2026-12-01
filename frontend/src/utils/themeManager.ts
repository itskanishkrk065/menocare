import type {
  AppearanceMode,
  AccentPalette,
  TextScale,
  DisplayDensity,
  MotionPreference,
} from '../types/personalisation';

export interface VisualPreferences {
  appearance_mode: AppearanceMode;
  accent_palette: AccentPalette;
  text_scale: TextScale;
  display_density: DisplayDensity;
  motion_preference: MotionPreference;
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
  root.setAttribute('data-theme', resolveEffectiveTheme(merged.appearance_mode));
  root.setAttribute('data-accent', merged.accent_palette);
  root.setAttribute('data-text-scale', merged.text_scale);
  root.setAttribute('data-density', merged.display_density);

  const osReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.setAttribute(
    'data-motion',
    merged.motion_preference === 'reduced' || osReduced ? 'reduced' : 'standard'
  );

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
