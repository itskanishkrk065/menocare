import React, { useState, useEffect } from 'react';
import {
  Pill,
  CheckCircle2,
  Plus,
  Clock,
  X,
  Trash2,
} from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import { api } from '../../api/client';
import {
  AnimatedCheckmark,
  CollapsibleListItem,
  EmptyState,
  HatchedProgressBar,
  StatusPill,
  SwipeActionRow,
  useToast,
} from '../shared';

function formatMedicationCategory(category?: string | null): string {
  const key = String(category || 'hrt').toLowerCase();
  if (key === 'hrt') return 'HRT';
  if (key === 'non_hormonal') return 'Non-Hormonal';
  if (key === 'supplement') return 'Supplement';
  return key
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export const MedicationAdherenceCard: React.FC<{ onLogged?: () => void }> = ({ onLogged }) => {
  const toast = useToast();
  const [medications, setMedications] = useState<any[]>([]);
  const [adherenceStats, setAdherenceStats] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // New med form state
  const [isAdding, setIsAdding] = useState(false);
  const [newMedName, setNewMedName] = useState('');
  const [newMedDosage, setNewMedDosage] = useState('');
  const [newMedFreq, setNewMedFreq] = useState('daily');
  const [newMedCategory, setNewMedCategory] = useState('hrt');
  const [newMedInstructions, setNewMedInstructions] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    loadMedications();
  }, []);

  const loadMedications = async () => {
    setIsLoading(true);
    try {
      const [meds, stats] = await Promise.all([
        api.listMedications().catch(() => []),
        api.getAdherenceStats().catch(() => null),
      ]);
      setMedications(meds);
      setAdherenceStats(stats);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleTaken = async (medId: string) => {
    try {
      await api.toggleMedication(medId);
      await loadMedications();
      if (onLogged) onLogged();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update dose.');
    }
  };

  const handleDeleteMedication = async (medId: string) => {
    setDeletingId(medId);
    try {
      await api.deleteMedication(medId);
      setConfirmDeleteId(null);
      toast.success('Medication removed');
      await loadMedications();
      if (onLogged) onLogged();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove medication.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleAddMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMedName.trim() || !newMedDosage.trim()) return;

    setIsSubmitting(true);
    try {
      await api.createMedication({
        name: newMedName.trim(),
        dosage: newMedDosage.trim(),
        frequency: newMedFreq,
        category: newMedCategory,
        instructions: newMedInstructions.trim() || undefined,
      });
      setIsAdding(false);
      setNewMedName('');
      setNewMedDosage('');
      setNewMedFreq('daily');
      setNewMedCategory('hrt');
      setNewMedInstructions('');
      toast.success('Medication saved');
      await loadMedications();
      if (onLogged) onLogged();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save medication.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeMeds = medications.filter((m) => m.is_active !== false);
  const takenTodayCount = activeMeds.filter((m) => m.is_taken_today || m.taken_today).length;
  const todayPct =
    activeMeds.length > 0
      ? Math.min(100, Math.round((takenTodayCount / activeMeds.length) * 100))
      : 0;

  return (
    <div className="mc-studio-card p-4 sm:p-6 space-y-5 sm:space-y-6">
      {/* Header & Inline Adherence KPI */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <Pill className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Medications &amp; Adherence
            </h3>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
              Daily hormone therapy, non-hormonal treatments, and supplements.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-5 flex-wrap">
          <div className="text-left sm:text-right">
            <span className="text-[11.5px] font-medium text-[var(--text-muted)] block">
              30-Day Adherence
            </span>
            <span className="font-sans text-[24px] font-semibold leading-tight text-[var(--primary)] tabular-nums">
              {adherenceStats?.adherence_pct != null ? `${adherenceStats.adherence_pct}%` : '—'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsAdding(!isAdding)}
            className="mc-press min-h-[40px] h-10 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold shadow-warm-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {isAdding ? (
              <X className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isAdding ? 'Cancel' : 'Add Medication'}</span>
          </button>
        </div>
      </div>

      {/* Today's Adherence Hatched Progress */}
      {activeMeds.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className="font-semibold text-[var(--text-primary)]">
              Today&apos;s Progress
            </span>
            <span className="font-semibold text-[var(--primary)] tabular-nums">
              {takenTodayCount} of {activeMeds.length} taken ({todayPct}%)
            </span>
          </div>
          <HatchedProgressBar
            valuePct={todayPct}
            tone="primary"
            ariaLabel="Today's medication adherence"
          />
        </div>
      )}

      {/* Add Form */}
      {isAdding && (
        <form
          onSubmit={handleAddMedication}
          className="p-4 sm:p-5 bg-[var(--surface-tint)] border border-[var(--border-hairline)] rounded-2xl space-y-4"
        >
          <h4 className="font-sans text-[14px] font-semibold text-[var(--text-primary)]">
            Add Prescription or Supplement
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                Medication Name
              </label>
              <input
                type="text"
                required
                value={newMedName}
                onChange={(e) => setNewMedName(e.target.value)}
                placeholder="e.g. Micronized Progesterone (Prometrium)"
                className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                Dosage &amp; Delivery Route
              </label>
              <input
                type="text"
                required
                value={newMedDosage}
                onChange={(e) => setNewMedDosage(e.target.value)}
                placeholder="e.g. 100mg Oral capsule nightly"
                className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                Frequency
              </label>
              <select
                value={newMedFreq}
                onChange={(e) => setNewMedFreq(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <option value="daily">Once Daily (Nightly)</option>
                <option value="twice_daily">Twice Daily</option>
                <option value="cyclical_14d">Cyclical (14 Days / Month)</option>
                <option value="weekly_patch">Twice-Weekly Transdermal Patch</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                Category
              </label>
              <select
                value={newMedCategory}
                onChange={(e) => setNewMedCategory(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <option value="hrt">Systemic / Local HRT</option>
                <option value="non_hormonal">Non-Hormonal Vasomotor Modulator</option>
                <option value="supplement">Nutraceutical / Bone Support</option>
              </select>
            </div>
          </div>

          <div className="text-xs">
            <label htmlFor="med-instructions-input" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
              Instructions (optional)
            </label>
            <input
              id="med-instructions-input"
              type="text"
              value={newMedInstructions}
              onChange={(e) => setNewMedInstructions(e.target.value)}
              placeholder="e.g. Take with food in the evening"
              maxLength={500}
              className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            />
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="mc-press min-h-[44px] sm:min-h-0 sm:h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold shadow-warm-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Saving…' : 'Save Prescription'}
            </button>
          </div>
        </form>
      )}

      {/* Medication Hairline Ledger */}
      <div>
        {isLoading && medications.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
            Loading medications…
          </div>
        ) : medications.length === 0 ? (
          <EmptyState
            compact
            icon={<Pill className="w-5 h-5" aria-hidden="true" />}
            title="No active prescriptions logged yet"
            description='Click "Add Medication" above to begin tracking your daily regimen.'
          />
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            <AnimatePresence initial={false}>
              {medications.map((med) => {
                const isTakenToday = med.is_taken_today || med.taken_today;
                return (
                  <CollapsibleListItem key={med.id}>
                    <SwipeActionRow
                      actionLabel={isTakenToday ? 'Logged' : 'Taken'}
                      actionTone="primary"
                      onSwipeAction={isTakenToday ? undefined : () => handleToggleTaken(med.id)}
                    >
                      <div className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--card-bg)]">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isTakenToday
                          ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                          : 'bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                      }`}
                    >
                      <Pill className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[13.5px] text-[var(--text-primary)]">
                          {med.name}
                        </span>
                        <StatusPill tone="accent">
                          {formatMedicationCategory(med.category)}
                        </StatusPill>
                      </div>
                      <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                        {med.dosage} ·{' '}
                        <span className="capitalize">
                          {med.frequency?.replace(/_/g, ' ')}
                        </span>
                      </p>
                      {med.instructions && (
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5 italic">
                          {med.instructions}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-end sm:self-center shrink-0">
                    <span
                      className={`text-[12px] font-medium ${
                        isTakenToday
                          ? 'text-[var(--primary)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isTakenToday ? 'Taken today' : 'Pending'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleTaken(med.id)}
                      className={`mc-press min-h-[40px] h-10 px-3.5 rounded-full text-[12px] font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                        isTakenToday
                          ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                          : 'bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)]'
                      }`}
                    >
                      {isTakenToday ? (
                        <AnimatedCheckmark size={14} />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isTakenToday ? 'Logged' : 'Mark Taken'}</span>
                    </button>

                    {confirmDeleteId === med.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingId === med.id}
                          onClick={() => handleDeleteMedication(med.id)}
                          className="mc-press min-h-[40px] px-3 py-2 rounded-full bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-[11.5px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {deletingId === med.id ? 'Removing…' : 'Remove'}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === med.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] px-3 py-2 rounded-full bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11.5px] font-medium transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(med.id)}
                        aria-label={`Remove ${med.name}`}
                        title={`Remove ${med.name}`}
                        className="min-w-[40px] min-h-[40px] rounded-full text-[var(--text-muted)] hover:text-[var(--blush-text)] hover:bg-[var(--blush-fill)] border border-transparent hover:border-[var(--urgent-border)] inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                      </div>
                    </div>
                  </SwipeActionRow>
                </CollapsibleListItem>
              );
            })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Subtle Adherence Context Note */}
      <div className="pt-4 border-t border-[var(--border-hairline)] flex items-start gap-2 text-[12px] text-[var(--text-muted)]">
        <Clock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          Based on active medications logged over the last 30 days. Each day without an entry counts as an unlogged dose, so your rate rises as you keep marking doses taken.
        </p>
      </div>
    </div>
  );
};
