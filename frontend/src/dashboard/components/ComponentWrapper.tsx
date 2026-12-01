import React, { useState } from 'react';
import {
  Info,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Trash2,
  Settings,
} from 'lucide-react';
import type {
  DashboardComponentSize,
  DashboardComponentView,
  DashboardLayoutItem,
  DashboardRegistryEntry,
} from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';

interface ComponentWrapperProps {
  entry: DashboardRegistryEntry;
  item: DashboardLayoutItem;
  editMode: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isFirstFixed?: boolean;
  dragHandleProps?: Record<string, any>;
  onChangeView: (view: DashboardComponentView) => void;
  onChangeSize: (size: DashboardComponentSize) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onOpenSettings: () => void;
  children: React.ReactNode;
}

export const SIZE_COL_SPAN: Record<DashboardComponentSize, string> = {
  S: 'col-span-12 md:col-span-6 lg:col-span-4',
  M: 'col-span-12 md:col-span-6 lg:col-span-6',
  L: 'col-span-12',
};

export const ComponentWrapper: React.FC<ComponentWrapperProps> = ({
  entry,
  item,
  editMode,
  canMoveUp,
  canMoveDown,
  isFirstFixed = false,
  dragHandleProps,
  onChangeView,
  onChangeSize,
  onMoveUp,
  onMoveDown,
  onRemove,
  onOpenSettings,
  children,
}) => {
  const [showCaveat, setShowCaveat] = useState(false);

  // Greeting is fixed at the very top without a card chrome wrapper in normal mode
  if (isFirstFixed && !editMode) {
    return <div className={SIZE_COL_SPAN[item.size]}>{children}</div>;
  }

  return (
    <div
      className={`${SIZE_COL_SPAN[item.size]} relative transition-all ${
        editMode
          ? 'rounded-2xl ring-2 ring-[var(--primary)]/50 p-2 bg-[var(--page-bg)]/40'
          : ''
      }`}
    >
      {/* Edit Mode Toolbar */}
      {editMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--card-border)]">
          <div className="flex items-center gap-1.5 min-w-0">
            {!isFirstFixed && (
              <button
                type="button"
                aria-label={`Drag ${entry.name}`}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] cursor-grab active:cursor-grabbing"
                {...(dragHandleProps || {})}
              >
                <GripVertical className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {entry.name}
            </span>
            {entry.required && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[11px] font-semibold">
                {DASHBOARD_STRINGS.editor.mandatoryBadge}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {/* Size selector */}
            {entry.supportedSizes.length > 1 && (
              <div className="inline-flex rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] p-0.5">
                {entry.supportedSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    aria-label={`Set ${entry.name} size to ${sz}`}
                    aria-pressed={item.size === sz}
                    onClick={() => onChangeSize(sz)}
                    className={`min-h-[36px] min-w-[32px] px-2 rounded-lg text-xs font-semibold ${
                      item.size === sz
                        ? 'bg-[var(--primary)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            )}

            {/* Keyboard & mobile move buttons */}
            {!isFirstFixed && (
              <>
                <button
                  type="button"
                  disabled={!canMoveUp}
                  aria-label={`Move ${entry.name} up`}
                  onClick={onMoveUp}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-35"
                >
                  <ArrowUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  aria-label={`Move ${entry.name} down`}
                  onClick={onMoveDown}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-35"
                >
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              aria-label={`Configure ${entry.name}`}
              onClick={onOpenSettings}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>

            {!entry.required && (
              <button
                type="button"
                aria-label={`Remove ${entry.name}`}
                onClick={onRemove}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-error"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional View Toggle & Caveat bar for non-legacy modular cards */}
      {!isFirstFixed && entry.supportedViews.length > 1 && (
        <div className="flex items-center justify-end gap-2 mb-1.5">
          <div className="relative">
            <button
              type="button"
              aria-expanded={showCaveat}
              aria-label={`${DASHBOARD_STRINGS.common.caveatLabel}: ${entry.name}`}
              onClick={() => setShowCaveat((v) => !v)}
              className="min-h-[32px] px-2 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {showCaveat && (
              <div
                role="tooltip"
                className="absolute right-0 top-8 z-30 w-56 p-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-lg text-xs text-[var(--text-secondary)]"
              >
                {DASHBOARD_STRINGS.common.caveatText}
              </div>
            )}
          </div>

          <div
            role="group"
            aria-label={`${entry.name} view mode`}
            className="inline-flex rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] p-0.5"
          >
            {entry.supportedViews.map((vw) => (
              <button
                key={vw}
                type="button"
                aria-pressed={item.view === vw}
                onClick={() => onChangeView(vw)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  item.view === vw
                    ? 'bg-[var(--primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {vw === 'chart'
                  ? DASHBOARD_STRINGS.common.chartView
                  : DASHBOARD_STRINGS.common.summaryView}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>{children}</div>
    </div>
  );
};
