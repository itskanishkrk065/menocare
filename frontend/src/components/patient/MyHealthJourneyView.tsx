import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  BookOpen,
  Award,
  Bookmark,
  Sparkles,
  Lock,
  Plus,
  Edit3,
  Trash2,
  Search,
  Check,
  ExternalLink,
} from 'lucide-react';
import { api } from '../../api/client';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';
import { EMPTY_STATES, FEEDBACK_COPY } from '../../utils/microcopy';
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

export const MyHealthJourneyView: React.FC<MyHealthJourneyViewProps> = ({
  healthPriorities = [],
  weeklyReflectionsEnabled = true,
  onNavigateTab,
  onToggleReflections,
}) => {
  const [subTab, setSubTab] = useState<JourneySubTab>('timeline');

  // Timeline state
  const [timelineItems, setTimelineItems] = useState<TimelineEventItem[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelineHasMore, setTimelineHasMore] = useState(false);
  const [timelineCategory, setTimelineCategory] = useState<string>('all');
  const [timelinePriority, setTimelinePriority] = useState<string>('');
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Journal state
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [journalSearch, setJournalSearch] = useState('');
  const [journalCategory, setJournalCategory] = useState('');
  const [noteTitle, setNoteTitle] = useState(() => {
    try {
      const raw = localStorage.getItem('menocare_journal_draft_v1');
      return raw ? JSON.parse(raw).title || '' : '';
    } catch {
      return '';
    }
  });
  const [noteBody, setNoteBody] = useState(() => {
    try {
      const raw = localStorage.getItem('menocare_journal_draft_v1');
      return raw ? JSON.parse(raw).body || '' : '';
    } catch {
      return '';
    }
  });
  const [noteDate, setNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [noteCategory, setNoteCategory] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (noteTitle || noteBody) {
        localStorage.setItem(
          'menocare_journal_draft_v1',
          JSON.stringify({ title: noteTitle, body: noteBody })
        );
      } else {
        localStorage.removeItem('menocare_journal_draft_v1');
      }
    } catch {
      // ignore storage errors
    }
  }, [noteTitle, noteBody]);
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
      } catch {
        // non-blocking
      } finally {
        setTimelineLoading(false);
      }
    },
    [timelineCategory, timelinePriority]
  );

  const loadJournal = useCallback(async () => {
    try {
      const res = await api.listJournalEntries({
        q: journalSearch || undefined,
        category: journalCategory || undefined,
      });
      setJournalEntries(res);
    } catch {
      // non-blocking
    }
  }, [journalSearch, journalCategory]);

  const loadMilestones = useCallback(async () => {
    try {
      const res = await api.listMilestones();
      setMilestones(res);
    } catch {
      // non-blocking
    }
  }, []);

  const loadSavedInsights = useCallback(async () => {
    try {
      const res = await api.listSavedInsights(
        (savedTypeFilter || undefined) as SavedInsightType | undefined
      );
      setSavedInsights(res);
    } catch {
      // non-blocking
    }
  }, [savedTypeFilter]);

  const loadReflection = useCallback(async () => {
    try {
      const res = await api.getWeeklyReflection(reflectionDays);
      setReflection(res);
    } catch {
      // non-blocking
    }
  }, [reflectionDays]);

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
        localStorage.removeItem('menocare_journal_draft_v1');
      } catch {
        // ignore
      }
      setNoteSavedMsg(FEEDBACK_COPY.noteSaved);
      setTimeout(() => setNoteSavedMsg(null), 2500);
    } catch {
      // ignore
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
    } catch {
      // ignore
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await api.deleteJournalEntry(id);
      setJournalEntries((prev) => prev.filter((n) => n.id !== id));
    } catch {
      // ignore
    }
  };

  const handleSaveBookmarkNote = async (id: string) => {
    try {
      const updated = await api.updateSavedInsightNote(id, bookmarkNoteDraft.trim() || null);
      setSavedInsights((prev) => prev.map((b) => (b.id === id ? updated : b)));
      setEditingBookmarkId(null);
    } catch {
      // ignore
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    try {
      await api.deleteSavedInsight(id);
      setSavedInsights((prev) => prev.filter((b) => b.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div
        className="rounded-2xl p-5 border border-[var(--card-border)] flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{
          background: 'var(--status-improving-bg)',
          boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
        }}
      >
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
            My Health Journey
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Revisit your health timeline, private journal notes, tracking milestones, saved observations, and reflections.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)] shrink-0">
          <Lock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>Personal notes and bookmarks stay private to you</span>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Health Journey sections">
        {(
          [
            { id: 'timeline', label: 'My Timeline', icon: Clock },
            { id: 'journal', label: 'My Journal', icon: BookOpen },
            { id: 'milestones', label: 'My Milestones', icon: Award },
            { id: 'saved', label: 'Saved Insights', icon: Bookmark },
            { id: 'reflections', label: 'My Reflections', icon: Sparkles },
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
              className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-[var(--primary)] text-white border-sage-dark'
                  : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. MY TIMELINE */}
      {subTab === 'timeline' && (
        <section className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {TIMELINE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTimelineCategory(f.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    timelineCategory === f.id
                      ? 'bg-[#E4EFE6] text-[#264A30] border-[#78A684]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--card-border)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {healthPriorities.length > 0 && (
              <select
                aria-label="Filter timeline by health priority"
                value={timelinePriority}
                onChange={(e) => setTimelinePriority(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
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
            <div className="p-6 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-sm text-[var(--text-secondary)] text-center">
              {EMPTY_STATES.journey}
            </div>
          ) : (
            <div className="space-y-2.5">
              {timelineItems.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                        {ev.event_date}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                        style={{
                          backgroundColor:
                            ev.source_type === 'patient_recorded'
                              ? OVERVIEW_COLORS.sageFill
                              : ev.source_type === 'clinician_recorded'
                              ? OVERVIEW_COLORS.powderBlueFill
                              : OVERVIEW_COLORS.sandFill,
                          borderColor: OVERVIEW_COLORS.cardBorder,
                          color: OVERVIEW_COLORS.textPrimary,
                        }}
                      >
                        {ev.source_label}
                      </span>
                      {ev.is_estimated && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]">
                          Estimated
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {ev.title}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {ev.description}
                    </p>
                  </div>

                  {ev.link_tab && onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(ev.link_tab!)}
                      className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}

              {timelineHasMore && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={timelineLoading}
                    onClick={() => loadTimeline(timelineItems.length, true)}
                    className="h-10 px-5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    {timelineLoading ? 'Loading...' : `Load more (${timelineItems.length} of ${timelineTotal})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2. MY JOURNAL */}
      {subTab === 'journal' && (
        <section className="space-y-4">
          <form
            onSubmit={handleCreateNote}
            className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Write a Personal Note
              </h2>
              <span className="text-xs text-[var(--text-secondary)]">Private to your account</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <label htmlFor="journal-title" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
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
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="journal-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Date
                </label>
                <input
                  id="journal-date"
                  type="date"
                  required
                  value={noteDate}
                  onChange={(e) => setNoteDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="journal-category" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Health area (optional)
                </label>
                <select
                  id="journal-category"
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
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
              <label htmlFor="journal-body" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Your note
              </label>
              <textarea
                id="journal-body"
                required
                rows={3}
                maxLength={5000}
                placeholder="Write whatever you noticed or want to remember for later..."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                className="w-full p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              {noteSavedMsg ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {noteSavedMsg}
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                className="h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--accent-dark)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Note</span>
              </button>
            </div>
          </form>

          <div className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Saved Notes
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search notes..."
                    value={journalSearch}
                    onChange={(e) => setJournalSearch(e.target.value)}
                    className="h-10 pl-8 pr-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                  />
                </div>
                <select
                  aria-label="Filter notes by category"
                  value={journalCategory}
                  onChange={(e) => setJournalCategory(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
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
              <div className="p-6 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-sm text-[var(--text-secondary)] text-center">
                {EMPTY_STATES.journal}
              </div>
            ) : (
              <div className="space-y-3">
                {journalEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2"
                  >
                    {editingNoteId === entry.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editNoteTitle}
                          onChange={(e) => setEditNoteTitle(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-sm"
                        />
                        <textarea
                          rows={3}
                          value={editNoteBody}
                          onChange={(e) => setEditNoteBody(e.target.value)}
                          className="w-full p-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditNote(entry.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-[var(--text-primary)]">
                              {entry.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)]">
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
                              className="w-8 h-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete note ${entry.title}`}
                              onClick={() => handleDeleteNote(entry.id)}
                              className="w-8 h-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-error"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                          {entry.body}
                        </p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. MY MILESTONES */}
      {subTab === 'milestones' && (
        <section className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              My Milestones
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Quiet moments recognising your consistency in recording and caring for your health.
            </p>
          </div>
          {milestones.length === 0 ? (
            <div className="p-6 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-sm text-[var(--text-secondary)] text-center">
              Your milestones will appear here as you build your health history.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {milestones.map((ms) => (
                <div
                  key={ms.id}
                  className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--primary)] uppercase tracking-wide">
                      {ms.category}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                      {ms.achieved_date}
                    </span>
                  </div>
                  <div className="font-serif text-base font-semibold text-[var(--text-primary)]">
                    {ms.title}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{ms.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4. SAVED INSIGHTS */}
      {subTab === 'saved' && (
        <section className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                My Saved Insights
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Observations, patterns, reports, and notes you chose to bookmark.
              </p>
            </div>
            <select
              aria-label="Filter saved insights by type"
              value={savedTypeFilter}
              onChange={(e) => setSavedTypeFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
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
            <div className="p-6 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-sm text-[var(--text-secondary)] text-center">
              {EMPTY_STATES.savedInsights}
            </div>
          ) : (
            <div className="space-y-3">
              {savedInsights.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] font-semibold capitalize">
                          {item.item_type}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          Saved {item.saved_at.slice(0, 10)}
                        </span>
                        {!item.is_available && (
                          <span className="text-[11px] text-[var(--text-secondary)] italic">
                            Original item no longer available
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-[var(--text-primary)] mt-1">
                        {item.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBookmark(item.id)}
                      className="text-xs font-semibold text-[var(--text-secondary)] hover:text-error"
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
                        placeholder="Add a personal note..."
                        className="flex-1 h-9 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveBookmarkNote(item.id)}
                        className="h-9 px-3 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <span>{item.personal_note || 'No personal note added.'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBookmarkId(item.id);
                          setBookmarkNoteDraft(item.personal_note || '');
                        }}
                        className="text-[var(--primary)] font-semibold hover:underline shrink-0"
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
        <section className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                My Reflections
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Calm summaries grounded strictly in your recorded check-ins.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {([7, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setReflectionDays(d)}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold border ${
                    reflectionDays === d
                      ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)]'
                  }`}
                >
                  Last {d} days
                </button>
              ))}
              {onToggleReflections && (
                <button
                  type="button"
                  onClick={() => onToggleReflections(!weeklyReflectionsEnabled)}
                  className="h-9 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {weeklyReflectionsEnabled ? 'Turn off reflections' : 'Turn on reflections'}
                </button>
              )}
            </div>
          </div>

          {reflection && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Reporting window: {reflection.start_date} to {reflection.end_date} ({reflection.completed_days} completed check-ins)
                </div>
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                  {reflection.summary_text}
                </p>
                {reflection.data_caveat && (
                  <p className="text-xs text-[var(--text-secondary)] italic">
                    {reflection.data_caveat}
                  </p>
                )}
              </div>

              {reflection.intensity_frequency_notes.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                    Frequency &amp; Severity
                  </h3>
                  <ul className="space-y-1.5 text-xs text-[var(--text-primary)]">
                    {reflection.intensity_frequency_notes.map((n, i) => (
                      <li key={i} className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                        {n}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reflection.priority_notes.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                    Notes on Your Priorities
                  </h3>
                  <ul className="space-y-1.5 text-xs text-[var(--text-primary)]">
                    {reflection.priority_notes.map((n, i) => (
                      <li key={i} className="p-2.5 rounded-xl bg-[#E4EFE6]/60 border border-[#C7DFCD]">
                        {n}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reflection.questions_for_doctor.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                    Questions You May Wish to Discuss
                  </h3>
                  <ul className="space-y-1.5 text-xs text-[var(--text-primary)]">
                    {reflection.questions_for_doctor.map((q, i) => (
                      <li key={i} className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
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
    </div>
  );
};
