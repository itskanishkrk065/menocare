import React, { useState } from 'react';
import { X, Sparkles, Check, AlertCircle } from 'lucide-react';
import type { DashboardLayout, DashboardRegistryEntry, DashboardRuntimeContext } from '../types';
import type { DashboardPresetId } from '../../types/personalisation';
import { DASHBOARD_PRESETS, buildPresetLayout } from '../dashboardPresets';
import { AnimatedOverlay, DepthCarousel } from '../../components/shared';

interface DashboardPresetModalProps {
  isOpen: boolean;
  activePreset: DashboardPresetId;
  registry: Record<string, DashboardRegistryEntry>;
  ctx: DashboardRuntimeContext;
  defaultLayout: DashboardLayout;
  onClose: () => void;
  onApplyPreset: (presetId: DashboardPresetId, nextLayout: DashboardLayout) => void;
}

export const DashboardPresetModal: React.FC<DashboardPresetModalProps> = ({
  isOpen,
  activePreset,
  registry,
  ctx,
  defaultLayout,
  onClose,
  onApplyPreset,
}) => {
  const [selectedId, setSelectedId] = useState<DashboardPresetId>(activePreset);

  const previewResult = buildPresetLayout(selectedId, registry, ctx, defaultLayout);
  const selectedPreset = DASHBOARD_PRESETS.find((p) => p.id === selectedId) || DASHBOARD_PRESETS[0];

  return (
    <AnimatedOverlay
      open={isOpen}
      onClose={onClose}
      variant="modal"
      zIndexClassName="z-50"
      backdropClassName="flex items-center justify-center p-4 backdrop-blur-[2px]"
      ariaLabel="Dashboard Presets"
      panelClassName="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-xl max-h-[88vh] overflow-y-auto"
    >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Dashboard Presets
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close presets"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--text-secondary)]">
          Preview a ready-made layout and apply it to your draft. Your saved dashboard is not overwritten until you click Save Layout.
        </p>

        <DepthCarousel>
          {DASHBOARD_PRESETS.map((preset) => {
            const selected = preset.id === selectedId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedId(preset.id)}
                aria-pressed={selected}
                className={`w-[248px] p-3.5 rounded-xl border text-left transition-colors space-y-1.5 cursor-pointer ${
                  selected
                    ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)] hover:border-[var(--primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                  {activePreset === preset.id && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </DepthCarousel>

        {/* Live Preview Summary */}
        <div className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            Preview: {selectedPreset.name} ({previewResult.layout.items.length} components)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {previewResult.layout.items.map((it) => (
              <span
                key={it.instance_id}
                className="px-2 py-0.5 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] text-[var(--text-primary)]"
              >
                {registry[it.component_id]?.name || it.component_id} ({it.size})
              </span>
            ))}
          </div>
          {previewResult.skipped.length > 0 && (
            <div className="pt-1 space-y-1">
              {previewResult.skipped.map((sk) => (
                <div key={sk.id} className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--primary)]" />
                  <span>
                    Skipped <strong>{sk.name}</strong>: {sk.reason}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApplyPreset(selectedId, previewResult.layout);
              onClose();
            }}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Apply to Draft</span>
          </button>
        </div>
    </AnimatedOverlay>
  );
};
