import React from 'react';
import {
  GripVertical,
  Trash2,
  Settings,
} from 'lucide-react';
import type {
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardLayoutItem,
  DashboardRegistryEntry,
} from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';

interface ComponentWrapperProps {
  entry: DashboardRegistryEntry;
  item: DashboardLayoutItem;
  editMode: boolean;
  isFirstFixed?: boolean;
  dragHandleProps?: Record<string, any>;
  onChangeSize: (size: DashboardComponentSize) => void;
  onChangeOrientation?: (orientation: DashboardComponentOrientation) => void;
  onRemove: () => void;
  onOpenSettings: () => void;
  children: React.ReactNode;
}

export const SIZE_COL_SPAN: Record<DashboardComponentSize, string> = {
  S: 'col-span-12 md:col-span-6 lg:col-span-4',
  M: 'col-span-12 md:col-span-6 lg:col-span-6',
  L: 'col-span-12',
};

export const VERTICAL_SIZE_COL_SPAN: Record<DashboardComponentSize, string> = {
  S: 'col-span-12 md:col-span-6 lg:col-span-3',
  M: 'col-span-12 md:col-span-6 lg:col-span-4',
  L: 'col-span-12 md:col-span-6 lg:col-span-6',
};

export function getGridSpanClass(
  size: DashboardComponentSize,
  orientation: DashboardComponentOrientation = 'horizontal'
): string {
  return orientation === 'vertical'
    ? VERTICAL_SIZE_COL_SPAN[size]
    : SIZE_COL_SPAN[size];
}

export const ComponentWrapper: React.FC<ComponentWrapperProps> = ({
  entry,
  item,
  editMode,
  isFirstFixed = false,
  dragHandleProps,
  onChangeSize,
  onChangeOrientation,
  onRemove,
  onOpenSettings,
  children,
}) => {
  if (!editMode) {
    return <div className="w-full">{children}</div>;
  }

  const stopDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className={`relative w-full rounded-2xl ring-2 ring-[var(--primary)]/50 transition-shadow ${
        !isFirstFixed ? 'cursor-grab active:cursor-grabbing hover:ring-[var(--primary)]' : ''
      }`}
      {...(!isFirstFixed ? dragHandleProps || {} : {})}
    >
      {/* Floating Edit Mode Toolbar (zero height shift between Edit, Preview, and Saved modes) */}
      <div
        className="absolute top-2 right-2 z-20 flex items-center gap-1 rounded-xl bg-[var(--card-bg)]/95 backdrop-blur-sm border border-[var(--card-border)] px-2 py-1 shadow-sm"
        onPointerDown={stopDrag}
      >
        {!isFirstFixed && (
          <GripVertical className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
        )}
        {entry.required && (
          <span className="px-1.5 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[10px] font-semibold shrink-0">
            {DASHBOARD_STRINGS.editor.mandatoryBadge}
          </span>
        )}
        {entry.supportedSizes.length > 1 && (
          <div className="inline-flex rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] p-0.5">
            {entry.supportedSizes.map((sz) => (
              <button
                key={sz}
                type="button"
                aria-label={`Set ${entry.name} size to ${sz}`}
                aria-pressed={item.size === sz}
                onClick={() => onChangeSize(sz)}
                className={`h-6 min-w-[24px] px-1.5 rounded-md text-[11px] font-semibold ${
                  item.size === sz
                    ? 'bg-[var(--primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        )}

        {onChangeOrientation && (entry.supportedOrientations ?? ['horizontal', 'vertical']).length > 1 && (
          <button
            type="button"
            aria-label={`Switch ${entry.name} orientation (currently ${item.orientation || 'horizontal'})`}
            aria-pressed={(item.orientation || 'horizontal') === 'vertical'}
            onClick={() =>
              onChangeOrientation(
                (item.orientation || 'horizontal') === 'horizontal' ? 'vertical' : 'horizontal'
              )
            }
            className={`h-7 px-2 rounded-lg border text-[11px] font-semibold ${
              (item.orientation || 'horizontal') === 'vertical'
                ? 'bg-[var(--sage-fill)] border-[var(--primary)] text-[var(--sage-text)]'
                : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Toggle Horizontal (H) or Vertical (V) layout"
          >
            {(item.orientation || 'horizontal') === 'vertical' ? 'V' : 'H'}
          </button>
        )}

        <button
          type="button"
          aria-label={`Configure ${entry.name}`}
          onClick={onOpenSettings}
          className="h-7 w-7 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {!entry.required && (
          <button
            type="button"
            aria-label={`Remove ${entry.name}`}
            onClick={onRemove}
            className="h-7 w-7 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-error"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className={editMode && !isFirstFixed ? 'pointer-events-none select-none' : ''}>
        {children}
      </div>
    </div>
  );
};
