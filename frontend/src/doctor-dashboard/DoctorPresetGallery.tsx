import React, { useMemo, useState } from 'react';
import { Check, LayoutGrid, Sparkles } from 'lucide-react';
import { DepthCarousel, ModalShell, SegmentedControl } from '../components/shared';
import {
  DOCTOR_LAYOUT_PRESET_LIST,
  DOCTOR_LAYOUT_PRESETS,
  type DoctorLayoutPreset,
  type DoctorLayoutPresetId,
  type DoctorPresetCategory,
} from './DoctorDashboardRegistry';

export interface DoctorPresetGalleryProps {
  open: boolean;
  onClose: () => void;
  activePresetId: DoctorLayoutPresetId | null;
  switching?: boolean;
  onSelectPreset: (presetId: DoctorLayoutPresetId) => void;
}

type GalleryCategoryFilter = 'all' | DoctorPresetCategory;

const MiniBentoWireframe: React.FC<{
  preset: DoctorLayoutPreset;
  isActive: boolean;
}> = ({ preset, isActive }) => {
  const rowCount = preset.gridPreview.length;
  const [focalRow, focalCol] = preset.focalCell ?? [0, 0];

  return (
    <div
      aria-hidden="true"
      className={`rounded-2xl p-2.5 border transition-colors ${
        isActive
          ? 'bg-[var(--card-bg)] border-[var(--accent-border)]'
          : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] group-hover:border-[var(--border-subtle)]'
      }`}
    >
      <div className="space-y-1.5">
        {preset.gridPreview.map((row, rowIdx) => {
          const isSlimBanner =
            row.length === 1 &&
            row[0] === 12 &&
            rowIdx === 0 &&
            (preset.id === 'analytics_studio' || preset.id === 'executive_snapshot');
          const rowHeightClass = isSlimBanner
            ? 'h-3.5'
            : rowCount >= 4
            ? 'h-4'
            : 'h-[22px]';

          return (
            <div key={rowIdx} className="grid grid-cols-12 gap-1.5">
              {row.map((span, colIdx) => {
                const isFocal = rowIdx === focalRow && colIdx === focalCol;
                return (
                  <div
                    key={colIdx}
                    style={{ gridColumn: `span ${span} / span ${span}` }}
                    className={`${rowHeightClass} rounded-[6px] px-1.5 flex items-center gap-1 overflow-hidden transition-colors ${
                      isFocal
                        ? 'bg-[var(--primary)] shadow-warm-xs'
                        : 'bg-[var(--surface-secondary)] border border-[var(--border-hairline)]'
                    }`}
                  >
                    <span
                      className="h-1 rounded-full shrink-0"
                      style={{
                        width: span >= 7 ? '34%' : span >= 5 ? '44%' : '52%',
                        backgroundColor: isFocal
                          ? 'color-mix(in srgb, var(--text-on-accent) 62%, transparent)'
                          : 'color-mix(in srgb, var(--text-muted) 26%, transparent)',
                      }}
                    />
                    {span >= 6 && (
                      <span
                        className="h-1 rounded-full shrink-0"
                        style={{
                          width: '18%',
                          backgroundColor: isFocal
                            ? 'color-mix(in srgb, var(--text-on-accent) 32%, transparent)'
                            : 'color-mix(in srgb, var(--text-muted) 14%, transparent)',
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const DoctorPresetGallery: React.FC<DoctorPresetGalleryProps> = ({
  open,
  onClose,
  activePresetId,
  switching = false,
  onSelectPreset,
}) => {
  const [category, setCategory] = useState<GalleryCategoryFilter>('all');

  const counts = useMemo(() => {
    let core = 0;
    let clinical = 0;
    let operations = 0;
    for (const preset of DOCTOR_LAYOUT_PRESET_LIST) {
      if (preset.category === 'Core') core += 1;
      else if (preset.category === 'Clinical') clinical += 1;
      else operations += 1;
    }
    return {
      all: DOCTOR_LAYOUT_PRESET_LIST.length,
      core,
      clinical,
      operations,
    };
  }, []);

  const filteredPresets = useMemo(() => {
    if (category === 'all') return DOCTOR_LAYOUT_PRESET_LIST;
    return DOCTOR_LAYOUT_PRESET_LIST.filter((p) => p.category === category);
  }, [category]);

  const activePreset = activePresetId ? DOCTOR_LAYOUT_PRESETS[activePresetId] : null;

  const handleChoose = (presetId: DoctorLayoutPresetId) => {
    if (switching) return;
    onSelectPreset(presetId);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Dashboard Layout Presets"
      subtitle="Switch clinical workspace blueprints curated across all 27 practice widgets."
      icon={<LayoutGrid className="w-4 h-4" aria-hidden="true" />}
      maxWidthClassName="max-w-3xl"
      bodyClassName="p-5 sm:p-6 space-y-5"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>
              {activePreset ? (
                <>
                  Active preset:{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    {activePreset.name}
                  </strong>
                </>
              ) : (
                <strong className="font-semibold text-[var(--text-primary)]">
                  Custom layout active
                </strong>
              )}
              <span className="text-[var(--text-muted)]">
                {' '}
                · Customize further anytime with Edit Layout
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-hairline)] hover:border-[var(--border-subtle)] text-[12.5px] font-semibold text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            Done
          </button>
        </div>
      }
    >
      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<GalleryCategoryFilter>
          size="sm"
          ariaLabel="Filter dashboard presets by clinical category"
          value={category}
          onChange={setCategory}
          options={[
            { value: 'all', label: `All (${counts.all})` },
            { value: 'Core', label: 'Core', badge: counts.core },
            { value: 'Clinical', label: 'Clinical', badge: counts.clinical },
            { value: 'Operations', label: 'Operations', badge: counts.operations },
          ]}
        />
        <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
          Showing {filteredPresets.length} of {counts.all} layouts
        </span>
      </div>

      {/* Visual Blueprint Carousel with Depth */}
      <DepthCarousel>
        {filteredPresets.map((preset) => {
          const isActive = activePresetId === preset.id;
          const widgetCount = preset.gridPreview.reduce((sum, row) => sum + row.length, 0);

          return (
            <button
              key={preset.id}
              type="button"
              disabled={switching}
              aria-pressed={isActive}
              onClick={() => handleChoose(preset.id)}
              className={`w-[268px] h-full group text-left rounded-[22px] p-4 border transition-[background-color,border-color,box-shadow,transform] duration-150 flex flex-col justify-between gap-3.5 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] mc-press ${
                isActive
                  ? 'bg-[var(--accent-wash)] border-[var(--accent-border)] shadow-warm-sm'
                  : 'bg-[var(--card-bg)] border-[var(--border-hairline)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)] hover:shadow-warm-xs'
              }`}
            >
              <MiniBentoWireframe preset={preset} isActive={isActive} />

              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-sans text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-snug">
                        {preset.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--surface-secondary)] border border-[var(--border-hairline)] text-[10.5px] font-medium text-[var(--text-secondary)]">
                        {preset.category}
                      </span>
                    </div>
                  </div>

                  {isActive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[10.5px] font-semibold shrink-0">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>Active</span>
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--surface-secondary)] text-[var(--text-muted)] text-[10.5px] font-semibold tabular-nums shrink-0">
                      {widgetCount} widgets
                    </span>
                  )}
                </div>

                <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  {preset.tagline}
                </p>

                {isActive && (
                  <div className="pt-0.5 flex items-center justify-between text-[11px] text-[var(--primary)] font-medium tabular-nums">
                    <span>{widgetCount} widgets configured</span>
                    <span>Applied to canvas</span>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </DepthCarousel>
    </ModalShell>
  );
};
