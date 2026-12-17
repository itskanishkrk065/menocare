import React from 'react';
import { ArrowUp, ArrowDown, X } from 'lucide-react';
import type { DashboardComponentSize } from '../dashboard/types';
import type { DoctorLayoutItem, DoctorWidgetMeta } from './doctorWidgetRegistry';

interface DoctorWidgetCardProps {
  meta: DoctorWidgetMeta;
  item: DoctorLayoutItem;
  editMode: boolean;
  isFirst: boolean;
  isLast: boolean;
  subtitle?: string;
  onMove: (dir: -1 | 1) => void;
  onResize: (size: DashboardComponentSize) => void;
  onRemove: () => void;
  children: React.ReactNode;
}

const SIZE_COL_CLASSES: Record<DashboardComponentSize, string> = {
  S: 'col-span-12 md:col-span-6 xl:col-span-4',
  M: 'col-span-12 lg:col-span-6',
  L: 'col-span-12',
};

export const DoctorWidgetCard: React.FC<DoctorWidgetCardProps> = ({
  meta,
  item,
  editMode,
  isFirst,
  isLast,
  subtitle,
  onMove,
  onResize,
  onRemove,
  children,
}) => {
  const size = item.size_preset || meta.defaultSize;
  const colClass = SIZE_COL_CLASSES[size] || SIZE_COL_CLASSES.M;

  return (
    <section
      aria-label={meta.title}
      className={`${colClass} bg-[var(--card-bg)] border rounded-2xl p-5 flex flex-col justify-between gap-3 transition-colors ${
        editMode
          ? 'border-[var(--primary)]/60 ring-1 ring-[var(--primary)]/15'
          : 'border-[var(--card-border)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-sans text-[15px] font-semibold text-[var(--text-primary)] truncate">
            {meta.title}
          </h2>
          {subtitle && (
            <p className="text-[11px] text-charcoal-muted tabular-nums truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>

        {editMode && (
          <div className="flex items-center gap-1 shrink-0">
            {meta.supportedSizes.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onResize(s)}
                aria-label={`Resize ${meta.title} to ${s}`}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                  size === s
                    ? 'bg-[var(--primary)] text-white'
                    : 'bg-[var(--surface-soft)] text-charcoal-muted hover:text-charcoal border border-[var(--card-border)]'
                }`}
              >
                {s}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={isFirst}
              aria-label={`Move ${meta.title} up`}
              className="p-1 rounded bg-[var(--surface-soft)] border border-[var(--card-border)] text-charcoal-muted hover:text-charcoal disabled:opacity-30"
            >
              <ArrowUp className="w-3 h-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={isLast}
              aria-label={`Move ${meta.title} down`}
              className="p-1 rounded bg-[var(--surface-soft)] border border-[var(--card-border)] text-charcoal-muted hover:text-charcoal disabled:opacity-30"
            >
              <ArrowDown className="w-3 h-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${meta.title}`}
              className="p-1 rounded bg-[var(--surface-soft)] border border-[var(--card-border)] text-charcoal-muted hover:text-[#BA1A1A]"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">{children}</div>
    </section>
  );
};
