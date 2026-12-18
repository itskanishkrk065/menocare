import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Clock,
  BookOpen,
  Award,
  Bookmark,
  Compass,
  Lock,
  Plus,
  Edit3,
  Trash2,
  Search,
  Check,
  ExternalLink,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../../api/client';
import {
  CollapsibleListItem,
  PageTransitionContainer,
  SegmentedControl,
  StatusPill,
  SwipeActionRow,
  TOGGLE_SPRING,
  useToast,
} from '../shared';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';
import { EMPTY_STATES, FEEDBACK_COPY, toFriendlyErrorMessage } from '../../utils/microcopy';
import type {
  JournalEntry,
  Milestone,
  SavedInsight,
  SavedInsightType,
  TimelineEventItem,
  WeeklyReflection,
  HealthPriorityCode,
} from '../../types/personalisation';
import { HEALTH_PRIORITY_OPTIONS } from '../../types/personalisation';

interface MyHealthJourneyViewProps {
  healthPriorities?: HealthPriorityCode[];
  weeklyReflectionsEnabled?: boolean;
  onNavigateTab?: (tab: string) => void;
  onToggleReflections?: (enabled: boolean) => void;
}

type JourneySubTab = 'timeline' | 'journal' | 'milestones' | 'saved' | 'reflections';

const TIMELINE_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'All activity' },
  { id: 'tracking', label: 'Symptom tracking' },
  { id: 'journal', label: 'Personal notes' },
  { id: 'medication', label: 'Medication' },
  { id: 'appointments', label: 'Appointments & reports' },
  { id: 'cycle', label: 'Cycle history' },
  { id: 'milestones', label: 'Milestones' },
];

function getJournalDraftStorageKey(): string {
  try {
    const rawUser = localStorage.getItem('menocare_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const userId = parsed?.user_id || parsed?.id || parsed?.user?.id;
      if (userId) {
        return `menocare_journal_draft_v1_${String(userId)}`;
      }
    }
  } catch {
    // fall through to the anonymous key
  }
  return 'menocare_journal_draft_v1_anon';
}

const LEGACY_GLOBAL_JOURNAL_DRAFT_KEY = 'menocare_journal_draft_v1';

export const MyHealthJourneyView: React.FC<MyHealthJourneyViewProps> = ({
  healthPriorities = [],
  weeklyReflectionsEnabled = true,
  onNavigateTab,
  onToggleReflections,
}) => {
  const toast = useToast();
  const draftStorageKey = useMemo(() => getJournalDraftStorageKey(), []);
  const [subTab, setSubTab] = useState<JourneySubTab>('timeline');

  // Timeline state
  const [timelineItems, setTimelineItems] = useState<TimelineEventItem[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelineHasMore, setTimelineHasMore] = useState(false);
  const [timelineCategory, setTimelineCategory] = useState<string>('all');
  const [timelinePriority, setTimelinePriority] = useState<string>('');
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Single-row horizontally scrollable category ribbon (never wraps into stacked rows on mobile)
  const filterRibbonRef = useRef<HTMLDivElement | null>(null);
  const [filterRibbonOverflow, setFilterRibbonOverflow] = useState(false);

  const updateFilterRibbonOverflow = useCallback(() => {
    const el = filterRibbonRef.current;
    if (!el) return;
    setFilterRibbonOverflow(el.scrollWidth - el.scrollLeft - el.clientWidth > 4);
  }, []);

  const selectTimelineCategory = useCallback((id: string) => {
    setTimelineCategory(id);
    // Container-only scrolling (never scrollIntoView, so the outer page never jumps)
    const el = filterRibbonRef.current;
    if (!el) return;
    const chip = el.querySelector<HTMLElement>(`[data-filter-id="${id}"]`);
    if (!chip) return;
    const targetLeft = chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: Math.max(0, targetLeft), behavior: reduceMotion ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    if (subTab !== 'timeline') return;
    const el = filterRibbonRef.current;
    updateFilterRibbonOverflow();
    if (!el) return;

    // Web fonts can change chip widths after first paint — re-measure once they settle.
    const lateTimer = window.setTimeout(updateFilterRibbonOverflow, 450);
    const fontsReady =
      typeof document !== 'undefined' && (document as Document & { fonts?: FontFaceSet }).fonts
        ? (document as Document & { fonts?: FontFaceSet }).fonts?.ready
        : null;
    fontsReady?.then?.(() => updateFilterRibbonOverflow()).catch(() => {});

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateFilterRibbonOverflow);
      return () => {
        window.clearTimeout(lateTimer);
        window.removeEventListener('resize', updateFilterRibbonOverflow);
      };
    }
    const ro = new ResizeObserver(() => updateFilterRibbonOverflow());
    ro.observe(el);
    window.addEventListener('resize', updateFilterRibbonOverflow);
    return () => {
      window.clearTimeout(lateTimer);
      ro.disconnect();
      window.removeEventListener('resize', updateFilterRibbonOverflow);
    };
  }, [subTab, updateFilterRibbonOverflow]);

  // Journal state
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [journalSearch, setJournalSearch] = useState('');
  const [journalCategory, setJournalCategory] = useState('');
  const [noteTitle, setNoteTitle] = useState(() => {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      return raw ? JSON.parse(raw).title || '' : '';
    } catch {
      return '';
    }
  });
  const [noteBody, setNoteBody] = useState(() => {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      return raw ? JSON.parse(raw).body || '' : '';
    } catch {
      return '';
    }
  });
  const [noteDate, setNoteDate] = useState(() => getLocalTodayISO());
  const [noteCategory, setNoteCategory] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);

  // The pre-fix global draft key was shared by every account on the device, so it may
  // hold another patient's unsaved text. Clear it once; drafts are per-user from now on.
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_GLOBAL_JOURNAL_DRAFT_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      if (noteTitle || noteBody) {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({ title: noteTitle, body: noteBody })
        );
      } else {
        localStorage.removeItem(draftStorageKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [draftStorageKey, noteTitle, noteBody]);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState('');
  const [editNoteBody, setEditNoteBody] = useState('');

  // Milestones state
  const [milestones, setMilestones] = useState<Milestone[]>([]);

  // Saved insights state
  const [savedInsights, setSavedInsights] = useState<SavedInsight[]>([]);
  const [savedTypeFilter, setSavedTypeFilter] = useState<string>('');
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null);
  const [bookmarkNoteDraft, setBookmarkNoteDraft] = useState('');

  // Reflection state
  const [reflection, setReflection] = useState<WeeklyReflection | null>(null);
  const [reflectionDays, setReflectionDays] = useState<7 | 30>(7);

  const loadTimeline = useCallback(
    async (offset: number = 0, append: boolean = false) => {
      setTimelineLoading(true);
      try {
        const res = await api.getTimeline({
          category: timelineCategory,
          priority: timelinePriority || undefined,
          limit: 20,
          offset,
        });
        setTimelineItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTimelineTotal(res.total);
        setTimelineHasMore(res.has_more);
      } catch (err: any) {
        toast.error(
          'Could not load timeline',
          toFriendlyErrorMessage(err, 'Please try again in a moment.')
        );
      } finally {
        setTimelineLoading(false);
      }
    },
    [timelineCategory, timelinePriority, toast]
  );

  const loadJournal = useCallback(async () => {
    try {
      const res = await api.listJournalEntries({
        q: journalSearch || undefined,
        category: journalCategory || undefined,
      });
      setJournalEntries(res);
    } catch (err: any) {
      toast.error(
        'Could not load journal notes',
        toFriendlyErrorMessage(err, 'Please try again in a moment.')
      );
    }
  }, [journalSearch, journalCategory, toast]);

  const loadMilestones = useCallback(async () => {
    try {
      const res = await api.listMilestones();
      setMilestones(res);
    } catch (err: any) {
      toast.error(
        'Could not load milestones',
        toFriendlyErrorMessage(err, 'Please try again in a moment.')
      );
    }
  }, [toast]);

  const loadSavedInsights = useCallback(async () => {
    try {
      const res = await api.listSavedInsights(
        (savedTypeFilter || undefined) as SavedInsightType | undefined
      );
      setSavedInsights(res);
    } catch (err: any) {
      toast.error(
        'Could not load saved insights',
        toFriendlyErrorMessage(err, 'Please try again in a moment.')
      );
    }
  }, [savedTypeFilter, toast]);

  const loadReflection = useCallback(async () => {
    try {
      const res = await api.getWeeklyReflection(reflectionDays);
      setReflection(res);
    } catch (err: any) {
      toast.error(
        'Could not load reflection',
        toFriendlyErrorMessage(err, 'Please try again in a moment.')
      );
    }
  }, [reflectionDays, toast]);

  useEffect(() => {
    if (subTab === 'timeline') loadTimeline(0, false);
    if (subTab === 'journal') loadJournal();
    if (subTab === 'milestones') loadMilestones();
    if (subTab === 'saved') loadSavedInsights();
    if (subTab === 'reflections') loadReflection();
  }, [subTab, loadTimeline, loadJournal, loadMilestones, loadSavedInsights, loadReflection]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteBody.trim()) return;
    try {
      const created = await api.createJournalEntry({
        title: noteTitle.trim(),
        body: noteBody.trim(),
        entry_date: noteDate,
        category: noteCategory || null,
      });
      setJournalEntries((prev) => [created, ...prev]);
      setNoteTitle('');
      setNoteBody('');
      setNoteCategory('');
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore storage errors
      }
      setNoteSavedMsg(FEEDBACK_COPY.noteSaved);
      setTimeout(() => setNoteSavedMsg(null), 2500);
    } catch (err: any) {
      toast.error(
        'Could not save note',
        toFriendlyErrorMessage(err, 'Please try again.')
      );
    }
  };

  const handleSaveEditNote = async (id: string) => {
    if (!editNoteTitle.trim() || !editNoteBody.trim()) return;
    try {
      const updated = await api.updateJournalEntry(id, {
        title: editNoteTitle.trim(),
        body: editNoteBody.trim(),
      });
      setJournalEntries((prev) => prev.map((n) => (n.id === id ? updated : n)));
      setEditingNoteId(null);
    } catch (err: any) {
      toast.error(
        'Could not update note',
        toFriendlyErrorMessage(err, 'Please try again.')
      );
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await api.deleteJournalEntry(id);
      setJournalEntries((prev) => prev.filter((n) => n.id !== id));
    } catch (err: any) {
      toast.error(
        'Could not delete note',
        toFriendlyErrorMessage(err, 'Please try again.')
      );
    }
  };

  const handleSaveBookmarkNote = async (id: string) => {
    try {
      const updated = await api.updateSavedInsightNote(id, bookmarkNoteDraft.trim() || null);
      setSavedInsights((prev) => prev.map((b) => (b.id === id ? updated : b)));
      setEditingBookmarkId(null);
    } catch (err: any) {
      toast.error(
        'Could not update saved insight note',
        toFriendlyErrorMessage(err, 'Please try again.')
      );
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    try {
      await api.deleteSavedInsight(id);
      setSavedInsights((prev) => prev.filter((b) => b.id !== id));
    } catch (err: any) {
      toast.error(
        'Could not remove saved insight',
        toFriendlyErrorMessage(err, 'Please try again.')
      );
    }
  };

  return (
    <div className="space-y-6 pb-8 mc-stagger">
      {/* Sub-navigation & Privacy Note (Open-Canvas Bar) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto overscroll-x-contain scrollbar-none py-0.5"
          role="tablist"
          aria-label="Health Journey sections"
        >
          {(
            [
              { id: 'timeline', label: 'Timeline', icon: Clock },
              { id: 'journal', label: 'Journal', icon: BookOpen },
              { id: 'milestones', label: 'Milestones', icon: Award },
              { id: 'saved', label: 'Saved Insights', icon: Bookmark },
              { id: 'reflections', label: 'Reflections', icon: Compass },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`relative mc-press shrink-0 whitespace-nowrap min-h-[40px] px-4 py-2 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  active
                    ? 'text-[var(--text-on-accent)]'
                    : 'bg-[var(--card-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                }`}
                style={
                  active ? undefined : { border: '1px solid var(--mc-studio-border)' }
                }
              >
                {active && (
                  <motion.span
                    layoutId="journey-subtab-pill"
                    transition={TOGGLE_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--primary)] shadow-warm-xs"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)] shrink-0">
          <Lock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>Notes and bookmarks stay private</span>
        </span>
      </div>

      <PageTransitionContainer pageKey={subTab}>
      {/* 1. MY TIMELINE */}
      {subTab === 'timeline' && (
        <section className="mc-studio-card p-4 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <div className="relative w-full min-w-0 lg:flex-1">
              <div
                ref={filterRibbonRef}
                onScroll={updateFilterRibbonOverflow}
                className="relative flex flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain scrollbar-none py-1"
                role="tablist"
                aria-label="Filter timeline by category"
              >
                {TIMELINE_FILTERS.map((f) => {
                  const active = timelineCategory === f.id;
                  return (
                    <button
                      key={f.id}
                      data-filter-id={f.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => selectTimelineCategory(f.id)}
                      className={`relative mc-press shrink-0 whitespace-nowrap min-h-[40px] px-3.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                        active
                          ? 'text-[var(--primary)]'
                          : 'bg-[var(--surface-tint)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="journey-timeline-filter-pill"
                          transition={TOGGLE_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-[var(--accent-soft)]"
                        />
                      )}
                      <span className="relative z-10">{f.label}</span>
                    </button>
                  );
                })}
              </div>
              {filterRibbonOverflow && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-xl"
                  style={{
                    background: 'linear-gradient(to left, var(--card-bg), transparent)',
                  }}
                />
              )}
            </div>

            {healthPriorities.length > 0 && (
              <select
                aria-label="Filter timeline by health priority"
                value={timelinePriority}
                onChange={(e) => setTimelinePriority(e.target.value)}
                className="min-h-[40px] px-3.5 rounded-full bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] text-[12px] text-[var(--text-primary)] shrink-0"
              >
                <option value="">All focus areas</option>
                {healthPriorities.map((p) => {
                  const opt = HEALTH_PRIORITY_OPTIONS.find((o) => o.code === p);
                  return (
                    <option key={p} value={p}>
                      Focus: {opt?.label || p}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {timelineItems.length === 0 && !timelineLoading ? (
            <div className="py-10 text-sm text-[var(--text-muted)] text-center">
              {EMPTY_STATES.journey}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-[var(--border-hairline)]">
                {timelineItems.map((ev) => (
                  <div
                    key={ev.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-semibold text-[var(--text-muted)] tabular-nums">
                          {ev.event_date}
                        </span>
                        <StatusPill
                          tone={
                            ev.source_type === 'patient_recorded'
                              ? 'accent'
                              : ev.source_type === 'clinician_recorded'
                              ? 'info'
                              : 'neutral'
                          }
                        >
                          {ev.source_label}
                        </StatusPill>
                        {ev.is_estimated && (
                          <StatusPill tone="neutral">Estimated</StatusPill>
                        )}
                      </div>
                      <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        {ev.title}
                      </h3>
                      <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                        {ev.description}
                      </p>
                    </div>

                    {ev.link_tab && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(ev.link_tab!)}
                        className="min-h-[38px] px-3 rounded-full text-[12.5px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] hover:underline inline-flex items-center gap-1 shrink-0 self-start sm:self-center transition-colors cursor-pointer"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {timelineHasMore && (
                <div className="pt-3 flex justify-center">
                  <button
                    type="button"
                    disabled={timelineLoading}
                    onClick={() => loadTimeline(timelineItems.length, true)}
                    className="mc-press min-h-[40px] px-5 rounded-full bg-[var(--surface-secondary)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    {timelineLoading
                      ? 'Loading…'
                      : `Load more (${timelineItems.length} of ${timelineTotal})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2. MY JOURNAL */}
      {subTab === 'journal' && (
        <section className="space-y-6">
          <form
            onSubmit={handleCreateNote}
            className="mc-studio-card p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                New Personal Note
              </h2>
              <span className="text-[12px] text-[var(--text-muted)]">Private to you</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <div className="md:col-span-6">
                <label
                  htmlFor="journal-title"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Title
                </label>
                <input
                  id="journal-title"
                  type="text"
                  required
                  maxLength={160}
                  placeholder="e.g. Woke up several times last night"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13.5px] text-[var(--text-primary)] transition-colors"
                />
              </div>
              <div className="md:col-span-3">
                <label
                  htmlFor="journal-date"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Date
                </label>
                <input
                  id="journal-date"
                  type="date"
                  required
                  value={noteDate}
                  onChange={(e) => setNoteDate(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13.5px] text-[var(--text-primary)] transition-colors"
                />
              </div>
              <div className="md:col-span-3">
                <label
                  htmlFor="journal-category"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Health area
                </label>
                <select
                  id="journal-category"
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13px] text-[var(--text-primary)] transition-colors"
                >
                  <option value="">General note</option>
                  {HEALTH_PRIORITY_OPTIONS.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="journal-body"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Your note
              </label>
              <textarea
                id="journal-body"
                required
                rows={3}
                maxLength={5000}
                placeholder="Write whatever you noticed or want to remember for later…"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] focus:bg-[var(--card-bg)] text-[13.5px] text-[var(--text-primary)] transition-colors"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {noteSavedMsg ? (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--primary)]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {noteSavedMsg}
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                className="mc-press min-h-[44px] px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Note</span>
              </button>
            </div>
          </form>

          <div className="mc-studio-card p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Saved Notes
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <Search
                    className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    placeholder="Search notes…"
                    value={journalSearch}
                    onChange={(e) => setJournalSearch(e.target.value)}
                    className="w-full sm:w-auto min-h-[40px] pl-9 pr-3.5 rounded-full bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] text-[12.5px] text-[var(--text-primary)]"
                  />
                </div>
                <select
                  aria-label="Filter notes by category"
                  value={journalCategory}
                  onChange={(e) => setJournalCategory(e.target.value)}
                  className="min-h-[40px] px-3.5 rounded-full bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] text-[12.5px] text-[var(--text-primary)]"
                >
                  <option value="">All areas</option>
                  {HEALTH_PRIORITY_OPTIONS.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {journalEntries.length === 0 ? (
              <div className="py-8 text-sm text-[var(--text-muted)] text-center">
                {EMPTY_STATES.journal}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                <AnimatePresence initial={false}>
                  {journalEntries.map((entry) => (
                    <CollapsibleListItem key={entry.id}>
                      <SwipeActionRow
                        actionLabel="Delete"
                        actionTone="danger"
                        onSwipeAction={editingNoteId === entry.id ? undefined : () => handleDeleteNote(entry.id)}
                      >
                        <div className="py-4 first:pt-0 last:pb-0 space-y-2 bg-[var(--card-bg)]">
                    {editingNoteId === entry.id ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          value={editNoteTitle}
                          onChange={(e) => setEditNoteTitle(e.target.value)}
                          className="w-full h-10 px-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                        />
                        <textarea
                          rows={3}
                          value={editNoteBody}
                          onChange={(e) => setEditNoteBody(e.target.value)}
                          className="w-full p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditNote(entry.id)}
                            className="mc-press min-h-[40px] px-4 py-1.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                              {entry.title}
                            </div>
                            <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums mt-0.5">
                              {entry.entry_date} · Updated {entry.updated_at.slice(0, 10)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`Edit note ${entry.title}`}
                              onClick={() => {
                                setEditingNoteId(entry.id);
                                setEditNoteTitle(entry.title);
                                setEditNoteBody(entry.body);
                              }}
                              className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete note ${entry.title}`}
                              onClick={() => handleDeleteNote(entry.id)}
                              className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-full bg-[var(--surface-tint)] hover:bg-[var(--blush-fill)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--status-error)] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[13.5px] text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                          {entry.body}
                        </p>
                      </>
                    )}
                        </div>
                      </SwipeActionRow>
                    </CollapsibleListItem>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. MY MILESTONES */}
      {subTab === 'milestones' && (
        <section className="mc-studio-card p-4 sm:p-6 space-y-5">
          <div className="pb-4 border-b border-[var(--border-hairline)]">
            <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Milestones
            </h2>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
              Quiet moments recognising your consistency in recording your health.
            </p>
          </div>
          {milestones.length === 0 ? (
            <div className="py-10 text-sm text-[var(--text-muted)] text-center">
              Your milestones will appear here as you build your health history.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {milestones.map((ms) => (
                <div
                  key={ms.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-sans text-[14.5px] font-semibold text-[var(--text-primary)]">
                        {ms.title}
                      </span>
                      <StatusPill tone="accent" className="capitalize">
                        {ms.category}
                      </StatusPill>
                    </div>
                    <p className="text-[13px] text-[var(--text-secondary)]">{ms.description}</p>
                  </div>
                  <span className="text-[12px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {ms.achieved_date}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. SAVED INSIGHTS */}
      {subTab === 'saved' && (
        <section className="mc-studio-card p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <div>
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Saved Insights
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                Observations, patterns, reports, and notes you bookmarked.
              </p>
            </div>
            <select
              aria-label="Filter saved insights by type"
              value={savedTypeFilter}
              onChange={(e) => setSavedTypeFilter(e.target.value)}
              className="min-h-[40px] px-3.5 rounded-full bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] text-[12.5px] text-[var(--text-primary)]"
            >
              <option value="">All saved items</option>
              <option value="observation">Observations</option>
              <option value="pattern">Patterns</option>
              <option value="report">Reports</option>
              <option value="article">Articles</option>
              <option value="question">Questions</option>
            </select>
          </div>

          {savedInsights.length === 0 ? (
            <div className="py-10 text-sm text-[var(--text-muted)] text-center">
              {EMPTY_STATES.savedInsights}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {savedInsights.map((item) => (
                <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill tone="neutral" className="capitalize">
                          {item.item_type}
                        </StatusPill>
                        <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                          Saved {item.saved_at.slice(0, 10)}
                        </span>
                        {!item.is_available && (
                          <span className="text-[11.5px] text-[var(--text-muted)] italic">
                            Original item no longer available
                          </span>
                        )}
                      </div>
                      <div className="text-[14px] font-semibold text-[var(--text-primary)] mt-1">
                        {item.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBookmark(item.id)}
                      className="min-h-[40px] px-2.5 -mr-2.5 rounded-full text-[12px] font-semibold text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--blush-fill)] transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>

                  {editingBookmarkId === item.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={bookmarkNoteDraft}
                        onChange={(e) => setBookmarkNoteDraft(e.target.value)}
                        placeholder="Add a personal note…"
                        className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-full bg-[var(--surface-tint)] border border-[var(--border-hairline)] focus:border-[var(--accent-border)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] text-[12.5px] text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveBookmarkNote(item.id)}
                        className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold transition-colors cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-[12.5px] text-[var(--text-secondary)]">
                      <span className="min-w-0">{item.personal_note || 'No personal note added.'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBookmarkId(item.id);
                          setBookmarkNoteDraft(item.personal_note || '');
                        }}
                        className="min-h-[40px] px-2.5 rounded-full text-[var(--primary)] font-semibold hover:underline hover:bg-[var(--accent-wash)] shrink-0 cursor-pointer"
                      >
                        {item.personal_note ? 'Edit note' : 'Add note'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5. MY REFLECTIONS */}
      {subTab === 'reflections' && (
        <section className="mc-studio-card p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <div>
              <h2 className="font-sans text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                Reflections
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">
                Calm summaries grounded strictly in your recorded check-ins.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <SegmentedControl<7 | 30>
                ariaLabel="Reflection reporting window"
                size="sm"
                value={reflectionDays}
                onChange={setReflectionDays}
                options={[
                  { value: 7, label: '7 days' },
                  { value: 30, label: '30 days' },
                ]}
              />
              {onToggleReflections && (
                <button
                  type="button"
                  onClick={() => onToggleReflections(!weeklyReflectionsEnabled)}
                  className="mc-press min-h-[40px] px-3.5 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  {weeklyReflectionsEnabled ? 'Pause reflections' : 'Enable reflections'}
                </button>
              )}
            </div>
          </div>

          {reflection && (
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-[var(--text-muted)] tabular-nums">
                  {reflection.start_date} to {reflection.end_date} · {reflection.completed_days}{' '}
                  completed check-ins
                </div>
                <p className="text-[14.5px] text-[var(--text-primary)] leading-relaxed">
                  {reflection.summary_text}
                </p>
                {reflection.data_caveat && (
                  <p className="text-[12px] text-[var(--text-muted)] italic">
                    {reflection.data_caveat}
                  </p>
                )}
              </div>

              {reflection.intensity_frequency_notes.length > 0 && (
                <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Frequency &amp; Severity
                  </h3>
                  <ul className="divide-y divide-[var(--border-hairline)] text-[13px] text-[var(--text-secondary)]">
                    {reflection.intensity_frequency_notes.map((n, i) => (
                      <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                        {n}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reflection.priority_notes.length > 0 && (
                <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Notes on Your Priorities
                  </h3>
                  <ul className="divide-y divide-[var(--border-hairline)] text-[13px] text-[var(--text-primary)]">
                    {reflection.priority_notes.map((n, i) => (
                      <li
                        key={i}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5"
                      >
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-[var(--primary)] mt-2 shrink-0"
                        />
                        <span>{n}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reflection.questions_for_doctor.length > 0 && (
                <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Questions to Discuss
                  </h3>
                  <ul className="divide-y divide-[var(--border-hairline)] text-[13px] text-[var(--text-secondary)]">
                    {reflection.questions_for_doctor.map((q, i) => (
                      <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                        {q}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}
      </PageTransitionContainer>
    </div>
  );
};
