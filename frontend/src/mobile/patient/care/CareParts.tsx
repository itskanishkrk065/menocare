import React from 'react';
import { AlertTriangle, CalendarDays, Check, ChevronDown, Clock, Video, X, type LucideIcon } from 'lucide-react';
import {
  cleanAppointmentReason,
  formatAppointmentDate,
  getAppointmentStatusMeta,
} from '../../../components/shared/calendar/AppointmentCard';
import { Chip, strings, type Level } from '../../kit';
import { relativeDay } from '../shared';
import './care.css';

const T = strings.care;

/* ---------------------------------------------------------------------------------------------- */
/* Status                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

export type VisitStatus = 'confirmed' | 'requested' | 'needsAction' | 'completed' | 'cancelled';

/** The status as the record has it: "Confirmed" only when the record says so, else "Requested". */
export function visitStatusOf(appointment: any): VisitStatus {
  const meta = getAppointmentStatusMeta(appointment?.status, appointment?.requested_date);
  if (meta.isPastDue) return 'needsAction';
  const raw = String(appointment?.status || '').toLowerCase();
  if (raw === 'confirmed') return 'confirmed';
  if (raw === 'completed') return 'completed';
  if (raw === 'cancelled') return 'cancelled';
  return 'requested';
}

const STATUS_STYLE: Record<VisitStatus, { icon: LucideIcon; tone: Level | 'neutral'; word: string }> = {
  confirmed: { icon: Check, tone: 'mild', word: T.status.confirmed },
  requested: { icon: Clock, tone: 'moderate', word: T.status.requested },
  needsAction: { icon: AlertTriangle, tone: 'higher', word: T.status.needsAction },
  completed: { icon: Check, tone: 'neutral', word: T.status.completed },
  cancelled: { icon: X, tone: 'neutral', word: T.status.cancelled },
};

/** A status is never a colour alone: an icon, the colour and the word. */
export const VisitStatusChip: React.FC<{ status: VisitStatus }> = ({ status }) => {
  const style = STATUS_STYLE[status];
  return (
    <Chip tone={style.tone} icon={style.icon}>
      {style.word}
    </Chip>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Words                                                                                           */
/* ---------------------------------------------------------------------------------------------- */

/** The first few words of a reason, so a tile never turns into a paragraph. */
export function clampWords(text: string, max: number): string {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(' ');
  return `${words.slice(0, max).join(' ')}…`;
}

function dateParts(iso: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return null;
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options).format(date);
  return { month: format({ month: 'short' }), day: String(Number(match[3])), weekday: format({ weekday: 'short' }) };
}

/** "2026-12-19" as "Sat, Dec 19"; a missing or unreadable date says so instead of guessing. */
export function shortVisitDate(iso: string | null | undefined): string {
  if (!iso || !dateParts(iso)) return T.dateToAgree;
  return formatAppointmentDate(iso).replace(/,? \d{4}$/, '');
}

/* ---------------------------------------------------------------------------------------------- */
/* The date block                                                                                  */
/* ---------------------------------------------------------------------------------------------- */

/** A visit's date as the page of a calendar; until there is one, a dashed outline with no date. */
export const DateBlock: React.FC<{ iso: string | null | undefined; small?: boolean }> = ({ iso, small }) => {
  const parts = dateParts(iso);
  const size = small ? ' mc-mob-care-date--sm' : '';
  if (!parts) {
    return (
      <span className={`mc-mob-care-date mc-mob-care-date--empty${size}`} aria-hidden="true">
        <CalendarDays style={{ width: small ? 16 : 22, height: small ? 16 : 22 }} />
      </span>
    );
  }
  return (
    <span className={`mc-mob-care-date${size}`} aria-hidden="true">
      <span className="mc-mob-care-date__month">{parts.month}</span>
      <span className="mc-mob-care-date__day">{parts.day}</span>
      <span className="mc-mob-care-date__weekday">{parts.weekday}</span>
    </span>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Visits                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

export const NextVisitTile: React.FC<{
  appointment: any | null;
  todayIso: string;
  /** The control that explains why a visit is worth asking for; nothing where there is nowhere to put it. */
  why?: React.ReactNode;
}> = ({ appointment, todayIso, why }) => {
  if (!appointment) {
    return (
      <div className="mc-mob-care-visit" role="group" aria-label={T.summary.noVisit}>
        <div className="flex items-center gap-3">
          <span className="mc-mob-care-glyph mc-mob-care-glyph--empty" aria-hidden="true">
            <CalendarDays className="w-[22px] h-[22px]" />
          </span>
          <span className="flex-1 min-w-0 mc-mob-care-visit__title">{T.noVisit}</span>
          {why}
        </div>
      </div>
    );
  }

  const status = visitStatusOf(appointment);
  const date = shortVisitDate(appointment.requested_date);
  const relative = relativeDay(appointment.requested_date, todayIso) ?? date;
  const reason = clampWords(cleanAppointmentReason(appointment.reason), 5);
  const canJoin = Boolean(appointment.meeting_link) && status !== 'completed' && status !== 'cancelled';

  return (
    <div className="mc-mob-care-visit" role="group" aria-label={T.summary.visit(date, relative, STATUS_STYLE[status].word, reason)}>
      <div className="flex items-start gap-3">
        <DateBlock iso={appointment.requested_date} />
        <div className="min-w-0 flex-1 mc-mob-care-visit__stack">
          <VisitStatusChip status={status} />
          <span className="mc-mob-care-visit__when">{relative}</span>
        </div>
      </div>
      <div className="mc-mob-care-visit__reason">{reason}</div>
      {canJoin ? (
        <a className="mc-mob-care-visit__link" href={String(appointment.meeting_link)} target="_blank" rel="noopener noreferrer">
          <Video className="w-[20px] h-[20px]" aria-hidden="true" strokeWidth={2.4} />
          {T.joinCall}
        </a>
      ) : null}
    </div>
  );
};

/** One visit in a list: its date as a calendar page, how far off it is, its reason and its status. */
export const VisitRow: React.FC<{ appointment: any; todayIso: string }> = ({ appointment, todayIso }) => {
  const date = shortVisitDate(appointment?.requested_date);
  const relative = relativeDay(appointment?.requested_date, todayIso) ?? date;
  const reason = cleanAppointmentReason(appointment?.reason);
  const status = visitStatusOf(appointment);
  return (
    <div className="mc-mob-row" role="group" aria-label={`${date}. ${reason}. ${STATUS_STYLE[status].word}`}>
      <span className="mc-mob-row__leading">
        <DateBlock iso={appointment?.requested_date} small />
      </span>
      <span className="mc-mob-row__text">
        <span className="mc-mob-row__title">{reason}</span>
        <span className="mc-mob-row__subtitle">{relative}</span>
      </span>
      <span className="mc-mob-row__trailing">
        <VisitStatusChip status={status} />
      </span>
    </div>
  );
};

/** "Past visits · 3 earlier visits", which opens the list. */
export const VisitsToggle: React.FC<{ count: number; open: boolean; onToggle: () => void; title: string }> = ({
  count,
  open,
  onToggle,
  title,
}) => (
  <button type="button" className="mc-kit-row" onClick={onToggle} aria-expanded={open}>
    <span className="mc-kit-row__text">
      <span className="mc-kit-row__title">{title}</span>
      <span className="mc-kit-row__sub">{T.earlier(count)}</span>
    </span>
    <ChevronDown
      className="w-[20px] h-[20px] text-[var(--text-secondary)] mc-mob-care-turn"
      data-open={open ? 'true' : undefined}
      aria-hidden="true"
    />
  </button>
);

/* ---------------------------------------------------------------------------------------------- */
/* Medications and tools                                                                           */
/* ---------------------------------------------------------------------------------------------- */

const MAX_PILL_DOTS = 8;

/** One dot per active medication: filled once today's dose is marked taken, dashed until then. */
export const PillDots: React.FC<{ total: number; taken: number }> = ({ total, taken }) => (
  <div className="mc-mob-care-pills" aria-hidden="true">
    {Array.from({ length: Math.min(total, MAX_PILL_DOTS) }, (_, index) => (
      <i key={index} data-taken={index < taken ? 'true' : 'false'} />
    ))}
    {total > MAX_PILL_DOTS ? <span>+{total - MAX_PILL_DOTS}</span> : null}
  </div>
);

/** A drawn icon in the area's tint; symptoms keep their own colours. */
export const Glyph: React.FC<{ icon: LucideIcon; empty?: boolean; size?: number }> = ({ icon: Icon, empty, size = 44 }) => (
  <span className={`mc-mob-care-glyph${empty ? ' mc-mob-care-glyph--empty' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
    <Icon style={{ width: Math.round(size * 0.5), height: Math.round(size * 0.5) }} strokeWidth={2.2} />
  </span>
);

/** One of the things that can be done from here: an icon and two to four words. */
export const ToolTile: React.FC<{ icon: LucideIcon; label: string; onClick: () => void }> = ({ icon, label, onClick }) => (
  <button type="button" className="mc-mob-card mc-mob-card--tap mc-mob-care-tool" onClick={onClick}>
    <Glyph icon={icon} />
    <span className="mc-mob-care-tool__label">{label}</span>
  </button>
);
