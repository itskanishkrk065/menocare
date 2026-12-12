import React from 'react';
import { Calendar, Video } from 'lucide-react';
import { StatusPill, type StatusTone } from '../StatusPill';
import { getLocalTodayISO } from './MenoCalendarGrid';

export function cleanAppointmentReason(reason?: string | null): string {
  if (!reason) return 'Clinical consultation';
  return reason
    .replace(/^\[[A-Z0-9_\s-]+\]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim() || 'Clinical consultation';
}

export function getAppointmentStatusMeta(
  status?: string | null,
  requestedDate?: string | null
): { label: string; tone: StatusTone; isPastDue: boolean } {
  const s = String(status || 'pending').toLowerCase();
  const todayIso = getLocalTodayISO();
  const datePart = requestedDate ? String(requestedDate).slice(0, 10) : '';
  const isPastDue = Boolean(datePart && datePart < todayIso && (s === 'pending' || s === 'confirmed'));

  if (isPastDue) return { label: 'Past · Action Needed', tone: 'urgent', isPastDue: true };
  if (s === 'confirmed') return { label: 'Confirmed', tone: 'positive', isPastDue: false };
  if (s === 'completed') return { label: 'Completed', tone: 'neutral', isPastDue: false };
  if (s === 'cancelled') return { label: 'Cancelled', tone: 'neutral', isPastDue: false };
  return { label: 'Requested', tone: 'caution', isPastDue: false };
}

export function formatAppointmentDate(iso?: string | null): string {
  if (!iso) return 'Date pending';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return clean;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

interface AppointmentCardProps {
  title: string;
  subtitle?: string;
  requestedDate?: string | null;
  status?: string | null;
  reason?: string | null;
  meetingLink?: string | null;
  showJoinLink?: boolean;
  onTitleClick?: () => void;
  actions?: React.ReactNode;
}

export function AppointmentCard({
  title,
  subtitle,
  requestedDate,
  status,
  reason,
  meetingLink,
  showJoinLink = true,
  onTitleClick,
  actions,
}: AppointmentCardProps) {
  const statusMeta = getAppointmentStatusMeta(status, requestedDate);

  return (
    <div className="p-4 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] hover:border-[var(--border-subtle)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          {onTitleClick ? (
            <button
              type="button"
              onClick={onTitleClick}
              className="text-[13.5px] font-semibold text-[var(--text-primary)] hover:text-[var(--primary)] hover:underline text-left truncate cursor-pointer"
            >
              {title}
            </button>
          ) : (
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
              {title}
            </span>
          )}
          <StatusPill tone={statusMeta.tone} dot>
            {statusMeta.label}
          </StatusPill>
        </div>

        <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] flex-wrap">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            {formatAppointmentDate(requestedDate)}
          </span>
          {subtitle && <span className="text-[var(--text-muted)]">· {subtitle}</span>}
        </div>

        <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
          {cleanAppointmentReason(reason)}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {showJoinLink && meetingLink && status !== 'completed' && status !== 'cancelled' && (
          <a
            href={meetingLink}
            target="_blank"
            rel="noopener noreferrer"
            className="mc-press h-9 px-3.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Video className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Join Video</span>
          </a>
        )}
        {actions}
      </div>
    </div>
  );
}
