import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  MessageSquare,
  Send,
  ShieldCheck,
  Check,
  CheckCheck,
  ArrowLeft,
  Search,
  Plus,
  MoreVertical,
  Pin,
  Archive,
  VolumeX,
  Volume2,
  Mail,
  Paperclip,
  Smile,
  FileText,
  X,
  ChevronDown,
  ChevronUp,
  Copy,
  Reply,
  RotateCcw,
  User,
  ExternalLink,
  AlertCircle,
  Download,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';

export interface DoctorChatHubProps {
  patients: any[];
  defaultPatientId?: string | null;
  onSelectPatient?: (patientId: string) => void;
  compactEmbedded?: boolean;
}

type InboxFilter = 'all' | 'unread' | 'priority' | 'pinned' | 'archived';

interface AttachmentItem {
  id: string;
  file_name: string;
  content_type: string;
  file_size: number;
  url: string;
}

interface ChatMessage {
  id: string;
  sender_role: 'doctor' | 'patient' | string;
  message_text: string;
  is_read: boolean;
  created_at: string;
  attachments?: AttachmentItem[];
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

const QUICK_EMOJIS = ['👍', '🙏', '💚', '📋', '🩺', '💊', '📅', '✨'];

const CLINICAL_TEMPLATES = [
  {
    label: 'Check-in follow-up',
    text: 'Thank you for logging your recent symptoms. Let’s review these trends at our upcoming consultation.',
  },
  {
    label: 'Lab review ready',
    text: 'I have reviewed your latest laboratory panel. Please let me know if you have any questions before our next visit.',
  },
  {
    label: 'Medication guidance',
    text: 'Please continue your current protocol as discussed and message here if you notice any new side effects.',
  },
];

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

function formatDateSeparator(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const AttachmentPreview: React.FC<{ att: AttachmentItem; isDoctor: boolean }> = ({ att, isDoctor }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const isImage = att.content_type?.startsWith('image/');

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (isImage) {
      api
        .fetchMessageAttachmentBlob(att.id)
        .then((url) => {
          if (active) {
            createdUrl = url;
            setBlobUrl(url);
          } else {
            URL.revokeObjectURL(url);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [att.id, isImage]);

  const handleDownload = async () => {
    try {
      const url = blobUrl || (await api.fetchMessageAttachmentBlob(att.id));
      const a = document.createElement('a');
      a.href = url;
      a.download = att.file_name;
      a.click();
      if (!blobUrl) setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      alert('Unable to download attachment.');
    }
  };

  if (isImage && blobUrl) {
    return (
      <div className="mt-2 space-y-1">
        <img
          src={blobUrl}
          alt={att.file_name}
          className="max-h-52 rounded-xl object-cover border border-black/10"
        />
        <button
          type="button"
          onClick={handleDownload}
          className={`inline-flex items-center gap-1 text-[11px] underline ${
            isDoctor ? 'text-white/90' : 'text-[var(--primary)]'
          }`}
        >
          <Download className="w-3 h-3" aria-hidden="true" />
          <span>{att.file_name}</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      className={`mt-2 w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-left text-xs border transition-colors ${
        isDoctor
          ? 'bg-white/10 border-white/20 text-white hover:bg-white/15'
          : 'bg-[var(--surface-soft)] border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--primary)]'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <div className="font-medium truncate">{att.file_name}</div>
          <div className={`text-[10px] ${isDoctor ? 'text-white/75' : 'text-[var(--text-muted)]'}`}>
            {formatFileSize(att.file_size)}
          </div>
        </div>
      </div>
      <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
    </button>
  );
};

export const DoctorChatHub: React.FC<DoctorChatHubProps> = ({
  patients = [],
  defaultPatientId,
  onSelectPatient,
  compactEmbedded = false,
}) => {
  const validPatients = useMemo(() => (patients || []).filter(Boolean), [patients]);

  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(!compactEmbedded);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    defaultPatientId || (validPatients.length > 0 ? validPatients[0].patient_id || validPatients[0].id || '' : '')
  );

  // Inbox Controls
  const [inboxSearch, setInboxSearch] = useState('');
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [showNewMessageModal, setShowNewMessageModal] = useState(false);
  const [newMsgSearch, setNewMsgSearch] = useState('');

  // Active Conversation State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [firstUnreadMsgId, setFirstUnreadMsgId] = useState<string | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  // Composer State
  const [inputText, setInputText] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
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

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadThreads = useCallback(async (silent = false) => {
    if (compactEmbedded) return;
    if (!silent) setThreadsLoading(true);
    try {
      const data = await api.getMessageThreads();
      setThreads(Array.isArray(data) ? data : []);
    } catch {
      // Fallback to validPatients if threads endpoint fails
      setThreads((prev) =>
        prev.length > 0
          ? prev
          : validPatients.map((p) => ({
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
  }, [compactEmbedded, validPatients]);

  const loadMessagesForThread = useCallback(
    async (pid: string, silent = false) => {
      if (!pid) return;
      if (!silent) setMessagesLoading(true);
      try {
        const msgs: ChatMessage[] = await api.getMessages(pid);
        setMessages(msgs);

        const firstUnread = msgs.find((m) => m.sender_role === 'patient' && !m.is_read);
        if (!silent) {
          setFirstUnreadMsgId(firstUnread ? firstUnread.id : null);
        }

        if (firstUnread && !compactEmbedded) {
          await api.markMessagesRead(pid).catch(() => {});
          setThreads((prev) =>
            prev.map((t) =>
              t.patient_id === pid ? { ...t, unread_count: 0, marked_unread: false } : t
            )
          );
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!silent) setMessagesLoading(false);
      }
    },
    [compactEmbedded]
  );

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (selectedPatientId) {
      setShowHeaderMenu(false);
      setShowInChatSearch(false);
      setInChatQuery('');
      setReplyTarget(null);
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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedPatientId]);

  // Auto-grow composer textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 128)}px`;
    }
  }, [inputText]);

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
    } catch {
      alert('Unable to update conversation preferences.');
    }
  };

  const executeSend = async (textToSend: string, fileToSend: File | null, retryTempId?: string) => {
    if ((!textToSend.trim() && !fileToSend) || !selectedPatientId) return;

    const quotedPrefix =
      replyTarget && !retryTempId
        ? `> ${replyTarget.sender_role === 'doctor' ? 'You' : activeThread?.full_name || 'Patient'}: "${replyTarget.message_text.slice(0, 80)}${replyTarget.message_text.length > 80 ? '…' : ''}"\n\n`
        : '';
    const finalBody = `${quotedPrefix}${textToSend.trim()}`.trim();

    const tempId = retryTempId || `temp-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      sender_role: 'doctor',
      message_text: finalBody || (fileToSend ? `Shared attachment: ${fileToSend.name}` : ''),
      is_read: false,
      created_at: new Date().toISOString(),
      local_status: 'sending',
    };

    if (retryTempId) {
      setMessages((prev) => prev.map((m) => (m.id === retryTempId ? optimisticMsg : m)));
    } else {
      setMessages((prev) => [...prev, optimisticMsg]);
    }

    setIsSending(true);
    try {
      const saved: ChatMessage = fileToSend
        ? await api.sendMessageWithAttachment(selectedPatientId, finalBody, fileToSend)
        : await api.sendMessage({ patient_id: selectedPatientId, message_text: finalBody });

      setMessages((prev) => prev.map((m) => (m.id === tempId ? saved : m)));
      if (!retryTempId) {
        setInputText('');
        setPendingFile(null);
        setReplyTarget(null);
      }
      setFirstUnreadMsgId(null);
      loadThreads(true);
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId
            ? { ...m, local_status: 'failed', error_text: err?.message || 'Failed to send' }
            : m
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleComposerSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSending || (!inputText.trim() && !pendingFile)) return;
    executeSend(inputText, pendingFile);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleComposerSubmit();
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.message_text);
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId(null), 1500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const inChatMatches = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return new Set<string>();
    return new Set(
      messages.filter((m) => m.message_text.toLowerCase().includes(q)).map((m) => m.id)
    );
  }, [messages, inChatQuery]);

  const contextData = selectedPatientId ? contextCache[selectedPatientId] : null;

  // Embedded single-thread mode (inside PatientProfileView)
  if (compactEmbedded) {
    return (
      <div className="flex flex-col h-[540px] bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--card-border)] bg-[var(--surface-soft)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] font-semibold text-xs flex items-center justify-center">
              {activeThread?.full_name?.charAt(0) || 'P'}
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                {activeThread?.full_name || 'Patient'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                <span>Private Clinical Channel</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 p-4 overflow-y-auto space-y-2.5 bg-[var(--page-bg)]/50">
          {messagesLoading ? (
            <div className="text-center py-12 text-xs text-[var(--text-muted)]">Loading conversation…</div>
          ) : messages.length === 0 ? (
            <div className="text-center py-14 text-xs text-[var(--text-muted)] space-y-1">
              <MessageSquare className="w-7 h-7 mx-auto opacity-40" aria-hidden="true" />
              <p className="font-medium text-[var(--text-primary)]">No messages yet</p>
              <p>Send a clinical note or follow-up below.</p>
            </div>
          ) : (
            messages.map((m) => {
              const isDoctor = m.sender_role === 'doctor';
              return (
                <div key={m.id} className={`flex flex-col ${isDoctor ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-[13.5px] leading-relaxed whitespace-pre-wrap ${
                      isDoctor
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] rounded-br-sm'
                        : 'bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] rounded-bl-sm'
                    }`}
                  >
                    {m.message_text}
                    {m.attachments?.map((att) => (
                      <AttachmentPreview key={att.id} att={att} isDoctor={isDoctor} />
                    ))}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] mt-1 px-1 tabular-nums">
                    <span>{formatShortTime(m.created_at)}</span>
                    {isDoctor &&
                      (m.local_status === 'sending' ? (
                        <span>· Sending</span>
                      ) : m.local_status === 'failed' ? (
                        <span className="text-[var(--blush-text)]">· Failed</span>
                      ) : m.is_read ? (
                        <CheckCheck className="w-3.5 h-3.5 text-[var(--primary)]" aria-label="Read" />
                      ) : (
                        <Check className="w-3.5 h-3.5" aria-label="Sent" />
                      ))}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleComposerSubmit} className="p-3 border-t border-[var(--card-border)] bg-[var(--card-bg)] flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            placeholder={`Message ${activeThread?.full_name || 'patient'}…`}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 resize-none bg-[var(--surface-soft)] border border-[var(--card-border)] rounded-xl px-3.5 py-2 text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] max-h-32"
          />
          <button
            type="submit"
            disabled={isSending || !inputText.trim()}
            aria-label="Send message"
            className="h-9 px-3.5 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div
      className="bg-[var(--card-bg)] rounded-[20px] border border-[var(--card-border)] flex overflow-hidden h-[calc(100vh-190px)] min-h-[600px] max-h-[820px] relative font-sans"
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      data-purpose="clinical-messaging-centre"
    >
      {/* =================================================================== */}
      {/* PANE A: CONVERSATION INBOX                                          */}
      {/* =================================================================== */}
      <aside
        className={`w-full lg:w-[320px] xl:w-[340px] shrink-0 border-r border-[var(--card-border)] bg-[var(--surface-soft)]/50 flex flex-col ${
          mobileShowThread ? 'hidden lg:flex' : 'flex'
        }`}
        aria-label="Conversation inbox"
      >
        {/* Inbox Header */}
        <div className="p-4 pb-3 border-b border-[var(--card-border)] space-y-3 bg-[var(--card-bg)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-[25px] sm:text-[26px] font-normal tracking-[-0.015em] text-[var(--text-primary)] leading-none">
                Messages
              </h1>
              {totalUnreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--primary)] text-[var(--text-on-accent)] tabular-nums">
                  {totalUnreadCount}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setNewMsgSearch('');
                setShowNewMessageModal(true);
              }}
              className="h-8 px-3 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New</span>
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={inboxSearch}
              onChange={(e) => setInboxSearch(e.target.value)}
              placeholder="Search patients or messages…"
              aria-label="Search conversations"
              className="w-full h-9 pl-8 pr-8 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
            />
            {inboxSearch && (
              <button
                type="button"
                onClick={() => setInboxSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Compact Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar pb-0.5" role="tablist" aria-label="Inbox filters">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: totalUnreadCount > 0 ? `Unread (${totalUnreadCount})` : 'Unread' },
                { id: 'priority', label: 'Priority' },
                { id: 'pinned', label: 'Pinned' },
                { id: 'archived', label: 'Archived' },
              ] as const
            ).map((f) => {
              const active = inboxFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setInboxFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--sage-fill)] text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--card-border)]/70">
          {threadsLoading ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">Loading conversations…</div>
          ) : filteredThreads.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)] space-y-1.5">
              <MessageSquare className="w-6 h-6 mx-auto opacity-40" aria-hidden="true" />
              <p className="font-medium text-[var(--text-primary)]">No matching conversations</p>
              <p>Try another filter or start a new message.</p>
            </div>
          ) : (
            filteredThreads.map((t) => {
              const isSelected = selectedPatientId === t.patient_id;
              const isUnread = t.unread_count > 0 || Boolean(t.marked_unread);
              const previewText = t.last_message
                ? `${t.last_message.sender_role === 'doctor' ? 'You: ' : ''}${t.last_message.message_text}`
                : 'No messages yet';

              return (
                <button
                  key={t.patient_id}
                  type="button"
                  onClick={() => {
                    setSelectedPatientId(t.patient_id);
                    setMobileShowThread(true);
                  }}
                  className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors border-l-[3px] ${
                    isSelected
                      ? 'bg-[var(--card-bg)] border-l-[var(--primary)]'
                      : isUnread
                      ? 'bg-[var(--surface-soft)] border-l-transparent hover:bg-[var(--card-bg)]/70'
                      : 'bg-transparent border-l-transparent hover:bg-[var(--card-bg)]/60'
                  }`}
                >
                  <div className="relative shrink-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold ${
                        isSelected
                          ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                          : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                      }`}
                    >
                      {t.full_name?.charAt(0) || 'P'}
                    </div>
                    {t.has_priority && (
                      <span
                        title="Priority clinical attention flag"
                        className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--blush-strong)] ring-2 ring-[var(--card-bg)]"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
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
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                        {formatInboxTimestamp(t.last_message?.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-[12px] truncate ${
                          isUnread ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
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
            })
          )}
        </div>
      </aside>

      {/* =================================================================== */}
      {/* PANE B: ACTIVE CONVERSATION                                         */}
      {/* =================================================================== */}
      <section
        className={`flex-1 min-w-0 flex flex-col bg-[var(--page-bg)]/35 ${
          mobileShowThread ? 'flex' : 'hidden lg:flex'
        }`}
        aria-label="Active conversation"
      >
        {activeThread ? (
          <>
            {/* Compact Conversation Header */}
            <header className="px-4 sm:px-5 py-3 border-b border-[var(--card-border)] bg-[var(--card-bg)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  className="lg:hidden p-2 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-[var(--text-primary)] shrink-0"
                  aria-label="Back to inbox"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div className="w-9 h-9 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] font-semibold text-xs flex items-center justify-center shrink-0">
                  {activeThread.full_name?.charAt(0) || 'P'}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[16px] sm:text-[17px] font-semibold text-[var(--text-primary)] truncate">
                      {activeThread.full_name}
                    </h3>
                    {activeThread.is_pinned && (
                      <Pin className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    )}
                    {activeThread.is_muted && (
                      <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    <span>Secure Clinical Channel</span>
                    {activeThread.straw_stage && (
                      <>
                        <span className="text-[var(--card-border)]">·</span>
                        <span className="truncate">{activeThread.straw_stage}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 relative">
                <button
                  type="button"
                  onClick={() => setIsContextOpen((v) => !v)}
                  aria-expanded={isContextOpen}
                  className={`h-8 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                    isContextOpen
                      ? 'bg-[var(--sage-fill)] border-[var(--primary)]/40 text-[var(--text-primary)]'
                      : 'bg-[var(--surface-soft)] border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--primary)]'
                  }`}
                >
                  <User className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span className="hidden sm:inline">Patient Info</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowHeaderMenu((v) => !v)}
                  aria-label="Conversation options"
                  aria-expanded={showHeaderMenu}
                  className="h-8 w-8 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {showHeaderMenu && (
                  <div className="absolute right-0 top-10 w-52 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-lg py-1.5 z-30 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowHeaderMenu(false);
                        setShowInChatSearch((v) => !v);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] flex items-center gap-2 text-[var(--text-primary)]"
                    >
                      <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <span>Search in conversation</span>
                    </button>
                    {onSelectPatient && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowHeaderMenu(false);
                          onSelectPatient(activeThread.patient_id);
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] flex items-center gap-2 text-[var(--text-primary)]"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>Open full patient profile</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, {
                          is_pinned: !activeThread.is_pinned,
                        })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] flex items-center gap-2 text-[var(--text-primary)]"
                    >
                      <Pin className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <span>{activeThread.is_pinned ? 'Unpin conversation' : 'Pin conversation'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, {
                          is_muted: !activeThread.is_muted,
                        })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] flex items-center gap-2 text-[var(--text-primary)]"
                    >
                      {activeThread.is_muted ? (
                        <Volume2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      )}
                      <span>{activeThread.is_muted ? 'Unmute notifications' : 'Mute notifications'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, { marked_unread: true })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] flex items-center gap-2 text-[var(--text-primary)]"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <span>Mark as unread</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateThreadState(activeThread.patient_id, {
                          is_archived: !activeThread.is_archived,
                        })
                      }
                      className="w-full text-left px-3.5 py-2 hover:bg-[var(--surface-soft)] flex items-center gap-2 text-[var(--text-primary)] border-t border-[var(--card-border)] mt-1 pt-2"
                    >
                      <Archive className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      <span>{activeThread.is_archived ? 'Restore from archive' : 'Archive conversation'}</span>
                    </button>
                  </div>
                )}
              </div>
            </header>

            {/* Collapsible In-Conversation Search Bar */}
            {showInChatSearch && (
              <div className="px-4 py-2 bg-[var(--surface-soft)] border-b border-[var(--card-border)] flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  value={inChatQuery}
                  onChange={(e) => setInChatQuery(e.target.value)}
                  placeholder="Search messages in this thread…"
                  autoFocus
                  className="flex-1 bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
                />
                {inChatQuery && (
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {inChatMatches.size} match{inChatMatches.size === 1 ? '' : 'es'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowInChatSearch(false);
                    setInChatQuery('');
                  }}
                  aria-label="Close conversation search"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Message Timeline */}
            <div className="flex-1 px-4 sm:px-6 py-5 overflow-y-auto">
              {messagesLoading ? (
                <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                  Loading conversation…
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-xs text-[var(--text-muted)]">
                  <div className="w-12 h-12 rounded-full bg-[var(--sage-fill)] text-[var(--primary)] flex items-center justify-center">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <p className="text-[14px] font-medium text-[var(--text-primary)]">
                    Start a clinical conversation with {activeThread.full_name}
                  </p>
                  <p className="max-w-xs">
                    Messages are encrypted in transit and linked directly to the patient’s chart.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {messages.map((m, idx) => {
                    const isDoctor = m.sender_role === 'doctor';
                    const prev = idx > 0 ? messages[idx - 1] : null;
                    const currDate = formatDateSeparator(m.created_at);
                    const prevDate = prev ? formatDateSeparator(prev.created_at) : '';
                    const showDateSep = currDate !== prevDate;
                    const sameSenderAsPrev =
                      !showDateSep && prev && prev.sender_role === m.sender_role;
                    const isMatch = inChatMatches.has(m.id);

                    return (
                      <React.Fragment key={m.id}>
                        {showDateSep && (
                          <div className="flex justify-center py-3">
                            <span className="px-3 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] font-medium text-[var(--text-secondary)]">
                              {currDate}
                            </span>
                          </div>
                        )}

                        {firstUnreadMsgId === m.id && (
                          <div className="flex items-center gap-3 py-2">
                            <div className="flex-1 h-px bg-[var(--primary)]/30" />
                            <span className="text-[11px] font-semibold text-[var(--primary)]">
                              Unread messages
                            </span>
                            <div className="flex-1 h-px bg-[var(--primary)]/30" />
                          </div>
                        )}

                        <div
                          className={`group flex flex-col ${isDoctor ? 'items-end' : 'items-start'} ${
                            sameSenderAsPrev ? 'mt-1' : 'mt-3.5'
                          }`}
                        >
                          <div className={`flex items-end gap-1.5 max-w-[82%] sm:max-w-[74%] ${isDoctor ? 'flex-row-reverse' : 'flex-row'}`}>
                            <div
                              className={`px-3.5 py-2.5 rounded-[16px] text-[13.5px] leading-relaxed whitespace-pre-wrap break-words ${
                                isDoctor
                                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)] rounded-br-[4px]'
                                  : 'bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] rounded-bl-[4px]'
                              } ${isMatch ? 'ring-2 ring-[var(--butter-strong)]' : ''}`}
                              style={{ boxShadow: '0 1px 2px rgba(60, 50, 30, 0.04)' }}
                            >
                              {m.message_text}
                              {m.attachments?.map((att) => (
                                <AttachmentPreview key={att.id} att={att} isDoctor={isDoctor} />
                              ))}
                            </div>

                            {/* Subtle Hover Actions (Copy & Reply) */}
                            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 pb-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setReplyTarget(m)}
                                title="Reply"
                                aria-label="Reply to message"
                                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)]"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(m)}
                                title="Copy message"
                                aria-label="Copy message"
                                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)]"
                              >
                                {copiedMsgId === m.id ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--primary)]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-1 px-1 tabular-nums">
                            <span>{formatShortTime(m.created_at)}</span>
                            {isDoctor && (
                              <>
                                {m.local_status === 'sending' ? (
                                  <span>· Sending…</span>
                                ) : m.local_status === 'failed' ? (
                                  <button
                                    type="button"
                                    onClick={() => executeSend(m.message_text, null, m.id)}
                                    className="inline-flex items-center gap-1 text-[var(--blush-text)] font-medium hover:underline"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Failed · Retry</span>
                                  </button>
                                ) : m.is_read ? (
                                  <span className="inline-flex items-center gap-0.5 text-[var(--primary)]" title="Read">
                                    <CheckCheck className="w-3.5 h-3.5" aria-label="Read" />
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5" title="Sent">
                                    <Check className="w-3.5 h-3.5" aria-label="Sent" />
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* WhatsApp-Inspired Bottom Composer */}
            <div className="border-t border-[var(--card-border)] bg-[var(--card-bg)] p-3 sm:px-4 space-y-2 relative">
              {/* Reply Quote Preview */}
              {replyTarget && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface-soft)] border-l-[3px] border-[var(--primary)] text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--primary)]">
                      Replying to {replyTarget.sender_role === 'doctor' ? 'yourself' : activeThread.full_name}
                    </div>
                    <div className="text-[var(--text-secondary)] truncate">{replyTarget.message_text}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    aria-label="Cancel reply"
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Pending Attachment Preview */}
              {pendingFile && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--sage-fill)]/60 border border-[var(--card-border)] text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                    <span className="font-medium text-[var(--text-primary)] truncate">{pendingFile.name}</span>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                      ({formatFileSize(pendingFile.size)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    aria-label="Remove attachment"
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Emoji Picker Popover */}
              {showEmojiPicker && (
                <div className="absolute bottom-16 left-4 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl shadow-lg p-2 flex items-center gap-1 z-20">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setInputText((prev) => `${prev}${em}`);
                        setShowEmojiPicker(false);
                        textareaRef.current?.focus();
                      }}
                      className="w-8 h-8 rounded-lg hover:bg-[var(--surface-soft)] text-base flex items-center justify-center"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {/* Templates & Attachment Tools Popover */}
              {showToolsMenu && (
                <div className="absolute bottom-16 left-12 w-72 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl shadow-lg p-2 space-y-1 z-20 text-xs">
                  <div className="px-2 py-1 text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-[var(--primary)]" />
                    <span>Quick Clinical Templates</span>
                  </div>
                  {CLINICAL_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setInputText((prev) => (prev ? `${prev} ${tpl.text}` : tpl.text));
                        setShowToolsMenu(false);
                        textareaRef.current?.focus();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--surface-soft)] space-y-0.5"
                    >
                      <div className="font-semibold text-[var(--text-primary)]">{tpl.label}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{tpl.text}</div>
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleComposerSubmit} className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.doc,.docx"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    if (file) setPendingFile(file);
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  onClick={() => {
                    setShowEmojiPicker((v) => !v);
                    setShowToolsMenu(false);
                  }}
                  aria-label="Insert emoji"
                  className="h-9 w-9 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)] flex items-center justify-center shrink-0"
                >
                  <Smile className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach document or image"
                  className="h-9 w-9 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)] flex items-center justify-center shrink-0"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowToolsMenu((v) => !v);
                    setShowEmojiPicker(false);
                  }}
                  aria-label="Clinical response templates"
                  className="h-9 w-9 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)] flex items-center justify-center shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                </button>

                <textarea
                  ref={textareaRef}
                  rows={1}
                  placeholder={`Message ${activeThread.full_name}… (Enter to send, Shift+Enter for new line)`}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="flex-1 resize-none bg-[var(--surface-soft)] border border-[var(--card-border)] rounded-xl px-3.5 py-2 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] max-h-32 leading-snug"
                />

                <button
                  type="submit"
                  disabled={isSending || (!inputText.trim() && !pendingFile)}
                  aria-label="Send message"
                  className="h-9 px-4 rounded-xl bg-[var(--primary)] hover:opacity-90 text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-opacity shrink-0"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{isSending ? 'Sending…' : 'Send'}</span>
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-xs text-[var(--text-muted)] space-y-2">
            <MessageSquare className="w-8 h-8 opacity-40" />
            <p className="text-[14px] font-medium text-[var(--text-primary)]">Select a patient conversation</p>
            <p>Choose a thread from the inbox or start a new message.</p>
          </div>
        )}
      </section>

      {/* =================================================================== */}
      {/* PANE C: CONTEXTUAL PATIENT INFORMATION DRAWER (Collapsed by Default)*/}
      {/* =================================================================== */}
      {isContextOpen && activeThread && (
        <aside
          className="absolute inset-y-0 right-0 w-full sm:w-[320px] xl:static xl:w-[310px] shrink-0 border-l border-[var(--card-border)] bg-[var(--card-bg)] flex flex-col z-20 overflow-y-auto"
          aria-label="Patient clinical context"
        >
          <div className="px-4 py-3.5 border-b border-[var(--card-border)] flex items-center justify-between">
            <h4 className="text-[14px] font-semibold text-[var(--text-primary)]">Patient Context</h4>
            <button
              type="button"
              onClick={() => setIsContextOpen(false)}
              aria-label="Close patient context drawer"
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="divide-y divide-[var(--card-border)] text-xs">
            {/* 1. Identity */}
            <div>
              <button
                type="button"
                onClick={() =>
                  setExpandedContextSections((p) => ({ ...p, identity: !p.identity }))
                }
                className="w-full px-4 py-3 flex items-center justify-between font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]/50"
              >
                <span>Identity &amp; Stage</span>
                {expandedContextSections.identity ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                )}
              </button>
              {expandedContextSections.identity && (
                <div className="px-4 pb-3.5 space-y-1.5 text-[var(--text-secondary)]">
                  <div className="font-semibold text-[13.5px] text-[var(--text-primary)]">
                    {activeThread.full_name}
                  </div>
                  <div>
                    Age: <strong className="text-[var(--text-primary)]">{activeThread.age != null ? `${activeThread.age} yrs` : 'Not recorded'}</strong>
                  </div>
                  <div>
                    Stage: <strong className="text-[var(--primary)]">{activeThread.straw_stage || 'Not recorded'}</strong>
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
                className="w-full px-4 py-3 flex items-center justify-between font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]/50"
              >
                <span>Symptom Burden &amp; Check-In</span>
                {expandedContextSections.symptom ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                )}
              </button>
              {expandedContextSections.symptom && (
                <div className="px-4 pb-3.5 space-y-2 text-[var(--text-secondary)]">
                  {contextLoading && !contextData ? (
                    <div className="text-[11px] text-[var(--text-muted)]">Loading clinical summary…</div>
                  ) : (
                    <>
                      <div className="flex items-baseline justify-between">
                        <span>30d Symptom Score</span>
                        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                          {contextData?.overview?.overall_summary?.avg_daily_burden != null
                            ? `${contextData.overview.overall_summary.avg_daily_burden.toFixed(1)} / 24 (${contextData.overview.overall_summary.burden_tier})`
                            : 'Insufficient data'}
                        </span>
                      </div>
                      {contextData?.latestCheckin ? (
                        <div className="p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-[var(--text-primary)]">
                              Latest Check-In ({contextData.latestCheckin.date})
                            </span>
                            <span className="font-semibold">
                              Peak {contextData.latestCheckin.max_severity}/4
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-[var(--text-muted)]">No recent check-ins</div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* 3. Active Clinical Attention Flags */}
            <div>
              <button
                type="button"
                onClick={() =>
                  setExpandedContextSections((p) => ({ ...p, alerts: !p.alerts }))
                }
                className="w-full px-4 py-3 flex items-center justify-between font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]/50"
              >
                <span>Clinical Attention Flags</span>
                {expandedContextSections.alerts ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                )}
              </button>
              {expandedContextSections.alerts && (
                <div className="px-4 pb-3.5 space-y-2">
                  {(activePatientRecord?.alerts || []).length === 0 ? (
                    <div className="text-[11px] text-[var(--text-muted)]">No active clinical flags.</div>
                  ) : (
                    (activePatientRecord?.alerts || []).slice(0, 3).map((al: any) => (
                      <div
                        key={al.id}
                        className="p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] flex items-start gap-2"
                      >
                        <AlertCircle className="w-3.5 h-3.5 text-[var(--blush-strong)] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] leading-snug">
                            {al.condition_name}
                          </div>
                          <div className="text-[10.5px] uppercase font-semibold text-[var(--text-muted)] mt-0.5">
                            {al.severity_level}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {onSelectPatient && (
            <div className="p-4 mt-auto border-t border-[var(--card-border)]">
              <button
                type="button"
                onClick={() => onSelectPatient(activeThread.patient_id)}
                className="w-full py-2 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
              >
                <span>Open Full Patient Profile</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </aside>
      )}

      {/* =================================================================== */}
      {/* NEW MESSAGE MODAL                                                   */}
      {/* =================================================================== */}
      {showNewMessageModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="New clinical message">
          <div className="w-full max-w-md bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--card-border)] flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">New Message</h3>
              <button
                type="button"
                onClick={() => setShowNewMessageModal(false)}
                aria-label="Close modal"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={newMsgSearch}
                  onChange={(e) => setNewMsgSearch(e.target.value)}
                  placeholder="Search linked patients…"
                  autoFocus
                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-[var(--card-border)]">
                {validPatients
                  .filter((p) =>
                    (p.full_name || '').toLowerCase().includes(newMsgSearch.trim().toLowerCase())
                  )
                  .map((p) => {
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
                        className="w-full text-left py-2.5 px-2 hover:bg-[var(--surface-soft)] rounded-xl flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)] text-xs font-semibold flex items-center justify-center shrink-0">
                            {p.full_name?.charAt(0) || 'P'}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {p.full_name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {p.straw_stage ? String(p.straw_stage).replace(/_/g, ' ') : 'Linked patient'}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-medium text-[var(--primary)] shrink-0">
                          {existing ? 'Open thread' : 'Start chat'}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
