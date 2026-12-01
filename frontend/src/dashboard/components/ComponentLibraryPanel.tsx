import React, { useState } from 'react';
import { X, Search, Plus, Check } from 'lucide-react';
import type {
  DashboardComponentCategory,
  DashboardLayoutItem,
  DashboardRegistryEntry,
  DashboardRuntimeContext,
} from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';

interface ComponentLibraryPanelProps {
  isOpen: boolean;
  onClose: () => void;
  entries: DashboardRegistryEntry[];
  currentItems: DashboardLayoutItem[];
  ctx: DashboardRuntimeContext;
  onAddComponent: (entry: DashboardRegistryEntry) => void;
}

const CATEGORIES: { id: 'all' | DashboardComponentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'overview', label: 'Health Overview' },
  { id: 'analytics', label: 'Analytics & Visuals' },
  { id: 'care', label: 'Personal Care' },
];

function LibraryThumbnail({ id }: { id: string }) {
  if (id === 'symptom_trends' || id === 'mood_energy') {
    return (
      <div className="h-10 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2 flex items-end gap-1 pb-1.5">
        {[35, 60, 45, 75, 55, 70].map((h, i) => (
          <span
            key={i}
            className="flex-1 rounded-t-sm bg-[var(--primary)]"
            style={{ height: `${h}%`, opacity: 0.6 + i * 0.06 }}
          />
        ))}
      </div>
    );
  }
  if (id === 'symptom_distribution' || id === 'todays_checkin' || id === 'cycle_period') {
    return (
      <div className="h-10 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2 flex items-center gap-2">
        <span className="w-6 h-6 rounded-full border-4 border-[var(--primary)] border-t-transparent shrink-0" />
        <div className="flex-1 space-y-1">
          <span className="block h-1.5 w-3/4 rounded bg-[var(--text-secondary)]/30" />
          <span className="block h-1.5 w-1/2 rounded bg-[var(--text-secondary)]/20" />
        </div>
      </div>
    );
  }
  return (
    <div className="h-10 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2 py-1.5 space-y-1.5">
      <span className="block h-2 w-1/2 rounded bg-[var(--primary)]/50" />
      <span className="block h-1.5 w-full rounded bg-[var(--text-secondary)]/20" />
    </div>
  );
}

export const ComponentLibraryPanel: React.FC<ComponentLibraryPanelProps> = ({
  isOpen,
  onClose,
  entries,
  currentItems,
  ctx,
  onAddComponent,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | DashboardComponentCategory>('all');

  if (!isOpen) return null;

  const q = search.trim().toLowerCase();
  const visible = entries
    .filter((e) => !e.hideFromLibrary)
    .filter((e) => category === 'all' || e.category === category)
    .filter(
      (e) =>
        !q ||
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
    );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={DASHBOARD_STRINGS.editor.libraryTitle}
    >
      <div className="w-full max-w-md bg-[var(--card-bg)] border-l border-[var(--card-border)] h-full flex flex-col shadow-2xl">
        <div className="p-4 border-b border-[var(--card-border)] flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
            {DASHBOARD_STRINGS.editor.libraryTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close component library"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-[var(--card-border)]">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={DASHBOARD_STRINGS.editor.librarySearchPlaceholder}
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-ivory border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  category === cat.id
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                    : 'bg-ivory text-[var(--text-secondary)] border-[var(--card-border)]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {visible.map((entry) => {
            const count = currentItems.filter((i) => i.component_id === entry.id).length;
            const alreadyAdded = count > 0 && !entry.multiInstance;
            const avail = entry.isAvailable(ctx);

            return (
              <div
                key={entry.id}
                className="p-3.5 rounded-2xl bg-ivory border border-[var(--card-border)] space-y-2.5"
              >
                <LibraryThumbnail id={entry.id} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {entry.name}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {entry.description}
                    </p>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Sizes: {entry.supportedSizes.join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyAdded || !avail.available}
                    onClick={() => onAddComponent(entry)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${
                      alreadyAdded
                        ? 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                        : 'bg-[var(--primary)] text-white disabled:opacity-40'
                    }`}
                  >
                    {alreadyAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{DASHBOARD_STRINGS.editor.addedBadge}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{DASHBOARD_STRINGS.editor.addAction}</span>
                      </>
                    )}
                  </button>
                </div>
                {!avail.available && avail.reason && (
                  <p className="text-xs text-[var(--text-secondary)] italic">{avail.reason}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
