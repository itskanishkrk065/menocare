import React, { useState } from 'react';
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
  Plus,
  Eye,
  Save,
  X,
  RotateCcw,
  Check,
} from 'lucide-react';
import type {
  DashboardComponentConfig,
  DashboardComponentSize,
  DashboardComponentView,
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRegistryEntry,
  DashboardRuntimeContext,
} from './types';
import { DASHBOARD_COMPONENT_REGISTRY } from './DashboardComponentRegistry';
import { DASHBOARD_STRINGS } from './dashboardStrings';
import { ComponentWrapper } from './components/ComponentWrapper';
import { ComponentLibraryPanel } from './components/ComponentLibraryPanel';
import { ComponentSettingsModal } from './components/ComponentSettingsModal';

interface SortableCardProps {
  item: DashboardLayoutItem;
  entry: DashboardRegistryEntry;
  ctx: DashboardRuntimeContext;
  editMode: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isFirstFixed: boolean;
  onChangeView: (view: DashboardComponentView) => void;
  onChangeSize: (size: DashboardComponentSize) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onOpenSettings: () => void;
}

const SortableDashboardCard: React.FC<SortableCardProps> = ({
  item,
  entry,
  ctx,
  editMode,
  canMoveUp,
  canMoveDown,
  isFirstFixed,
  onChangeView,
  onChangeSize,
  onMoveUp,
  onMoveDown,
  onRemove,
  onOpenSettings,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.instance_id, disabled: !editMode || isFirstFixed });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="contents">
      <ComponentWrapper
        entry={entry}
        item={item}
        editMode={editMode}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        isFirstFixed={isFirstFixed}
        dragHandleProps={{ ...attributes, ...listeners }}
        onChangeView={onChangeView}
        onChangeSize={onChangeSize}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRemove={onRemove}
        onOpenSettings={onOpenSettings}
      >
        {entry.render(ctx, item, item.view)}
      </ComponentWrapper>
    </div>
  );
};

interface DashboardGridEditorProps {
  layout: DashboardLayout;
  ctx: DashboardRuntimeContext;
  onSaveLayout: (nextLayout: DashboardLayout) => Promise<void>;
  onResetLayout: () => Promise<DashboardLayout>;
  onQuickViewChange: (nextLayout: DashboardLayout) => Promise<void>;
}

export const DashboardGridEditor: React.FC<DashboardGridEditorProps> = ({
  layout,
  ctx,
  onSaveLayout,
  onResetLayout,
  onQuickViewChange,
}) => {
  const [editMode, setEditMode] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [draft, setDraft] = useState<DashboardLayout>(layout);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [settingsItemId, setSettingsItemId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const activeLayout = editMode ? draft : layout;
  const effectiveEditMode = editMode && !previewMode;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const enforceProtectedOrder = (items: DashboardLayoutItem[]): DashboardLayoutItem[] => {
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
    setDraft((prev) => {
      const oldIdx = prev.items.findIndex((i) => i.instance_id === active.id);
      const newIdx = prev.items.findIndex((i) => i.instance_id === over.id);
      if (oldIdx < 2 || newIdx < 2) return prev; // keep greeting & current status protected at 0 and 1
      const moved = arrayMove(prev.items, oldIdx, newIdx);
      return { ...prev, items: enforceProtectedOrder(moved) };
    });
  };

  const handleMove = (idx: number, delta: -1 | 1) => {
    setDraft((prev) => {
      const target = idx + delta;
      if (idx < 2 || target < 2 || target >= prev.items.length) return prev;
      const moved = arrayMove(prev.items, idx, target);
      return { ...prev, items: enforceProtectedOrder(moved) };
    });
  };

  const handleStartEdit = () => {
    setDraft(JSON.parse(JSON.stringify(layout)));
    setEditMode(true);
    setPreviewMode(false);
    setErrorMsg(null);
  };

  const handleCancel = () => {
    setDraft(layout);
    setEditMode(false);
    setPreviewMode(false);
    setErrorMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const normalized = { ...draft, items: enforceProtectedOrder(draft.items) };
      await onSaveLayout(normalized);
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
      setDraft(reset);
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
    const newItem: DashboardLayoutItem = {
      instance_id: instanceId,
      component_id: entry.id,
      size: entry.defaultSize,
      view: entry.defaultView,
      config: { ...entry.defaultConfig },
    };
    setDraft((prev) => ({
      ...prev,
      items: enforceProtectedOrder([...prev.items, newItem]),
    }));
  };

  const settingsItem = settingsItemId
    ? activeLayout.items.find((i) => i.instance_id === settingsItemId) || null
    : null;
  const settingsEntry = settingsItem
    ? DASHBOARD_COMPONENT_REGISTRY[settingsItem.component_id] || null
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
          <button
            type="button"
            onClick={handleStartEdit}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-oat-light inline-flex items-center gap-1.5"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>{DASHBOARD_STRINGS.editor.editButton}</span>
          </button>
        ) : (
          <div className="w-full rounded-2xl p-3.5 bg-[var(--sage-fill)] border border-[var(--primary)]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {DASHBOARD_STRINGS.editor.bannerTitle}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {DASHBOARD_STRINGS.editor.bannerHint}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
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
                className="min-h-[40px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{DASHBOARD_STRINGS.editor.restoreDefault}</span>
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{DASHBOARD_STRINGS.editor.cancel}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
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

      {/* 12-Column Responsive Grid (align-items: start so cards stay compact) */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={activeLayout.items.map((i) => i.instance_id)}
          strategy={rectSortingStrategy}
        >
          <div className="grid grid-cols-12 gap-4 items-start">
            {activeLayout.items.map((item, idx) => {
              const entry = DASHBOARD_COMPONENT_REGISTRY[item.component_id];
              if (!entry) return null;
              const isProtectedTop =
                item.component_id === 'greeting_today' ||
                item.component_id === 'current_health_status';

              return (
                <SortableDashboardCard
                  key={item.instance_id}
                  item={item}
                  entry={entry}
                  ctx={ctx}
                  editMode={effectiveEditMode}
                  isFirstFixed={isProtectedTop}
                  canMoveUp={!isProtectedTop && idx > 2}
                  canMoveDown={!isProtectedTop && idx < activeLayout.items.length - 1}
                  onChangeView={(vw) => {
                    if (editMode) {
                      setDraft((prev) => ({
                        ...prev,
                        items: prev.items.map((it) =>
                          it.instance_id === item.instance_id ? { ...it, view: vw } : it
                        ),
                      }));
                    } else {
                      const next = {
                        ...layout,
                        items: layout.items.map((it) =>
                          it.instance_id === item.instance_id ? { ...it, view: vw } : it
                        ),
                      };
                      onQuickViewChange(next);
                    }
                  }}
                  onChangeSize={(sz) => {
                    setDraft((prev) => ({
                      ...prev,
                      items: prev.items.map((it) =>
                        it.instance_id === item.instance_id ? { ...it, size: sz } : it
                      ),
                    }));
                  }}
                  onMoveUp={() => handleMove(idx, -1)}
                  onMoveDown={() => handleMove(idx, 1)}
                  onRemove={() => {
                    if (entry.required) return;
                    setDraft((prev) => ({
                      ...prev,
                      items: prev.items.filter((it) => it.instance_id !== item.instance_id),
                    }));
                  }}
                  onOpenSettings={() => setSettingsItemId(item.instance_id)}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>

      <ComponentLibraryPanel
        isOpen={isLibraryOpen}
        onClose={() => setIsLibraryOpen(false)}
        entries={Object.values(DASHBOARD_COMPONENT_REGISTRY)}
        currentItems={draft.items}
        ctx={ctx}
        onAddComponent={handleAddComponent}
      />

      <ComponentSettingsModal
        item={settingsItem}
        entry={settingsEntry}
        symptoms={ctx.overview.symptom_ranking}
        onClose={() => setSettingsItemId(null)}
        onSave={(instanceId, vw, cfg) => {
          setDraft((prev) => ({
            ...prev,
            items: prev.items.map((it) =>
              it.instance_id === instanceId ? { ...it, view: vw, config: cfg } : it
            ),
          }));
        }}
      />

      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              {DASHBOARD_STRINGS.editor.restoreDefault}
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {DASHBOARD_STRINGS.editor.restoreConfirm}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-10 px-4 rounded-xl bg-ivory border border-[var(--card-border)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold"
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
