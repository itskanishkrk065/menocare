import type {
  AppearanceMode,
  AccentPalette,
  TextScale,
  DisplayDensity,
  MotionPreference,
  ExperienceSettings,
} from '../types/personalisation';
import { PALETTE_MAP } from '../theme/palettes';
import { flushSync } from 'react-dom';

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
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('menocare:theme-changed', {
        detail: { effectiveTheme, appearance_mode: merged.appearance_mode },
      })
    );
  }
}

export function getCachedVisualPreferences(): VisualPreferences {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      return { ...DEFAULT_VISUAL_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_VISUAL_PREFERENCES };
}

export function toggleThemeWithWipe(origin?: ThemeTransitionOrigin): 'light' | 'dark' {
  const current = getCachedVisualPreferences();
  const currentEffective =
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark'
      ? 'dark'
      : resolveEffectiveTheme(current.appearance_mode);
  const nextMode: AppearanceMode = currentEffective === 'dark' ? 'light' : 'dark';
  applyVisualPreferencesWithWipe({ ...current, appearance_mode: nextMode }, origin, true);
  return nextMode;
}

export type ThemeTransitionOrigin =
  | { x: number; y: number }
  | { clientX: number; clientY: number; currentTarget?: EventTarget | null }
  | HTMLElement
  | null
  | undefined;

let lastPointerOrigin: { x: number; y: number; ts: number } | null = null;
if (typeof window !== 'undefined') {
  const captureOrigin = (e: MouseEvent | PointerEvent) => {
    if (e.clientX > 0 || e.clientY > 0) {
      lastPointerOrigin = { x: e.clientX, y: e.clientY, ts: Date.now() };
    } else if (e.target instanceof HTMLElement) {
      const btn = e.target.closest('button, a, [role="button"], [role="tab"]') as HTMLElement | null;
      if (btn) {
        const rect = btn.getBoundingClientRect();
        lastPointerOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, ts: Date.now() };
      }
    }
  };
  window.addEventListener('pointerdown', captureOrigin, { capture: true, passive: true });
  window.addEventListener('click', captureOrigin, { capture: true, passive: true });
}

function resolveThemeTransitionOrigin(origin?: ThemeTransitionOrigin): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  if (origin && typeof origin === 'object') {
    if ('x' in origin && 'y' in origin) {
      return { x: origin.x, y: origin.y };
    }
    if ('clientX' in origin && 'clientY' in origin) {
      // Keyboard-triggered click events have clientX === 0 && clientY === 0; center on button if available.
      if (origin.clientX === 0 && origin.clientY === 0 && origin.currentTarget instanceof HTMLElement) {
        const rect = origin.currentTarget.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
      return { x: origin.clientX, y: origin.clientY };
    }
    if (origin instanceof HTMLElement) {
      const rect = origin.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
  }
  if (lastPointerOrigin && Date.now() - lastPointerOrigin.ts < 650) {
    return { x: lastPointerOrigin.x, y: lastPointerOrigin.y };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/**
 * Applies visual preferences with a Telegram-style radial View Transition wipe
 * expanding from the clicked toggle when the effective light/dark theme changes.
 */
export function applyVisualPreferencesWithWipe(
  prefs: Partial<VisualPreferences>,
  origin?: ThemeTransitionOrigin,
  persistCache = true
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const merged: VisualPreferences = {
    ...DEFAULT_VISUAL_PREFERENCES,
    ...prefs,
  };
  const root = document.documentElement;
  const prevTheme = root.getAttribute('data-theme');
  const prevAccent = root.getAttribute('data-accent');
  const nextTheme = resolveEffectiveTheme(merged.appearance_mode);
  const nextAccent = merged.accent_palette;
  const osReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isReducedMotion = merged.motion_preference === 'reduced' || osReduced;
  const startViewTransition = (
    document as Document & {
      startViewTransition?: (callback: () => void) => {
        ready: Promise<void>;
        finished: Promise<void>;
      };
    }
  ).startViewTransition;

  if (
    (prevTheme === nextTheme && prevAccent === nextAccent) ||
    isReducedMotion ||
    typeof startViewTransition !== 'function'
  ) {
    applyVisualPreferences(prefs, persistCache);
    return;
  }

  const { x, y } = resolveThemeTransitionOrigin(origin);
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  root.setAttribute('data-theme-wiping', 'true');
  try {
    const transition = startViewTransition.call(document, () => {
      applyVisualPreferences(prefs, persistCache);
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 500,
            easing: 'linear',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // Ignore aborted transition
      });

    transition.finished
      .catch(() => {})
      .finally(() => {
        root.removeAttribute('data-theme-wiping');
      });
  } catch {
    root.removeAttribute('data-theme-wiping');
    applyVisualPreferences(prefs, persistCache);
  }
}

/**
 * Runs a DOM state swap inside a dual-layer spatial View Transition:
 * - The outgoing screen gently recedes (`scale: 1 -> 0.975`, `opacity: 1 -> 0.55`).
 * - The live destination screen expands radially from the clicked button's `(x, y)`
 *   coordinates (`circle(0px)` -> `circle(endRadius)`) over 620ms — zero blank flash.
 */
export function runCircularRevealTransition(
  callback: () => void,
  origin?: ThemeTransitionOrigin
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    callback();
    return;
  }

  const root = document.documentElement;
  const osReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isReducedMotion =
    root.getAttribute('data-motion') === 'reduced' || osReduced;
  const startViewTransition = (
    document as Document & {
      startViewTransition?: (cb: () => void) => {
        ready: Promise<void>;
        finished: Promise<void>;
      };
    }
  ).startViewTransition;

  if (isReducedMotion || typeof startViewTransition !== 'function') {
    callback();
    return;
  }

  const { x, y } = resolveThemeTransitionOrigin(origin);
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  root.setAttribute('data-theme-wiping', 'true');
  try {
    const transition = startViewTransition.call(document, () => {
      flushSync(() => {
        callback();
      });
    });

    transition.ready
      .then(() => {
        const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
        const duration = 620;

        document.documentElement.animate(
          {
            transform: ['scale(1)', 'scale(0.975)'],
            opacity: [1, 0.55],
          },
          {
            duration,
            easing,
            fill: 'forwards',
            pseudoElement: '::view-transition-old(root)',
          }
        );

        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration,
            easing,
            fill: 'forwards',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});

    transition.finished
      .catch(() => {})
      .finally(() => {
        root.removeAttribute('data-theme-wiping');
      });
  } catch {
    root.removeAttribute('data-theme-wiping');
    callback();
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
