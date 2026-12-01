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
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  GripVertical,
  LayoutGrid,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { pageLayoutsApi, type PageComponentItem } from '../../api/pageLayouts';
import {
  getDefaultPageItems,
  PAGE_COMPONENT_CATALOG,
  reconcileSavedPageItems,
  type PageComponentDefinition,
} from '../pageRegistry';
import { getColSpanClassForUnits, heightUnitsToPx, pxToHeightUnits } from '../resizeConfig';
import { AdaptiveDimensionsContext, buildAdaptiveDimensions } from '../contentAdaptation';
import { getAppearanceContainerStyle } from '../componentAppearance';
import { ComponentAppearanceModal } from './ComponentAppearanceModal';

interface PageSectionEditorProps {
  pageId: string;
  pageTitle: string;
  renderComponent: (item: PageComponentItem) => React.ReactNode;
  headerExtra?: React.ReactNode;
}

const SortablePageSection: React.FC<{
  item: PageComponentItem;
  def: PageComponentDefinition;
  editMode: boolean;
  index: number;
  total: number;
  onMove: (delta: -1 | 1) => void;
  onHide: () => void;
  onRemove: () => void;
  onChangeWidth: (units: number) => void;
  onResizeHeight: (heightUnits: number) => void;
  onOpenAppearance: () => void;
  children: React.ReactNode;
}> = ({
  item,
  def,
  editMode,
  index,
  total,
  onMove,
  onHide,
  onRemove,
  onChangeWidth,
  onResizeHeight,
  onOpenAppearance,
  children,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.instance_id,
    disabled: !editMode,
  });

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [liveHeightPx, setLiveHeightPx] = useState<number | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 600, h: 240 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let raf: number | null = null;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r || r.width <= 0 || r.height <= 0) return;
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (raf !== null) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setBoxSize((prev) => (Math.abs(prev.w - w) < 8 && Math.abs(prev.h - h) < 8 ? prev : { w, h }));
      });
    });
    ro.observe(el);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const customMinHeight =
    liveHeightPx ?? (typeof item.height_units === 'number' ? heightUnitsToPx(item.height_units) : undefined);

  const adaptive = useMemo(
    () => buildAdaptiveDimensions(boxSize.w, customMinHeight ? Math.max(boxSize.h, customMinHeight) : boxSize.h),
    [boxSize, customMinHeight]
  );

  const startBottomResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = hostRef.current?.getBoundingClientRect();
    const origH = rect && rect.height > 0 ? rect.height : customMinHeight || 220;
    const startY = e.clientY;
    const minPx = heightUnitsToPx(def.minHeightUnits);
    const maxPx = heightUnitsToPx(def.maxHeightUnits);

    const onMoveEv = (ev: PointerEvent) => {
      const next = Math.max(minPx, Math.min(maxPx, Math.round(origH + (ev.clientY - startY))));
      setLiveHeightPx(next);
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMoveEv);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    const onCancel = () => {
      cleanup();
      setLiveHeightPx(null);
    };
    const onUp = (ev: PointerEvent) => {
      const next = Math.max(minPx, Math.min(maxPx, Math.round(origH + (ev.clientY - startY))));
      cleanup();
      setLiveHeightPx(null);
      onResizeHeight(pxToHeightUnits(next));
    };
    window.addEventListener('pointermove', onMoveEv);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const setMergedRef = (el: HTMLDivElement | null) => {
    setNodeRef(el);
    hostRef.current = el;
  };

  const appearanceStyle = useMemo(
    () => getAppearanceContainerStyle(item.config?.appearance),
    [item.config?.appearance]
  );
  const isHighlighted = Boolean(item.config?.appearance?.highlight);

  return (
    <div
      ref={setMergedRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.65 : 1,
        zIndex: isDragging ? 30 : undefined,
        minHeight: customMinHeight ? `${customMinHeight}px` : undefined,
      }}
      className={`${getColSpanClassForUnits(item.width_units)} flex flex-col`}
    >
      <AdaptiveDimensionsContext.Provider value={adaptive}>
        <div
          style={appearanceStyle}
          className={`relative flex-1 flex flex-col [&>*]:flex-1 rounded-2xl ${
            editMode ? 'ring-1 ring-[var(--primary)]/50 hover:ring-2 hover:ring-[var(--primary)]' : ''
          }`}
        >
          {isHighlighted && (
            <span className="absolute -top-2.5 left-4 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[10px] font-semibold shadow-sm pointer-events-none">
              <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Highlighted</span>
            </span>
          )}
          {editMode && (
            <div className="absolute top-2 right-2 z-20 flex items-center gap-1 rounded-xl bg-[var(--card-bg)]/95 backdrop-blur-sm border border-[var(--card-border)] px-2 py-1 shadow-sm">
              <button
                type="button"
                aria-label={`Drag ${def.title}`}
                className="cursor-grab active:cursor-grabbing p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                {...attributes}
                {...listeners}
              >
                <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => onMove(-1)}
                aria-label={`Move ${def.title} up`}
                className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
              >
                <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={index === total - 1}
                onClick={() => onMove(1)}
                aria-label={`Move ${def.title} down`}
                className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
              >
                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              {def.required ? (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[10px] font-semibold">
                  Required
                </span>
              ) : (
                <>
                  {def.resizable && (
                    <div className="inline-flex rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] p-0.5">
                      {[
                        { label: 'S', units: Math.max(def.minWidthUnits, 4) },
                        { label: 'M', units: Math.max(def.minWidthUnits, 6) },
                        { label: 'L', units: 12 },
                      ]
                        .filter((opt, idx, arr) => arr.findIndex((o) => o.units === opt.units) === idx)
                        .map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => onChangeWidth(opt.units)}
                            aria-label={`Set ${def.title} width to ${opt.label}`}
                            className={`h-5 min-w-[22px] px-1 rounded text-[10px] font-semibold ${
                              item.width_units === opt.units
                                ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={onOpenAppearance}
                    aria-label={`Style ${def.title}`}
                    title="Customise highlight, border, radius & shadow"
                    className={`h-6 w-6 rounded-lg border flex items-center justify-center ${
                      isHighlighted
                        ? 'bg-[var(--accent-soft)] border-[var(--primary)] text-[var(--primary)]'
                        : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onHide}
                    aria-label={`Hide ${def.title}`}
                    title="Hide section (can be restored anytime)"
                    className="h-6 w-6 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onRemove}
                    aria-label={`Remove ${def.title}`}
                    title="Remove section (your data is never deleted)"
                    className="h-6 w-6 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-error"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          )}

          {children}

          {editMode && def.resizable && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Resize ${def.title} height`}
              onPointerDown={startBottomResize}
              className="hidden md:flex absolute bottom-0 left-6 right-6 h-3 translate-y-1/2 z-30 cursor-ns-resize items-center justify-center touch-none"
            >
              <span className="w-10 h-1 rounded-full bg-[var(--primary)]/80" />
            </button>
          )}
        </div>
      </AdaptiveDimensionsContext.Provider>
    </div>
  );
};

export const PageSectionEditor: React.FC<PageSectionEditorProps> = ({
  pageId,
  pageTitle,
  renderComponent,
  headerExtra,
}) => {
  const catalog = useMemo(() => PAGE_COMPONENT_CATALOG[pageId] || [], [pageId]);
  const defMap = useMemo(() => new Map(catalog.map((d) => [d.componentId, d])), [catalog]);

  const [savedItems, setSavedItems] = useState<PageComponentItem[]>(() => getDefaultPageItems(pageId));
  const [draftItems, setDraftItems] = useState<PageComponentItem[]>(() => getDefaultPageItems(pageId));
  const [undoStack, setUndoStack] = useState<PageComponentItem[][]>([]);
  const [redoStack, setRedoStack] = useState<PageComponentItem[][]>([]);
  const [editMode, setEditMode] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [appearanceItemId, setAppearanceItemId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    pageLayoutsApi
      .get(pageId)
      .then((res) => {
        if (!active) return;
        const resolved =
          res.is_default || !res.items?.length
            ? getDefaultPageItems(pageId)
            : reconcileSavedPageItems(pageId, res.items);
        setSavedItems(resolved);
        setDraftItems(resolved);
      })
      .catch(() => {
        if (!active) return;
        const defaults = getDefaultPageItems(pageId);
        setSavedItems(defaults);
        setDraftItems(defaults);
      });
    return () => {
      active = false;
    };
  }, [pageId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const commitDraft = (updater: (prev: PageComponentItem[]) => PageComponentItem[]) => {
    setDraftItems((prev) => {
      const next = updater(prev).map((it, idx) => ({ ...it, order: idx }));
      setUndoStack((u) => [...u.slice(-19), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const prev = u[u.length - 1];
      setRedoStack((r) => [...r, draftItems]);
      setDraftItems(prev);
      return u.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u, draftItems]);
      setDraftItems(next);
      return r.slice(0, -1);
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await pageLayoutsApi.save(pageId, draftItems);
      const reconciled = reconcileSavedPageItems(pageId, res.items);
      setSavedItems(reconciled);
      setDraftItems(reconciled);
      setEditMode(false);
      setPreviewMode(false);
      setStatusMsg(`${pageTitle} layout saved.`);
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || 'Could not save page layout. Your changes are preserved.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await pageLayoutsApi.reset(pageId);
      const defaults = getDefaultPageItems(pageId);
      setSavedItems(defaults);
      setDraftItems(defaults);
      setUndoStack([]);
      setRedoStack([]);
      setEditMode(false);
      setPreviewMode(false);
      setStatusMsg(`${pageTitle} restored to default.`);
      setTimeout(() => setStatusMsg(null), 3500);
    } catch {
      setErrorMsg('Could not restore default page layout.');
    } finally {
      setSaving(false);
    }
  };

  const activeItems = editMode ? draftItems : savedItems;
  const visibleItems = activeItems.filter((it) => it.visible !== false);
  const hiddenItems = activeItems.filter((it) => it.visible === false);
  const effectiveEdit = editMode && !previewMode;

  const handleDragEnd = (ev: DragEndEvent) => {
    const { active, over } = ev;
    if (!over || active.id === over.id) return;
    commitDraft((prev) => {
      const oldIdx = prev.findIndex((i) => i.instance_id === active.id);
      const newIdx = prev.findIndex((i) => i.instance_id === over.id);
      if (oldIdx < 0 || newIdx < 0) return prev;
      return arrayMove(prev, oldIdx, newIdx);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {headerExtra}
          {statusMsg && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--sage-fill)] text-[var(--sage-text)] text-xs font-semibold"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{statusMsg}</span>
            </span>
          )}
          {errorMsg && (
            <span
              role="alert"
              className="px-3 py-1 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] text-xs font-semibold"
            >
              {errorMsg}
            </span>
          )}
        </div>

        {!editMode ? (
          <button
            type="button"
            onClick={() => {
              setDraftItems(JSON.parse(JSON.stringify(savedItems)));
              setUndoStack([]);
              setRedoStack([]);
              setPreviewMode(false);
              setErrorMsg(null);
              setEditMode(true);
            }}
            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Edit Page</span>
          </button>
        ) : (
          <div className="w-full rounded-2xl p-3.5 bg-[var(--sage-fill)] border border-[var(--primary)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Customising {pageTitle}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Add, hide, remove, reorder, or resize optional sections. Underlying health records are never deleted.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                aria-label="Undo page change"
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                aria-label="Redo page change"
                className="min-h-[36px] px-2.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setLibraryOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>Add Component</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode((p) => !p)}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                  previewMode
                    ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                    : 'bg-[var(--card-bg)] border-[var(--card-border)] text-[var(--text-primary)]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{previewMode ? 'Exit Preview' : 'Preview'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleReset}
                className="min-h-[36px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore Default</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftItems(savedItems);
                  setEditMode(false);
                  setPreviewMode(false);
                  setErrorMsg(null);
                }}
                className="min-h-[36px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="min-h-[36px] px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Saving...' : 'Save Page'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Hidden optional sections quick-restore bar */}
      {effectiveEdit && hiddenItems.length > 0 && (
        <div className="rounded-xl p-3 bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">Hidden sections:</span>
          {hiddenItems.map((it) => {
            const def = defMap.get(it.component_id);
            if (!def) return null;
            return (
              <button
                key={it.instance_id}
                type="button"
                onClick={() =>
                  commitDraft((prev) =>
                    prev.map((p) => (p.instance_id === it.instance_id ? { ...p, visible: true } : p))
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--primary)] inline-flex items-center gap-1 font-medium"
              >
                <Eye className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                <span>Show {def.title}</span>
              </button>
            );
          })}
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={visibleItems.map((i) => i.instance_id)} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-12 gap-4 items-start">
            {visibleItems.map((item, idx) => {
              const def = defMap.get(item.component_id);
              if (!def) return null;
              return (
                <SortablePageSection
                  key={item.instance_id}
                  item={item}
                  def={def}
                  editMode={effectiveEdit}
                  index={idx}
                  total={visibleItems.length}
                  onMove={(delta) =>
                    commitDraft((prev) => {
                      const curIdx = prev.findIndex((p) => p.instance_id === item.instance_id);
                      const target = curIdx + delta;
                      if (curIdx < 0 || target < 0 || target >= prev.length) return prev;
                      return arrayMove(prev, curIdx, target);
                    })
                  }
                  onHide={() => {
                    if (def.required) return;
                    commitDraft((prev) =>
                      prev.map((p) => (p.instance_id === item.instance_id ? { ...p, visible: false } : p))
                    );
                  }}
                  onRemove={() => {
                    if (def.required) return;
                    commitDraft((prev) => prev.filter((p) => p.instance_id !== item.instance_id));
                  }}
                  onChangeWidth={(units) =>
                    commitDraft((prev) =>
                      prev.map((p) =>
                        p.instance_id === item.instance_id
                          ? { ...p, width_units: units, size_preset: 'custom' }
                          : p
                      )
                    )
                  }
                  onResizeHeight={(hUnits) =>
                    commitDraft((prev) =>
                      prev.map((p) =>
                        p.instance_id === item.instance_id
                          ? { ...p, height_units: hUnits, size_preset: 'custom' }
                          : p
                      )
                    )
                  }
                  onOpenAppearance={() => setAppearanceItemId(item.instance_id)}
                >
                  {renderComponent(item)}
                </SortablePageSection>
              );
            })}
          </div>
        </SortableContext>
      </DndContext>

      {(() => {
        const appItem = draftItems.find((i) => i.instance_id === appearanceItemId) || null;
        const appDef = appItem ? defMap.get(appItem.component_id) : null;
        return (
          <ComponentAppearanceModal
            isOpen={Boolean(appItem && appDef)}
            componentTitle={appDef?.title || 'Section'}
            initialAppearance={appItem?.config?.appearance}
            onClose={() => setAppearanceItemId(null)}
            onApply={(nextAppearance) => {
              if (!appItem) return;
              commitDraft((prev) =>
                prev.map((p) =>
                  p.instance_id === appItem.instance_id
                    ? { ...p, config: { ...p.config, appearance: nextAppearance } }
                    : p
                )
              );
              setAppearanceItemId(null);
            }}
          />
        );
      })()}

      {/* Page-Specific Component Library Modal */}
      {libraryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Add component to ${pageTitle}`}
        >
          <div className="w-full max-w-2xl rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-warm-lg p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                  {pageTitle} Component Library
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Only components compatible with {pageTitle} are shown here.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLibraryOpen(false)}
                aria-label="Close component library"
                className="p-2 rounded-xl bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalog.map((def) => {
                const existing = draftItems.find((i) => i.component_id === def.componentId);
                const isVisible = existing && existing.visible !== false;
                const isHidden = existing && existing.visible === false;
                return (
                  <div
                    key={def.componentId}
                    className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {def.title}
                        </span>
                        {def.required && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-[10px] font-semibold">
                            Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{def.description}</p>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {isVisible ? 'Active on page' : isHidden ? 'Hidden' : 'Available'}
                      </span>
                      {isVisible ? (
                        <span className="text-xs font-semibold text-[var(--primary)]">Added</span>
                      ) : isHidden ? (
                        <button
                          type="button"
                          onClick={() => {
                            commitDraft((prev) =>
                              prev.map((p) =>
                                p.component_id === def.componentId ? { ...p, visible: true } : p
                              )
                            );
                            setLibraryOpen(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold"
                        >
                          Show
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            commitDraft((prev) => [
                              ...prev,
                              {
                                instance_id: def.componentId,
                                component_id: def.componentId,
                                visible: true,
                                order: prev.length,
                                width_units: def.defaultWidthUnits,
                                height_units: def.defaultHeightUnits,
                                config: {},
                              },
                            ]);
                            setLibraryOpen(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
