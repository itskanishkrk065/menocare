import React, { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  applyVisualPreferences,
  applyVisualPreferencesWithWipe,
  type ThemeTransitionOrigin,
} from '../../utils/themeManager';
import {
  DASHBOARD_PRESETS,
} from '../../dashboard/dashboardPresets';
import { DirectionalStepContainer } from '../shared';
import {
  DASHBOARD_COMPONENT_REGISTRY,
  getDefaultLayoutClient,
} from '../../dashboard/DashboardComponentRegistry';
import type { DashboardLayout, DashboardLayoutItem } from '../../dashboard/types';
import {
  DEFAULT_EXPERIENCE_SETTINGS,
  type AccentPalette,
  type AdaptiveDensityLevel,
  type AppearanceMode,
  type DashboardPresetId,
  type ExperienceSettings,
  type MotionPreference,
  type TextScale,
} from '../../types/personalisation';

interface OnboardingPersonalisationWizardProps {
  initialExp?: ExperienceSettings;
  initialAppearance?: AppearanceMode;
  initialAccent?: AccentPalette;
  initialTextScale?: TextScale;
  initialMotion?: MotionPreference;
  onComplete: () => void;
}

const TOTAL_STEPS = 6;

function buildSimplePresetLayout(presetId: DashboardPresetId): DashboardLayout {
  if (presetId === 'complete') {
    return { ...getDefaultLayoutClient(), layout_mode: 'grid' };
  }
  const preset = DASHBOARD_PRESETS.find((p) => p.id === presetId) || DASHBOARD_PRESETS[0];
  const items: DashboardLayoutItem[] = [];
  for (const compId of preset.componentIds) {
    const entry = DASHBOARD_COMPONENT_REGISTRY[compId];
    if (!entry) continue;
    // Skip components known to be unavailable due to missing backend data
    if (compId === 'body_map' || compId === 'time_of_day' || compId === 'what_helps') continue;
    const override = preset.configOverrides?.[compId] || {};
    items.push({
      instance_id: compId === 'symptom_trends' ? 'symptom_trends_main' : compId,
      component_id: compId,
      orientation: entry.defaultOrientation || 'horizontal',
      size: override.size || entry.defaultSize,
      view: override.view || entry.defaultView,
      config: { ...entry.defaultConfig, ...(override.config || {}) },
    });
  }
  return { version: 1, layout_mode: 'grid', items };
}

export const OnboardingPersonalisationWizard: React.FC<OnboardingPersonalisationWizardProps> = ({
  initialExp = DEFAULT_EXPERIENCE_SETTINGS,
  initialAppearance = 'light',
  initialAccent = 'sage',
  initialTextScale = 'standard',
  initialMotion = 'standard',
  onComplete,
}) => {
  const [step, setStep] = useState(1);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [saving, setSaving] = useState(false);

  const goToStep = (next: number) => {
    setStepDirection(next >= step ? 1 : -1);
    setStep(next);
  };
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [density, setDensity] = useState<AdaptiveDensityLevel>(initialExp.adaptive_density || 'more');
  const [preset, setPreset] = useState<DashboardPresetId>(initialExp.active_preset || 'essentials');
  const [appearance, setAppearance] = useState<AppearanceMode>(initialAppearance);
  const [accent, setAccent] = useState<AccentPalette>(initialAccent);
  const [textScale, setTextScale] = useState<TextScale>(initialTextScale);
  const [navLayout, setNavLayout] = useState<'horizontal' | 'vertical'>(initialExp.nav_layout || 'horizontal');
  const [sidebarMode, setSidebarMode] = useState<'expanded' | 'compact'>(
    initialExp.sidebar_mode === 'compact' ? 'compact' : 'expanded'
  );

  // Step 4: Accessibility
  const [relaxedSpacing, setRelaxedSpacing] = useState(initialExp.line_spacing === 'relaxed');
  const [fontFamily, setFontFamily] = useState<'default' | 'sans' | 'dyslexia'>(initialExp.font_family || 'default');
  const [largeCharts, setLargeCharts] = useState(initialExp.larger_chart_labels);
  const [highContrast, setHighContrast] = useState(initialExp.high_contrast);
  const [reducedColor, setReducedColor] = useState(initialExp.reduced_color_intensity);
  const [colorblind, setColorblind] = useState(initialExp.colorblind_palette);
  const [largeControls, setLargeControls] = useState(initialExp.larger_controls);
  const [reducedMotion, setReducedMotion] = useState(initialMotion === 'reduced');
  const [simplify, setSimplify] = useState(initialExp.simplify_experience);

  // Step 5: Notifications
  const [remindCheckin, setRemindCheckin] = useState(false);
  const [remindAppts, setRemindAppts] = useState(true);
  const [remindMeds, setRemindMeds] = useState(false);
  const [medTime, setMedTime] = useState('08:30');

  const buildCurrentExp = (status: 'completed' | 'skipped'): ExperienceSettings => ({
    ...initialExp,
    onboarding_setup_status: status,
    adaptive_density: density,
    active_preset: preset,
    nav_layout: navLayout,
    sidebar_mode: sidebarMode,
    sidebar_collapsed: sidebarMode === 'compact',
    line_spacing: relaxedSpacing ? 'relaxed' : 'standard',
    font_family: fontFamily,
    larger_chart_labels: largeCharts,
    high_contrast: highContrast,
    reduced_color_intensity: reducedColor,
    colorblind_palette: colorblind,
    larger_controls: largeControls,
    simplify_experience: simplify,
  });

  const livePreview = (
    overrides?: Partial<{
      appearance: AppearanceMode;
      accent: AccentPalette;
      textScale: TextScale;
      reducedMotion: boolean;
    }>,
    transitionOrigin?: ThemeTransitionOrigin
  ) => {
    const payload = {
      appearance_mode: overrides?.appearance ?? appearance,
      accent_palette: overrides?.accent ?? accent,
      text_scale: overrides?.textScale ?? textScale,
      display_density: 'comfortable' as const,
      motion_preference: ((overrides?.reducedMotion ?? reducedMotion) ? 'reduced' : 'standard') as 'reduced' | 'standard',
      experience_settings: buildCurrentExp('completed'),
    };
    if (overrides?.appearance !== undefined || overrides?.accent !== undefined) {
      applyVisualPreferencesWithWipe(payload, transitionOrigin);
    } else {
      applyVisualPreferences(payload);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const exp = buildCurrentExp('completed');
      await api.updatePersonalisation({
        appearance_mode: appearance,
        accent_palette: accent,
        text_scale: textScale,
        display_density: 'comfortable',
        motion_preference: reducedMotion ? 'reduced' : 'standard',
        reminder_checkin_enabled: remindCheckin,
        reminder_appointments_enabled: remindAppts,
        reminder_medication_time: remindMeds ? medTime : null,
        experience_settings: exp,
      });
      await api.saveDashboardLayout(buildSimplePresetLayout(preset));
      applyVisualPreferences({
        appearance_mode: appearance,
        accent_palette: accent,
        text_scale: textScale,
        display_density: 'comfortable',
        motion_preference: reducedMotion ? 'reduced' : 'standard',
        experience_settings: exp,
      });
      onComplete();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save preferences. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const skipExp: ExperienceSettings = {
        ...DEFAULT_EXPERIENCE_SETTINGS,
        onboarding_setup_status: 'skipped',
        active_preset: 'essentials',
        adaptive_density: 'more',
        nav_layout: 'horizontal',
        sidebar_mode: 'expanded',
      };
      await api.updatePersonalisation({
        appearance_mode: 'system',
        accent_palette: 'sage',
        text_scale: 'standard',
        display_density: 'comfortable',
        motion_preference: 'standard',
        experience_settings: skipExp,
      });
      applyVisualPreferences({
        appearance_mode: 'system',
        accent_palette: 'sage',
        text_scale: 'standard',
        display_density: 'comfortable',
        motion_preference: 'standard',
        experience_settings: skipExp,
      });
      onComplete();
    } catch {
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  const selectedPresetObj = DASHBOARD_PRESETS.find((p) => p.id === preset) || DASHBOARD_PRESETS[0];

  return (
    <div className="min-h-screen bg-[var(--page-bg)] text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-2xl w-full bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-6 sm:p-8 shadow-warm-lg space-y-6">
        {/* Header & Progress */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--primary)]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Personalise Your MenoCare</span>
            </span>
            <span>Step {step} of {TOTAL_STEPS}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--page-bg)] overflow-hidden">
            <div
              className="h-full bg-[var(--primary)] transition-all duration-200"
              style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
            />
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] pt-1">
            Make MenoCare yours
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Choose how you&apos;d like MenoCare to look and work. You can change these preferences anytime in My Experience.
          </p>
        </div>

        {errorMsg && (
          <div role="alert" className="p-3 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] text-xs font-medium">
            {errorMsg}
          </div>
        )}

        <DirectionalStepContainer stepKey={step} direction={stepDirection}>
        {/* Step 1: Dashboard Experience & Focus */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="space-y-2">
              <h2 className="font-serif text-base font-semibold">
                How much information would you like to see?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'simple', label: 'Keep it simple', desc: 'Most important health info & essential actions.' },
                    { id: 'more', label: 'Show me more', desc: 'Health summaries, useful charts & comparisons.' },
                    { id: 'detailed', label: 'Give me more detail', desc: 'Detailed trends, comparisons & extra metrics.' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={density === opt.id}
                    onClick={() => setDensity(opt.id)}
                    className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                      density === opt.id
                        ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                        : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="font-serif text-base font-semibold">
                What would you like to focus on?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DASHBOARD_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={preset === p.id}
                    onClick={() => setPreset(p.id)}
                    className={`p-3 rounded-xl border text-left space-y-0.5 transition-colors ${
                      preset === p.id
                        ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                        : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{p.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{p.description}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Appearance */}
        {step === 2 && (
          <div className="space-y-4">
            <h2 className="font-serif text-base font-semibold">How would you like MenoCare to look?</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'system', label: 'Follow my device' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={appearance === m.id}
                  onClick={(e) => {
                    setAppearance(m.id);
                    livePreview({ appearance: m.id }, e);
                  }}
                  className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                    appearance === m.id
                      ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                      : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold block">Accent colour</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'sage', label: 'Sage & Botanical' },
                    { id: 'blush', label: 'Royal Blush' },
                    { id: 'teal', label: 'Coastal Teal' },
                    { id: 'lavender', label: 'Lavender & Plum' },
                    { id: 'terracotta', label: 'Terracotta & Olive' },
                  ] as const
                ).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={accent === a.id}
                    onClick={(e) => {
                      setAccent(a.id);
                      livePreview({ accent: a.id }, e);
                    }}
                    className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium ${
                      accent === a.id
                        ? 'bg-[var(--sage-fill)] border-[var(--primary)] font-semibold'
                        : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold block">Text size</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'standard', label: 'Standard' },
                    { id: 'large', label: 'Large' },
                    { id: 'xlarge', label: 'Extra Large' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={textScale === t.id}
                    onClick={() => {
                      setTextScale(t.id);
                      livePreview({ textScale: t.id });
                    }}
                    className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                      textScale === t.id
                        ? 'bg-[var(--sage-fill)] border-[var(--primary)] font-semibold'
                        : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Navigation */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="font-serif text-base font-semibold">How would you like to navigate MenoCare?</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={navLayout === 'horizontal'}
                onClick={() => setNavLayout('horizontal')}
                className={`p-4 rounded-xl border text-left space-y-2 ${
                  navLayout === 'horizontal'
                    ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                }`}
              >
                <div className="text-xs font-semibold">Horizontal navigation</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Keep the navigation menu across the top of the page.
                </div>
                <div className="rounded bg-[var(--card-bg)] border border-[var(--card-border)] p-1.5 space-y-1.5">
                  <div className="flex gap-1"><span className="h-2 w-8 rounded bg-[var(--primary)]" /><span className="h-2 w-8 rounded bg-[var(--card-border)]" /></div>
                  <div className="h-6 rounded bg-[var(--page-bg)]" />
                </div>
              </button>

              <button
                type="button"
                aria-pressed={navLayout === 'vertical'}
                onClick={() => setNavLayout('vertical')}
                className={`p-4 rounded-xl border text-left space-y-2 ${
                  navLayout === 'vertical'
                    ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                }`}
              >
                <div className="text-xs font-semibold">Vertical navigation</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Place the navigation menu along the left side of the page.
                </div>
                <div className="rounded bg-[var(--card-bg)] border border-[var(--card-border)] p-1.5 flex gap-1.5">
                  <div className="w-6 rounded bg-[var(--primary)]/70 h-8" />
                  <div className="flex-1 rounded bg-[var(--page-bg)] h-8" />
                </div>
              </button>
            </div>

            {navLayout === 'vertical' && (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'expanded', label: 'Expanded sidebar (icons & labels)' },
                    { id: 'compact', label: 'Compact sidebar (icons)' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={sidebarMode === s.id}
                    onClick={() => setSidebarMode(s.id)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium ${
                      sidebarMode === s.id
                        ? 'bg-[var(--sage-fill)] border-[var(--primary)] font-semibold'
                        : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 4: Accessibility */}
        {step === 4 && (
          <div className="space-y-3">
            <div>
              <h2 className="font-serif text-base font-semibold">Make MenoCare comfortable for you</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose any settings that make reading and using MenoCare easier.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { label: 'Relaxed line spacing', checked: relaxedSpacing, onChange: setRelaxedSpacing },
                { label: 'Larger chart labels', checked: largeCharts, onChange: setLargeCharts },
                { label: 'High contrast', checked: highContrast, onChange: setHighContrast },
                { label: 'Reduced colour intensity', checked: reducedColor, onChange: setReducedColor },
                { label: 'Colour-blind-friendly charts', checked: colorblind, onChange: setColorblind },
                { label: 'Larger buttons and controls', checked: largeControls, onChange: setLargeControls },
                {
                  label: 'Reduced motion',
                  checked: reducedMotion,
                  onChange: (v: boolean) => {
                    setReducedMotion(v);
                    livePreview({ reducedMotion: v });
                  },
                },
                { label: 'Simplify My Experience', checked: simplify, onChange: setSimplify },
              ].map((t) => (
                <label
                  key={t.label}
                  className="p-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center gap-2.5 text-xs font-medium cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={t.checked}
                    onChange={(e) => t.onChange(e.target.checked)}
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              {(
                [
                  { id: 'default', label: 'Default font' },
                  { id: 'sans', label: 'Readable Sans' },
                  { id: 'dyslexia', label: 'Dyslexia-friendly' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={fontFamily === f.id}
                  onClick={() => setFontFamily(f.id)}
                  className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                    fontFamily === f.id
                      ? 'bg-[var(--sage-fill)] border-[var(--primary)] font-semibold'
                      : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 5: Notifications */}
        {step === 5 && (
          <div className="space-y-4">
            <h2 className="font-serif text-base font-semibold">Would you like reminders from MenoCare?</h2>
            <div className="space-y-2">
              {[
                { label: 'Daily check-in reminders', checked: remindCheckin, onChange: setRemindCheckin },
                { label: 'Appointment reminders', checked: remindAppts, onChange: setRemindAppts },
                { label: 'Medication reminders', checked: remindMeds, onChange: setRemindMeds },
              ].map((r) => (
                <label
                  key={r.label}
                  className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center gap-2.5 text-xs font-medium cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={r.checked}
                    onChange={(e) => r.onChange(e.target.checked)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
              {remindMeds && (
                <div className="pt-1 flex items-center gap-3">
                  <label htmlFor="wizard-med-time" className="text-xs font-semibold">
                    Preferred medication reminder time:
                  </label>
                  <input
                    id="wizard-med-time"
                    type="time"
                    value={medTime}
                    onChange={(e) => setMedTime(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 6: Review */}
        {step === 6 && (
          <div className="space-y-4">
            <h2 className="font-serif text-base font-semibold">Your MenoCare experience</h2>
            <div className="p-4 rounded-2xl bg-[var(--page-bg)] border border-[var(--card-border)] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div><strong>Dashboard:</strong> {density === 'simple' ? 'Keep it simple' : density === 'more' ? 'Show me more' : 'Give me more detail'}</div>
              <div><strong>Focus:</strong> {selectedPresetObj.name}</div>
              <div><strong>Appearance:</strong> {appearance} · {accent}</div>
              <div><strong>Text:</strong> {textScale}</div>
              <div><strong>Navigation:</strong> {navLayout === 'vertical' ? `Vertical (${sidebarMode})` : 'Horizontal'}</div>
              <div><strong>Reading:</strong> {relaxedSpacing ? 'Relaxed' : 'Standard'} · {fontFamily}</div>
              <div><strong>Motion:</strong> {reducedMotion ? 'Reduced' : 'Standard'}</div>
              <div>
                <strong>Reminders:</strong>{' '}
                {[remindCheckin && 'Check-in', remindAppts && 'Appointments', remindMeds && `Meds (${medTime})`]
                  .filter(Boolean)
                  .join(', ') || 'None'}
              </div>
            </div>
          </div>
        )}
        </DirectionalStepContainer>

        {/* Info Note */}
        <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--card-border)] flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>You can change these settings anytime in My Experience.</span>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => goToStep(step - 1)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs font-semibold inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>{step === TOTAL_STEPS ? 'Edit preferences' : 'Back'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSkip}
              className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:underline"
            >
              Skip for now
            </button>
          </div>

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              onClick={() => goToStep(step + 1)}
              className="min-h-[42px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>Continue</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="min-h-[42px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Complete setup'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
