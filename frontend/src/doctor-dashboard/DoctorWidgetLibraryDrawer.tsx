import React from 'react';
import { X, Plus, Check, RotateCcw } from 'lucide-react';
import {
  DOCTOR_WIDGET_GROUPS,
  DOCTOR_WIDGET_REGISTRY,
  type DoctorLayoutItem,
} from './doctorWidgetRegistry';

interface DoctorWidgetLibraryDrawerProps {
  isOpen: boolean;
  activeItems: DoctorLayoutItem[];
  onClose: () => void;
  onAddWidget: (componentId: string) => void;
  onRemoveWidget: (componentId: string) => void;
  onResetDefault: () => void;
}

export const DoctorWidgetLibraryDrawer: React.FC<DoctorWidgetLibraryDrawerProps> = ({
  isOpen,
  activeItems,
  onClose,
  onAddWidget,
  onRemoveWidget,
  onResetDefault,
}) => {
  if (!isOpen) return null;

  const activeSet = new Set(activeItems.filter((i) => i.visible !== false).map((i) => i.component_id));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Doctor Widget Library"
        className="w-full max-w-md bg-[var(--card-bg)] h-full border-l border-[var(--card-border)] p-6 overflow-y-auto overscroll-contain flex flex-col justify-between gap-6 shadow-warm-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--card-border)] pb-4">
            <div>
              <h2 className="font-sans text-[18px] font-semibold text-[var(--text-primary)]">
                Clinical Widget Library
              </h2>
              <p className="text-xs text-charcoal-muted mt-0.5">
                Add or remove intelligence widgets. Layout saves per clinician.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close widget library"
              className="p-1.5 rounded-lg text-charcoal-muted hover:text-charcoal hover:bg-[var(--surface-hover)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-5">
            {DOCTOR_WIDGET_GROUPS.map((group) => {
              const widgets = Object.values(DOCTOR_WIDGET_REGISTRY).filter((w) => w.group === group);
              return (
                <div key={group} className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                    {group}
                  </h3>
                  <div className="space-y-2">
                    {widgets.map((w) => {
                      const isAdded = activeSet.has(w.id);
                      return (
                        <div
                          key={w.id}
                          className="p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-charcoal truncate">
                              {w.title}
                            </div>
                            <div className="text-[11px] text-charcoal-muted truncate">
                              {w.denominator}
                            </div>
                          </div>
                          {isAdded ? (
                            <button
                              type="button"
                              onClick={() => onRemoveWidget(w.id)}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--primary)]/30 hover:bg-[#FFDAD6] hover:text-[#BA1A1A] hover:border-[#FFB4AB] transition-colors"
                            >
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>Active</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onAddWidget(w.id)}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] text-charcoal transition-colors"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--card-border)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)] text-charcoal"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Default Layout</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
