import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ClipboardCheck,
  ExternalLink,
  FlaskConical,
  Link2,
  PanelRight,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  Video,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { EmptyState, MonogramAvatar, useToast } from '../shared';
import { cleanAppointmentReason } from '../shared/calendar/AppointmentCard';
import {
  MessageThread,
  stripQuotePrefix,
  type SharedMessageItem,
} from '../shared/messaging/MessageThread';
import {
  MessageComposer,
  type QuickTemplateItem,
} from '../shared/messaging/MessageComposer';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const PATIENT_QUICK_STARTERS: QuickTemplateItem[] = [
  {
    id: 'starter-symptom',
    label: 'Share a symptom update',
    body: 'Hi, I wanted to share a quick update on my recent symptoms: ',
  },
  {
    id: 'starter-medication',
    label: 'Ask about a medication',
    body: 'I have a question about my current medication and protocol: ',
  },
  {
    id: 'starter-labs',
    label: 'Question about lab results',
    body: 'Could you help me understand a marker from my recent lab results? ',
  },
  {
    id: 'starter-visit',
    label: 'Note for my next visit',
    body: 'Before our upcoming visit, I wanted to make sure we discuss: ',
  },
];

function formatVisitDate(raw?: string | null): string {
  if (!raw) return 'Date pending';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

function isLegacyUploadRouteError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('patient_id') ||
    msg.includes('only physicians') ||
    msg.includes('only doctors') ||
    msg.includes('field required') ||
    msg.includes('unauthorized role') ||
    msg.includes('method not allowed') ||
    msg.includes('not found') ||
    msg.includes('422') ||
    msg.includes('404')
  );
}

export interface PatientCareChatPanelProps {
  doctorName?: string | null;
  onClose?: () => void;
  embedded?: boolean;
  doctorSpecialty?: string;
  clinicName?: string;
  nextAppointment?: any;
  onOpenBookVisit?: () => void;
  onOpenLabs?: () => void;
  onOpenVisitPrep?: () => void;
  onOpenSettings?: () => void;
  onContextOpenChange?: (open: boolean) => void;
}

export const PatientCareChatPanel: React.FC<PatientCareChatPanelProps> = ({
  doctorName,
  onClose,
  embedded = false,
  doctorSpecialty,
  clinicName,
  nextAppointment,
  onOpenBookVisit,
  onOpenLabs,
  onOpenVisitPrep,
  onOpenSettings,
  onContextOpenChange,
}) => {
  const toast = useToast();
  const [messages, setMessages] = useState<SharedMessageItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<SharedMessageItem | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [firstUnreadMsgId, setFirstUnreadMsgId] = useState<string | null>(null);

  // Header controls: Search & Care Context drawer
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isContextOpen, setIsContextOpen] = useState(false);

  // Keep failed attachment files keyed by optimistic temp ID so Retry can re-upload them
  const failedFilesRef = useRef<Map<string, File>>(new Map());
  const initializedRef = useRef(false);
  const lastMarkedUnreadIdRef = useRef<string | null>(null);
  const lastMarkedAtRef = useRef<number>(0);
  const markReadInFlightRef = useRef(false);

  const isLinked = Boolean(doctorName && doctorName.trim());
  const cleanedDoctorName = isLinked
    ? doctorName!.trim().replace(/^(?:dr\.?\s+)+/i, '').trim()
    : '';
  const displayDoctor = cleanedDoctorName ? `Dr. ${cleanedDoctorName}` : 'Your Care Team';

  const mountedRef = useRef(true);

  const toggleContext = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setIsContextOpen((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        onContextOpenChange?.(resolved);
        return resolved;
      });
    },
    [onContextOpenChange]
  );

  const loadMessages = useCallback(async (silent = false) => {
    try {
      const data = await api.getMessages();
      if (!mountedRef.current) return;
      const list: SharedMessageItem[] = Array.isArray(data) ? data : [];
      setMessages((prev) => {
        const pendingLocal = prev.filter(
          (m) => m._status === 'sending' || m._status === 'failed'
        );
        return pendingLocal.length > 0 ? [...list, ...pendingLocal] : list;
      });

      const unreadDoctorMsgs = list.filter(
        (m) => m.sender_role === 'doctor' && m.is_read === false
      );
      const firstUnreadDoctorMsg = unreadDoctorMsgs[0] || null;
      const latestUnreadDoctorMsg =
        unreadDoctorMsgs.length > 0 ? unreadDoctorMsgs[unreadDoctorMsgs.length - 1] : null;

      if (!initializedRef.current) {
        initializedRef.current = true;
        setFirstUnreadMsgId(firstUnreadDoctorMsg ? firstUnreadDoctorMsg.id : null);
      }

      // Mark incoming doctor messages read exactly once per unread message (no duplicate
      // call on open or StrictMode remount). If still unread later, retry after cooldown.
      if (
        latestUnreadDoctorMsg &&
        !markReadInFlightRef.current &&
        (lastMarkedUnreadIdRef.current !== latestUnreadDoctorMsg.id ||
          Date.now() - lastMarkedAtRef.current > 45000)
      ) {
        markReadInFlightRef.current = true;
        lastMarkedUnreadIdRef.current = latestUnreadDoctorMsg.id;
        lastMarkedAtRef.current = Date.now();
        api
          .markMessagesRead()
          .catch(() => {
            lastMarkedUnreadIdRef.current = null;
          })
          .finally(() => {
            markReadInFlightRef.current = false;
          });
      }
    } catch (err) {
      if (!silent) console.error(err);
    } finally {
      if (!silent && mountedRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    setIsLoading(true);
    initializedRef.current = false;
    loadMessages(false);

    const timer = window.setInterval(() => {
      loadMessages(true);
    }, 15000);
    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
    };
  }, [loadMessages]);

  const searchMatchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return 0;
    return messages.filter(
      (m) =>
        (m.message_text || '').toLowerCase().includes(q) ||
        (m.attachments || []).some((a) => (a.file_name || '').toLowerCase().includes(q))
    ).length;
  }, [messages, searchQuery]);

  const handleSelectFile = (file: File | null) => {
    if (!file) {
      setPendingFile(null);
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.warning('File too large', 'Please choose an attachment under 10 MB.');
      return;
    }
    setPendingFile(file);
  };

  const sendPayload = async (
    rawText: string,
    fileToSend?: File | null,
    optimisticId?: string
  ) => {
    if (!isLinked) return;
    const trimmed = rawText.trim();
    const resolvedFile =
      fileToSend !== undefined
        ? fileToSend
        : optimisticId
        ? failedFilesRef.current.get(optimisticId) || null
        : null;

    if (!trimmed && !resolvedFile) return;

    // Never re-prepend replyTo quote prefix when retrying an existing failed message
    let finalBody = trimmed;
    if (!optimisticId && replyTo) {
      const replyAuthor = replyTo.sender_role === 'doctor' ? displayDoctor : 'You';
      const cleanPreview = stripQuotePrefix(replyTo.message_text);
      const excerpt = `${cleanPreview.slice(0, 80)}${cleanPreview.length > 80 ? '…' : ''}`;
      finalBody = trimmed
        ? `> ${replyAuthor}: "${excerpt}"\n\n${trimmed}`
        : `> ${replyAuthor}: "${excerpt}"`;
    }

    const tempId = optimisticId || `temp_${Date.now()}`;
    const optimisticText =
      finalBody || (resolvedFile ? `Shared attachment: ${resolvedFile.name}` : '');

    if (optimisticId) {
      // Properly transition failed bubble back into sending state without altering its text
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? { ...m, _status: 'sending' } : m))
      );
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          sender_role: 'patient',
          message_text: optimisticText,
          created_at: new Date().toISOString(),
          is_read: false,
          _status: 'sending',
        },
      ]);
      setInputText('');
      setPendingFile(null);
      setReplyTo(null);
    }

    if (resolvedFile) {
      failedFilesRef.current.set(tempId, resolvedFile);
    }

    setIsSending(true);
    try {
      const saved = resolvedFile
        ? await api.sendMessageWithAttachment(null, finalBody, resolvedFile)
        : await api.sendMessage({ message_text: finalBody });

      failedFilesRef.current.delete(tempId);
      setFirstUnreadMsgId(null);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? saved : m)));
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, _status: 'failed' } : m))
      );

      if (resolvedFile && isLegacyUploadRouteError(err)) {
        toast.error(
          'Attachment upload unavailable',
          'Restart the local backend server to enable patient file uploads, or send a text message for now.'
        );
      } else {
        toast.error('Message not sent', err?.message || 'Tap Retry to try again.');
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleShortcut = (
    callback: (() => void) | undefined,
    fallbackText: string,
    fallbackToast: string
  ) => {
    if (callback) {
      toggleContext(false);
      onClose?.();
      callback();
      return;
    }
    setInputText((prev) => (prev.trim() ? `${prev.trimEnd()} ${fallbackText}` : fallbackText));
    toggleContext(false);
    toast.info(fallbackToast);
  };

  const handleComposerShortcut = (
    callback: (() => void) | undefined,
    fallbackText: string,
    fallbackToast: string
  ) => {
    if (!callback && !isLinked) {
      // The composer is disabled until a clinician is paired, so don't stage text there.
      toggleContext(false);
      toast.info(
        onOpenSettings
          ? 'Pair your clinician first'
          : 'Pair your clinician to message them',
        onOpenSettings
          ? 'Use Clinician Pairing Settings to connect, then your message starters unlock.'
          : 'Open Settings → Clinician Access to enter your link code.'
      );
      return;
    }
    handleShortcut(callback, fallbackText, fallbackToast);
  };

  const appointmentDate =
    nextAppointment?.requested_date ||
    nextAppointment?.scheduled_at ||
    nextAppointment?.date ||
    nextAppointment?.start_time;

  const renderCareContextContent = () => (
    <div className="divide-y divide-[var(--border-hairline)] text-[12.5px]">
      {/* 1. Linked Clinician Card */}
      <div className="p-4 space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Linked Clinician
        </div>
        <div className="flex items-center gap-2.5">
          <MonogramAvatar name={isLinked ? doctorName : 'Care Team'} size="sm" />
          <div className="min-w-0">
            <div className="font-semibold text-[13.5px] text-[var(--text-primary)] truncate">
              {displayDoctor}
            </div>
            <div className="text-[11.5px] text-[var(--text-secondary)] truncate">
              {doctorSpecialty || (isLinked ? 'Attending Menopause Clinician' : 'No clinician paired yet')}
            </div>
            {clinicName && (
              <div className="text-[11px] text-[var(--text-muted)] truncate">{clinicName}</div>
            )}
          </div>
        </div>
        {!isLinked && (
          <button
            type="button"
            onClick={() => {
              if (onOpenSettings) {
                toggleContext(false);
                onClose?.();
                onOpenSettings();
              } else {
                toast.info('Pair your clinician', 'Open Settings → Clinician Access to enter your link code.');
              }
            }}
            className="w-full py-2 px-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--primary)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--accent-wash)] transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pair Clinician in Settings</span>
          </button>
        )}
      </div>

      {/* 2. Next Upcoming Visit */}
      <div className="p-4 space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Next Upcoming Visit
        </div>
        {nextAppointment ? (
          <div className="rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
              <Calendar className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span className="truncate">{formatVisitDate(appointmentDate)}</span>
            </div>
            {nextAppointment.reason && (
              <p className="text-[11.5px] text-[var(--text-secondary)] line-clamp-2">
                {cleanAppointmentReason(nextAppointment.reason)}
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              {nextAppointment.status && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] text-[10.5px] font-semibold capitalize">
                  {String(nextAppointment.status).replace(/_/g, ' ')}
                </span>
              )}
              {nextAppointment.meeting_link && (
                <a
                  href={nextAppointment.meeting_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--primary)] hover:underline"
                >
                  <Video className="w-3 h-3" aria-hidden="true" />
                  <span>Join visit</span>
                  <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
              No upcoming consultation scheduled yet.
            </p>
            <button
              type="button"
              onClick={() =>
                handleComposerShortcut(
                  onOpenBookVisit,
                  'I would like to request a follow-up visit when you have availability.',
                  'Visit request added to composer'
                )
              }
              className="w-full py-2 px-3 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Request Visit</span>
            </button>
          </div>
        )}
      </div>

      {/* 3. Quick Shortcuts */}
      <div className="p-4 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Quick Shortcuts
        </div>
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() =>
              handleComposerShortcut(
                onOpenLabs,
                'Could you help me review my recent lab results?',
                'Lab question added to composer'
              )
            }
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)] text-left text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-2 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>View Labs</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleComposerShortcut(
                onOpenVisitPrep,
                'Here are the symptoms and questions I want to cover at my next visit: ',
                'Visit prep note added to composer'
              )
            }
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)] text-left text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-2 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>Prepare for Visit</span>
          </button>

          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                toggleContext(false);
                onClose?.();
                onOpenSettings();
              }}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)] text-left text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-2 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span>Clinician Pairing Settings</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`flex flex-col bg-[var(--card-bg)] overflow-hidden relative ${
        embedded ? 'mc-studio-card h-[min(540px,72dvh)] sm:h-[540px]' : 'h-full'
      }`}
    >
      {/* Unified Header */}
      <div className="px-4 sm:px-5 py-3.5 bg-[var(--card-bg)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="shrink-0">
            <MonogramAvatar name={isLinked ? doctorName : 'Care Team'} size="sm" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-sans text-[14px] font-semibold text-[var(--text-primary)] truncate">
                {displayDoctor}
              </h3>
              {isLinked && (
                <span
                  className="w-2 h-2 rounded-full bg-[var(--sage-strong)] shrink-0"
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="text-[11.5px] text-[var(--text-secondary)] flex items-center gap-1 min-w-0 w-full overflow-hidden">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">
                {isLinked
                  ? clinicName
                    ? `${clinicName} · Encrypted`
                    : 'Private & encrypted clinical messaging'
                  : 'Pair with your clinician to start messaging'}
              </span>
            </p>
          </div>
        </div>

        {/* Header Controls: Search + Care Context + Optional Close */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSearch((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
            aria-label="Search in conversation"
            aria-expanded={showSearch}
            className={`h-9 w-9 sm:h-8 sm:w-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
              showSearch
                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
            }`}
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => toggleContext((v) => !v)}
            aria-label="Toggle care context"
            aria-expanded={isContextOpen}
            className={`h-9 sm:h-8 px-2.5 sm:px-3 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
              isContextOpen
                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-tint)]'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">Context</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close messages"
              className="h-9 w-9 sm:h-8 sm:w-8 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible In-Chat Search Bar */}
      {showSearch && (
        <div className="px-4 sm:px-5 py-2.5 bg-[var(--card-bg)] border-b border-[var(--border-hairline)] flex items-center gap-2 shrink-0">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setShowSearch(false);
                setSearchQuery('');
              }
            }}
            placeholder="Search messages in this conversation…"
            aria-label="Search messages in this conversation"
            autoFocus
            className="flex-1 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {searchQuery.trim() && (
            <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums shrink-0">
              {searchMatchCount} match{searchMatchCount === 1 ? '' : 'es'}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              if (searchQuery) {
                setSearchQuery('');
              } else {
                setShowSearch(false);
              }
            }}
            aria-label={searchQuery ? 'Clear search' : 'Close conversation search'}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Gentle Unlinked-Patient Inline Notice (Still permits viewing past messages) */}
      {!isLinked && (
        <div className="px-4 sm:px-5 py-2.5 bg-[var(--accent-wash)] border-b border-[var(--accent-border)] flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0">
          <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
            <Link2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span className="text-pretty">
              Pair with your attending clinician in Settings to exchange new secure messages.
            </span>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenSettings();
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[11.5px] font-semibold transition-colors shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              Open Settings
            </button>
          )}
        </div>
      )}

      {/* Mobile Inline Care Context Sheet */}
      {isContextOpen && (
        <div
          aria-label="Care context"
          className="sm:hidden bg-[var(--surface-panel)] border-b border-[var(--border-hairline)] max-h-[48%] overflow-y-auto shrink-0"
        >
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between bg-[var(--card-bg)]">
            <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
              Care Context
            </span>
            <button
              type="button"
              onClick={() => toggleContext(false)}
              aria-label="Close care context"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {renderCareContextContent()}
        </div>
      )}

      {/* Main Content Area: Message Thread + Composer | Desktop Care Context Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col">
          <MessageThread
            messages={messages}
            viewerRole="patient"
            isLoading={isLoading}
            searchQuery={searchQuery}
            firstUnreadMsgId={firstUnreadMsgId}
            className="bg-[var(--surface-panel)]"
            onReply={isLinked ? (m) => setReplyTo(m) : undefined}
            onRetry={isLinked ? (m) => sendPayload(m.message_text, undefined, m.id) : undefined}
            onCopy={(txt) => {
              navigator.clipboard?.writeText(txt).catch(() => {});
              toast.info('Copied to clipboard');
            }}
            emptyState={
              <EmptyState
                compact
                icon={<Stethoscope className="w-5 h-5" aria-hidden="true" />}
                title={`Message ${displayDoctor}`}
                description={
                  isLinked
                    ? 'Ask questions about your symptoms, medications, lab reports, or upcoming visits.'
                    : 'Once you pair with your clinician in Settings, your encrypted care conversation will appear here.'
                }
              />
            }
          />

          <MessageComposer
            value={inputText}
            onChange={setInputText}
            onSend={() => sendPayload(inputText, pendingFile)}
            isSending={isSending}
            disabled={!isLinked}
            replyTo={replyTo}
            replyAuthorLabel={
              replyTo ? (replyTo.sender_role === 'doctor' ? displayDoctor : 'yourself') : undefined
            }
            onCancelReply={() => setReplyTo(null)}
            pendingFile={pendingFile}
            onSelectFile={handleSelectFile}
            onRemoveFile={() => setPendingFile(null)}
            quickTemplates={PATIENT_QUICK_STARTERS}
            quickTemplatesTitle="Message Starters"
            enableEmoji
            placeholder={
              !isLinked
                ? 'Pair with your clinician in Settings…'
                : embedded && isContextOpen
                ? 'Write a message…'
                : `Message ${displayDoctor}…`
            }
          />
        </div>

        {/* Desktop Collapsible Care Context Panel */}
        {isContextOpen && (
          <aside
            aria-label="Care context"
            className={`hidden sm:flex shrink-0 border-l border-[var(--border-hairline)] bg-[var(--surface-panel)] flex-col overflow-y-auto z-20 ${
              embedded
                ? 'sm:absolute sm:inset-y-0 sm:right-0 sm:w-[264px] sm:shadow-warm-lg xl:static xl:w-[252px] xl:shadow-none'
                : 'sm:w-[264px]'
            }`}
          >
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--card-bg)] flex items-center justify-between shrink-0">
              <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">Care Context</h4>
              <button
                type="button"
                onClick={() => toggleContext(false)}
                aria-label="Close care context"
                className="p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {renderCareContextContent()}
          </aside>
        )}
      </div>
    </div>
  );
};

export interface CareTeamChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctorName?: string | null;
  doctorSpecialty?: string;
  clinicName?: string;
  nextAppointment?: any;
  onOpenBookVisit?: () => void;
  onOpenLabs?: () => void;
  onOpenVisitPrep?: () => void;
  onOpenSettings?: () => void;
}

export const CareTeamChatModal: React.FC<CareTeamChatModalProps> = ({
  isOpen,
  onClose,
  doctorName,
  doctorSpecialty,
  clinicName,
  nextAppointment,
  onOpenBookVisit,
  onOpenLabs,
  onOpenVisitPrep,
  onOpenSettings,
}) => {
  const [contextExpanded, setContextExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setContextExpanded(false);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] backdrop-blur-[2px] flex items-end sm:items-stretch sm:justify-end mc-animate-fade"
      style={{ backgroundColor: 'var(--scrim-backdrop)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Care team messages"
        className={`w-full ${
          contextExpanded ? 'sm:max-w-[780px]' : 'sm:max-w-lg'
        } h-[90dvh] sm:h-full bg-[var(--card-bg)] rounded-t-3xl sm:rounded-none sm:border-l border-[var(--border-subtle)] shadow-warm-xl overflow-hidden flex flex-col transition-[max-width] duration-200 mc-animate-sheet sm:mc-animate-drawer`}
      >
        {/* Mobile Drag Handle Pill */}
        <div
          className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[var(--card-bg)] shrink-0"
          aria-hidden="true"
        >
          <div className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        <div className="flex-1 min-h-0">
          <PatientCareChatPanel
            doctorName={doctorName}
            doctorSpecialty={doctorSpecialty}
            clinicName={clinicName}
            nextAppointment={nextAppointment}
            onOpenBookVisit={onOpenBookVisit}
            onOpenLabs={onOpenLabs}
            onOpenVisitPrep={onOpenVisitPrep}
            onOpenSettings={onOpenSettings}
            onContextOpenChange={setContextExpanded}
            onClose={onClose}
          />
        </div>
      </div>
    </div>
  );
};
