import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Flame, MoreHorizontal, Pill as PillIcon, Plus, Trash2, Undo } from 'lucide-react';
import { api } from '../../api/client';
import { useMobileChrome } from '../MobileRoot';
import { EmptyState, Pill, Ring, Skeleton, SwipeRow, useHaptics } from '../controls';
import { humanize } from './TodayScreen';
import { AddMedicationSheet, MedicationDetailSheet, isTakenToday } from './CycleMedicationSheets';

interface AdherenceStats {
  adherence_pct: number | null;
  streak_days?: number | null;
  active_medications_count?: number | null;
  taken_today_count?: number | null;
  logs_last_30d?: number | null;
}

const isBusyWith = (busy: string | null, id: string) => busy === id;

/* ---------------------------------------------------------------------------------------------- */
/* Adherence                                                                                       */
/* ---------------------------------------------------------------------------------------------- */

const AdherenceCard: React.FC<{ stats: AdherenceStats | null | 'loading'; takenToday: number; total: number }> = ({
  stats,
  takenToday,
  total,
}) => {
  const loading = stats === 'loading';
  const pct = stats && stats !== 'loading' && typeof stats.adherence_pct === 'number' ? stats.adherence_pct : null;
  const streak = stats && stats !== 'loading' ? Number(stats.streak_days) || 0 : 0;
  const doses = pct !== null && stats && stats !== 'loading' && typeof stats.logs_last_30d === 'number' ? stats.logs_last_30d : null;
  const todayPct = total > 0 ? Math.round((takenToday / total) * 100) : 0;

  return (
    <section className="mc-mob-card p-4" aria-label="Medication adherence">
      <div className="flex items-center gap-4">
        {loading ? (
          <Skeleton className="w-[104px] h-[104px] shrink-0" style={{ borderRadius: 999 }} />
        ) : (
          <Ring
            value={pct !== null ? pct / 100 : 0}
            size={104}
            stroke={10}
            label={pct !== null ? `${pct} percent of doses taken in the last 30 days` : 'Adherence not available yet'}
          >
            {pct !== null ? (
              <>
                <span className="font-serif text-[26px] leading-none font-medium text-[var(--text-primary)]">{pct}%</span>
                <span className="text-[12px] font-semibold text-[var(--text-muted)] mt-1">taken</span>
              </>
            ) : (
              <span className="text-[20px] text-[var(--text-muted)]">—</span>
            )}
          </Ring>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold leading-tight text-[var(--text-primary)] m-0">Taken as planned</h2>
          <p className="text-[13px] leading-snug text-[var(--text-secondary)] mt-1 mb-0">
            Over the last 30 days
            {doses !== null ? ` · ${doses} ${doses === 1 ? 'dose' : 'doses'} logged` : ''}
          </p>
          {streak > 1 ? (
            <Pill tone="sand" className="mt-2">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              {streak}-day streak
            </Pill>
          ) : null}
        </div>
      </div>

      {total > 0 ? (
        <div className="mt-4 pt-4 border-t border-[var(--border-hairline)]">
          <div className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className="font-semibold text-[var(--text-primary)]">Today</span>
            <span className="font-semibold text-[var(--primary)] tabular-nums">
              {takenToday} of {total} taken
            </span>
          </div>
          <div
            className="h-2 rounded-full bg-[var(--surface-secondary)] overflow-hidden mt-2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={todayPct}
            aria-label={`${takenToday} of ${total} doses taken today`}
          >
            <div
              className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300 ease-out"
              style={{ width: `${todayPct}%` }}
            />
          </div>
        </div>
      ) : null}

      <p className="flex items-start gap-2 text-[12px] leading-snug text-[var(--text-muted)] mt-4 mb-0">
        <Clock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Based on active medications logged over the last 30 days. Each day without an entry counts as an unlogged dose, so your
          rate rises as you keep marking doses taken.
        </span>
      </p>
    </section>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* One medication                                                                                  */
/* ---------------------------------------------------------------------------------------------- */

const MedicationRow: React.FC<{
  med: any;
  taken: boolean;
  busy: boolean;
  onToggle: (med: any) => void;
  onMore: (med: any) => void;
  onRemove: (med: any) => void;
}> = ({ med, taken, busy, onToggle, onMore, onRemove }) => (
  <div role="listitem">
    <SwipeRow
      leading={[
        {
          key: 'taken',
          label: taken ? 'Undo' : 'Taken',
          icon: taken ? Undo : Check,
          tone: 'success',
          fullSwipe: true,
          onClick: () => onToggle(med),
        },
      ]}
      actions={[
        {
          key: 'delete',
          label: 'Delete',
          icon: Trash2,
          tone: 'danger',
          fullSwipe: true,
          onClick: () => onRemove(med),
        },
      ]}
    >
      <div
        className="flex items-stretch"
        style={{ background: taken ? 'color-mix(in srgb, var(--accent-soft) 55%, var(--card-bg))' : 'var(--card-bg)' }}
      >
        <button
          type="button"
          className="mc-mob-row flex-1"
          aria-pressed={taken}
          aria-label={`${med.name}, ${humanize([med.dosage, med.frequency].filter(Boolean).join(', '))}. ${
            taken ? 'Taken today. Tap to undo.' : 'Not taken yet. Tap to mark as taken.'
          }`}
          disabled={busy}
          onClick={() => onToggle(med)}
        >
          <span className="mc-mob-row__leading">
            <span
              className="w-9 h-9 rounded-full inline-flex items-center justify-center"
              style={
                taken
                  ? { background: 'var(--primary)', color: 'var(--text-on-accent)' }
                  : { background: 'var(--surface-secondary)', color: 'var(--text-muted)', border: '1.5px dashed var(--border-strong)' }
              }
              aria-hidden="true"
            >
              {taken ? <Check className="w-[18px] h-[18px]" strokeWidth={3} /> : null}
            </span>
          </span>
          <span className="mc-mob-row__text">
            <span className="mc-mob-row__title line-clamp-2">{med.name}</span>
            <span className="mc-mob-row__subtitle truncate">
              {humanize([med.dosage, med.frequency].filter(Boolean).join(' · ')) || 'No dosage recorded'}
            </span>
          </span>
        </button>
        <button
          type="button"
          className="mc-mob-iconbtn self-center shrink-0"
          style={{ marginRight: 2 }}
          aria-label={`About ${med.name}`}
          aria-haspopup="dialog"
          onClick={() => onMore(med)}
        >
          <MoreHorizontal className="w-[20px] h-[20px]" aria-hidden="true" />
        </button>
      </div>
    </SwipeRow>
  </div>
);

/* ---------------------------------------------------------------------------------------------- */
/* The segment                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

/**
 * Today's doses. A tap (or a short swipe right) marks a dose taken; a swipe left offers Delete,
 * which takes the row away and can be undone for a few seconds. The same actions sit in the
 * row's detail sheet, for keyboards and screen readers.
 */
export const CycleMedications: React.FC<{ medications: any[]; onChange: () => void }> = ({ medications, onChange }) => {
  const { showToast, pushSheet } = useMobileChrome();
  const vibrate = useHaptics();

  const [flips, setFlips] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  // Medications created here (Undo, Add) are shown at once and handed over to the portal's
  // list once that list has them: a reload that was already on its way can land without them.
  const [createdHere, setCreatedHere] = useState<Record<string, any>>({});
  const [stats, setStats] = useState<AdherenceStats | null | 'loading'>('loading');

  const flipsRef = useRef(flips);
  flipsRef.current = flips;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const active = useMemo(() => {
    const fromPortal = (medications || []).filter((med) => med && med.is_active !== false);
    const extras = Object.values(createdHere).filter((med) => med && !fromPortal.some((item) => String(item.id) === String(med.id)));
    return [...fromPortal, ...extras];
  }, [medications, createdHere]);
  const visible = useMemo(() => active.filter((med) => !removed[String(med.id)]), [active, removed]);
  const takenToday = visible.filter((med) => flips[String(med.id)] ?? isTakenToday(med)).length;

  const loadStats = useCallback(async () => {
    try {
      setStats((await api.getAdherenceStats()) as AdherenceStats);
    } catch {
      setStats(null);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  // Once the real list confirms a change, the optimistic value is no longer needed.
  useEffect(() => {
    setFlips((current) => {
      const next: Record<string, boolean> = {};
      for (const [id, value] of Object.entries(current)) {
        const med = active.find((item) => String(item.id) === id);
        if (med && isTakenToday(med) !== value) next[id] = value;
      }
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [active]);

  // A removed medication is kept hidden only until the list has let go of it, and one created
  // here only until the list has picked it up.
  useEffect(() => {
    const present = new Set((medications || []).map((med) => String(med.id)));
    setRemoved((current) => {
      const next: Record<string, boolean> = {};
      let changed = false;
      for (const [id, value] of Object.entries(current)) {
        if (present.has(id)) next[id] = value;
        else changed = true;
      }
      return changed ? next : current;
    });
    setCreatedHere((current) => {
      const next: Record<string, any> = {};
      let changed = false;
      for (const [id, value] of Object.entries(current)) {
        if (!present.has(id)) next[id] = value;
        else changed = true;
      }
      return changed ? next : current;
    });
  }, [medications]);

  const toggle = useCallback(
    async (med: any) => {
      const id = String(med.id);
      if (busyRef.current) return;
      const nextValue = !(flipsRef.current[id] ?? isTakenToday(med));
      vibrate(nextValue ? 'success' : 'light');
      setFlips((current) => ({ ...current, [id]: nextValue }));
      setBusy(id);
      try {
        await api.toggleMedication(id);
        onChange();
        void loadStats();
      } catch {
        setFlips((current) => {
          const rest = { ...current };
          delete rest[id];
          return rest;
        });
        vibrate('warning');
        showToast('Could not save that dose. Please try again.');
      } finally {
        setBusy(null);
      }
    },
    [loadStats, onChange, showToast, vibrate]
  );

  /** Puts a medication created on this screen in front of the patient right away. */
  const created = useCallback(
    (medication: any) => {
      if (medication?.id) setCreatedHere((current) => ({ ...current, [String(medication.id)]: medication }));
      onChange();
      void loadStats();
    },
    [loadStats, onChange]
  );

  const undoRemove = useCallback(
    async (med: any) => {
      try {
        const restored = await api.createMedication({
          name: med.name,
          dosage: med.dosage,
          frequency: med.frequency,
          category: med.category,
          instructions: typeof med.instructions === 'string' && med.instructions.trim() ? med.instructions : undefined,
        });
        created(restored);
        showToast(`${med.name} restored.`);
      } catch {
        showToast('Could not restore it. Add it again with “Add medication”.');
      }
    },
    [created, showToast]
  );

  const remove = useCallback(
    async (med: any): Promise<boolean> => {
      const id = String(med.id);
      vibrate('medium');
      setRemoved((current) => ({ ...current, [id]: true }));
      // The way back is offered at once, while the removal is still on its way.
      showToast(`${med.name} removed.`, { label: 'Undo', onClick: () => void undoRemove(med) }, 5000);
      try {
        await api.deleteMedication(id);
        onChange();
        void loadStats();
        return true;
      } catch {
        setRemoved((current) => {
          const rest = { ...current };
          delete rest[id];
          return rest;
        });
        vibrate('warning');
        showToast('Could not remove that medication. Please try again.');
        return false;
      }
    },
    [loadStats, onChange, showToast, undoRemove, vibrate]
  );

  const openDetail = (med: any) =>
    pushSheet({
      key: `medication:${med.id}`,
      title: med.name,
      content: (
        <MedicationDetailSheet
          med={med}
          taken={flipsRef.current[String(med.id)] ?? isTakenToday(med)}
          onToggle={() => void toggle(med)}
          onRemove={remove}
        />
      ),
    });

  const openAdd = () =>
    pushSheet({ key: 'medication:add', title: 'Add medication', tall: true, content: <AddMedicationSheet onSaved={created} /> });

  return (
    <div className="space-y-4">
      <AdherenceCard stats={stats} takenToday={takenToday} total={visible.length} />

      {active.length === 0 ? (
        <div className="mc-mob-card">
          <EmptyState
            icon={PillIcon}
            title="No medications yet"
            description="Add what you take each day, then mark each dose with one tap."
            action={{ label: 'Add medication', onClick: openAdd }}
            compact
          />
        </div>
      ) : (
        <div className="space-y-2.5" role="list" aria-label="Medications">
          {visible.map((med) => {
            const id = String(med.id);
            return (
              <MedicationRow
                key={id}
                med={med}
                taken={flips[id] ?? isTakenToday(med)}
                busy={isBusyWith(busy, id)}
                onToggle={(item) => void toggle(item)}
                onMore={openDetail}
                onRemove={(item) => void remove(item)}
              />
            );
          })}
          <button
            type="button"
            className="w-full min-h-[52px] rounded-[18px] border border-dashed border-[var(--border-strong)] text-[14px] font-semibold text-[var(--primary)] inline-flex items-center justify-center gap-2 bg-transparent"
            onClick={openAdd}
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            Add medication
          </button>
        </div>
      )}
    </div>
  );
};
