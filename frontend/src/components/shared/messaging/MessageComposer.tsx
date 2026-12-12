import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, FileText, Paperclip, Send, Smile, X } from 'lucide-react';
import {
  formatAttachmentSize,
  stripQuotePrefix,
  type SharedMessageItem,
} from './MessageThread';

export interface QuickTemplateItem {
  id?: string;
  label: string;
  body: string;
}

export interface MessageComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  placeholder?: string;
  isSending?: boolean;
  disabled?: boolean;
  replyTo?: SharedMessageItem | null;
  replyAuthorLabel?: string;
  onCancelReply?: () => void;
  pendingFile?: File | null;
  onSelectFile?: (file: File | null) => void;
  onRemoveFile?: () => void;
  acceptFiles?: string;
  quickTemplates?: QuickTemplateItem[];
  quickTemplatesTitle?: string;
  enableEmoji?: boolean;
  leftControls?: React.ReactNode;
}

const DEFAULT_ACCEPT_FILES = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.doc,.docx';
const QUICK_EMOJIS = ['👍', '🙏', '💚', '📋', '🩺', '💊', '📅', '✨'];

export function MessageComposer({
  value,
  onChange,
  onSend,
  placeholder = 'Write a secure message…',
  isSending = false,
  disabled = false,
  replyTo,
  replyAuthorLabel,
  onCancelReply,
  pendingFile = null,
  onSelectFile,
  onRemoveFile,
  acceptFiles = DEFAULT_ACCEPT_FILES,
  quickTemplates,
  quickTemplatesTitle = 'Quick Templates',
  enableEmoji = false,
  leftControls,
}: MessageComposerProps) {
  const composerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  const canSend = !disabled && !isSending && Boolean(value.trim() || pendingFile);
  const hasTemplates = Array.isArray(quickTemplates) && quickTemplates.length > 0;
  const anyPopoverOpen = showEmojiPicker || showTemplates;

  // Auto-grow and cleanly reset textarea height back to 1 row when cleared
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (value) {
      el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
    }
  }, [value]);

  // Dismiss open popovers on outside click or Escape key (without closing parent modals)
  useEffect(() => {
    if (!anyPopoverOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (composerRef.current && !composerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
        setShowTemplates(false);
      }
    };

    const handleKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowEmojiPicker(false);
        setShowTemplates(false);
        textareaRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDownCapture, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDownCapture, true);
    };
  }, [anyPopoverOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSend();
      }
    }
  };

  const handleRemovePendingFile = () => {
    if (onRemoveFile) {
      onRemoveFile();
    } else if (onSelectFile) {
      onSelectFile(null);
    }
  };

  const resolvedReplyAuthor =
    replyAuthorLabel ||
    (replyTo ? (replyTo.sender_role === 'doctor' ? 'Doctor' : 'Patient') : '');

  const replyPreview = replyTo ? stripQuotePrefix(replyTo.message_text) : '';

  return (
    <div
      ref={composerRef}
      className="relative border-t border-[var(--border-hairline)] bg-[var(--card-bg)] p-3 sm:px-4 sm:py-3.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shrink-0 space-y-2"
    >
      {/* Reply Preview Banner */}
      {replyTo && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--accent-wash)] border border-[var(--accent-border)] text-[12px]">
          <div className="min-w-0">
            <span className="font-semibold text-[var(--primary)] block text-[11px]">
              Replying to {resolvedReplyAuthor}
            </span>
            <p className="text-[var(--text-secondary)] truncate">{replyPreview}</p>
          </div>
          {onCancelReply && (
            <button
              type="button"
              onClick={onCancelReply}
              aria-label="Cancel reply"
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Staged File Attachment Preview Chip */}
      {pendingFile && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--accent-wash)] border border-[var(--accent-border)] text-[12px]">
          <div className="flex items-center gap-2 min-w-0">
            {pendingFile.type.includes('pdf') ? (
              <FileText className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            ) : (
              <Paperclip className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            )}
            <span className="font-medium text-[var(--text-primary)] truncate">
              {pendingFile.name}
            </span>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              ({formatAttachmentSize(pendingFile.size)})
            </span>
          </div>
          <button
            type="button"
            onClick={handleRemovePendingFile}
            aria-label="Remove attachment"
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Emoji Picker Popover */}
      {enableEmoji && showEmojiPicker && (
        <div
          role="dialog"
          aria-label="Quick emoji picker"
          className="absolute bottom-[calc(100%+0.25rem)] left-3 sm:left-4 bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-2xl shadow-warm-lg p-2 flex items-center gap-1 z-30 mc-animate-fade"
        >
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onChange(`${value}${em}`);
                setShowEmojiPicker(false);
                textareaRef.current?.focus();
              }}
              aria-label={`Insert ${em}`}
              className="w-8 h-8 rounded-full hover:bg-[var(--surface-secondary)] text-base flex items-center justify-center cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Quick Templates / Starters Popover */}
      {hasTemplates && showTemplates && (
        <div
          role="dialog"
          aria-label={quickTemplatesTitle}
          className="absolute bottom-[calc(100%+0.25rem)] left-3 sm:left-4 w-[min(18.5rem,calc(100%-1.5rem))] bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-2xl shadow-warm-lg p-2 space-y-1 z-30 text-[12px] max-h-72 overflow-y-auto mc-animate-fade"
        >
          <div className="px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)] flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5">
              <ClipboardList className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
              <span>{quickTemplatesTitle}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowTemplates(false)}
              aria-label="Close templates"
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          {quickTemplates!.map((tpl, idx) => (
            <button
              key={tpl.id || `${tpl.label}-${idx}`}
              type="button"
              onClick={() => {
                onChange(value.trim() ? `${value.trimEnd()} ${tpl.body}` : tpl.body);
                setShowTemplates(false);
                textareaRef.current?.focus();
              }}
              className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[var(--surface-secondary)] space-y-0.5 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
            >
              <div className="font-semibold text-[var(--text-primary)]">{tpl.label}</div>
              <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                {tpl.body}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Input Row */}
      <div className="flex items-end gap-1.5 sm:gap-2">
        {onSelectFile && (
          <input
            ref={fileInputRef}
            type="file"
            accept={acceptFiles}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (file) onSelectFile(file);
              e.target.value = '';
            }}
          />
        )}

        {(enableEmoji || onSelectFile || hasTemplates) && (
          <div className="flex items-center gap-0.5 shrink-0 pb-0.5">
            {enableEmoji && (
              <button
                type="button"
                disabled={disabled || isSending}
                onClick={() => {
                  setShowEmojiPicker((v) => !v);
                  setShowTemplates(false);
                }}
                aria-label="Insert emoji"
                aria-expanded={showEmojiPicker}
                aria-haspopup="dialog"
                className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  showEmojiPicker
                    ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
                }`}
              >
                <Smile className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {onSelectFile && (
              <button
                type="button"
                disabled={disabled || isSending}
                onClick={() => {
                  setShowEmojiPicker(false);
                  setShowTemplates(false);
                  fileInputRef.current?.click();
                }}
                aria-label="Attach document or image"
                className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  pendingFile
                    ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
                }`}
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {hasTemplates && (
              <button
                type="button"
                disabled={disabled || isSending}
                onClick={() => {
                  setShowTemplates((v) => !v);
                  setShowEmojiPicker(false);
                }}
                aria-label={quickTemplatesTitle}
                aria-expanded={showTemplates}
                aria-haspopup="dialog"
                className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                  showTemplates
                    ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
                }`}
              >
                <ClipboardList className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {leftControls}

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled || isSending}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Message text"
          className="flex-1 min-h-[42px] max-h-32 resize-none rounded-2xl bg-[var(--input)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors leading-snug"
        />

        <button
          type="button"
          onClick={onSend}
          disabled={!canSend}
          aria-label="Send message"
          className="mc-press h-[42px] px-4 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 shadow-warm-xs shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">{isSending ? 'Sending…' : 'Send'}</span>
        </button>
      </div>
    </div>
  );
}
