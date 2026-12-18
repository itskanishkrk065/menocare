import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GripVertical,
  Palette,
  Sparkles,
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
import {
  getColSpanClassForUnits,
  getEffectiveWidthUnits,
  getResizeConstraint,
  heightUnitsToPx,
  type ResizeDirection,
} from '../resizeConfig';
import {
  AdaptiveDimensionsContext,
  buildAdaptiveDimensions,
  getFallbackDimensions,
} from '../contentAdaptation';
import { getAppearanceContainerStyle } from '../componentAppearance';

interface ComponentWrapperProps {
  entry: DashboardRegistryEntry;
  item: DashboardLayoutItem;
  editMode: boolean;
  isFirstFixed?: boolean;
  isSelected?: boolean;
  isResizing?: boolean;
  liveHeightPx?: number;
  liveDimensionsLabel?: string | null;
  dragHandleProps?: Record<string, any>;
  onSelect?: () => void;
  onChangeSize: (size: DashboardComponentSize) => void;
  onChangeOrientation?: (orientation: DashboardComponentOrientation) => void;
  onRemove: () => void;
  onOpenSettings: () => void;
  onOpenAppearance?: () => void;
  onResizeStart?: (e: React.PointerEvent, direction: ResizeDirection) => void;
  onKeyboardResize?: (dwUnits: number, dhUnits: number) => void;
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
  orientation: DashboardComponentOrientation = 'horizontal',
  widthUnits?: number
): string {
  if (typeof widthUnits === 'number' && Number.isFinite(widthUnits)) {
    return getColSpanClassForUnits(widthUnits);
  }
  return orientation === 'vertical'
    ? VERTICAL_SIZE_COL_SPAN[size]
    : SIZE_COL_SPAN[size];
}

const HANDLE_META: Record<
  ResizeDirection,
  { label: string; className: string; isCorner: boolean }
> = {
  n: {
    label: 'Resize top edge',
    className:
      'top-0 left-4 right-4 h-3 -translate-y-1/2 cursor-ns-resize flex items-center justify-center',
    isCorner: false,
  },
  s: {
    label: 'Resize bottom edge',
    className:
      'bottom-0 left-4 right-4 h-3 translate-y-1/2 cursor-ns-resize flex items-center justify-center',
    isCorner: false,
  },
  e: {
    label: 'Resize right edge',
    className:
      'right-0 top-4 bottom-4 w-3 translate-x-1/2 cursor-ew-resize flex items-center justify-center',
    isCorner: false,
  },
  w: {
    label: 'Resize left edge',
    className:
      'left-0 top-4 bottom-4 w-3 -translate-x-1/2 cursor-ew-resize flex items-center justify-center',
    isCorner: false,
  },
  nw: {
    label: 'Resize top-left corner',
    className: 'top-0 left-0 w-5 h-5 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize flex items-center justify-center',
    isCorner: true,
  },
  ne: {
    label: 'Resize top-right corner',
    className: 'top-0 right-0 w-5 h-5 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize flex items-center justify-center',
    isCorner: true,
  },
  sw: {
    label: 'Resize bottom-left corner',
    className: 'bottom-0 left-0 w-5 h-5 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize flex items-center justify-center',
    isCorner: true,
  },
  se: {
    label: 'Resize bottom-right corner',
    className: 'bottom-0 right-0 w-5 h-5 translate-x-1/2 translate-y-1/2 cursor-nwse-resize flex items-center justify-center',
    isCorner: true,
  },
};

export const ComponentWrapper: React.FC<ComponentWrapperProps> = ({
  entry,
  item,
  editMode,
  isFirstFixed = false,
  isSelected = false,
  isResizing = false,
  liveHeightPx,
  liveDimensionsLabel,
  dragHandleProps,
  onSelect,
  onChangeSize,
  onChangeOrientation,
  onRemove,
  onOpenSettings,
  onOpenAppearance,
  onResizeStart,
  onKeyboardResize,
  children,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number } | null>(null);

  const customMinHeightPx =
    typeof liveHeightPx === 'number' && Number.isFinite(liveHeightPx)
      ? Math.round(liveHeightPx)
      : typeof item.height_units === 'number' && Number.isFinite(item.height_units)
        ? heightUnitsToPx(item.height_units)
        : undefined;

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w <= 0 || h <= 0) return;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setBoxSize((prev) => {
          if (prev && Math.abs(prev.w - w) < 6 && Math.abs(prev.h - h) < 6) {
            return prev;
          }
          return { w, h };
        });
      });
    });
    ro.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const adaptiveDims = useMemo(() => {
    if (boxSize) {
      return buildAdaptiveDimensions(
        boxSize.w,
        customMinHeightPx ? Math.max(boxSize.h, customMinHeightPx) : boxSize.h,
        item
      );
    }
    return getFallbackDimensions(item);
  }, [boxSize, customMinHeightPx, item]);

  const appearanceStyle = useMemo(
    () => getAppearanceContainerStyle(item.config?.appearance),
    [item.config?.appearance]
  );
  const isHighlighted = Boolean(item.config?.appearance?.highlight);

  const stretchedChildren = (
    <AdaptiveDimensionsContext.Provider value={adaptiveDims}>
      <div
        className={`w-full flex-1 flex flex-col [&>*]:flex-1 ${
          editMode && !isFirstFixed ? 'pointer-events-none select-none' : ''
        }`}
      >
        {children}
      </div>
    </AdaptiveDimensionsContext.Provider>
  );

  if (!editMode) {
    return (
      <div
        ref={hostRef}
        className="relative w-full flex flex-col"
        style={{
          ...appearanceStyle,
          ...(customMinHeightPx ? { minHeight: `${customMinHeightPx}px` } : {}),
        }}
      >
        {isHighlighted && (
          <span className="absolute -top-2.5 left-4 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[10px] font-semibold shadow-sm pointer-events-none">
            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Highlighted</span>
          </span>
        )}
        {stretchedChildren}
      </div>
    );
  }

  const constraint = getResizeConstraint(item.component_id);
  const canResize = Boolean(onResizeStart) && constraint.resizable && constraint.directions.length > 0;
  const widthUnits = getEffectiveWidthUnits(item);

  const stopDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!canResize || !onKeyboardResize || !e.shiftKey) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onKeyboardResize(1, 0);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onKeyboardResize(-1, 0);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onKeyboardResize(0, 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onKeyboardResize(0, -1);
    }
  };

  return (
    <div
      ref={hostRef}
      tabIndex={canResize ? 0 : undefined}
      onKeyDown={handleKeyDown}
      onClick={() => onSelect?.()}
      aria-label={`${entry.name} widget (${widthUnits} of 12 columns${
        item.size_preset === 'custom' ? ', custom size' : ''
      }). Press Shift plus arrow keys to resize.`}
      className={`group relative w-full flex flex-col rounded-2xl transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
        isSelected || isResizing
          ? 'ring-2 ring-[var(--primary)] shadow-warm-md'
          : 'ring-1 ring-[var(--primary)]/45 hover:ring-2 hover:ring-[var(--primary)]'
      } ${!isFirstFixed ? 'cursor-grab active:cursor-grabbing' : ''}`}
      style={{
        ...appearanceStyle,
        ...(customMinHeightPx ? { minHeight: `${customMinHeightPx}px` } : {}),
      }}
      {...(!isFirstFixed ? dragHandleProps || {} : {})}
    >
      {/* Floating Edit Mode Toolbar */}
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
        {item.size_preset === 'custom' && (
          <span
            className="px-1.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[10px] font-semibold shrink-0"
            title="Custom resized dimensions"
          >
            Custom
          </span>
        )}
        {entry.supportedSizes.length > 1 && (
          <div className="inline-flex rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] p-0.5">
            {entry.supportedSizes.map((sz) => (
              <button
                key={sz}
                type="button"
                aria-label={`Set ${entry.name} size to ${sz}`}
                aria-pressed={item.size === sz && item.size_preset !== 'custom'}
                onClick={() => onChangeSize(sz)}
                className={`h-6 min-w-[24px] px-1.5 rounded-md text-[11px] font-semibold ${
                  item.size === sz && item.size_preset !== 'custom'
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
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

        {onOpenAppearance && (
          <button
            type="button"
            aria-label={`Style ${entry.name}`}
            title="Customise highlight, border, radius & shadow"
            onClick={onOpenAppearance}
            className={`h-7 w-7 rounded-lg border flex items-center justify-center ${
              isHighlighted
                ? 'bg-[var(--accent-soft)] border-[var(--primary)] text-[var(--primary)]'
                : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" aria-hidden="true" />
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

      {/* Live dimension pill during active resize or keyboard selection */}
      {(isResizing || isSelected) && liveDimensionsLabel && (
        <div
          aria-live="polite"
          className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded-md bg-[var(--primary)] text-[var(--text-on-accent)] text-[10px] font-semibold shadow-sm pointer-events-none"
        >
          {liveDimensionsLabel}
        </div>
      )}

      {/* 8-Direction Resize Handles (Edges + Corners) */}
      {canResize &&
        constraint.directions.map((dir) => {
          const meta = HANDLE_META[dir];
          return (
            <button
              key={dir}
              type="button"
              tabIndex={-1}
              data-resize-handle={dir}
              aria-label={`${meta.label} for ${entry.name}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onSelect?.();
                onResizeStart?.(e, dir);
              }}
              className={`hidden md:flex absolute z-30 touch-none select-none transition-opacity ${
                isSelected || isResizing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              } ${meta.className}`}
            >
              {meta.isCorner ? (
                <span className="w-3 h-3 rounded-full bg-[var(--card-bg)] border-2 border-[var(--primary)] shadow-sm" />
              ) : (
                <span
                  className={`rounded-full bg-[var(--primary)]/80 ${
                    dir === 'n' || dir === 's' ? 'w-8 h-1' : 'w-1 h-8'
                  }`}
                />
              )}
            </button>
          );
        })}

      <div className="pt-8 flex-1 min-h-0 flex flex-col">
        {stretchedChildren}
      </div>
    </div>
  );
};
