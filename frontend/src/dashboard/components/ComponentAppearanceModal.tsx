import React, { useEffect, useState } from 'react';
import { Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  DEFAULT_COMPONENT_APPEARANCE,
  getAppearanceContainerStyle,
  getCustomColorContrastWarning,
  isValidHexColor,
  normalizeAppearanceConfig,
  type BorderColorMode,
  type BorderStyleOption,
  type BorderWidthOption,
  type ComponentAppearanceConfig,
  type CornerRadiusOption,
  type ShadowOption,
  type VisualEmphasisOption,
} from '../componentAppearance';

export type StudioSurfaceFinishOption = 'default' | 'sage' | 'sand' | 'terracotta' | 'eucalyptus';

type ExtendedComponentAppearance = ComponentAppearanceConfig & {
  finish?: StudioSurfaceFinishOption;
};

const STUDIO_FINISH_OPTIONS: Array<{
  id: StudioSurfaceFinishOption;
  label: string;
  swatchClass: string;
}> = [
  { id: 'default', label: 'Luminous White', swatchClass: 'bg-[var(--card-bg)] border border-[var(--card-border)]' },
  { id: 'sage', label: 'Botanical Sage', swatchClass: 'mc-finish-sage border border-[var(--accent-border)]' },
  { id: 'sand', label: 'Warm Sand', swatchClass: 'mc-finish-sand border border-[var(--card-border)]' },
  { id: 'terracotta', label: 'Soft Terracotta', swatchClass: 'mc-finish-terracotta border border-[var(--card-border)]' },
  { id: 'eucalyptus', label: 'Deep Eucalyptus', swatchClass: 'mc-finish-eucalyptus border border-transparent' },
];

const VALID_FINISH_OPTIONS = new Set<StudioSurfaceFinishOption>([
  'default',
  'sage',
  'sand',
  'terracotta',
  'eucalyptus',
]);

function extractFinish(raw?: (Partial<ComponentAppearanceConfig> & { finish?: unknown }) | null): StudioSurfaceFinishOption | undefined {
  const f = raw?.finish;
  if (typeof f === 'string' && VALID_FINISH_OPTIONS.has(f as StudioSurfaceFinishOption)) {
    return f as StudioSurfaceFinishOption;
  }
  return undefined;
}

interface ComponentAppearanceModalProps {
  isOpen: boolean;
  componentTitle: string;
  initialAppearance?: (Partial<ComponentAppearanceConfig> & { finish?: StudioSurfaceFinishOption }) | null;
  onClose: () => void;
  onApply: (next: ExtendedComponentAppearance) => void;
}

export const ComponentAppearanceModal: React.FC<ComponentAppearanceModalProps> = ({
  isOpen,
  componentTitle,
  initialAppearance,
  onClose,
  onApply,
}) => {
  const [cfg, setCfg] = useState<ComponentAppearanceConfig>(() =>
    normalizeAppearanceConfig(initialAppearance)
  );
  const [finish, setFinish] = useState<StudioSurfaceFinishOption | undefined>(() =>
    extractFinish(initialAppearance)
  );

  useEffect(() => {
    if (isOpen) {
      setCfg(normalizeAppearanceConfig(initialAppearance));
      setFinish(extractFinish(initialAppearance));
    }
  }, [isOpen, initialAppearance]);

  if (!isOpen) return null;

  const activeFinish: StudioSurfaceFinishOption = finish ?? 'default';
  const finishClass = activeFinish !== 'default' ? `mc-finish-${activeFinish}` : '';
  const previewStyle = getAppearanceContainerStyle(cfg);
  const previewEucalyptusVars: React.CSSProperties | undefined =
    activeFinish === 'eucalyptus'
      ? ({
          '--text-primary': 'var(--text-on-accent)',
          '--text-secondary': 'color-mix(in srgb, var(--text-on-accent) 82%, transparent)',
        } as React.CSSProperties)
      : undefined;
  const contrastWarning =
    cfg.borderColorMode === 'custom' ? getCustomColorContrastWarning(cfg.customBorderColor) : null;
  const canApply =
    cfg.borderColorMode !== 'custom' || isValidHexColor(cfg.customBorderColor);

  const handleApply = () => {
    const payload: ExtendedComponentAppearance =
      finish !== undefined ? { ...cfg, finish } : { ...cfg };
    onApply(payload);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Style ${componentTitle}`}
    >
      <div className="w-full max-w-lg rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto mc-animate-modal">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <div>
              <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                Component Appearance
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">{componentTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close appearance editor"
            className="p-2 rounded-xl bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Mini Preview */}
        <div className="p-4 rounded-2xl bg-[var(--page-bg)] border border-[var(--card-border)]">
          <div className="text-[11px] font-semibold text-[var(--text-secondary)] mb-2">
            Live Preview
          </div>
          <div
            className={`p-4 rounded-[20px] bg-[var(--card-bg)] border border-[var(--card-border)] transition-all ${finishClass}`}
            style={{ ...previewEucalyptusVars, ...previewStyle }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-sans text-sm font-semibold text-[var(--text-primary)]">
                {componentTitle}
              </span>
              {cfg.highlight && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[10px] font-semibold">
                  <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Highlighted</span>
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Dimensions and clinical data remain unchanged.
            </p>
          </div>
        </div>

        {/* Studio Surface Finish */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">
              Studio Surface Finish
            </label>
            <span className="text-[11px] text-[var(--text-muted)]">
              {STUDIO_FINISH_OPTIONS.find((o) => o.id === activeFinish)?.label}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Studio Surface Finish">
            {STUDIO_FINISH_OPTIONS.map((opt) => {
              const selected = activeFinish === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setFinish(opt.id)}
                  className={`group flex flex-col items-center gap-1.5 p-2 rounded-2xl border transition-all cursor-pointer ${
                    selected
                      ? 'border-[var(--primary)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-border)]'
                      : 'border-[var(--card-border)] bg-[var(--surface-secondary)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center shadow-warm-xs transition-transform group-hover:scale-105 ${opt.swatchClass}`}
                  >
                    {selected && (
                      <Check
                        className={`w-3.5 h-3.5 ${
                          opt.id === 'eucalyptus' ? 'text-[var(--text-on-accent)]' : 'text-[var(--primary)]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="text-[10.5px] font-semibold text-[var(--text-primary)] text-center leading-tight">
                    {opt.label.split(' ')[1] || opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Highlight */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">Highlight component</div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Adds a restrained accent ring and Featured indicator.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cfg.highlight}
            onClick={() => setCfg((p) => ({ ...p, highlight: !p.highlight }))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              cfg.highlight
                ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                : 'bg-[var(--card-bg)] border-[var(--card-border)] text-[var(--text-secondary)]'
            }`}
          >
            {cfg.highlight ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* Border Width & Style */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">
              Border thickness
            </label>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'none', label: 'None' },
                  { id: 'thin', label: 'Thin' },
                  { id: 'medium', label: 'Med' },
                  { id: 'thick', label: 'Thick' },
                ] as Array<{ id: BorderWidthOption; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, borderWidth: opt.id }))}
                  className={`py-1.5 rounded-lg text-xs font-semibold border ${
                    cfg.borderWidth === opt.id
                      ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">
              Border style
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'solid', label: 'Solid' },
                  { id: 'dashed', label: 'Dashed' },
                  { id: 'dotted', label: 'Dotted' },
                ] as Array<{ id: BorderStyleOption; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={cfg.borderWidth === 'none'}
                  onClick={() => setCfg((p) => ({ ...p, borderStyle: opt.id }))}
                  className={`py-1.5 rounded-lg text-xs font-semibold border disabled:opacity-40 ${
                    cfg.borderStyle === opt.id
                      ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Border Colour */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[var(--text-primary)] block">
            Border colour
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'default', label: 'Theme Default' },
                { id: 'accent', label: 'Palette Accent' },
                { id: 'secondary', label: 'Secondary' },
                { id: 'custom', label: 'Custom' },
              ] as Array<{ id: BorderColorMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCfg((p) => ({ ...p, borderColorMode: opt.id }))}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold border ${
                  cfg.borderColorMode === opt.id
                    ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {cfg.borderColorMode === 'custom' && (
            <div className="pt-1.5 space-y-1">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick custom border colour"
                  value={isValidHexColor(cfg.customBorderColor) ? cfg.customBorderColor : '#4D6B53'}
                  onChange={(e) =>
                    setCfg((p) => ({ ...p, customBorderColor: e.target.value.toUpperCase() }))
                  }
                  className="h-9 w-11 rounded-lg border border-[var(--card-border)] bg-[var(--input)] cursor-pointer"
                />
                <input
                  type="text"
                  maxLength={7}
                  aria-label="Custom border hex colour"
                  value={cfg.customBorderColor || ''}
                  onChange={(e) => setCfg((p) => ({ ...p, customBorderColor: e.target.value }))}
                  placeholder="#4D6B53"
                  className="flex-1 h-9 px-3 rounded-lg bg-[var(--input)] border border-[var(--card-border)] text-xs font-mono text-[var(--text-primary)]"
                />
              </div>
              {contrastWarning && (
                <p className="text-[11px] text-[var(--status-warning)]">{contrastWarning}</p>
              )}
            </div>
          )}
        </div>

        {/* Corner Radius, Shadow & Emphasis */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">
              Corner radius
            </label>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'sm', label: 'Small' },
                  { id: 'md', label: 'Medium' },
                  { id: 'lg', label: 'Large' },
                  { id: 'xl', label: 'XL' },
                ] as Array<{ id: CornerRadiusOption; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, cornerRadius: opt.id }))}
                  className={`py-1 rounded-lg text-[11px] font-semibold border ${
                    cfg.cornerRadius === opt.id
                      ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">Shadow</label>
            <div className="flex flex-col gap-1">
              {(
                [
                  { id: 'none', label: 'None' },
                  { id: 'subtle', label: 'Subtle' },
                  { id: 'prominent', label: 'Prominent' },
                ] as Array<{ id: ShadowOption; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, shadow: opt.id }))}
                  className={`py-1 rounded-lg text-[11px] font-semibold border ${
                    cfg.shadow === opt.id
                      ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-primary)] block">Emphasis</label>
            <div className="flex flex-col gap-1">
              {(
                [
                  { id: 'subtle', label: 'Subtle' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'prominent', label: 'Prominent' },
                ] as Array<{ id: VisualEmphasisOption; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, emphasis: opt.id }))}
                  className={`py-1 rounded-lg text-[11px] font-semibold border ${
                    cfg.emphasis === opt.id
                      ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--surface-secondary)] border-[var(--card-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--card-border)]">
          <button
            type="button"
            onClick={() => {
              setCfg({ ...DEFAULT_COMPONENT_APPEARANCE });
              setFinish(undefined);
            }}
            className="px-3 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Appearance</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-[var(--surface-secondary)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={handleApply}
              className="px-4 py-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Apply Style
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
