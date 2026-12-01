import React from 'react';
import {
  GripVertical,
  Trash2,
  Settings,
} from 'lucide-react';
import type {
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
  isFirstFixed = false,
  dragHandleProps,
  onChangeSize,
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
      className={`w-full rounded-2xl ring-2 ring-[var(--primary)]/50 p-2.5 bg-[var(--page-bg)]/50 transition-shadow ${
        !isFirstFixed ? 'cursor-grab active:cursor-grabbing hover:ring-[var(--primary)]' : ''
      }`}
      {...(!isFirstFixed ? dragHandleProps || {} : {})}
    >
      {/* Compact Edit Mode Toolbar (fits cleanly inside S, M, and L boxes) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2 border-b border-[var(--card-border)]">
        <div className="flex items-center gap-1.5 min-w-0">
          {!isFirstFixed && (
            <GripVertical className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
          )}
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
            {entry.name}
          </span>
          {entry.required && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[10px] font-semibold shrink-0">
              {DASHBOARD_STRINGS.editor.mandatoryBadge}
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onPointerDown={stopDrag}
        >
          {entry.supportedSizes.length > 1 && (
            <div className="inline-flex rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] p-0.5">
              {entry.supportedSizes.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-label={`Set ${entry.name} size to ${sz}`}
                  aria-pressed={item.size === sz}
                  onClick={() => onChangeSize(sz)}
                  className={`h-7 min-w-[26px] px-1.5 rounded-md text-xs font-semibold ${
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

          <button
            type="button"
            aria-label={`Configure ${entry.name}`}
            onClick={onOpenSettings}
            className="h-8 w-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          {!entry.required && (
            <button
              type="button"
              aria-label={`Remove ${entry.name}`}
              onClick={onRemove}
              className="h-8 w-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-error"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className={editMode && !isFirstFixed ? 'pointer-events-none select-none' : ''}>
        {children}
      </div>
    </div>
  );
};
