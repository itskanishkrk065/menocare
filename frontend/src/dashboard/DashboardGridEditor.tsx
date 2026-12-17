import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  LayoutGrid,
  Move,
  Plus,
  Eye,
  Save,
  X,
  RotateCcw,
  Check,
  ClipboardCheck,
  Undo2,
  Redo2,
} from 'lucide-react';
import type {
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRegistryEntry,
  DashboardRuntimeContext,
} from './types';
import {
  DASHBOARD_COMPONENT_REGISTRY,
  getDefaultLayoutClient,
} from './DashboardComponentRegistry';
import { DASHBOARD_STRINGS } from './dashboardStrings';
import { ComponentWrapper, getGridSpanClass } from './components/ComponentWrapper';
import { ComponentLibraryPanel } from './components/ComponentLibraryPanel';
import { ComponentSettingsModal } from './components/ComponentSettingsModal';
import { ComponentAppearanceModal } from './components/ComponentAppearanceModal';
import { DashboardPresetModal } from './components/DashboardPresetModal';
import {
  getContextualPresentationNotices,
  isComponentVisibleForRule,
} from './dashboardPresets';
import {
  DEFAULT_EXPERIENCE_SETTINGS,
  type ComponentVisibilityRule,
  type DashboardPresetId,
  type ExperienceSettings,
} from '../types/personalisation';
import {
  getFreeWidthPct,
  getItemWidthPct,
  hasAnyOverlap,
  initializeFreePositions,
  resolveFreeReflow,
  resolveNonOverlappingPosition,
  type CanvasRect,
} from './freeCanvasLayout';
import {
  clampDimensions,
  getEffectiveWidthUnits,
  getResizeConstraint,
  snapXPctToColumn,
  GRID_COLUMNS,
  HEIGHT_UNIT_PX,
  heightUnitsToPx,
  presetToWidthUnits,
  pxToHeightUnits,
  widthUnitsToPct,
  type ResizeDirection,
} from './resizeConfig';

interface SortableCardProps {
  item: DashboardLayoutItem;
  entry: DashboardRegistryEntry;
  ctx: DashboardRuntimeContext;
  editMode: boolean;
  isFirstFixed: boolean;
  isSelected?: boolean;
  isResizing?: boolean;
  liveWidthUnits?: number;
  liveHeightPx?: number;
  liveDimensionsLabel?: string | null;
  registerCardRef?: (el: HTMLDivElement | null) => void;
  onSelect?: () => void;
  onChangeSize: (size: DashboardComponentSize) => void;
  onChangeOrientation?: (orientation: DashboardComponentOrientation) => void;
  onRemove: () => void;
  onOpenSettings: () => void;
  onOpenAppearance?: () => void;
  onResizeStart?: (e: React.PointerEvent, direction: ResizeDirection) => void;
  onKeyboardResize?: (dwUnits: number, dhUnits: number) => void;
}

const SortableDashboardCard: React.FC<SortableCardProps> = ({
  item,
  entry,
  ctx,
  editMode,
  isFirstFixed,
  isSelected,
  isResizing,
  liveWidthUnits,
  liveHeightPx,
  liveDimensionsLabel,
  registerCardRef,
  onSelect,
  onChangeSize,
  onChangeOrientation,
  onRemove,
  onOpenSettings,
  onOpenAppearance,
  onResizeStart,
  onKeyboardResize,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.instance_id, disabled: !editMode || isFirstFixed || isResizing });

  const setMergedRef = (el: HTMLDivElement | null) => {
    setNodeRef(el);
    registerCardRef?.(el);
  };

  const baseTranslate = CSS.Translate.toString(transform);
  const style: React.CSSProperties = {
    transform: isDragging
      ? `${baseTranslate ? `${baseTranslate} ` : ''}scale(1.025) rotate(0.75deg)`
      : baseTranslate,
    transition: isDragging ? 'box-shadow 180ms ease' : transition,
    opacity: isDragging ? 0.96 : 1,
    boxShadow: isDragging ? 'var(--mc-studio-shadow-hover)' : undefined,
    zIndex: isDragging ? 50 : isResizing ? 30 : undefined,
    minHeight: liveHeightPx ? `${liveHeightPx}px` : undefined,
  };

  return (
    <div
      ref={setMergedRef}
      style={style}
      data-orientation={item.orientation || 'horizontal'}
      className={getGridSpanClass(item.size, item.orientation, liveWidthUnits ?? item.width_units)}
    >
      <ComponentWrapper
        entry={entry}
        item={item}
        editMode={editMode}
        isFirstFixed={isFirstFixed}
        isSelected={isSelected}
        isResizing={isResizing}
        liveHeightPx={liveHeightPx}
        liveDimensionsLabel={liveDimensionsLabel}
        dragHandleProps={{ ...attributes, ...listeners }}
        onSelect={onSelect}
        onChangeSize={onChangeSize}
        onChangeOrientation={onChangeOrientation}
        onRemove={onRemove}
        onOpenSettings={onOpenSettings}
        onOpenAppearance={onOpenAppearance}
        onResizeStart={onResizeStart}
        onKeyboardResize={onKeyboardResize}
      >
        {entry.render(ctx, item, item.view)}
      </ComponentWrapper>
    </div>
  );
};

interface DashboardGridEditorProps {
  layout: DashboardLayout;
  ctx: DashboardRuntimeContext;
  registry?: Record<string, DashboardRegistryEntry>;
  defaultLayout?: DashboardLayout;
  libraryCategories?: { id: string; label: string }[];
  fixedTopCount?: number;
  hidePresets?: boolean;
  experienceSettings?: ExperienceSettings;
  onUpdateExperienceSettings?: (next: ExperienceSettings) => Promise<void>;
  onSaveLayout: (nextLayout: DashboardLayout) => Promise<void>;
  onResetLayout: () => Promise<DashboardLayout>;
  onQuickViewChange: (nextLayout: DashboardLayout) => Promise<void>;
}

export const DashboardGridEditor: React.FC<DashboardGridEditorProps> = ({
  layout,
  ctx,
  registry,
  defaultLayout,
  libraryCategories,
  fixedTopCount = 2,
  hidePresets = false,
  experienceSettings = DEFAULT_EXPERIENCE_SETTINGS,
  onUpdateExperienceSettings,
  onSaveLayout,
  onResetLayout,
  onQuickViewChange,
}) => {
  const activeRegistry = registry || DASHBOARD_COMPONENT_REGISTRY;
  const [editMode, setEditMode] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [draft, setDraft] = useState<DashboardLayout>(layout);
  const [undoStack, setUndoStack] = useState<DashboardLayout[]>([]);
  const [redoStack, setRedoStack] = useState<DashboardLayout[]>([]);
  const [draftPreset, setDraftPreset] = useState<DashboardPresetId>(
    experienceSettings.active_preset || 'complete'
  );
  const [draftVisibility, setDraftVisibility] = useState<Record<string, ComponentVisibilityRule>>(
    experienceSettings.visibility_rules || {}
  );
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isPresetOpen, setIsPresetOpen] = useState(false);
  const [settingsItemId, setSettingsItemId] = useState<string | null>(null);
  const [appearanceItemId, setAppearanceItemId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const draftRef = useRef<DashboardLayout>(draft);
  // Single source of truth for undo/redo history reads. Handlers compute the next state from these
  // refs *outside* of state-updater callbacks: React 18 StrictMode double-invokes updater functions,
  // and nested setState calls inside an updater would enqueue duplicate history entries.
  const undoStackRef = useRef<DashboardLayout[]>(undoStack);
  const redoStackRef = useRef<DashboardLayout[]>(redoStack);

  // Mirror committed state into the refs (kept in an effect so abandoned renders never leak ahead)
  useEffect(() => {
    undoStackRef.current = undoStack;
    redoStackRef.current = redoStack;
    draftRef.current = draft;
  }, [undoStack, redoStack, draft]);

  const commitDraft = (updater: (prev: DashboardLayout) => DashboardLayout) => {
    const prev = draftRef.current;
    const next = updater(prev);
    if (next === prev) return;
    const nextPast = [...undoStackRef.current.slice(-19), prev];
    undoStackRef.current = nextPast;
    redoStackRef.current = [];
    draftRef.current = next;
    setDraft(next);
    setUndoStack(nextPast);
    setRedoStack([]);
  };

  const handleUndo = () => {
    const past = undoStackRef.current;
    const future = redoStackRef.current;
    const present = draftRef.current;
    if (past.length === 0) return;

    const previous = past[past.length - 1];
    const nextPast = past.slice(0, -1);
    const nextFuture = [...future, present];

    // Advance the refs synchronously so two rapid undos in the same tick never replay the same step
    undoStackRef.current = nextPast;
    redoStackRef.current = nextFuture;
    draftRef.current = previous;

    setDraft(previous);
    setUndoStack(nextPast);
    setRedoStack(nextFuture);
  };

  const handleRedo = () => {
    const past = undoStackRef.current;
    const future = redoStackRef.current;
    const present = draftRef.current;
    if (future.length === 0) return;

    const nextLayout = future[future.length - 1];
    const nextFuture = future.slice(0, -1);
    const nextPast = [...past, present];

    undoStackRef.current = nextPast;
    redoStackRef.current = nextFuture;
    draftRef.current = nextLayout;

    setDraft(nextLayout);
    setUndoStack(nextPast);
    setRedoStack(nextFuture);
  };

  const hasUnsavedChanges =
    editMode &&
    (JSON.stringify(draft) !== JSON.stringify(layout) ||
      draftPreset !== (experienceSettings.active_preset || 'complete') ||
      JSON.stringify(draftVisibility) !== JSON.stringify(experienceSettings.visibility_rules || {}));

  const activeLayout = editMode ? draft : layout;
  const layoutMode: 'grid' | 'free' = activeLayout.layout_mode === 'free' ? 'free' : 'grid';
  const effectiveEditMode = editMode && !previewMode;

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const anchorHeightsRef = useRef<Record<string, number>>({});
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});
  const [canvasWidthPx, setCanvasWidthPx] = useState<number>(1120);
  const [freeDrag, setFreeDrag] = useState<{
    id: string;
    x: number;
    y: number;
    hasOverlap: boolean;
  } | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [liveResize, setLiveResize] = useState<{
    id: string;
    widthUnits: number;
    heightUnits: number;
    widthPct: number;
    heightPx: number;
    leftPct: number;
    topPx: number;
    label: string;
  } | null>(null);
  const resizeRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!editMode) {
      setSelectedItemId(null);
      setLiveResize(null);
      setFreeDrag(null);
      draftRef.current = layout;
      setDraft(layout);
    }
  }, [editMode, layout]);

  useEffect(() => {
    anchorHeightsRef.current = {};
  }, [layout, layoutMode, effectiveEditMode]);

  // Measure card heights and canvas/grid width accurately via functional state updater
  useEffect(() => {
    const updateMeasurements = () => {
      const containerEl = canvasRef.current || gridRef.current;
      if (containerEl && containerEl.offsetWidth > 0) {
        const w = Math.round(containerEl.getBoundingClientRect().width);
        setCanvasWidthPx((prev) => (prev === w ? prev : w));
      }
      setMeasuredHeights((prev) => {
        let changed = false;
        const next: Record<string, number> = { ...prev };
        for (const [id, el] of Object.entries(cardRefs.current)) {
          if (el) {
            const h = Math.round(el.getBoundingClientRect().height);
            if (h > 0) {
              if (!ctx.isOverviewLoading && !anchorHeightsRef.current[id]) {
                anchorHeightsRef.current[id] = h;
              }
              if (prev[id] !== h) {
                next[id] = h;
                changed = true;
              }
            }
          }
        }
        return changed ? next : prev;
      });
    };

    updateMeasurements();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateMeasurements);
    if (canvasRef.current) ro.observe(canvasRef.current);
    if (gridRef.current) ro.observe(gridRef.current);
    Object.values(cardRefs.current).forEach((el) => {
      if (el) ro.observe(el);
    });
    return () => ro.disconnect();
  }, [activeLayout.items, layoutMode, effectiveEditMode, ctx.isOverviewLoading]);

  const getCardHeight = (id: string) => measuredHeights[id] || cardRefs.current[id]?.offsetHeight || 200;

  // Dynamic delta-based reflow: live pinned reflow during drag/resize, zero overlap, zero edit-mode drift
  const resolvedFreePositions = useMemo(() => {
    if (layoutMode !== 'free') return {} as Record<string, { x: number; y: number }>;
    const liveOverrides: Record<
      string,
      { leftPct?: number; topPx?: number; widthPct?: number; heightPx?: number }
    > = {};
    if (liveResize) {
      liveOverrides[liveResize.id] = {
        leftPct: liveResize.leftPct,
        topPx: liveResize.topPx,
        widthPct: liveResize.widthPct,
        heightPx: liveResize.heightPx,
      };
    } else if (freeDrag) {
      liveOverrides[freeDrag.id] = {
        leftPct: freeDrag.x,
        topPx: freeDrag.y,
      };
    }
    return resolveFreeReflow({
      items: activeLayout.items.slice(fixedTopCount),
      measuredHeights,
      anchorHeights: anchorHeightsRef.current,
      containerWidthPx: canvasWidthPx,
      gapPx: 12,
      pinnedId: liveResize?.id || freeDrag?.id,
      skipAnchorShift: effectiveEditMode,
      liveOverrides: Object.keys(liveOverrides).length > 0 ? liveOverrides : undefined,
    });
  }, [activeLayout.items, fixedTopCount, layoutMode, measuredHeights, canvasWidthPx, liveResize, freeDrag, effectiveEditMode]);

  const getEffectiveFreePos = (item: DashboardLayoutItem): { x: number; y: number } => {
    const resolved = resolvedFreePositions[item.instance_id];
    if (resolved) return resolved;
    return {
      x: typeof item.x === 'number' ? item.x : 0,
      y: typeof item.y === 'number' ? item.y : 0,
    };
  };

  const getOtherRects = (items: DashboardLayoutItem[], excludeId: string): CanvasRect[] => {
    return items
      .slice(fixedTopCount)
      .filter((it) => it.instance_id !== excludeId)
      .map((it) => {
        const pos = getEffectiveFreePos(it);
        return {
          id: it.instance_id,
          leftPct: pos.x,
          widthPct: getItemWidthPct(it),
          topPx: pos.y,
          heightPx: getCardHeight(it.instance_id),
        };
      });
  };

  const handleResizeStart = (
    e: React.PointerEvent,
    item: DashboardLayoutItem,
    direction: ResizeDirection
  ) => {
    if (!effectiveEditMode || freeDrag) return;
    const constraint = getResizeConstraint(item.component_id);
    if (!constraint.resizable) return;

    const containerEl = layoutMode === 'free' ? canvasRef.current : gridRef.current;
    const containerW = Math.max(
      containerEl?.getBoundingClientRect().width || canvasWidthPx || 1120,
      320
    );
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const actualRect = cardRefs.current[item.instance_id]?.getBoundingClientRect();
    const origWidthUnits = getEffectiveWidthUnits(item);
    const fallbackWidthPct =
      layoutMode === 'free' ? getItemWidthPct(item) : widthUnitsToPct(origWidthUnits);
    const origWidthPx =
      actualRect && actualRect.width > 0
        ? actualRect.width
        : (fallbackWidthPct / 100) * containerW;
    const origHeightPx =
      actualRect && actualRect.height > 0
        ? actualRect.height
        : typeof item.height_units === 'number'
          ? heightUnitsToPx(item.height_units)
          : getCardHeight(item.instance_id);
    const effectivePos = getEffectiveFreePos(item);
    const origLeftPct = effectivePos.x;
    const origTopPx = effectivePos.y;

    const targetEl = e.currentTarget as HTMLElement | null;
    if (targetEl?.setPointerCapture) {
      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    const computeResize = (clientX: number, clientY: number) => {
      const dxPx = clientX - startClientX;
      const dyPx = clientY - startClientY;

      let nextWidthPx = origWidthPx;
      let nextLeftPct = origLeftPct;
      if (direction.includes('e')) {
        nextWidthPx = origWidthPx + dxPx;
      } else if (direction.includes('w')) {
        nextWidthPx = origWidthPx - dxPx;
      }

      const minWidthPx = (widthUnitsToPct(constraint.minWidthUnits) / 100) * containerW;
      const rightEdgeCapPx =
        layoutMode === 'free' && !direction.includes('w')
          ? ((100 - origLeftPct) / 100) * containerW
          : containerW;
      const maxWidthPx = Math.min(
        (widthUnitsToPct(constraint.maxWidthUnits) / 100) * containerW,
        rightEdgeCapPx
      );
      const clampedWidthPx = Math.max(minWidthPx, Math.min(maxWidthPx, nextWidthPx));

      if (direction.includes('w') && layoutMode === 'free') {
        const appliedDxPx = origWidthPx - clampedWidthPx;
        nextLeftPct = Math.max(0, origLeftPct + (appliedDxPx / containerW) * 100);
      }

      let nextHeightPx = origHeightPx;
      let nextTopPx = origTopPx;
      if (direction.includes('s')) {
        nextHeightPx = origHeightPx + dyPx;
      } else if (direction.includes('n')) {
        nextHeightPx = origHeightPx - dyPx;
      }

      const minHeightPx = heightUnitsToPx(constraint.minHeightUnits);
      const maxHeightPx = heightUnitsToPx(constraint.maxHeightUnits);
      const clampedHeightPx = Math.max(minHeightPx, Math.min(maxHeightPx, nextHeightPx));

      if (direction.includes('n') && layoutMode === 'free') {
        const appliedDyPx = origHeightPx - clampedHeightPx;
        nextTopPx = Math.max(0, origTopPx + appliedDyPx);
      }

      const rawWidthUnits = Math.round((clampedWidthPx / containerW) * GRID_COLUMNS);
      const rawHeightUnits = pxToHeightUnits(clampedHeightPx);
      const clamped = clampDimensions(item.component_id, rawWidthUnits, rawHeightUnits);

      // Always render smooth continuous dimensions during drag; quantize on pointerup
      const liveWidthPct = Number(Math.min(100, (clampedWidthPx / containerW) * 100).toFixed(2));
      const liveHeightPx = Math.round(clampedHeightPx);

      if (layoutMode === 'free') {
        nextLeftPct = Math.max(0, Math.min(100 - liveWidthPct, nextLeftPct));
      }

      return {
        id: item.instance_id,
        widthUnits: clamped.widthUnits,
        heightUnits: clamped.heightUnits,
        widthPct: liveWidthPct,
        heightPx: liveHeightPx,
        leftPct: Number(nextLeftPct.toFixed(2)),
        topPx: Math.round(nextTopPx),
        label: `${clamped.widthUnits}/${GRID_COLUMNS} cols · ${liveHeightPx}px`,
      };
    };

    const cleanup = () => {
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKeyCancel);
      if (targetEl?.releasePointerCapture) {
        try {
          if (targetEl.hasPointerCapture?.(e.pointerId)) {
            targetEl.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
      }
    };

    const onMove = (ev: PointerEvent) => {
      const next = computeResize(ev.clientX, ev.clientY);
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = requestAnimationFrame(() => {
        setLiveResize(next);
      });
    };

    const onCancel = () => {
      cleanup();
      setLiveResize(null);
    };

    const onKeyCancel = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onCancel();
      }
    };

    const onUp = (ev: PointerEvent) => {
      const final = computeResize(ev.clientX, ev.clientY);
      cleanup();
      setLiveResize(null);

      const finalHeightUnits = snapToGrid
        ? final.heightUnits
        : pxToHeightUnits(final.heightPx);
      const finalHeightPx = heightUnitsToPx(finalHeightUnits);
      anchorHeightsRef.current[item.instance_id] = finalHeightPx;

      if (layoutMode === 'free') {
        const finalWidthPct = widthUnitsToPct(final.widthUnits);
        const pinnedLeftPct = Math.max(0, Math.min(100 - finalWidthPct, final.leftPct));
        const pinnedTopPx = Math.max(0, final.topPx);

        commitDraft((prev) => {
          const updatedItems = prev.items.map((it) =>
            it.instance_id === item.instance_id
              ? {
                  ...it,
                  width_units: final.widthUnits,
                  height_units: finalHeightUnits,
                  size_preset: 'custom' as const,
                  x: pinnedLeftPct,
                  y: pinnedTopPx,
                }
              : it
          );
          // Push accompanying neighbours down rather than teleporting the resized widget
          const reflowed = resolveFreeReflow({
            items: updatedItems.slice(fixedTopCount),
            measuredHeights: { ...measuredHeights, [item.instance_id]: finalHeightPx },
            anchorHeights: anchorHeightsRef.current,
            containerWidthPx: containerW,
            gapPx: 12,
            pinnedId: item.instance_id,
          });
          return {
            ...prev,
            items: updatedItems.map((it, idx) =>
              idx >= fixedTopCount && reflowed[it.instance_id]
                ? { ...it, x: reflowed[it.instance_id].x, y: reflowed[it.instance_id].y }
                : it
            ),
          };
        });
      } else {
        commitDraft((prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.instance_id === item.instance_id
              ? {
                  ...it,
                  width_units: final.widthUnits,
                  height_units: finalHeightUnits,
                  size_preset: 'custom',
                }
              : it
          ),
        }));
      }
    };

    setLiveResize(computeResize(e.clientX, e.clientY));
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    window.addEventListener('keydown', onKeyCancel);
  };

  const handleKeyboardResize = (
    item: DashboardLayoutItem,
    dwUnits: number,
    dhUnits: number
  ) => {
    const curW = getEffectiveWidthUnits(item);
    const curH =
      typeof item.height_units === 'number'
        ? item.height_units
        : pxToHeightUnits(getCardHeight(item.instance_id));
    const clamped = clampDimensions(item.component_id, curW + dwUnits, curH + dhUnits);
    if (clamped.widthUnits === curW && clamped.heightUnits === curH) return;

    const finalHeightPx = heightUnitsToPx(clamped.heightUnits);
    anchorHeightsRef.current[item.instance_id] = finalHeightPx;

    if (layoutMode === 'free') {
      const containerW = canvasRef.current?.offsetWidth || canvasWidthPx || 1120;
      const finalWidthPct = widthUnitsToPct(clamped.widthUnits);
      const pinnedLeftPct = Math.max(
        0,
        Math.min(100 - finalWidthPct, typeof item.x === 'number' ? item.x : 0)
      );
      const pinnedTopPx = Math.max(0, typeof item.y === 'number' ? item.y : 0);
      commitDraft((prev) => {
        const updatedItems = prev.items.map((it) =>
          it.instance_id === item.instance_id
            ? {
                ...it,
                width_units: clamped.widthUnits,
                height_units: clamped.heightUnits,
                size_preset: 'custom' as const,
                x: pinnedLeftPct,
                y: pinnedTopPx,
              }
            : it
        );
        const reflowed = resolveFreeReflow({
          items: updatedItems.slice(fixedTopCount),
          measuredHeights: { ...measuredHeights, [item.instance_id]: finalHeightPx },
          anchorHeights: anchorHeightsRef.current,
          containerWidthPx: containerW,
          gapPx: 12,
          pinnedId: item.instance_id,
        });
        return {
          ...prev,
          items: updatedItems.map((it, idx) =>
            idx >= fixedTopCount && reflowed[it.instance_id]
              ? { ...it, x: reflowed[it.instance_id].x, y: reflowed[it.instance_id].y }
              : it
          ),
        };
      });
    } else {
      commitDraft((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.instance_id === item.instance_id
            ? {
                ...it,
                width_units: clamped.widthUnits,
                height_units: clamped.heightUnits,
                size_preset: 'custom',
              }
            : it
        ),
      }));
    }
  };

  const handleSetLayoutMode = (nextMode: 'grid' | 'free') => {
    if (nextMode === layoutMode) return;
    anchorHeightsRef.current = {};
    if (nextMode === 'free') {
      const currentHeights: Record<string, number> = {};
      draft.items.forEach((it) => {
        currentHeights[it.instance_id] = getCardHeight(it.instance_id);
      });
      const ordered = enforceProtectedOrder(draft.items);
      const measuredW =
        canvasRef.current?.offsetWidth || gridRef.current?.offsetWidth || canvasWidthPx;
      const initialized = initializeFreePositions(
        ordered,
        currentHeights,
        measuredW,
        12,
        fixedTopCount
      );
      commitDraft((prev) => ({
        ...prev,
        layout_mode: 'free',
        items: initialized,
      }));
    } else {
      commitDraft((prev) => ({
        ...prev,
        layout_mode: 'grid',
      }));
    }
  };

  const handleFreePointerDown = (e: React.PointerEvent, item: DashboardLayoutItem) => {
    if (!effectiveEditMode || layoutMode !== 'free' || liveResize) return;
    if (e.button !== 0) return;
    // Do not hijack clicks on interactive buttons/inputs/resize handles inside the card
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-resize-handle="true"]')) {
      return;
    }

    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const containerW = Math.max(canvasEl.getBoundingClientRect().width || canvasWidthPx || 1120, 320);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const { x: origX, y: origY } = getEffectiveFreePos(item);
    const widthPct = getItemWidthPct(item);
    const heightPx = getCardHeight(item.instance_id);
    const maxX = Math.max(0, 100 - widthPct);

    // Grab offset relative to canvas top-left so scrolling while dragging keeps widget glued to cursor
    const startCanvasRect = canvasEl.getBoundingClientRect();
    const grabOffsetXPx = startClientX - startCanvasRect.left - (origX / 100) * containerW;
    const grabOffsetYPx = startClientY - startCanvasRect.top - origY;

    const others = getOtherRects(draft.items, item.instance_id);
    let hasMoved = false;
    let dragRaf: number | null = null;
    let latestPos = { x: origX, y: origY, hasOverlap: false };

    const computeCandidate = (clientX: number, clientY: number) => {
      const liveRect = canvasEl.getBoundingClientRect();
      const liveW = Math.max(liveRect.width || containerW, 320);
      const rawLeftPx = clientX - liveRect.left - grabOffsetXPx;
      const rawTopPx = clientY - liveRect.top - grabOffsetYPx;
      const rawXPct = Math.max(0, Math.min(maxX, (rawLeftPx / liveW) * 100));
      const rawYPx = Math.max(0, rawTopPx);

      const candX = snapToGrid ? snapXPctToColumn(rawXPct, maxX) : Number(rawXPct.toFixed(2));
      const candY = snapToGrid ? Math.max(0, Math.round(rawYPx / 12) * 12) : Math.round(rawYPx);

      const overlap = hasAnyOverlap(
        { id: item.instance_id, leftPct: candX, widthPct, topPx: candY, heightPx },
        others,
        liveW,
        12
      );
      return { candX, candY, overlap, liveW };
    };

    const cleanup = () => {
      if (dragRaf !== null) {
        cancelAnimationFrame(dragRaf);
        dragRaf = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKeyDown);
    };

    const onCancel = () => {
      cleanup();
      setFreeDrag(null);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onCancel();
      }
    };

    const onMove = (ev: PointerEvent) => {
      const movedDist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
      if (!hasMoved && movedDist < 5) return;
      if (!hasMoved) {
        hasMoved = true;
        setSelectedItemId(item.instance_id);
      }
      ev.preventDefault();
      const { candX, candY, overlap } = computeCandidate(ev.clientX, ev.clientY);
      latestPos = { x: candX, y: candY, hasOverlap: overlap };
      if (dragRaf === null) {
        dragRaf = requestAnimationFrame(() => {
          dragRaf = null;
          setFreeDrag({
            id: item.instance_id,
            x: latestPos.x,
            y: latestPos.y,
            hasOverlap: latestPos.hasOverlap,
          });
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      cleanup();
      if (!hasMoved) {
        setFreeDrag(null);
        return;
      }
      const { candX, candY, liveW } = computeCandidate(ev.clientX, ev.clientY);
      // Pin dropped widget where the user placed it and smoothly reflow colliding neighbours downward
      const freeSlice = draft.items.slice(fixedTopCount).map((it) => {
        if (it.instance_id === item.instance_id) {
          return { ...it, x: candX, y: candY };
        }
        const eff = getEffectiveFreePos(it);
        return { ...it, x: eff.x, y: eff.y };
      });
      const reflowed = resolveFreeReflow({
        items: freeSlice,
        measuredHeights,
        anchorHeights: measuredHeights,
        containerWidthPx: liveW,
        gapPx: 12,
        pinnedId: item.instance_id,
        skipAnchorShift: true,
        liveOverrides: {
          [item.instance_id]: { leftPct: candX, topPx: candY },
        },
      });
      setFreeDrag(null);
      anchorHeightsRef.current = { ...measuredHeights };
      commitDraft((prev) => ({
        ...prev,
        items: prev.items.map((it, idx) => {
          if (idx < fixedTopCount) return it;
          const nextPos = reflowed[it.instance_id];
          if (!nextPos) return it;
          return {
            ...it,
            x: Number(nextPos.x.toFixed(2)),
            y: Math.round(nextPos.y),
          };
        }),
      }));
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    window.addEventListener('keydown', onKeyDown);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const enforceProtectedOrder = (items: DashboardLayoutItem[]): DashboardLayoutItem[] => {
    if (fixedTopCount <= 0) return items;
    const greeting = items.find((i) => i.component_id === 'greeting_today');
    const status = items.find((i) => i.component_id === 'current_health_status');
    const rest = items.filter(
      (i) => i.component_id !== 'greeting_today' && i.component_id !== 'current_health_status'
    );
    const out: DashboardLayoutItem[] = [];
    if (greeting) out.push(greeting);
    if (status) out.push(status);
    out.push(...rest);
    return out;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    commitDraft((prev) => {
      const oldIdx = prev.items.findIndex((i) => i.instance_id === active.id);
      const newIdx = prev.items.findIndex((i) => i.instance_id === over.id);
      if (oldIdx < fixedTopCount || newIdx < fixedTopCount) return prev;
      const moved = arrayMove(prev.items, oldIdx, newIdx);
      return { ...prev, items: enforceProtectedOrder(moved) };
    });
  };

  const handleMove = (idx: number, delta: -1 | 1) => {
    commitDraft((prev) => {
      const target = idx + delta;
      if (idx < fixedTopCount || target < fixedTopCount || target >= prev.items.length) return prev;
      const moved = arrayMove(prev.items, idx, target);
      return { ...prev, items: enforceProtectedOrder(moved) };
    });
  };

  const handleStartEdit = () => {
    const cloned = JSON.parse(JSON.stringify(layout)) as DashboardLayout;
    draftRef.current = cloned;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setDraft(cloned);
    setUndoStack([]);
    setRedoStack([]);
    setDraftPreset(experienceSettings.active_preset || 'complete');
    setDraftVisibility(experienceSettings.visibility_rules || {});
    setEditMode(true);
    setPreviewMode(false);
    setErrorMsg(null);
  };

  const handleCancel = () => {
    draftRef.current = layout;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setDraft(layout);
    setUndoStack([]);
    setRedoStack([]);
    setDraftPreset(experienceSettings.active_preset || 'complete');
    setDraftVisibility(experienceSettings.visibility_rules || {});
    setEditMode(false);
    setPreviewMode(false);
    setErrorMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const orderedItems = enforceProtectedOrder(draft.items);
      // Materialize currently rendered free-canvas positions so what the user sees is saved 1:1
      const bakedItems =
        draft.layout_mode === 'free'
          ? orderedItems.map((it, idx) => {
              if (idx < fixedTopCount) return it;
              const pos = resolvedFreePositions[it.instance_id];
              if (!pos) return it;
              return {
                ...it,
                x: Number(pos.x.toFixed(2)),
                y: Math.round(pos.y),
              };
            })
          : orderedItems;

      const normalized: DashboardLayout = {
        ...draft,
        layout_mode: draft.layout_mode === 'free' ? 'free' : 'grid',
        items: bakedItems,
      };
      await onSaveLayout(normalized);
      anchorHeightsRef.current = {};
      if (onUpdateExperienceSettings) {
        await onUpdateExperienceSettings({
          ...experienceSettings,
          active_preset: draftPreset,
          visibility_rules: draftVisibility,
        });
      }
      draftRef.current = normalized;
      undoStackRef.current = [];
      redoStackRef.current = [];
      setDraft(normalized);
      setUndoStack([]);
      setRedoStack([]);
      setEditMode(false);
      setPreviewMode(false);
      setStatusMsg(DASHBOARD_STRINGS.editor.savedSuccess);
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save dashboard layout.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const reset = await onResetLayout();
      draftRef.current = reset;
      undoStackRef.current = [];
      redoStackRef.current = [];
      setDraft(reset);
      setUndoStack([]);
      setRedoStack([]);
      setConfirmResetOpen(false);
      setEditMode(false);
      setPreviewMode(false);
      setStatusMsg(DASHBOARD_STRINGS.editor.restoredSuccess);
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not restore default layout.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddComponent = (entry: DashboardRegistryEntry) => {
    const instanceId = entry.multiInstance
      ? `${entry.id}_${Date.now().toString(36)}`
      : entry.id;
    const baseItem: DashboardLayoutItem = {
      instance_id: instanceId,
      component_id: entry.id,
      size: entry.defaultSize,
      view: entry.defaultView,
      config: { ...entry.defaultConfig },
    };
    // Routed through commitDraft so adding a widget is recorded in undo history
    commitDraft((prev) => {
      let nextItem = baseItem;
      if (prev.layout_mode === 'free') {
        const others = getOtherRects(prev.items, instanceId);
        const maxBottom = others.reduce((acc, o) => Math.max(acc, o.topPx + o.heightPx), 0);
        const resolved = resolveNonOverlappingPosition({
          candidateXPct: 0,
          candidateYPx: maxBottom > 0 ? maxBottom + 16 : 0,
          widthPct: getFreeWidthPct(baseItem.size, baseItem.orientation),
          heightPx: 220,
          others,
          containerWidthPx: canvasRef.current?.offsetWidth || canvasWidthPx,
          gapPx: 12,
        });
        nextItem = { ...baseItem, x: resolved.x, y: resolved.y };
      }
      return {
        ...prev,
        items: enforceProtectedOrder([...prev.items, nextItem]),
      };
    });
  };

  const settingsItem = settingsItemId
    ? activeLayout.items.find((i) => i.instance_id === settingsItemId) || null
    : null;
  const settingsEntry = settingsItem
    ? activeRegistry[settingsItem.component_id] || null
    : null;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {statusMsg && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--sage-fill)] text-[var(--sage-text)] text-xs font-semibold"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{statusMsg}</span>
            </span>
          )}
          {errorMsg && (
            <span
              role="alert"
              className="px-3 py-1.5 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] text-xs font-semibold"
            >
              {errorMsg}
            </span>
          )}
        </div>

        {!editMode ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartEdit}
              className="min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-[11px] bg-[var(--mc-surface)] border border-[var(--mc-border)] text-[12px] font-semibold text-[var(--mc-text)] hover:bg-[var(--mc-surface-secondary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              style={{ boxShadow: 'var(--mc-shadow-card)' }}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[var(--mc-forest)]" aria-hidden="true" />
              <span>{DASHBOARD_STRINGS.editor.editButton}</span>
            </button>
          </div>
        ) : (
          <div className="w-full rounded-2xl p-3 bg-[var(--sage-fill)] border border-[var(--accent-border)] flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {DASHBOARD_STRINGS.editor.bannerTitle}
                </span>
                {hasUnsavedChanges && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--butter-fill)] text-[var(--butter-text)] text-[10px] font-semibold">
                    Unsaved
                  </span>
                )}
              </div>
              <div className="text-xs text-[var(--text-secondary)] truncate">
                {layoutMode === 'free'
                  ? 'Drag cards or resize edges & corners (Shift+Arrows).'
                  : `${DASHBOARD_STRINGS.editor.bannerHint} Drag edges/corners or Shift+Arrows.`}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSnapToGrid((prev) => !prev)}
                aria-pressed={snapToGrid}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                  snapToGrid
                    ? 'bg-[var(--card-bg)] border-[var(--primary)] text-[var(--primary)]'
                    : 'bg-[var(--card-bg)] border-[var(--card-border)] text-[var(--text-secondary)]'
                }`}
                title="Toggle snapping to 12-column and 20px grid units while resizing"
              >
                <span>{snapToGrid ? 'Snap: On' : 'Snap: Off'}</span>
              </button>
              {!hidePresets && (
                <button
                  type="button"
                  onClick={() => setIsPresetOpen(true)}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>Presets</span>
                </button>
              )}
              <div className="inline-flex rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] p-0.5">
                <button
                  type="button"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  aria-label="Undo layout change"
                  className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  aria-label="Redo layout change"
                  className="min-h-[36px] min-w-[36px] px-2 rounded-lg text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div
                className="inline-flex rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] p-0.5"
                role="group"
                aria-label="Layout placement mode"
              >
                <button
                  type="button"
                  onClick={() => handleSetLayoutMode('grid')}
                  aria-pressed={layoutMode === 'grid'}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${layoutMode === 'grid'
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Snap to Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetLayoutMode('free')}
                  aria-pressed={layoutMode === 'free'}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${layoutMode === 'free'
                    ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  <Move className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Free Move</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsLibraryOpen(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{DASHBOARD_STRINGS.editor.addComponent}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode((v) => !v)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {previewMode
                    ? DASHBOARD_STRINGS.editor.exitPreview
                    : DASHBOARD_STRINGS.editor.preview}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{DASHBOARD_STRINGS.editor.cancel}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="min-h-[36px] px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {saving ? DASHBOARD_STRINGS.editor.saving : DASHBOARD_STRINGS.editor.save}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Context-Aware Presentation Strip (Stage 2) */}
      {!editMode && experienceSettings.context_aware_enabled !== false && (() => {
        const notices = getContextualPresentationNotices(ctx);
        if (notices.length === 0) return null;
        return (
          <div className="flex flex-wrap items-center gap-2">
            {notices.map((n) => (
              <div
                key={n.id}
                className="flex-1 min-w-[260px] rounded-xl px-3.5 py-2.5 bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-[var(--text-secondary)]">{n.text}</span>
                {n.actionLabel && n.actionTarget && (
                  <button
                    type="button"
                    onClick={() => ctx.onNextActionTrigger(n.actionTarget!)}
                    className="font-semibold text-[var(--primary)] hover:underline shrink-0"
                  >
                    {n.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        );
      })()}

      {/* Dashboard Layout: Free Move Canvas or 12-Column Responsive Grid */}
      {layoutMode === 'free' ? (
        <div className="space-y-4">
          {/* Protected Top Cards (always full width at top) */}
          {fixedTopCount > 0 && (
          <div className="space-y-4">
            {activeLayout.items.slice(0, fixedTopCount).map((item) => {
              const entry = activeRegistry[item.component_id];
              if (!entry) return null;
              return (
                <div key={item.instance_id} className="w-full">
                  <ComponentWrapper
                    entry={entry}
                    item={item}
                    editMode={effectiveEditMode}
                    isFirstFixed
                    onChangeSize={(sz) => {
                      const nextW = presetToWidthUnits(sz, item.orientation);
                      commitDraft((prev) => ({
                        ...prev,
                        items: prev.items.map((it) =>
                          it.instance_id === item.instance_id
                            ? { ...it, size: sz, size_preset: sz, width_units: nextW }
                            : it
                        ),
                      }));
                    }}
                    onRemove={() => { }}
                    onOpenSettings={() => setSettingsItemId(item.instance_id)}
                  >
                    {entry.render(ctx, item, item.view)}
                  </ComponentWrapper>
                </div>
              );
            })}
          </div>
          )}

          {/* Mobile fallback stack (< 768px) */}
          <div className="space-y-4 md:hidden">
            {activeLayout.items.slice(fixedTopCount).map((item) => {
              const entry = activeRegistry[item.component_id];
              if (!entry) return null;
              return (
                <div key={item.instance_id} className="w-full">
                  <ComponentWrapper
                    entry={entry}
                    item={item}
                    editMode={effectiveEditMode}
                    onChangeSize={(sz) => {
                      // Mobile fallback stack: commit through draft history so size changes are undoable
                      commitDraft((prev) => ({
                        ...prev,
                        items: prev.items.map((it) =>
                          it.instance_id === item.instance_id
                            ? { ...it, size: sz, size_preset: sz, width_units: presetToWidthUnits(sz, it.orientation) }
                            : it
                        ),
                      }));
                    }}
                    onRemove={() => {
                      if (entry.required) return;
                      commitDraft((prev) => ({
                        ...prev,
                        items: prev.items.filter((it) => it.instance_id !== item.instance_id),
                      }));
                    }}
                    onOpenSettings={() => setSettingsItemId(item.instance_id)}
                  >
                    {entry.render(ctx, item, item.view)}
                  </ComponentWrapper>
                </div>
              );
            })}
          </div>

          {/* Desktop Free-Move Non-Overlapping Canvas (>= 768px) */}
          {(() => {
            const freeItems = activeLayout.items.slice(fixedTopCount);
            const canvasBottom = freeItems.reduce((max, item) => {
              const isDraggingThis = freeDrag?.id === item.instance_id;
              const isResizingThis = liveResize?.id === item.instance_id;
              const pos = resolvedFreePositions[item.instance_id];
              const top = isDraggingThis
                ? freeDrag.y
                : isResizingThis
                  ? liveResize.topPx
                  : pos
                    ? pos.y
                    : typeof item.y === 'number'
                      ? item.y
                      : 0;
              const h = isResizingThis ? liveResize.heightPx : getCardHeight(item.instance_id);
              return Math.max(max, top + h);
            }, 400);

            return (
              <div
                ref={canvasRef}
                className="hidden md:block relative w-full transition-[min-height] duration-150"
                style={{ minHeight: `${Math.max(420, canvasBottom + 48)}px` }}
              >
                {freeItems.map((item) => {
                  const entry = activeRegistry[item.component_id];
                  if (!entry) return null;
                  const isDraggingThis = freeDrag?.id === item.instance_id;
                  const isResizingThis = liveResize?.id === item.instance_id;
                  const pos = resolvedFreePositions[item.instance_id];
                  const xPct = isDraggingThis
                    ? freeDrag.x
                    : isResizingThis
                      ? liveResize.leftPct
                      : pos
                        ? pos.x
                        : typeof item.x === 'number'
                          ? item.x
                          : 0;
                  const yPx = isDraggingThis
                    ? freeDrag.y
                    : isResizingThis
                      ? liveResize.topPx
                      : pos
                        ? pos.y
                        : typeof item.y === 'number'
                          ? item.y
                          : 0;
                  const widthPct = isResizingThis ? liveResize.widthPct : getItemWidthPct(item);
                  const liveMinHeightPx = isResizingThis
                    ? liveResize.heightPx
                    : typeof item.height_units === 'number'
                      ? heightUnitsToPx(item.height_units)
                      : undefined;
                  const dimLabel = isResizingThis
                    ? liveResize.label
                    : selectedItemId === item.instance_id
                      ? `${getEffectiveWidthUnits(item)}/${GRID_COLUMNS} cols · ${
                          typeof item.height_units === 'number'
                            ? `${heightUnitsToPx(item.height_units)}px`
                            : 'Auto height'
                        }`
                      : null;

                  return (
                    <div
                      key={item.instance_id}
                      ref={(el) => {
                        cardRefs.current[item.instance_id] = el;
                      }}
                      onPointerDown={(e) => handleFreePointerDown(e, item)}
                      style={{
                        left: `${xPct}%`,
                        top: `${yPx}px`,
                        width: `${widthPct}%`,
                        minHeight: liveMinHeightPx ? `${liveMinHeightPx}px` : undefined,
                        zIndex: isDraggingThis || isResizingThis ? 40 : 10,
                      }}
                      className={`absolute select-none ${effectiveEditMode ? 'touch-none cursor-grab active:cursor-grabbing' : ''} ${
                        isDraggingThis || Boolean(liveResize)
                          ? 'transition-none'
                          : 'transition-[left,top,width] duration-150 ease-out'
                      } ${isDraggingThis ? 'opacity-95 shadow-warm-lg ring-2 ring-[var(--ring-soft)] rounded-2xl' : ''}`}
                    >
                      {isDraggingThis && (
                        <div className="absolute -top-7 left-2 z-50 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)] text-[11px] font-semibold shadow-warm-sm">
                          {freeDrag?.hasOverlap ? 'Neighbours shifting to make space' : 'Drop to place here'}
                        </div>
                      )}
                      <ComponentWrapper
                        entry={entry}
                        item={item}
                        editMode={effectiveEditMode}
                        isSelected={selectedItemId === item.instance_id}
                        isResizing={isResizingThis}
                        liveHeightPx={isResizingThis ? liveResize.heightPx : undefined}
                        liveDimensionsLabel={dimLabel}
                        onSelect={() => setSelectedItemId(item.instance_id)}
                        onResizeStart={(e, dir) => handleResizeStart(e, item, dir)}
                        onKeyboardResize={(dw, dh) => handleKeyboardResize(item, dw, dh)}
                        onChangeSize={(sz) => {
                          const newWidthUnits = presetToWidthUnits(sz, item.orientation);
                          const newWidthPct = widthUnitsToPct(newWidthUnits);
                          const curPos = getEffectiveFreePos(item);
                          const clampedX = Number(Math.max(0, Math.min(100 - newWidthPct, curPos.x)).toFixed(2));
                          const freeSlice = draft.items.slice(fixedTopCount).map((it) => {
                            const eff = getEffectiveFreePos(it);
                            if (it.instance_id === item.instance_id) {
                              return { ...it, size: sz, width_units: newWidthUnits, size_preset: sz, x: clampedX, y: curPos.y };
                            }
                            return { ...it, x: eff.x, y: eff.y };
                          });
                          const reflowed = resolveFreeReflow({
                            items: freeSlice,
                            measuredHeights,
                            anchorHeights: measuredHeights,
                            containerWidthPx: canvasRef.current?.offsetWidth || canvasWidthPx,
                            gapPx: 12,
                            pinnedId: item.instance_id,
                            skipAnchorShift: true,
                            liveOverrides: {
                              [item.instance_id]: { leftPct: clampedX, topPx: curPos.y, widthPct: newWidthPct },
                            },
                          });
                          commitDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((it, idx) => {
                              if (idx < fixedTopCount) return it;
                              const nextPos = reflowed[it.instance_id];
                              const base =
                                it.instance_id === item.instance_id
                                  ? { ...it, size: sz, width_units: newWidthUnits, size_preset: sz }
                                  : it;
                              return nextPos
                                ? { ...base, x: Number(nextPos.x.toFixed(2)), y: Math.round(nextPos.y) }
                                : base;
                            }),
                          }));
                        }}
                        onChangeOrientation={(ori) => {
                          const newWidthUnits = presetToWidthUnits(item.size, ori);
                          const newWidthPct = widthUnitsToPct(newWidthUnits);
                          const curPos = getEffectiveFreePos(item);
                          const clampedX = Number(Math.max(0, Math.min(100 - newWidthPct, curPos.x)).toFixed(2));
                          const freeSlice = draft.items.slice(fixedTopCount).map((it) => {
                            const eff = getEffectiveFreePos(it);
                            if (it.instance_id === item.instance_id) {
                              return { ...it, orientation: ori, width_units: newWidthUnits, size_preset: it.size, x: clampedX, y: curPos.y };
                            }
                            return { ...it, x: eff.x, y: eff.y };
                          });
                          const reflowed = resolveFreeReflow({
                            items: freeSlice,
                            measuredHeights,
                            anchorHeights: measuredHeights,
                            containerWidthPx: canvasRef.current?.offsetWidth || canvasWidthPx,
                            gapPx: 12,
                            pinnedId: item.instance_id,
                            skipAnchorShift: true,
                            liveOverrides: {
                              [item.instance_id]: { leftPct: clampedX, topPx: curPos.y, widthPct: newWidthPct },
                            },
                          });
                          commitDraft((prev) => ({
                            ...prev,
                            items: prev.items.map((it, idx) => {
                              if (idx < fixedTopCount) return it;
                              const nextPos = reflowed[it.instance_id];
                              const base =
                                it.instance_id === item.instance_id
                                  ? { ...it, orientation: ori, width_units: newWidthUnits, size_preset: it.size }
                                  : it;
                              return nextPos
                                ? { ...base, x: Number(nextPos.x.toFixed(2)), y: Math.round(nextPos.y) }
                                : base;
                            }),
                          }));
                        }}
                        onRemove={() => {
                          if (entry.required) return;
                          commitDraft((prev) => ({
                            ...prev,
                            items: prev.items.filter((it) => it.instance_id !== item.instance_id),
                          }));
                        }}
                        onOpenSettings={() => setSettingsItemId(item.instance_id)}
                        onOpenAppearance={() => setAppearanceItemId(item.instance_id)}
                      >
                        {entry.render(ctx, item, item.view)}
                      </ComponentWrapper>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={activeLayout.items.map((i) => i.instance_id)}
            strategy={rectSortingStrategy}
          >
            <div ref={gridRef} className="grid grid-cols-12 grid-flow-dense gap-4 items-start">
              {activeLayout.items.map((item, itemIdx) => {
                const entry = activeRegistry[item.component_id];
                if (!entry) return null;
                const isProtectedTop =
                  fixedTopCount > 0 &&
                  (itemIdx < fixedTopCount ||
                    item.component_id === 'greeting_today' ||
                    item.component_id === 'current_health_status');
                const entryReq = Boolean(entry.required);
                const visRule = (editMode ? draftVisibility : experienceSettings.visibility_rules)?.[item.instance_id];
                const visCheck = isComponentVisibleForRule(item, visRule, ctx, isProtectedTop || entryReq);
                if (!effectiveEditMode && !visCheck.visible) return null;

                  const isResizingThis = liveResize?.id === item.instance_id;
                  const dimLabel = isResizingThis
                    ? liveResize.label
                    : selectedItemId === item.instance_id
                      ? `${getEffectiveWidthUnits(item)}/${GRID_COLUMNS} cols · ${
                          typeof item.height_units === 'number'
                            ? `${heightUnitsToPx(item.height_units)}px`
                            : 'Auto height'
                        }`
                      : null;

                  return (
                    <SortableDashboardCard
                      key={item.instance_id}
                      item={item}
                      entry={entry}
                      ctx={ctx}
                      editMode={effectiveEditMode}
                      isFirstFixed={isProtectedTop}
                      isSelected={selectedItemId === item.instance_id}
                      isResizing={isResizingThis}
                      liveWidthUnits={isResizingThis ? liveResize.widthUnits : undefined}
                      liveHeightPx={isResizingThis ? liveResize.heightPx : undefined}
                      liveDimensionsLabel={dimLabel}
                      registerCardRef={(el) => {
                        cardRefs.current[item.instance_id] = el;
                      }}
                      onSelect={() => setSelectedItemId(item.instance_id)}
                      onResizeStart={(e, dir) => handleResizeStart(e, item, dir)}
                      onKeyboardResize={(dw, dh) => handleKeyboardResize(item, dw, dh)}
                      onChangeSize={(sz) => {
                        const newWidthUnits = presetToWidthUnits(sz, item.orientation);
                        commitDraft((prev) => ({
                          ...prev,
                          items: prev.items.map((it) =>
                            it.instance_id === item.instance_id
                              ? {
                                  ...it,
                                  size: sz,
                                  width_units: newWidthUnits,
                                  height_units: it.height_units,
                                  size_preset: sz,
                                }
                              : it
                          ),
                        }));
                      }}
                      onChangeOrientation={(ori) => {
                        const newWidthUnits = presetToWidthUnits(item.size, ori);
                        commitDraft((prev) => ({
                          ...prev,
                          items: prev.items.map((it) =>
                            it.instance_id === item.instance_id
                              ? {
                                  ...it,
                                  orientation: ori,
                                  width_units: newWidthUnits,
                                  size_preset: it.size,
                                }
                              : it
                          ),
                        }));
                      }}
                      onRemove={() => {
                        if (entry.required) return;
                        commitDraft((prev) => ({
                          ...prev,
                          items: prev.items.filter((it) => it.instance_id !== item.instance_id),
                        }));
                      }}
                      onOpenSettings={() => setSettingsItemId(item.instance_id)}
                      onOpenAppearance={() => setAppearanceItemId(item.instance_id)}
                    />
                  );
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {(() => {
        const appItem = draft.items.find((i) => i.instance_id === appearanceItemId) || null;
        const appEntry = appItem ? activeRegistry[appItem.component_id] : null;
        return (
          <ComponentAppearanceModal
            isOpen={Boolean(appItem && appEntry)}
            componentTitle={appEntry?.name || 'Component'}
            initialAppearance={appItem?.config?.appearance}
            onClose={() => setAppearanceItemId(null)}
            onApply={(nextAppearance) => {
              if (!appItem) return;
              commitDraft((prev) => ({
                ...prev,
                items: prev.items.map((it) =>
                  it.instance_id === appItem.instance_id
                    ? { ...it, config: { ...it.config, appearance: nextAppearance } }
                    : it
                ),
              }));
              setAppearanceItemId(null);
            }}
          />
        );
      })()}

      <ComponentLibraryPanel
        isOpen={isLibraryOpen}
        onClose={() => setIsLibraryOpen(false)}
        entries={Object.values(activeRegistry)}
        currentItems={draft.items}
        ctx={ctx}
        categories={libraryCategories}
        onAddComponent={handleAddComponent}
      />

      <ComponentSettingsModal
        item={settingsItem}
        entry={settingsEntry}
        symptoms={ctx?.overview?.symptom_ranking || []}
        visibilityRule={
          settingsItem
            ? (editMode ? draftVisibility : experienceSettings.visibility_rules)?.[settingsItem.instance_id] || 'always'
            : 'always'
        }
        isProtected={Boolean(
          settingsEntry?.required ||
            settingsItem?.component_id === 'greeting_today' ||
            settingsItem?.component_id === 'current_health_status'
        )}
        onClose={() => setSettingsItemId(null)}
        onSave={(instanceId, vw, cfg, visRule, ori, sz) => {
          commitDraft((prev) => ({
            ...prev,
            items: prev.items.map((it) => {
              if (it.instance_id !== instanceId) return it;
              const nextOri = ori || it.orientation || 'horizontal';
              const nextSize = sz || it.size;
              const sizeOrOriChanged = Boolean(sz && sz !== it.size) || Boolean(ori && ori !== it.orientation);
              return {
                ...it,
                view: vw,
                config: cfg,
                orientation: nextOri,
                size: nextSize,
                ...(sizeOrOriChanged
                  ? {
                      width_units: presetToWidthUnits(nextSize, nextOri),
                      size_preset: nextSize,
                    }
                  : {}),
              };
            }),
          }));
          if (visRule) {
            setDraftVisibility((prev) => ({ ...prev, [instanceId]: visRule }));
          }
        }}
      />

      <DashboardPresetModal
        isOpen={isPresetOpen}
        activePreset={draftPreset}
        registry={activeRegistry}
        ctx={ctx}
        defaultLayout={defaultLayout || getDefaultLayoutClient()}
        onClose={() => setIsPresetOpen(false)}
        onApplyPreset={(presetId, nextLayout) => {
          setDraftPreset(presetId);
          commitDraft(() => nextLayout);
        }}
      />

      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-warm-xl">
            <h3 className="font-sans text-[16px] font-semibold text-[var(--text-primary)]">
              {DASHBOARD_STRINGS.editor.restoreDefault}
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {DASHBOARD_STRINGS.editor.restoreConfirm}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-10 px-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors"
              >
                Restore Default
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
