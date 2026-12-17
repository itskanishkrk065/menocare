import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  Check,
  CheckCheck,
  Copy,
  Download,
  FileText,
  Paperclip,
  Reply,
  RotateCw,
} from 'lucide-react';
import { api } from '../../../api/client';
import { useToast } from '../ToastProvider';
import { TOGGLE_SPRING, useMotionReduced } from '../motion/MotionPrimitives';

export interface SharedMessageAttachment {
  id: string;
  file_name: string;
  mime_type?: string | null;
  content_type?: string | null;
  file_size?: number | null;
  url?: string | null;
}

export interface SharedMessageItem {
  id: string;
  sender_role: 'doctor' | 'patient' | string;
  message_text: string;
  is_read?: boolean;
  created_at?: string;
  attachments?: SharedMessageAttachment[];
  _status?: 'sending' | 'failed';
  local_status?: 'sending' | 'failed';
}

export function getContactInitials(name?: string | null, fallback = 'MC'): string {
  if (!name) return fallback;
  const cleaned = name.replace(/^dr\.?\s+/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatMessageDayLabel(iso?: string): string {
  if (!iso) return 'Today';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yestKey = `${yest.getFullYear()}-${yest.getMonth()}-${yest.getDate()}`;
  const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  }).format(d);
}

export function formatMessageTime(iso?: string): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatAttachmentSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ParsedQuotedMessage {
  quoteAuthor?: string;
  quoteText?: string;
  body: string;
}

/**
 * Parses leading `> ...` quote lines inside a message so they render as a styled quote block
 * instead of raw markdown characters. Preserves numeric expressions like `> 40 IU/L` when alone.
 */
export function parseQuotedMessage(text: string): ParsedQuotedMessage {
  if (!text) return { body: '' };
  const lines = text.split(/\r?\n/);
  const quoteLines: string[] = [];
  let idx = 0;

  while (idx < lines.length) {
    const match = lines[idx].match(/^>\s+(.*)$/);
    if (!match) break;
    quoteLines.push(match[1]);
    idx += 1;
  }

  if (quoteLines.length === 0) {
    return { body: text };
  }

  while (idx < lines.length && lines[idx].trim() === '') {
    idx += 1;
  }

  const body = lines.slice(idx).join('\n');
  const rawQuote = quoteLines.join('\n').trim();

  // Avoid false-positive quote parsing on standalone clinical thresholds like "> 40 IU/L"
  if (!body.trim() && quoteLines.length === 1 && /^\d/.test(rawQuote)) {
    return { body: text };
  }

  // Optional leading author attribution such as `Dr. Ananya Sharma: "..."` or `You: "..."`
  const authorMatch = rawQuote.match(
    /^((?:You|Doctor|Patient|Your Care Team|Dr\.?\s+[^:\n]{1,36}|[A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2})):\s+([\s\S]+)$/
  );

  if (authorMatch) {
    const quoteAuthor = authorMatch[1].trim();
    let quoteText = authorMatch[2].trim();
    if (
      (quoteText.startsWith('"') && quoteText.endsWith('"')) ||
      (quoteText.startsWith('“') && quoteText.endsWith('”'))
    ) {
      quoteText = quoteText.slice(1, -1).trim();
    }
    return { quoteAuthor, quoteText, body };
  }

  let quoteText = rawQuote;
  if (
    (quoteText.startsWith('"') && quoteText.endsWith('"')) ||
    (quoteText.startsWith('“') && quoteText.endsWith('”'))
  ) {
    quoteText = quoteText.slice(1, -1).trim();
  }

  return { quoteText, body };
}

/**
 * Returns the clean reply body without leading `> ...` quote lines for snippets & previews.
 */
export function stripQuotePrefix(text?: string | null): string {
  if (!text) return '';
  const parsed = parseQuotedMessage(text);
  return (parsed.body || parsed.quoteText || text).trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(text: string, query?: string): React.ReactNode {
  const trimmed = query?.trim();
  if (!trimmed || !text) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'gi');
  const parts = text.split(regex);
  if (parts.length === 1) return text;
  const lower = trimmed.toLowerCase();
  return parts.map((part, i) =>
    part.toLowerCase() === lower ? (
      <mark
        key={i}
        className="rounded px-0.5 bg-[var(--butter-fill)] text-[var(--butter-text)] font-medium"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export function MessageBubbleContent({
  text,
  isOutgoing,
  searchQuery,
}: {
  text: string;
  isOutgoing: boolean;
  searchQuery?: string;
}) {
  const parsed = useMemo(() => parseQuotedMessage(text), [text]);

  return (
    <>
      {parsed.quoteText && (
        <div
          className={`mb-2 px-2.5 py-1.5 rounded-lg border-l-2 text-[12px] leading-snug ${
            isOutgoing
              ? 'text-[var(--text-on-accent)]'
              : 'bg-[var(--surface-tint)] border-l-[var(--primary)] text-[var(--text-secondary)]'
          }`}
          style={
            isOutgoing
              ? {
                  backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 13%, transparent)',
                  borderLeftColor: 'color-mix(in srgb, var(--text-on-accent) 68%, transparent)',
                }
              : undefined
          }
        >
          {parsed.quoteAuthor && (
            <div
              className={`text-[11px] font-semibold mb-0.5 ${
                isOutgoing ? 'text-[var(--text-on-accent)] opacity-95' : 'text-[var(--primary)]'
              }`}
            >
              {renderHighlightedText(parsed.quoteAuthor, searchQuery)}
            </div>
          )}
          <div className={`line-clamp-3 ${isOutgoing ? 'opacity-85' : ''}`}>
            {renderHighlightedText(parsed.quoteText, searchQuery)}
          </div>
        </div>
      )}
      {parsed.body && (
        <p className="text-pretty">{renderHighlightedText(parsed.body, searchQuery)}</p>
      )}
    </>
  );
}

export function SharedAttachmentPreview({
  att,
  isOutgoing,
  onDownloadError,
}: {
  att: SharedMessageAttachment;
  isOutgoing: boolean;
  onDownloadError?: (msg: string) => void;
}) {
  const toast = useToast();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const mimeType = String(att.content_type || att.mime_type || '');
  const isImage = mimeType.startsWith('image/');
  const isPdf = mimeType.includes('pdf');
  const sizeLabel = formatAttachmentSize(att.file_size);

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
      a.download = att.file_name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (!blobUrl) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err: any) {
      const message =
        err?.message || `Unable to download ${att.file_name || 'this attachment'}.`;
      if (onDownloadError) {
        onDownloadError(message);
      } else {
        toast.error('Download failed', message);
      }
    }
  };

  if (isImage && blobUrl) {
    return (
      <div className="mt-2 space-y-1.5">
        <img
          src={blobUrl}
          alt={att.file_name}
          className="max-h-52 rounded-xl object-cover border border-[var(--border-hairline)]"
        />
        <button
          type="button"
          onClick={handleDownload}
          className={`inline-flex items-center gap-1 min-h-[36px] text-[11px] font-medium hover:underline cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] rounded ${
            isOutgoing ? 'text-[var(--text-on-accent)] opacity-90' : 'text-[var(--primary)]'
          }`}
        >
          <Download className="w-3 h-3" aria-hidden="true" />
          <span className="truncate max-w-[200px]">{att.file_name}</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      className={`mt-2 w-full min-h-[40px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition-opacity hover:opacity-90 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
        isOutgoing
          ? 'text-[var(--text-on-accent)]'
          : 'bg-[var(--surface-tint)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--primary)]'
      }`}
      style={
        isOutgoing
          ? {
              backgroundColor: 'color-mix(in srgb, var(--text-on-accent) 12%, transparent)',
              borderColor: 'color-mix(in srgb, var(--text-on-accent) 24%, transparent)',
            }
          : undefined
      }
    >
      <span className="flex items-center gap-2 min-w-0">
        {isPdf ? (
          <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <Paperclip className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span className="min-w-0">
          <span className="block text-[12px] font-medium truncate">{att.file_name}</span>
          {sizeLabel && (
            <span
              className={`block text-[10px] tabular-nums ${
                isOutgoing ? 'text-[var(--text-on-accent)] opacity-75' : 'text-[var(--text-muted)]'
              }`}
            >
              {sizeLabel}
            </span>
          )}
        </span>
      </span>
      <Download className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
    </button>
  );
}

export interface MessageThreadProps {
  messages: SharedMessageItem[];
  viewerRole: 'patient' | 'doctor';
  isLoading?: boolean;
  emptyState?: React.ReactNode;
  searchQuery?: string;
  firstUnreadMsgId?: string | null;
  threadKey?: string | null;
  onReply?: (message: SharedMessageItem) => void;
  onRetry?: (message: SharedMessageItem) => void;
  onCopy?: (text: string) => void;
  onDownloadError?: (msg: string) => void;
  className?: string;
}

export function MessageThread({
  messages,
  viewerRole,
  isLoading = false,
  emptyState,
  searchQuery,
  firstUnreadMsgId,
  threadKey,
  onReply,
  onRetry,
  onCopy,
  onDownloadError,
  className = '',
}: MessageThreadProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [activeMsgId, setActiveMsgId] = useState<string | null>(null);
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const reducedMotion = useMotionReduced();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Container-only scrollTop (NEVER scrollIntoView so outer page never jumps)
  useEffect(() => {
    const scroller = endRef.current?.parentElement;
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }, [messages.length, threadKey]);

  const normalizedQuery = searchQuery?.trim().toLowerCase() || '';

  const handleCopyClick = (msg: SharedMessageItem) => {
    if (!msg.message_text) return;
    if (onCopy) {
      onCopy(msg.message_text);
    } else if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(msg.message_text).catch(() => {});
    }
    setCopiedMsgId(msg.id);
    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedMsgId((prev) => (prev === msg.id ? null : prev));
    }, 1500);
  };

  if (isLoading) {
    return (
      <div className={`flex-1 overflow-y-auto p-5 space-y-3 ${className}`}>
        <div className="w-2/3 h-12 rounded-2xl bg-[var(--surface-secondary)] animate-pulse" />
        <div className="w-1/2 h-12 rounded-2xl bg-[var(--accent-wash)] animate-pulse ml-auto" />
        <div className="w-3/5 h-16 rounded-2xl bg-[var(--surface-secondary)] animate-pulse" />
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className={`flex-1 overflow-y-auto p-6 flex items-center justify-center ${className}`}>
        {emptyState}
      </div>
    );
  }

  let lastDay = '';
  let shownUnreadDivider = false;

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={(el) => {
          scrollContainerRef.current = el;
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowJumpLatest(distFromBottom > 240);
        }}
        className={`flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 ${className}`}
      >
      {messages.map((msg, idx) => {
        const isOutgoing = msg.sender_role === viewerRole;
        const prev = idx > 0 ? messages[idx - 1] : null;
        const sameSenderAsPrev = prev && prev.sender_role === msg.sender_role;

        const dayLabel = formatMessageDayLabel(msg.created_at);
        const showDaySeparator = dayLabel !== lastDay;
        lastDay = dayLabel;

        const showUnreadHere =
          firstUnreadMsgId !== undefined
            ? firstUnreadMsgId === msg.id
            : !shownUnreadDivider && !isOutgoing && msg.is_read === false;
        if (showUnreadHere) shownUnreadDivider = true;

        const status = msg._status || msg.local_status;
        const isSearchMatch =
          Boolean(normalizedQuery) &&
          ((msg.message_text || '').toLowerCase().includes(normalizedQuery) ||
            (msg.attachments || []).some((a) =>
              (a.file_name || '').toLowerCase().includes(normalizedQuery)
            ));
        const isCopied = copiedMsgId === msg.id;
        const isActive = activeMsgId === msg.id;

        return (
          <React.Fragment key={msg.id}>
            {showDaySeparator && (
              <div className="flex items-center justify-center my-4">
                <span className="px-3 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-muted)] shadow-warm-xs">
                  {dayLabel}
                </span>
              </div>
            )}

            {showUnreadHere && (
              <div className="flex items-center gap-3 my-3">
                <div className="h-px flex-1 bg-[var(--accent-border)]" />
                <span className="text-[11px] font-semibold text-[var(--primary)]">
                  Unread messages
                </span>
                <div className="h-px flex-1 bg-[var(--accent-border)]" />
              </div>
            )}

            <div
              className={`group flex flex-col ${isOutgoing ? 'items-end' : 'items-start'} ${
                sameSenderAsPrev && !showDaySeparator ? 'mt-1.5' : 'mt-3.5'
              }`}
            >
              <div
                className={`flex items-end gap-1.5 max-w-[92%] sm:max-w-[78%] ${
                  isOutgoing ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                <div
                  onClick={(e) => {
                    const target = e.target as HTMLElement | null;
                    if (target?.closest('button, a, input, textarea')) return;
                    setActiveMsgId((prev) => (prev === msg.id ? null : msg.id));
                  }}
                  className={`min-w-0 px-3.5 py-2.5 rounded-2xl text-[13.5px] leading-relaxed whitespace-pre-wrap break-words shadow-warm-xs transition-shadow ${
                    isOutgoing
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] rounded-br-sm'
                      : 'bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-bl-sm'
                  } ${isSearchMatch ? 'ring-2 ring-[var(--butter-strong)]' : ''}`}
                >
                  {msg.message_text && (
                    <MessageBubbleContent
                      text={msg.message_text}
                      isOutgoing={isOutgoing}
                      searchQuery={searchQuery}
                    />
                  )}
                  {Array.isArray(msg.attachments) &&
                    msg.attachments.map((att) => (
                      <SharedAttachmentPreview
                        key={att.id}
                        att={att}
                        isOutgoing={isOutgoing}
                        onDownloadError={onDownloadError}
                      />
                    ))}
                </div>

                {/* Quick Actions (accessible on touch devices, hover/focus on desktop) */}
                <div
                  className={`transition-opacity flex items-center gap-0.5 shrink-0 pb-0.5 ${
                    isCopied || isActive
                      ? 'opacity-100'
                      : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100'
                  }`}
                >
                  {onReply && (
                    <button
                      type="button"
                      onClick={() => onReply(msg)}
                      title="Reply"
                      aria-label="Reply to message"
                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    >
                      <Reply className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {msg.message_text && (
                    <button
                      type="button"
                      onClick={() => handleCopyClick(msg)}
                      title={isCopied ? 'Copied' : 'Copy message'}
                      aria-label={isCopied ? 'Copied message text' : 'Copy message text'}
                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-1 px-1 tabular-nums">
                <span>{formatMessageTime(msg.created_at)}</span>
                {isOutgoing && status === 'sending' && <span>· Sending…</span>}
                {isOutgoing && status === 'failed' && onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(msg)}
                    className="inline-flex items-center gap-1 text-[var(--status-error)] font-semibold hover:underline cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] rounded"
                  >
                    <RotateCw className="w-3 h-3" aria-hidden="true" />
                    <span>Failed · Retry</span>
                  </button>
                )}
                {isOutgoing && status === 'failed' && !onRetry && (
                  <span className="text-[var(--status-error)] font-medium">· Failed</span>
                )}
                {isOutgoing &&
                  !status &&
                  (msg.is_read ? (
                    <CheckCheck
                      className="w-3.5 h-3.5 text-[var(--primary)]"
                      aria-label="Read"
                    />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-label="Sent" />
                  ))}
              </div>
            </div>
          </React.Fragment>
        );
      })}
      <div ref={endRef} />
      </div>

      <AnimatePresence>
        {showJumpLatest && (
          <motion.button
            type="button"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.94 }}
            transition={reducedMotion ? { duration: 0.01 } : TOGGLE_SPRING}
            onClick={() => {
              const container = scrollContainerRef.current;
              if (container) {
                container.scrollTo({ top: container.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' });
              }
            }}
            className="mc-press absolute bottom-3 right-4 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] shadow-warm-md text-[11.5px] font-semibold text-[var(--primary)] hover:bg-[var(--accent-wash)] transition-colors cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Jump to latest</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
