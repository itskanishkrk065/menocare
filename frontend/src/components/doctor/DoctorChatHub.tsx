import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  MessageSquare,
  ShieldCheck,
  ArrowLeft,
  Search,
  Plus,
  MoreVertical,
  Pin,
  Archive,
  VolumeX,
  Volume2,
  Mail,
  X,
  ChevronDown,
  ChevronUp,
  User,
  ExternalLink,
} from 'lucide-react';
import { api } from '../../api/client';
import { useIsMobile } from '../../mobile/useIsMobile';
import { PhoneMoreButton } from './PhoneMoreButton';
import { ModalShell, MonogramAvatar, SegmentedControl, useToast } from '../shared';
import {
  MessageThread,
  stripQuotePrefix,
  type SharedMessageAttachment,
  type SharedMessageItem,
} from '../shared/messaging/MessageThread';
import { MessageComposer } from '../shared/messaging/MessageComposer';
import { useDoctorPreferences } from '../../utils/doctorPreferences';

export interface DoctorChatHubProps {
  patients: any[];
  defaultPatientId?: string | null;
  /** Monotonic counter bumped by the parent shell whenever shared data mutates. */
  refreshKey?: number;
  /** Called right after a thread is marked read so sidebar unread badges update immediately. */
  onThreadRead?: () => void;
  /** Called after any local mutation (message sent, thread pin/archive/mute) for live sync. */
  onMutated?: () => void;
  onSelectPatient?: (patientId: string) => void;
  compactEmbedded?: boolean;
}

type InboxFilter = 'all' | 'unread' | 'priority' | 'pinned' | 'archived';

interface ChatMessage extends SharedMessageItem {
  id: string;
  sender_role: 'doctor' | 'patient' | string;
  message_text: string;
  is_read: boolean;
  created_at: string;
  attachments?: SharedMessageAttachment[];
  _status?: 'sending' | 'failed';
  local_status?: 'sending' | 'failed';
  error_text?: string;
}

interface ThreadSummary {
  patient_id: string;
  full_name: string;
  age?: number | null;
  straw_stage?: string;
  has_priority?: boolean;
  unacknowledged_alerts_count?: number;
  unread_count: number;
  marked_unread?: boolean;
  is_pinned?: boolean;
  is_archived?: boolean;
  is_muted?: boolean;
  last_message?: ChatMessage | null;
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

function formatStageLabel(stage?: string | null): string {
  if (!stage) return 'Linked patient';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatInboxTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return formatShortTime(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export const DoctorChatHub: React.FC<DoctorChatHubProps> = ({
  patients = [],
  defaultPatientId,
  refreshKey = 0,
  onThreadRead,
  onMutated,
  onSelectPatient,
  compactEmbedded = false,
}) => {
  const toast = useToast();
  // The composer is one line tall: on a phone its placeholder is kept short (the header names the patient).
  const isMobile = useIsMobile();
  const [doctorPrefs] = useDoctorPreferences();
  const chatTemplates = doctorPrefs.chatTemplates;

  const validPatients = useMemo(() => (patients || []).filter(Boolean), [patients]);
  // Ref-backed copy lets `loadThreads` keep a stable identity, so roster refreshes from the parent
  // shell never re-trigger a non-silent (flashing) inbox reload — live sync goes through `refreshKey`.
  const validPatientsRef = useRef(validPatients);
  validPatientsRef.current = validPatients;

  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const threadsRef = useRef<ThreadSummary[]>(threads);
  threadsRef.current = threads;
  const [threadsLoading, setThreadsLoading] = useState(!compactEmbedded);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    defaultPatientId || (validPatients.length > 0 ? validPatients[0].patient_id || validPatients[0].id || '' : '')
  );
  const selectedPatientIdRef = useRef(selectedPatientId);
  selectedPatientIdRef.current = selectedPatientId;

  // Latest callback refs — async flows and polling intervals never capture stale handlers
  const onThreadReadRef = useRef(onThreadRead);
  onThreadReadRef.current = onThreadRead;
  const onMutatedRef = useRef(onMutated);
  onMutatedRef.current = onMutated;
  // Monotonic request sequence: the latest thread load is the only one allowed to commit,
  // so rapid thread switches can never render another patient's messages.
  const msgReqSeqRef = useRef(0);
  const revealFirstUnreadRef = useRef<string | null>(null);

  // Sync selected patient if defaultPatientId prop updates
  useEffect(() => {
    if (defaultPatientId) {
      setSelectedPatientId(defaultPatientId);
    }
  }, [defaultPatientId]);

  // Inbox Controls
  const [inboxSearch, setInboxSearch] = useState('');
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [showAllPatientsSection, setShowAllPatientsSection] = useState(false);
  const [showNewMessageModal, setShowNewMessageModal] = useState(false);
  const [newMsgSearch, setNewMsgSearch] = useState('');

  // Active Conversation State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [firstUnreadMsgId, setFirstUnreadMsgId] = useState<string | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');

  // Composer State
  const [inputText, setInputText] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(defaultPatientId));

  // Contextual Patient Drawer (Collapsed by default)
  const [isContextOpen, setIsContextOpen] = useState(false);
  const [contextCache, setContextCache] = useState<Record<string, any>>({});
  const [contextLoading, setContextLoading] = useState(false);
  const [expandedContextSections, setExpandedContextSections] = useState<Record<string, boolean>>({
    identity: true,
    symptom: true,
    alerts: true,
  });

  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const failedFilesRef = useRef<Map<string, File>>(new Map());

  // Dismiss Header Options menu on click-outside or Escape
  useEffect(() => {
    if (!showHeaderMenu) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMenu(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowHeaderMenu(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showHeaderMenu]);

  const loadThreads = useCallback(
    async (silent = false) => {
      if (compactEmbedded) return;
      if (!silent) setThreadsLoading(true);
      try {
        const data = await api.getMessageThreads();
        setThreads(Array.isArray(data) ? data : []);
      } catch {
        setThreads((prev) =>
          prev.length > 0
            ? prev
            : (validPatientsRef.current || []).map((p) => ({
                patient_id: p.patient_id || p.id,
                full_name: p.full_name || 'Patient',
                age: p.age ?? null,
                straw_stage: p.straw_stage,
                has_priority: Boolean(p.has_high_priority_alerts),
                unacknowledged_alerts_count: p.unacknowledged_alerts_count ?? 0,
                unread_count: 0,
                last_message: null,
              }))
        );
      } finally {
        if (!silent) setThreadsLoading(false);
      }
    },
    [compactEmbedded]
  );

  const loadMessagesForThread = useCallback(
    async (pid: string, silent = false) => {
      if (!pid) return;
      const seq = ++msgReqSeqRef.current;
      if (!silent) {
        revealFirstUnreadRef.current = pid;
        setMessagesLoading(true);
      }
      try {
        const msgs: ChatMessage[] = await api.getMessages(pid);
        // Superseded by a newer request (thread switch or a later poll) — discard entirely.
        if (seq !== msgReqSeqRef.current) return;
        const list = Array.isArray(msgs) ? msgs : [];
        setMessages((prev) => {
          const pendingLocal = prev.filter(
            (m) =>
              m._status === 'sending' ||
              m._status === 'failed' ||
              m.local_status === 'sending' ||
              m.local_status === 'failed'
          );
          return pendingLocal.length > 0 && silent ? [...list, ...pendingLocal] : list;
        });

        const firstUnread = list.find((m) => m.sender_role === 'patient' && !m.is_read);
        if (revealFirstUnreadRef.current === pid) {
          // Only the load that opened this thread decides the "first unread" divider
          revealFirstUnreadRef.current = null;
          setFirstUnreadMsgId(firstUnread ? firstUnread.id : null);
        }

        const threadMarkedUnread =
          !silent &&
          threadsRef.current.some(
            (t) => t.patient_id === pid && (t.unread_count > 0 || Boolean(t.marked_unread))
          );

        if (firstUnread || threadMarkedUnread) {
          api
            .markMessagesRead(pid)
            .then(() => {
              onThreadReadRef.current?.();
            })
            .catch(() => {});
          if (!compactEmbedded) {
            setThreads((prev) =>
              prev.map((t) =>
                t.patient_id === pid ? { ...t, unread_count: 0, marked_unread: false } : t
              )
            );
          }
        }
      } catch (err) {
        if (seq === msgReqSeqRef.current) console.error(err);
      } finally {
        if (seq === msgReqSeqRef.current) {
          setMessagesLoading(false);
          if (revealFirstUnreadRef.current === pid) revealFirstUnreadRef.current = null;
        }
      }
    },
    [compactEmbedded]
  );

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  // Cross-tab live sync: silently refresh threads (and the open conversation) when the parent bumps `refreshKey`
  const lastRefreshKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (compactEmbedded) return;
    if (lastRefreshKeyRef.current === null) {
      lastRefreshKeyRef.current = refreshKey;
      return;
    }
    if (lastRefreshKeyRef.current === refreshKey) return;
    lastRefreshKeyRef.current = refreshKey;
    void loadThreads(true);
    const pid = selectedPatientIdRef.current;
    if (pid) void loadMessagesForThread(pid, true);
  }, [refreshKey, compactEmbedded, loadThreads, loadMessagesForThread]);

  useEffect(() => {
    if (selectedPatientId) {
      setShowHeaderMenu(false);
      setShowInChatSearch(false);
      setInChatQuery('');
      setReplyTarget(null);
      setPendingFile(null);
      loadMessagesForThread(selectedPatientId);
    }
  }, [selectedPatientId, loadMessagesForThread]);

  // Background poll every 15 seconds for new messages & read-receipt updates
  useEffect(() => {
    const id = window.setInterval(() => {
      loadThreads(true);
      if (selectedPatientId) {
        loadMessagesForThread(selectedPatientId, true);
      }
    }, 15000);
    return () => window.clearInterval(id);
  }, [loadThreads, loadMessagesForThread, selectedPatientId]);

  // Load contextual patient details on demand when drawer opens
  useEffect(() => {
    if (!isContextOpen || !selectedPatientId || contextCache[selectedPatientId]) return;
    let active = true;
    setContextLoading(true);
    Promise.all([
      api.getPatientOverview(30, { patientId: selectedPatientId }).catch(() => null),
      api.getDifferential(selectedPatientId).catch(() => null),
      api.getPatientTimeline(selectedPatientId).catch(() => []),
    ])
      .then(([overview, diff, timeline]) => {
        if (!active) return;
        const latestCheckin = (timeline || []).find((e: any) => e.type === 'checkin') || null;
        setContextCache((prev) => ({
          ...prev,
          [selectedPatientId]: { overview, diff, latestCheckin },
        }));
      })
      .finally(() => {
        if (active) setContextLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isContextOpen, selectedPatientId, contextCache]);

  const activeThread = useMemo(() => {
    const fromThreads = threads.find((t) => t.patient_id === selectedPatientId);
    if (fromThreads) return fromThreads;
    const p = validPatients.find((pat) => (pat.patient_id || pat.id) === selectedPatientId);
    if (!p) return null;
    return {
      patient_id: p.patient_id || p.id,
      full_name: p.full_name || 'Patient',
      age: p.age ?? null,
      straw_stage: p.straw_stage,
      has_priority: Boolean(p.has_high_priority_alerts),
      unacknowledged_alerts_count: p.unacknowledged_alerts_count ?? 0,
      unread_count: 0,
      is_pinned: false,
      is_archived: false,
      is_muted: false,
      marked_unread: false,
      last_message: null,
    } as ThreadSummary;
  }, [threads, validPatients, selectedPatientId]);

  const activePatientRecord = useMemo(
    () => validPatients.find((p) => (p.patient_id || p.id) === selectedPatientId) || null,
    [validPatients, selectedPatientId]
  );

  const totalUnreadCount = useMemo(
    () => threads.filter((t) => !t.is_archived && (t.unread_count > 0 || t.marked_unread)).length,
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = inboxSearch.trim().toLowerCase();
    return threads.filter((t) => {
      if (inboxFilter === 'archived') {
        if (!t.is_archived) return false;
      } else {
        if (t.is_archived) return false;
      }
      if (inboxFilter === 'unread' && t.unread_count === 0 && !t.marked_unread) return false;
      if (inboxFilter === 'priority' && !t.has_priority) return false;
      if (inboxFilter === 'pinned' && !t.is_pinned) return false;

      if (!q) return true;
      const nameMatch = (t.full_name || '').toLowerCase().includes(q);
      const previewMatch = (t.last_message?.message_text || '').toLowerCase().includes(q);
      return nameMatch || previewMatch;
    });
  }, [threads, inboxFilter, inboxSearch]);

  // Split inbox threads into Active (has messages / unread / pinned) vs All Patients (zero messages)
  const activeThreads = useMemo(
    () =>
      filteredThreads.filter(
        (t) =>
          Boolean(t.last_message) ||
          t.unread_count > 0 ||
          Boolean(t.marked_unread) ||
          Boolean(t.is_pinned)
      ),
    [filteredThreads]
  );

  const zeroMessageThreads = useMemo(
    () =>
      filteredThreads.filter(
        (t) =>
          !t.last_message &&
          t.unread_count === 0 &&
          !t.marked_unread &&
          !t.is_pinned
      ),
    [filteredThreads]
  );

  const isAllPatientsExpanded =
    showAllPatientsSection || Boolean(inboxSearch.trim()) || activeThreads.length === 0;

  const handleUpdateThreadState = async (
    pid: string,
    patch: { is_pinned?: boolean; is_archived?: boolean; is_muted?: boolean; marked_unread?: boolean }
  ) => {
    setShowHeaderMenu(false);
    try {
      const updated = await api.updateMessageThread(pid, patch);
      setThreads((prev) =>
        prev.map((t) =>
          t.patient_id === pid
            ? {
                ...t,
                is_pinned: updated.is_pinned,
                is_archived: updated.is_archived,
                is_muted: updated.is_muted,
                marked_unread: updated.marked_unread,
              }
            : t
        )
      );
      loadThreads(true);
      // Archive / mute / mark-unread change the workspace unread badge — sync the parent immediately
      onMutatedRef.current?.();
    } catch {
      toast.error('Unable to update conversation preferences.');
    }
  };

  const handleSelectFile = (file: File | null) => {
    if (!file) {
      setPendingFile(null);
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.warning('File too large', 'Attachments must be 10 MB or smaller.');
      return;
    }
    setPendingFile(file);
  };

  const executeSend = async (
    textToSend: string,
    fileToSend?: File | null,
    retryTempId?: string
  ) => {
    const resolvedFile =
      fileToSend !== undefined
        ? fileToSend
        : retryTempId
        ? failedFilesRef.current.get(retryTempId) || null
        : null;

    if ((!textToSend.trim() && !resolvedFile) || !selectedPatientId) return;

    let quotedPrefix = '';
    if (replyTarget && !retryTempId) {
      const cleanPreview = stripQuotePrefix(replyTarget.message_text);
      const authorLabel =
        replyTarget.sender_role === 'doctor' ? 'You' : activeThread?.full_name || 'Patient';
      quotedPrefix = `> ${authorLabel}: "${cleanPreview.slice(0, 80)}${
        cleanPreview.length > 80 ? '…' : ''
      }"\n\n`;
    }

    const finalBody = `${quotedPrefix}${textToSend.trim()}`.trim();
    const tempId = retryTempId || `temp-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      sender_role: 'doctor',
      message_text: finalBody || (resolvedFile ? `Shared attachment: ${resolvedFile.name}` : ''),
      is_read: false,
      created_at: new Date().toISOString(),
      _status: 'sending',
      local_status: 'sending',
    };

    if (retryTempId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === retryTempId ? { ...m, _status: 'sending', local_status: 'sending' } : m
        )
      );
    } else {
      setMessages((prev) => [...prev, optimisticMsg]);
      setInputText('');
      setPendingFile(null);
      setReplyTarget(null);
    }

    if (resolvedFile) {
      failedFilesRef.current.set(tempId, resolvedFile);
    }

    setIsSending(true);
    try {
      const saved: ChatMessage = resolvedFile
        ? await api.sendMessageWithAttachment(selectedPatientId, finalBody, resolvedFile)
        : await api.sendMessage({ patient_id: selectedPatientId, message_text: finalBody });

      failedFilesRef.current.delete(tempId);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? saved : m)));
      setFirstUnreadMsgId(null);
      loadThreads(true);
      onMutatedRef.current?.();
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId
            ? {
                ...m,
                _status: 'failed',
                local_status: 'failed',
                error_text: err?.message || 'Failed to send',
              }
            : m
        )
      );
      toast.error('Message not sent', err?.message || 'Click Retry to try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleComposerSend = () => {
    if (isSending || (!inputText.trim() && !pendingFile)) return;
    executeSend(inputText, pendingFile);
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
  };

  const inChatMatchCount = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return 0;
    return messages.filter(
      (m) =>
        (m.message_text || '').toLowerCase().includes(q) ||
        (m.attachments || []).some((a) => (a.file_name || '').toLowerCase().includes(q))
    ).length;
  }, [messages, inChatQuery]);

  const contextData = selectedPatientId ? contextCache[selectedPatientId] : null;
  // Context drawer "Priority Flags" shows only alerts still awaiting clinician review
  const unacknowledgedContextAlerts = useMemo(
    () => (activePatientRecord?.alerts || []).filter((al: any) => !al.is_acknowledged_by_doctor),
    [activePatientRecord]
  );

  const replyAuthorLabel = replyTarget
    ? replyTarget.sender_role === 'doctor'
      ? 'yourself'
      : activeThread?.full_name || 'Patient'
    : undefined;

  const filteredModalPatients = useMemo(() => {
    const q = newMsgSearch.trim().toLowerCase();
    return validPatients.filter((p) => (p.full_name || '').toLowerCase().includes(q));
  }, [validPatients, newMsgSearch]);

  const renderThreadRow = (t: ThreadSummary, isZeroMessage = false) => {
    const isSelected = selectedPatientId === t.patient_id;
    const isUnread = t.unread_count > 0 || Boolean(t.marked_unread);
    const previewText = t.last_message
      ? `${t.last_message.sender_role === 'doctor' ? 'You: ' : ''}${stripQuotePrefix(
          t.last_message.message_text
        )}`
      : formatStageLabel(t.straw_stage);

    return (
      <button
        key={t.patient_id}
        type="button"
        aria-pressed={isSelected}
        onClick={() => {
          setSelectedPatientId(t.patient_id);
          setMobileShowThread(true);
        }}
        className={`w-full min-h-[56px] text-left px-4 py-3 flex items-center gap-3 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring-soft)] ${
          isSelected
            ? 'bg-[var(--accent-wash)]'
            : isUnread
            ? 'bg-[var(--surface-tint)] hover:bg-[var(--surface-secondary)]'
            : 'bg-transparent hover:bg-[var(--surface-tint)]'
        }`}
      >
        <div className="relative shrink-0">
          <MonogramAvatar name={t.full_name} size={isZeroMessage ? 'sm' : 'md'} active={isSelected} />
          {t.has_priority && (
            <span
              title="Priority clinical attention flag"
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--blush-strong)] ring-2 ring-[var(--card-bg)]"
            />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[13.5px] truncate ${
                isUnread || isSelected
                  ? 'font-semibold text-[var(--text-primary)]'
                  : 'font-medium text-[var(--text-primary)]'
              }`}
            >
              {t.full_name}
            </span>
            {t.last_message?.created_at && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                {formatInboxTimestamp(t.last_message.created_at)}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-[12px] truncate ${
                isUnread
                  ? 'font-medium text-[var(--text-primary)]'
                  : isZeroMessage
                  ? 'text-[var(--text-muted)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {previewText}
            </p>

            <div className="flex items-center gap-1 shrink-0">
              {t.is_muted && (
                <VolumeX className="w-3 h-3 text-[var(--text-muted)]" aria-label="Muted" />
              )}
              {t.is_pinned && (
                <Pin className="w-3 h-3 text-[var(--primary)]" aria-label="Pinned" />
              )}
              {isUnread && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[10px] font-semibold inline-flex items-center justify-center tabular-nums">
                  {t.unread_count > 0 ? t.unread_count : '•'}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    );
  };

  // =========================================================================
  // EMBEDDED SINGLE-THREAD MODE (inside PatientProfileView Messages tab)
  // Full clinical parity: Search, Reply, Styled Quotes, Attachments, Templates, Emoji
  // =========================================================================
  if (compactEmbedded) {
    return (
      <div className="mc-studio-card flex flex-col h-[540px] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--card-bg)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <MonogramAvatar name={activeThread?.full_name || 'Patient'} size="sm" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                {activeThread?.full_name || 'Patient'}
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] flex items-center gap-1 truncate">
                <ShieldCheck className="w-3 h-3 text-[var(--primary)] shrink-0" aria-hidden="true" />
                <span>Private Clinical Channel</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowInChatSearch((prev) => {
                if (prev) setInChatQuery('');
                return !prev;
              });
            }}
            aria-label="Search in conversation"
            aria-expanded={showInChatSearch}
            className={`h-8 w-8 rounded-full border flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
              showInChatSearch
                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
            }`}
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Collapsible In-Conversation Search Bar */}
        {showInChatSearch && (
          <div className="px-4 sm:px-5 py-2.5 bg-[var(--card-bg)] border-b border-[var(--border-hairline)] flex items-center gap-2 shrink-0">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={inChatQuery}
              onChange={(e) => setInChatQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowInChatSearch(false);
                  setInChatQuery('');
                }
              }}
              placeholder="Search messages in this thread…"
              aria-label="Search messages in this thread"
              autoFocus
              className="flex-1 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {inChatQuery.trim() && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                {inChatMatchCount} match{inChatMatchCount === 1 ? '' : 'es'}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (inChatQuery) {
                  setInChatQuery('');
                } else {
                  setShowInChatSearch(false);
                }
              }}
              aria-label={inChatQuery ? 'Clear search' : 'Close conversation search'}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <MessageThread
          messages={messages}
          viewerRole="doctor"
          isLoading={messagesLoading}
          searchQuery={inChatQuery}
          firstUnreadMsgId={firstUnreadMsgId}
          threadKey={selectedPatientId}
          className="bg-[var(--surface-panel)]"
          onReply={(m) => setReplyTarget(m as ChatMessage)}
          onRetry={(m) => executeSend(m.message_text, undefined, m.id)}
          onCopy={handleCopyText}
          emptyState={
            <div className="text-center py-8 text-[12.5px] text-[var(--text-muted)] space-y-1.5">
              <MessageSquare className="w-7 h-7 mx-auto opacity-35" aria-hidden="true" />
              <p className="font-medium text-[var(--text-primary)]">No messages yet</p>
              <p>Send a clinical note, attachment, or follow-up template below.</p>
            </div>
          }
        />

        <MessageComposer
          value={inputText}
          onChange={setInputText}
          onSend={handleComposerSend}
          isSending={isSending}
          replyTo={replyTarget}
          replyAuthorLabel={replyAuthorLabel}
          onCancelReply={() => setReplyTarget(null)}
          pendingFile={pendingFile}
          onSelectFile={handleSelectFile}
          onRemoveFile={() => setPendingFile(null)}
          quickTemplates={chatTemplates}
          quickTemplatesTitle="Clinical Templates"
          enableEmoji
          placeholder={isMobile ? 'Message…' : `Message ${activeThread?.full_name || 'patient'}…`}
        />
      </div>
    );
  }

  return (
    <div
      className="mc-studio-card flex overflow-hidden h-[calc(100dvh-160px)] min-h-[460px] lg:h-[calc(100dvh-148px)] lg:min-h-[580px] relative font-sans"
      data-purpose="clinical-messaging-centre"
    >
      {/* =================================================================== */}
      {/* PANE A: CONVERSATION INBOX                                          */}
      {/* =================================================================== */}
      <aside
        className={`w-full lg:w-[320px] xl:w-[340px] shrink-0 border-r border-[var(--border-hairline)] bg-[var(--card-bg)] flex flex-col ${
          mobileShowThread ? 'hidden lg:flex' : 'flex'
        }`}
        aria-label="Conversation inbox"
      >
        {/* Inbox Header */}
        <div className="p-5 pb-3.5 border-b border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-[26px] font-normal tracking-[-0.02em] text-[var(--text-primary)] leading-none">
                Messages
              </h1>
              {totalUnreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--primary)] text-[var(--text-on-accent)] tabular-nums">
                  {totalUnreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setNewMsgSearch('');
                  setShowNewMessageModal(true);
                }}
                className="min-h-[40px] px-3.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New</span>
              </button>
              {/* The frame shows this inbox without a bar, so the "More" menu lives in this header,
                  at the right end as on every other screen. */}
              <PhoneMoreButton />
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={inboxSearch}
              onChange={(e) => setInboxSearch(e.target.value)}
              placeholder="Search conversations…"
              aria-label="Search conversations"
              className="w-full min-h-[40px] lg:min-h-0 lg:h-9 pl-9 pr-8 rounded-full bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            />
            {inboxSearch && (
              <button
                type="button"
                onClick={() => setInboxSearch('')}
                aria-label="Clear search"
                className="absolute right-1 lg:right-2.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] lg:min-w-0 lg:min-h-0 p-1.5 inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Compact Filter Strip */}
          <SegmentedControl<'all' | 'unread' | 'priority' | 'pinned' | 'archived'>
            ariaLabel="Inbox filters"
            size="sm"
            value={inboxFilter}
            onChange={setInboxFilter}
            options={[
              { value: 'all', label: 'All' },
              {
                value: 'unread',
                label: 'Unread',
                badge: totalUnreadCount > 0 ? totalUnreadCount : undefined,
              },
              { value: 'priority', label: 'Priority' },
              { value: 'pinned', label: 'Pinned' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>

        {/* Grouped Conversation List: Active + Collapsible All Patients */}
        <div className="flex-1 overflow-y-auto">
          {threadsLoading ? (
            <div className="p-8 text-center text-[12.5px] text-[var(--text-muted)]">
              Loading conversations…
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-[var(--text-muted)] space-y-1.5">
              <MessageSquare className="w-6 h-6 mx-auto opacity-35" aria-hidden="true" />
              <p className="font-medium text-[var(--text-primary)]">No matching conversations</p>
              <p>Try another filter or start a new message.</p>
            </div>
          ) : (
            <div>
              {/* ACTIVE CONVERSATIONS */}
              {activeThreads.length > 0 && (
                <div>
                  <div className="px-4 pt-3.5 pb-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
                    <span>Active</span>
                    <span className="tabular-nums">{activeThreads.length}</span>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {activeThreads.map((t) => renderThreadRow(t, false))}
                  </div>
                </div>
              )}

              {/* COLLAPSIBLE ALL PATIENTS (Zero-Message Cohort) */}
              {zeroMessageThreads.length > 0 && (
                <div
                  className={
                    activeThreads.length > 0 ? 'border-t border-[var(--border-hairline)] mt-1' : ''
                  }
                >
                  <button
                    type="button"
                    onClick={() => setShowAllPatientsSection((v) => !v)}
                    aria-expanded={isAllPatientsExpanded}
                    className="w-full px-4 py-3 flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-tint)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring-soft)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span>All Patients</span>
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {zeroMessageThreads.length}
                      </span>
                    </span>
                    {isAllPatientsExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                    )}
                  </button>

                  {isAllPatientsExpanded && (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {zeroMessageThreads.map((t) => renderThreadRow(t, true))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* =================================================================== */}
      {/* PANE B: ACTIVE CONVERSATION                                         */}
      {/* =================================================================== */}
      <section
        className={`flex-1 min-w-0 flex flex-col bg-[var(--surface-panel)] ${
          mobileShowThread ? 'flex' : 'hidden lg:flex'
        }`}
        aria-label="Active conversation"
      >
        {activeThread ? (
          <>
            {/* Compact Conversation Header */}
            <header className="px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--card-bg)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  className="lg:hidden min-w-[40px] min-h-[40px] lg:min-w-0 lg:min-h-0 lg:p-2 p-2 rounded-full bg-[var(--surface-secondary)] text-[var(--text-primary)] shrink-0 inline-flex items-center justify-center cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                  aria-label="Back to inbox"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </button>

                {/* On a phone the avatar gives its room to the name, which needs it more. */}
                {!isMobile && <MonogramAvatar name={activeThread.full_name} size="md" />}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {/* Who the conversation is with: on a phone the name wraps rather than being cut off. */}
                    <h3
                      className={`text-[15.5px] font-semibold text-[var(--text-primary)] ${
                        isMobile ? 'line-clamp-2 break-words leading-snug' : 'truncate'
                      }`}
                    >
                      {activeThread.full_name}
                    </h3>
                    {activeThread.is_pinned && (
                      <Pin className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    )}
                    {activeThread.is_muted && (
                      <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    <span>Secure Channel</span>
                    {activeThread.straw_stage && (
                      <>
                        <span className="text-[var(--border-strong)]">·</span>
                        <span className="truncate">{formatStageLabel(activeThread.straw_stage)}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div ref={headerMenuRef} className="flex items-center gap-1.5 shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setIsContextOpen((v) => !v)}
                  aria-expanded={isContextOpen}
                  className={`h-8 min-h-[40px] lg:min-h-0 px-3.5 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                    isContextOpen
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)]'
                  }`}
                >
                  <User className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span className="hidden sm:inline">Context</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowHeaderMenu((v) => !v)}
                  aria-label="Conversation options"
                  aria-expanded={showHeaderMenu}
                  aria-haspopup="menu"
                  className={`h-8 w-8 min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 rounded-full border flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                    showHeaderMenu
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
                  }`}
                >
                  <MoreVertical className="w-4 h-4" aria-hidden="true" />
                </button>

                {showHeaderMenu && (
                  <div
                    role="menu"
                    aria-label="Conversation options"
                    className="absolute right-0 top-10 w-52 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] shadow-warm-lg py-1.5 z-30 text-[12.5px] mc-animate-fade"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        setShowInChatSearch((v) => !v);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] flex items-center gap-2 text-[var(--text-primary)] cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>Search in conversation</span>
                    </button>
                    {onSelectPatient && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowHeaderMenu(false);
                          onSelectPatient(activeThread.patient_id);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] flex items-center gap-2 text-[var(--text-primary)] cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                        <span>Open patient chart</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, {
                          is_pinned: !activeThread.is_pinned,
                        })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] flex items-center gap-2 text-[var(--text-primary)] cursor-pointer"
                    >
                      <Pin className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>{activeThread.is_pinned ? 'Unpin conversation' : 'Pin conversation'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, {
                          is_muted: !activeThread.is_muted,
                        })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] flex items-center gap-2 text-[var(--text-primary)] cursor-pointer"
                    >
                      {activeThread.is_muted ? (
                        <Volume2 className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      )}
                      <span>{activeThread.is_muted ? 'Unmute notifications' : 'Mute notifications'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, { marked_unread: true })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] flex items-center gap-2 text-[var(--text-primary)] cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>Mark as unread</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, {
                          is_archived: !activeThread.is_archived,
                        })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-secondary)] flex items-center gap-2 text-[var(--text-primary)] border-t border-[var(--border-hairline)] mt-1 pt-2 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>
                        {activeThread.is_archived ? 'Restore from archive' : 'Archive conversation'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </header>

            {/* Collapsible In-Conversation Search Bar */}
            {showInChatSearch && (
              <div className="px-5 py-2.5 bg-[var(--card-bg)] border-b border-[var(--border-hairline)] flex items-center gap-2 shrink-0">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={inChatQuery}
                  onChange={(e) => setInChatQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowInChatSearch(false);
                      setInChatQuery('');
                    }
                  }}
                  placeholder="Search messages in this thread…"
                  aria-label="Search messages in this thread"
                  autoFocus
                  className="flex-1 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                {inChatQuery.trim() && (
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {inChatMatchCount} match{inChatMatchCount === 1 ? '' : 'es'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (inChatQuery) {
                      setInChatQuery('');
                    } else {
                      setShowInChatSearch(false);
                    }
                  }}
                  aria-label={inChatQuery ? 'Clear search' : 'Close conversation search'}
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Shared Message Timeline (Styled Quote Blocks, Search Highlights, Copy Check, Attachments) */}
            <MessageThread
              messages={messages}
              viewerRole="doctor"
              isLoading={messagesLoading}
              searchQuery={inChatQuery}
              firstUnreadMsgId={firstUnreadMsgId}
              threadKey={selectedPatientId}
              className="sm:px-6"
              onReply={(m) => setReplyTarget(m as ChatMessage)}
              onRetry={(m) => executeSend(m.message_text, undefined, m.id)}
              onCopy={handleCopyText}
              emptyState={
                <div className="flex flex-col items-center justify-center text-center space-y-2.5 text-[12.5px] text-[var(--text-muted)]">
                  <MonogramAvatar name={activeThread.full_name} size="lg" />
                  <p className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                    Start a conversation with {activeThread.full_name}
                  </p>
                  <p className="max-w-xs leading-relaxed">
                    Encrypted messages linked directly to the patient’s chart.
                  </p>
                </div>
              }
            />

            {/* Shared Multi-Line Clinical Composer (Preferences Templates + Emoji + Attachments + Reply) */}
            <MessageComposer
              value={inputText}
              onChange={setInputText}
              onSend={handleComposerSend}
              isSending={isSending}
              replyTo={replyTarget}
              replyAuthorLabel={replyAuthorLabel}
              onCancelReply={() => setReplyTarget(null)}
              pendingFile={pendingFile}
              onSelectFile={handleSelectFile}
              onRemoveFile={() => setPendingFile(null)}
              quickTemplates={chatTemplates}
              quickTemplatesTitle="Clinical Templates"
              enableEmoji
              placeholder={isMobile ? 'Message…' : `Message ${activeThread.full_name}…`}
            />
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[12.5px] text-[var(--text-muted)] space-y-2">
            <MessageSquare className="w-8 h-8 opacity-35" aria-hidden="true" />
            <p className="text-[14.5px] font-semibold text-[var(--text-primary)]">
              Select a conversation
            </p>
            <p>Choose a patient from the inbox or start a new message.</p>
          </div>
        )}
      </section>

      {/* =================================================================== */}
      {/* PANE C: CONTEXTUAL PATIENT DRAWER (Collapsed by Default)            */}
      {/* =================================================================== */}
      {isContextOpen && activeThread && (
        <aside
          className="absolute inset-y-0 right-0 w-full sm:w-[310px] xl:static xl:w-[300px] shrink-0 border-l border-[var(--border-hairline)] bg-[var(--card-bg)] flex flex-col z-20 overflow-y-auto"
          aria-label="Patient clinical context"
        >
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h4 className="text-[14px] font-semibold text-[var(--text-primary)]">Patient Context</h4>
            <button
              type="button"
              onClick={() => setIsContextOpen(false)}
              aria-label="Close patient context"
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] text-[12.5px]">
            {/* 1. Identity */}
            <div>
              <button
                type="button"
                onClick={() =>
                  setExpandedContextSections((p) => ({ ...p, identity: !p.identity }))
                }
                aria-expanded={expandedContextSections.identity}
                className="w-full px-5 py-3 flex items-center justify-between font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-tint)] transition-colors cursor-pointer"
              >
                <span>Identity</span>
                {expandedContextSections.identity ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                )}
              </button>
              {expandedContextSections.identity && (
                <div className="px-5 pb-4 space-y-2 text-[var(--text-secondary)]">
                  <div className="flex items-center gap-2.5">
                    <MonogramAvatar name={activeThread.full_name} size="sm" />
                    <div className="min-w-0">
                      <div className="font-semibold text-[13.5px] text-[var(--text-primary)] truncate">
                        {activeThread.full_name}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                        {activeThread.age != null ? `${activeThread.age} yrs · ` : ''}
                        {formatStageLabel(activeThread.straw_stage)}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)]">
                    MRN #{activeThread.patient_id.substring(0, 8).toUpperCase()}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Symptom Score & Latest Check-In */}
            <div>
              <button
                type="button"
                onClick={() =>
                  setExpandedContextSections((p) => ({ ...p, symptom: !p.symptom }))
                }
                aria-expanded={expandedContextSections.symptom}
                className="w-full px-5 py-3 flex items-center justify-between font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-tint)] transition-colors cursor-pointer"
              >
                <span>Symptom Burden</span>
                {expandedContextSections.symptom ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                )}
              </button>
              {expandedContextSections.symptom && (
                <div className="px-5 pb-4 space-y-2 text-[var(--text-secondary)]">
                  {contextLoading && !contextData ? (
                    <div className="text-[11.5px] text-[var(--text-muted)]">Loading summary…</div>
                  ) : (
                    <>
                      <div className="flex items-baseline justify-between gap-2">
                        <span>30d Score</span>
                        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                          {contextData?.overview?.overall_summary?.avg_daily_burden != null
                            ? `${contextData.overview.overall_summary.avg_daily_burden.toFixed(1)} / 24`
                            : '—'}
                        </span>
                      </div>
                      {contextData?.latestCheckin ? (
                        <div className="flex items-baseline justify-between gap-2 text-[12px]">
                          <span className="text-[var(--text-muted)]">
                            Latest ({contextData.latestCheckin.date})
                          </span>
                          <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                            Peak {contextData.latestCheckin.max_severity}/4
                          </span>
                        </div>
                      ) : (
                        <div className="text-[11.5px] text-[var(--text-muted)]">No recent check-ins</div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* 3. Active Priority Flags */}
            <div>
              <button
                type="button"
                onClick={() =>
                  setExpandedContextSections((p) => ({ ...p, alerts: !p.alerts }))
                }
                aria-expanded={expandedContextSections.alerts}
                className="w-full px-5 py-3 flex items-center justify-between font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-tint)] transition-colors cursor-pointer"
              >
                <span>Priority Flags</span>
                {unacknowledgedContextAlerts.length > 0 && (
                  <span className="ml-auto mr-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[var(--urgent-border)] text-[10px] font-semibold inline-flex items-center justify-center tabular-nums">
                    {unacknowledgedContextAlerts.length}
                  </span>
                )}
                {expandedContextSections.alerts ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                )}
              </button>
              {expandedContextSections.alerts && (
                <div className="px-5 pb-4">
                  {unacknowledgedContextAlerts.length === 0 ? (
                    <div className="text-[12px] text-[var(--text-muted)]">No active flags awaiting review.</div>
                  ) : (
                    <ul className="divide-y divide-[var(--border-hairline)]">
                      {unacknowledgedContextAlerts.slice(0, 3).map((al: any) => (
                        <li
                          key={al.id}
                          className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="font-medium text-[var(--text-primary)] truncate">
                              {al.condition_name}
                            </span>
                          </div>
                          <span className="text-[11px] capitalize text-[var(--text-muted)] shrink-0">
                            {String(al.severity_level || 'review').toLowerCase()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {onSelectPatient && (
            <div className="p-4 mt-auto border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => onSelectPatient(activeThread.patient_id)}
                className="w-full py-2.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <span>Open Full Chart</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </aside>
      )}

      {/* =================================================================== */}
      {/* NEW MESSAGE MODAL (Shared ModalShell: Escape, Scroll Lock, Scrim)   */}
      {/* =================================================================== */}
      <ModalShell
        open={showNewMessageModal}
        onClose={() => setShowNewMessageModal(false)}
        title="New Message"
        subtitle="Select a linked patient to open or start a secure conversation."
        icon={<MessageSquare className="w-4 h-4" aria-hidden="true" />}
        maxWidthClassName="max-w-md"
        bodyClassName="p-5 space-y-3"
      >
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={newMsgSearch}
            onChange={(e) => setNewMsgSearch(e.target.value)}
            placeholder="Search linked patients…"
            aria-label="Search linked patients"
            autoFocus
            className="w-full h-9 pl-9 pr-3 rounded-full bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          />
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {filteredModalPatients.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--text-muted)]">
              No matching linked patients found.
            </div>
          ) : (
            filteredModalPatients.map((p) => {
              const pid = p.patient_id || p.id;
              const existing = threads.find((t) => t.patient_id === pid && t.last_message);
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    setSelectedPatientId(pid);
                    setMobileShowThread(true);
                    setShowNewMessageModal(false);
                  }}
                  className="w-full text-left py-2.5 px-2 hover:bg-[var(--surface-tint)] rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MonogramAvatar name={p.full_name || 'Patient'} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                        {p.full_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {formatStageLabel(p.straw_stage)}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11.5px] font-semibold text-[var(--primary)] shrink-0">
                    {existing ? 'Open' : 'Start chat'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </ModalShell>
    </div>
  );
};
