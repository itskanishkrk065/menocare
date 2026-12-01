import React, { useState, useEffect } from 'react';
import { X, Info } from 'lucide-react';
import type {
  DashboardComponentConfig,
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardComponentView,
  DashboardLayoutItem,
  DashboardRegistryEntry,
} from '../types';
import type { SymptomRankingItem } from '../../types/patientOverview';
import type { ComponentVisibilityRule } from '../../types/personalisation';
import { DASHBOARD_STRINGS } from '../dashboardStrings';

interface ComponentSettingsModalProps {
  item: DashboardLayoutItem | null;
  entry: DashboardRegistryEntry | null;
  symptoms: SymptomRankingItem[];
  visibilityRule?: ComponentVisibilityRule;
  isProtected?: boolean;
  onClose: () => void;
  onSave: (
    instanceId: string,
    view: DashboardComponentView,
    config: DashboardComponentConfig,
    visibilityRule?: ComponentVisibilityRule,
    orientation?: DashboardComponentOrientation,
    size?: DashboardComponentSize
  ) => void;
}

export const ComponentSettingsModal: React.FC<ComponentSettingsModalProps> = ({
  item,
  entry,
  symptoms,
  visibilityRule = 'always',
  isProtected = false,
  onClose,
  onSave,
}) => {
  const [view, setView] = useState<DashboardComponentView>(item?.view || 'chart');
  const [config, setConfig] = useState<DashboardComponentConfig>(item?.config || {});
  const [visibility, setVisibility] = useState<ComponentVisibilityRule>(visibilityRule);
  const [orientation, setOrientation] = useState<DashboardComponentOrientation>(
    item?.orientation || entry?.defaultOrientation || 'horizontal'
  );
  const [size, setSize] = useState<DashboardComponentSize>(item?.size || 'M');

  useEffect(() => {
    if (item) {
      setView(item.view);
      setConfig(item.config || {});
      setVisibility(visibilityRule);
      setOrientation(item.orientation || entry?.defaultOrientation || 'horizontal');
      setSize(item.size);
    }
  }, [item, visibilityRule, entry]);

  if (!item || !entry) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Settings for ${entry.name}`}
    >
      <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-5 max-w-md w-full space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            {entry.name} Settings
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* 2D Orientation & Size */}
          <div className="p-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Layout Footprint</span>
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                {orientation === 'horizontal'
                  ? size === 'S'
                    ? '4 cols · Wide compact'
                    : size === 'M'
                    ? '6 cols · Wide balanced'
                    : '12 cols · Full width'
                  : size === 'S'
                  ? '3 cols · Tall narrow'
                  : size === 'M'
                  ? '4 cols · Tall medium'
                  : '6 cols · Tall large'}
              </span>
            </div>
            {(entry.supportedOrientations ?? ['horizontal', 'vertical']).length > 1 && (
              <div className="grid grid-cols-2 gap-2">
                {(['horizontal', 'vertical'] as const).map((ori) => (
                  <button
                    key={ori}
                    type="button"
                    aria-pressed={orientation === ori}
                    onClick={() => setOrientation(ori)}
                    className={`h-9 rounded-xl border text-xs font-semibold capitalize ${
                      orientation === ori
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                    }`}
                  >
                    {ori}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {entry.supportedSizes.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={size === sz}
                  onClick={() => setSize(sz)}
                  className={`h-9 rounded-xl border text-xs font-semibold ${
                    size === sz
                      ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                      : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                  }`}
                >
                  {sz === 'S' ? 'Small' : sz === 'M' ? 'Medium' : 'Large'}
                </button>
              ))}
            </div>
          </div>

          {entry.supportedViews.length > 1 && (
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-primary)] block">
                Default view
              </span>
              <div className="grid grid-cols-2 gap-2">
                {entry.supportedViews.map((vw) => (
                  <button
                    key={vw}
                    type="button"
                    onClick={() => setView(vw)}
                    className={`h-10 rounded-xl border text-xs font-semibold ${
                      view === vw
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)]'
                    }`}
                  >
                    {vw === 'chart' ? 'Chart' : 'Summary'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {entry.id === 'symptom_trends' && (
            <>
              <div className="space-y-1">
                <label htmlFor="cfg-symptom" className="text-xs font-semibold text-[var(--text-primary)] block">
                  Symptom to display
                </label>
                <select
                  id="cfg-symptom"
                  value={config.symptom_code || ''}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, symptom_code: e.target.value || null }))
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">Overall Daily Symptom Score (0–24)</option>
                  {symptoms.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="cfg-period" className="text-xs font-semibold text-[var(--text-primary)] block">
                  Reporting period
                </label>
                <select
                  id="cfg-period"
                  value={config.period || ''}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      period: e.target.value ? (Number(e.target.value) as 7 | 30 | 60 | 90) : undefined,
                    }))
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">Follow global dashboard period</option>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="60">60 days</option>
                  <option value="90">90 days</option>
                </select>
              </div>
            </>
          )}

          {entry.id === 'symptom_comparison' && (
            <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={config.show_comparison !== false}
                onChange={(e) => setConfig((c) => ({ ...c, show_comparison: e.target.checked }))}
              />
              <span>Show previous-period change chips</span>
            </label>
          )}

          {entry.id === 'appointments_insights' && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--text-primary)] block">
                Visible sub-sections
              </span>
              <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_appointments !== false}
                  onChange={(e) => setConfig((c) => ({ ...c, show_appointments: e.target.checked }))}
                />
                <span>Next appointment</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_questions !== false}
                  onChange={(e) => setConfig((c) => ({ ...c, show_questions: e.target.checked }))}
                />
                <span>Doctor questions count</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_insights !== false}
                  onChange={(e) => setConfig((c) => ({ ...c, show_insights: e.target.checked }))}
                />
                <span>Saved insights count</span>
              </label>
            </div>
          )}

          {/* Information Density */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-primary)] block">
              Information density
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(['concise', 'detailed'] as const).map((lvl) => {
                const active = (config.detail_level || 'concise') === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, detail_level: lvl }))}
                    className={`h-9 rounded-xl border text-xs font-semibold capitalize ${
                      active
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--page-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                    }`}
                  >
                    {lvl === 'concise' ? 'Compact' : 'Detailed'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Visibility Behaviour */}
          {!isProtected && (
            <div className="space-y-1">
              <label htmlFor="cfg-visibility" className="text-xs font-semibold text-[var(--text-primary)] block">
                Visibility rule
              </label>
              <select
                id="cfg-visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as ComponentVisibilityRule)}
                className="w-full h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
              >
                <option value="always">Always show</option>
                <option value="relevant">Show when relevant</option>
                <option value="collapsed">Collapse by default</option>
                <option value="hidden">Hide</option>
              </select>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex items-start gap-2 text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{DASHBOARD_STRINGS.common.caveatText}</span>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(item.instance_id, view, config, isProtected ? 'always' : visibility, orientation, size);
              onClose();
            }}
            className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
};
