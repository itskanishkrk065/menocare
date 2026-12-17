import React, { useState } from 'react';
import { X, Search, Plus, Check } from 'lucide-react';
import type {
  DashboardComponentCategory,
  DashboardLayoutItem,
  DashboardRegistryEntry,
  DashboardRuntimeContext,
} from '../types';
import { DASHBOARD_STRINGS } from '../dashboardStrings';
import { AnimatedOverlay } from '../../components/shared';

interface ComponentLibraryPanelProps {
  isOpen: boolean;
  onClose: () => void;
  entries: DashboardRegistryEntry[];
  currentItems: DashboardLayoutItem[];
  ctx: DashboardRuntimeContext;
  categories?: { id: string; label: string }[];
  onAddComponent: (entry: DashboardRegistryEntry) => void;
}

const CATEGORIES: { id: 'all' | DashboardComponentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'overview', label: 'Health Overview' },
  { id: 'analytics', label: 'Analytics & Visuals' },
  { id: 'care', label: 'Personal Care' },
];

function LibraryThumbnail({ id }: { id: string }) {
  if (id === 'current_health_status') {
    return (
      <div className="h-12 rounded-lg bg-[var(--sage-fill)] border border-[var(--card-border)] px-3 py-2 flex items-center justify-between gap-3">
        <div className="space-y-1 flex-1">
          <span className="block h-2 w-24 rounded bg-[var(--sage-text)]/70" />
          <span className="block h-1.5 w-32 rounded bg-[var(--sage-text)]/35" />
        </div>
        <div className="w-24 space-y-1">
          <span className="block h-2 w-10 rounded bg-[var(--sage-text)]/70 ml-auto" />
          <div className="h-1.5 w-full rounded-full overflow-hidden flex gap-0.5">
            <span className="flex-1 bg-[#5E8F6B]/70" />
            <span className="flex-1 bg-[#E0B04F]/70" />
            <span className="flex-1 bg-[#D98C7A]/70" />
          </div>
        </div>
      </div>
    );
  }
  if (id === 'important_observations') {
    return (
      <div className="h-12 rounded-lg bg-[var(--peach-fill)] border border-[var(--card-border)] border-l-4 border-l-[#E8A778] px-3 py-2 flex flex-col justify-center gap-1.5">
        <span className="block h-2 w-28 rounded bg-[var(--blush-text)]/70" />
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <span
              key={i}
              className={`w-2 h-2 rounded-full ${i % 2 === 0 ? 'bg-[#D98C7A]' : 'border border-[#E8A778]'}`}
            />
          ))}
        </div>
      </div>
    );
  }
  if (id === 'next_steps' || id === 'personal_health_goals' || id === 'appointments_insights') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2.5 py-2 grid grid-cols-2 gap-2">
        <div className="rounded bg-[var(--card-bg)] border border-[var(--card-border)] px-1.5 py-1 space-y-1">
          <span className="block h-1.5 w-12 rounded bg-[var(--primary)]/70" />
          <span className="block h-1 w-16 rounded bg-[var(--text-secondary)]/30" />
        </div>
        <div className="rounded bg-[var(--card-bg)] border border-[var(--card-border)] px-1.5 py-1 space-y-1">
          <span className="block h-1.5 w-10 rounded bg-[var(--primary)]/50" />
          <span className="block h-1 w-14 rounded bg-[var(--text-secondary)]/30" />
        </div>
      </div>
    );
  }
  if (id === 'symptom_trends') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2.5 py-1.5 flex items-center">
        <svg viewBox="0 0 120 28" className="w-full h-full" aria-hidden="true">
          <polyline
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points="4,22 24,14 44,18 64,9 84,12 104,6 116,10"
          />
          <circle cx="116" cy="10" r="2.5" fill="var(--primary)" />
        </svg>
      </div>
    );
  }
  if (id === 'mood_energy' || id === 'hot_flashes_night_sweats' || id === 'symptom_comparison') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2.5 py-1.5 flex items-end gap-1">
        {[35, 65, 45, 80, 55, 70, 40, 60].map((h, i) => (
          <span
            key={i}
            className="flex-1 rounded-t-sm bg-[var(--primary)]"
            style={{ height: `${h}%`, opacity: 0.5 + i * 0.06 }}
          />
        ))}
      </div>
    );
  }
  if (id === 'symptom_calendar' || id === 'sleep_recovery') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-1.5 grid grid-cols-7 gap-1 items-center">
        {Array.from({ length: 14 }).map((_, i) => (
          <span
            key={i}
            className="h-2.5 rounded-sm"
            style={{
              backgroundColor: i % 3 === 0 ? 'var(--primary)' : i % 3 === 1 ? 'var(--butter-strong)' : 'var(--card-border)',
              opacity: i % 3 === 2 ? 0.35 : 0.8,
            }}
          />
        ))}
      </div>
    );
  }
  if (id === 'symptom_distribution' || id === 'todays_checkin' || id === 'cycle_period') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 flex items-center gap-2.5">
        <span className="w-7 h-7 rounded-full border-4 border-[var(--primary)] border-t-transparent shrink-0" />
        <div className="flex-1 space-y-1.5">
          <span className="block h-1.5 w-3/4 rounded bg-[var(--text-primary)]/40" />
          <span className="block h-1.5 w-1/2 rounded bg-[var(--text-secondary)]/30" />
        </div>
      </div>
    );
  }
  if (id === 'my_week') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2.5 py-2 grid grid-cols-7 gap-1 items-center">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <span
            key={i}
            className={`h-7 rounded ${
              i === 4 ? 'border border-dashed border-[var(--card-border)]' : 'bg-[#5E8F6B]/75'
            }`}
          />
        ))}
      </div>
    );
  }
  if (id === 'good_days') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-1.5 grid grid-cols-10 gap-1 items-center">
        {Array.from({ length: 20 }).map((_, i) => (
          <span
            key={i}
            className={`w-2 h-2 rounded-full ${
              i % 5 === 0
                ? 'border border-[var(--card-border)]'
                : i % 4 === 0
                ? 'bg-[#E0B04F]'
                : 'bg-[#5E8F6B]'
            }`}
          />
        ))}
      </div>
    );
  }
  if (id === 'quick_log') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-2 grid grid-cols-2 gap-2 items-center">
        <span className="h-7 rounded-lg bg-[var(--primary)]/85" />
        <span className="h-7 rounded-lg bg-[var(--blush-fill)] border border-[#EBC2B7]" />
      </div>
    );
  }
  if (id === 'my_wins') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-2 flex items-center gap-2">
        <span className="h-6 w-20 rounded-lg bg-[var(--sage-fill)]" />
        <span className="h-6 w-16 rounded-lg bg-[var(--sage-fill)]" />
      </div>
    );
  }
  if (
    id === 'doc_clinical_status' ||
    id === 'doc_stage_distribution' ||
    id === 'doc_review_status' ||
    id === 'doc_lab_review_status' ||
    id === 'doc_checkin_participation' ||
    id === 'doc_medication_adherence' ||
    id === 'doc_bleeding_patterns' ||
    id === 'doc_appointment_distribution'
  ) {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-1.5 flex items-center gap-3">
        <span className="w-8 h-8 rounded-full border-4 border-[var(--sage-strong)] border-r-[var(--butter-strong)] border-b-[var(--blush-strong)] shrink-0" />
        <div className="space-y-1 flex-1">
          <span className="block h-1.5 w-24 rounded bg-[var(--text-primary)]/45" />
          <span className="block h-1.5 w-16 rounded bg-[var(--text-secondary)]/30" />
        </div>
      </div>
    );
  }
  if (id === 'doc_kpi_total_patients') {
    return (
      <div className="h-12 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] px-3 py-2 flex items-center justify-between">
        <div className="space-y-1">
          <span className="block h-2 w-16 rounded bg-[var(--text-primary)]/70" />
          <span className="block h-1.5 w-10 rounded bg-[var(--sage-text)]/50" />
        </div>
        <span className="font-sans text-lg font-semibold text-[var(--text-primary)] tabular-nums">9</span>
      </div>
    );
  }
  if (id === 'doc_kpi_attention') {
    return (
      <div className="h-12 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] px-3 py-2 flex items-center justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)]" />
            <span className="block h-2 w-18 rounded bg-[var(--text-primary)]/70" />
          </div>
          <span className="block h-1.5 w-12 rounded bg-[var(--blush-text)]/50" />
        </div>
        <span className="font-sans text-lg font-semibold text-[var(--text-primary)] tabular-nums">5</span>
      </div>
    );
  }
  if (id === 'doc_kpi_upcoming_visits') {
    return (
      <div className="h-12 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] px-3 py-2 flex items-center justify-between">
        <div className="space-y-1">
          <span className="block h-2 w-20 rounded bg-[var(--text-primary)]/70" />
          <span className="block h-1.5 w-12 rounded bg-[var(--text-secondary)]/45" />
        </div>
        <span className="font-sans text-lg font-semibold text-[var(--text-primary)] tabular-nums">0</span>
      </div>
    );
  }
  if (id === 'doc_kpi_followups') {
    return (
      <div className="h-12 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] px-3 py-2 flex items-center justify-between">
        <div className="space-y-1">
          <span className="block h-2 w-18 rounded bg-[var(--text-primary)]/70" />
          <span className="block h-1.5 w-10 rounded bg-[var(--text-secondary)]/45" />
        </div>
        <span className="font-sans text-lg font-semibold text-[var(--text-primary)] tabular-nums">0</span>
      </div>
    );
  }
  if (id === 'doc_quick_metrics' || id === 'doc_followup_status' || id === 'doc_outstanding_workload') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2.5 py-2 grid grid-cols-4 gap-1.5 items-center">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-7 rounded bg-[var(--card-bg)] border border-[var(--card-border)] px-1.5 py-1 flex flex-col justify-center gap-1">
            <span className="block h-1.5 w-6 rounded bg-[var(--primary)]/70" />
            <span className="block h-1 w-8 rounded bg-[var(--text-secondary)]/25" />
          </div>
        ))}
      </div>
    );
  }
  if (
    id === 'doc_age_distribution' ||
    id === 'doc_patient_growth' ||
    id === 'doc_patients_attention' ||
    id === 'doc_engagement_trend' ||
    id === 'doc_symptom_progress' ||
    id === 'doc_biomarker_monitoring' ||
    id === 'doc_symptom_severity_profile' ||
    id === 'doc_consultation_activity'
  ) {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-2 flex items-end gap-1.5">
        <span className="flex-1 h-3 rounded-t" style={{ backgroundColor: 'var(--sage-strong)', opacity: 0.65 }} />
        <span className="flex-1 h-6 rounded-t" style={{ backgroundColor: 'var(--sage-strong)', opacity: 0.9 }} />
        <span className="flex-1 h-4 rounded-t" style={{ backgroundColor: 'var(--butter-strong)', opacity: 0.85 }} />
        <span className="flex-1 h-7 rounded-t" style={{ backgroundColor: 'var(--primary)', opacity: 0.9 }} />
        <span className="flex-1 h-5 rounded-t" style={{ backgroundColor: 'var(--blush-strong)', opacity: 0.85 }} />
      </div>
    );
  }
  if (id === 'doc_symptom_heatmap') {
    return (
      <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-2.5 py-1.5 grid grid-cols-7 gap-1 items-center">
        {Array.from({ length: 14 }).map((_, i) => (
          <span
            key={i}
            className="h-2 rounded-xs"
            style={{
              backgroundColor:
                i % 4 === 0 ? 'var(--blush-fill)' : i % 3 === 0 ? 'var(--butter-fill)' : 'var(--sage-fill)',
            }}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="h-12 rounded-lg bg-[var(--page-bg)] border border-[var(--card-border)] px-3 py-2 space-y-1.5">
      <span className="block h-2 w-1/2 rounded bg-[var(--primary)]/60" />
      <span className="block h-1.5 w-full rounded bg-[var(--text-secondary)]/25" />
    </div>
  );
}

export const ComponentLibraryPanel: React.FC<ComponentLibraryPanelProps> = ({
  isOpen,
  onClose,
  entries,
  currentItems,
  ctx,
  categories,
  onAddComponent,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const activeCategories = categories || CATEGORIES;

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
    <AnimatedOverlay
      open={isOpen}
      onClose={onClose}
      variant="drawer"
      zIndexClassName="z-50"
      backdropClassName="backdrop-blur-xs flex justify-end"
      ariaLabel={DASHBOARD_STRINGS.editor.libraryTitle}
      panelClassName="w-full max-w-md bg-[var(--card-bg)] border-l border-[var(--card-border)] h-full flex flex-col shadow-2xl"
    >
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
              className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  category === cat.id
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--card-border)]'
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
                className="p-3.5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2.5"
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
    </AnimatedOverlay>
  );
};
