import React from 'react';
import { CalendarCheck, ChevronRight, Video } from 'lucide-react';
import { Pill, type PillTone } from '../../controls';
import { FALLBACK_PATIENT_NAME, cleanReason, shortDate } from '../format';
import { SectionHead, SectionLink } from '../ui';

const STATUS_TONE: Record<string, PillTone> = {
  confirmed: 'sage',
  pending: 'sand',
};

function statusLabel(raw: unknown): string {
  const key = String(raw ?? '').trim().toLowerCase();
  if (!key) return 'Scheduled';
  return key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** "Today's schedule": today's visits, or what is free when there are none. */
export const ScheduleToday: React.FC<{
  appointments: any[];
  /** The first visit still ahead, shown when today is free. */
  next: any | null;
  onOpenPatient: (patientId: string) => void;
  onOpenSchedule: () => void;
}> = ({ appointments, next, onOpenPatient, onOpenSchedule }) => (
  <div>
    <SectionHead
      title="Today's schedule"
      count={appointments.length}
      action={<SectionLink label="Schedule" onPress={onOpenSchedule} arrow />}
    />
    {appointments.length === 0 ? (
      <div className="mc-dr-list">
        <div className="mc-dr-free">
          <span className="mc-dr-free__title">
            <CalendarCheck className="inline w-4 h-4 mr-1.5 -mt-0.5 text-[var(--sage-strong)]" aria-hidden="true" />
            No visits today
          </span>
          <span className="mc-dr-free__sub">
            {next
              ? `Your day is open. Next: ${String(next.patient_name ?? '').trim() || FALLBACK_PATIENT_NAME}, ${shortDate(next.requested_date)} · ${statusLabel(next.status).toLowerCase()}`
              : 'Your day is open. Nothing is booked ahead either.'}
          </span>
        </div>
      </div>
    ) : (
      <div className="mc-dr-list" role="list" aria-label="Visits today">
        {appointments.map((appt) => {
          const patientId = String(appt?.patient_id ?? '');
          const name = String(appt?.patient_name ?? '').trim() || FALLBACK_PATIENT_NAME;
          const status = String(appt?.status ?? '').toLowerCase();
          const joinable = (status === 'confirmed' || status === 'pending') && Boolean(appt?.meeting_link);
          return (
            <div className="mc-dr-row" role="listitem" key={String(appt?.id ?? patientId)}>
              <button
                type="button"
                className="mc-dr-row__main"
                disabled={!patientId}
                onClick={() => onOpenPatient(patientId)}
              >
                <span className="mc-dr-row__head">
                  <span className="mc-dr-row__name">{name}</span>
                  <Pill tone={STATUS_TONE[status] ?? 'neutral'}>{statusLabel(status)}</Pill>
                </span>
                <span className="mc-dr-row__meta">{cleanReason(appt?.reason)}</span>
              </button>
              {joinable ? (
                <a
                  className="mc-dr-round"
                  data-emphasis="true"
                  href={String(appt.meeting_link)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Join the video visit with ${name}`}
                >
                  <Video aria-hidden="true" />
                </a>
              ) : null}
              <ChevronRight className="w-[18px] h-[18px] shrink-0 text-[var(--text-muted)] mr-3" aria-hidden="true" />
            </div>
          );
        })}
      </div>
    )}
  </div>
);
