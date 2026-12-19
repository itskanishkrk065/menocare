import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ClipboardList,
  FlaskConical,
  Link2,
  MessageSquare,
  Settings,
  Sparkles,
  Upload,
  Video,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { getLocalTodayISO } from '../../components/shared/calendar/MenoCalendarGrid';
import {
  cleanAppointmentReason,
  formatAppointmentDate,
  getAppointmentStatusMeta,
} from '../../components/shared/calendar/AppointmentCard';
import type { StatusTone } from '../../components/shared/StatusPill';
import { TabPage } from '../TabPage';
import { PatientMoreButton } from '../PatientMobileShell';
import { IconCircle, ListRow, Pill, SectionTitle, type PillTone } from '../controls';
import type { CareScreenProps } from '../contracts';
import { Rise, relativeDay } from './TodayScreen';
import { PrimaryButton } from './ui';

const STATUS_TONE: Record<StatusTone, PillTone> = {
  positive: 'sage',
  caution: 'sand',
  urgent: 'blush',
  info: 'powder',
  neutral: 'neutral',
  accent: 'sage',
};

/** Visits still ahead of us, as the desktop "Upcoming" list counts them. */
function isUpcoming(appointment: any, todayIso: string): boolean {
  if (!appointment) return false;
  const status = String(appointment.status || '').toLowerCase();
  if (status === 'completed' || status === 'cancelled') return false;
  if (appointment.requested_date && String(appointment.requested_date).slice(0, 10) < todayIso) return false;
  return true;
}

const byDate = (a: any, b: any) =>
  String(a?.requested_date || '9999-12-31').localeCompare(String(b?.requested_date || '9999-12-31'));

/* ---------------------------------------------------------------------------------------------- */
/* Visits                                                                                          */
/* ---------------------------------------------------------------------------------------------- */

const VisitRow: React.FC<{ appointment: any; title: string }> = ({ appointment, title }) => {
  const status = getAppointmentStatusMeta(appointment.status, appointment.requested_date);
  return (
    <ListRow
      leading={<IconCircle icon={CalendarDays} tone="powder" size={40} />}
      title={title}
      subtitle={cleanAppointmentReason(appointment.reason)}
      trailing={<Pill tone={STATUS_TONE[status.tone]}>{status.label}</Pill>}
    />
  );
};

const NextVisitCard: React.FC<{
  appointment: any | null;
  doctorName: string | null;
  todayIso: string;
  onBook: () => void;
  onOpenSettings?: () => void;
}> = ({ appointment, doctorName, todayIso, onBook, onOpenSettings }) => {
  if (!appointment) {
    return (
      <section className="mc-mob-card p-5" aria-label="Next visit">
        <IconCircle icon={Video} tone="powder" size={44} />
        <h2 className="font-serif text-[23px] leading-tight font-medium text-[var(--text-primary)] mt-3 mb-1">No visit booked yet</h2>
        <p className="text-[14px] leading-snug text-[var(--text-secondary)] m-0">
          Request a consultation whenever you want to review symptoms, labs, or treatment options.
        </p>
        <PrimaryButton className="w-full mt-4" onClick={onBook}>
          <Video className="w-[18px] h-[18px]" aria-hidden="true" />
          Request a visit
        </PrimaryButton>
        {!doctorName ? (
          <div className="flex items-start gap-3 mt-4 pt-4 border-t border-[var(--border-hairline)]">
            <Link2 className="w-[18px] h-[18px] text-[var(--text-muted)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-snug text-[var(--text-primary)] m-0">Link your clinician first</p>
              <p className="text-[13px] leading-snug text-[var(--text-secondary)] mt-0.5 mb-0">
                Visits go to the clinician you are linked with. Link them in Settings, then request a visit.
              </p>
              {onOpenSettings ? (
                <button
                  type="button"
                  className="mt-1 min-h-[44px] inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--primary)]"
                  onClick={onOpenSettings}
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                  Open Settings
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  const status = getAppointmentStatusMeta(appointment.status, appointment.requested_date);
  const relative = relativeDay(appointment.requested_date, todayIso);
  const canJoin = Boolean(appointment.meeting_link) && appointment.status !== 'completed' && appointment.status !== 'cancelled';

  return (
    <section className="mc-mob-card p-5" aria-label="Next visit">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold leading-tight text-[var(--text-primary)] m-0">Next visit</h2>
        <Pill tone={STATUS_TONE[status.tone]}>{status.label}</Pill>
      </div>
      <p className="font-serif text-[27px] leading-tight font-medium text-[var(--text-primary)] mt-2.5 mb-0">
        {formatAppointmentDate(appointment.requested_date)}
      </p>
      <p className="text-[14px] font-semibold text-[var(--text-secondary)] mt-1 mb-0">
        {[relative, doctorName ? `with ${doctorName}` : null].filter(Boolean).join(' · ') || 'With your care team'}
      </p>
      <p className="text-[14px] leading-snug text-[var(--text-primary)] mt-3 mb-0">{cleanAppointmentReason(appointment.reason)}</p>
      {canJoin ? (
        <a
          href={String(appointment.meeting_link)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 min-h-[44px] px-5 py-2.5 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[14px] font-semibold inline-flex items-center justify-center gap-2"
        >
          <Video className="w-[18px] h-[18px]" aria-hidden="true" />
          Join video call
        </a>
      ) : null}
    </section>
  );
};

const PastVisits: React.FC<{ visits: any[] }> = ({ visits }) => {
  const [open, setOpen] = useState(false);
  if (visits.length === 0) return null;
  return (
    <div className="mc-mob-card overflow-hidden">
      <button
        type="button"
        className="mc-mob-row mc-mob-row--tap"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="mc-mob-row__text">
          <span className="mc-mob-row__title">Past visits</span>
          <span className="mc-mob-row__subtitle">{visits.length} earlier {visits.length === 1 ? 'visit' : 'visits'}</span>
        </span>
        <ChevronDown className="w-[18px] h-[18px] text-[var(--text-muted)] shrink-0" style={{ transform: open ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
      </button>
      {open ? (
        <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
          {[...visits].sort(byDate).reverse().map((visit) => (
            <VisitRow key={visit.id} appointment={visit} title={formatAppointmentDate(visit.requested_date)} />
          ))}
        </div>
      ) : null}
    </div>
  );
};

/* ---------------------------------------------------------------------------------------------- */
/* Actions                                                                                         */
/* ---------------------------------------------------------------------------------------------- */

const ActionTile: React.FC<{ icon: LucideIcon; tone: PillTone; label: string; hint: string; onClick: () => void }> = ({
  icon,
  tone,
  label,
  hint,
  onClick,
}) => (
  <button type="button" className="mc-mob-card mc-mob-card--tap p-4 min-h-[104px] flex flex-col items-start text-left" onClick={onClick}>
    <IconCircle icon={icon} tone={tone} size={40} />
    <span className="block text-[15px] font-semibold leading-tight text-[var(--text-primary)] mt-3 min-h-[38px]">{label}</span>
    <span className="block text-[12.5px] leading-snug text-[var(--text-secondary)] mt-1">{hint}</span>
  </button>
);

/* ---------------------------------------------------------------------------------------------- */
/* Care                                                                                            */
/* ---------------------------------------------------------------------------------------------- */

/** The hub for everything around care: the next visit, the people, and what can be done from here. */
export const CareScreen: React.FC<CareScreenProps> = ({
  appointments,
  nextAppointment,
  doctorName,
  messages,
  unansweredQuestionsCount,
  onOpenChat,
  onOpenTelehealth,
  onOpenLabUpload,
  onOpenMrs,
  onOpenBreathing,
  onOpenSection,
  onRefresh,
  onOpenSettings,
}) => {
  const todayIso = getLocalTodayISO();
  const list = appointments || [];

  const { next, otherUpcoming, past } = useMemo(() => {
    const upcoming = list.filter((appointment) => isUpcoming(appointment, todayIso)).sort(byDate);
    const head = nextAppointment && upcoming.some((appointment) => appointment.id === nextAppointment.id) ? nextAppointment : upcoming[0] ?? null;
    return {
      next: head,
      otherUpcoming: upcoming.filter((appointment) => appointment !== head),
      past: list.filter((appointment) => !upcoming.includes(appointment)),
    };
  }, [list, nextAppointment, todayIso]);

  const allMessages = messages || [];
  const unread = allMessages.filter((message) => message && !message.is_read && message.sender_role !== 'patient').length;
  const waiting = Number(unansweredQuestionsCount) || 0;

  const messageSubtitle = !doctorName
    ? 'No care team linked yet'
    : unread > 0
    ? `${unread} new ${unread === 1 ? 'message' : 'messages'}`
    : allMessages.length > 0
    ? 'No new messages'
    : 'Say hello to your care team';

  return (
    <TabPage
      title="Care"
      largeTitle="Your care"
      subtitle={doctorName ? `With ${doctorName}` : 'Visits, messages and lab results'}
      onRefresh={onRefresh}
      right={<PatientMoreButton />}
    >
      <div className="mc-mob-section space-y-6">
        <Rise>
          <NextVisitCard appointment={next} doctorName={doctorName || null} todayIso={todayIso} onBook={onOpenTelehealth} onOpenSettings={onOpenSettings} />
        </Rise>

        {otherUpcoming.length > 0 || past.length > 0 ? (
          <Rise delay={0.04}>
            {otherUpcoming.length > 0 ? (
              <>
                <SectionTitle title="Also coming up" />
                <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)]">
                  {otherUpcoming.map((appointment) => (
                    <VisitRow key={appointment.id} appointment={appointment} title={formatAppointmentDate(appointment.requested_date)} />
                  ))}
                </div>
              </>
            ) : null}
            <div className={otherUpcoming.length > 0 ? 'mt-3' : undefined}>
              <PastVisits visits={past} />
            </div>
          </Rise>
        ) : null}

        <Rise delay={0.08}>
          <SectionTitle title="Your care team" />
          <div className="mc-mob-card overflow-hidden divide-y divide-[var(--border-hairline)]">
            <ListRow
              leading={<IconCircle icon={MessageSquare} tone="sage" size={40} />}
              title={doctorName ? `Message ${doctorName}` : 'Message your care team'}
              subtitle={messageSubtitle}
              trailing={unread > 0 ? <Pill tone="blush">{unread}</Pill> : undefined}
              chevron
              onClick={onOpenChat}
            />
            <ListRow
              leading={<IconCircle icon={FlaskConical} tone="powder" size={40} />}
              title="Lab results"
              subtitle="Blood tests and lab panels"
              chevron
              onClick={() => onOpenSection('labs')}
            />
            <ListRow
              leading={<IconCircle icon={Sparkles} tone="lavender" size={40} />}
              title="Care Companion"
              subtitle={waiting > 0 ? `${waiting} ${waiting === 1 ? 'question' : 'questions'} waiting for an answer` : 'Questions and notes for your next visit'}
              trailing={waiting > 0 ? <Pill tone="sand">{waiting}</Pill> : undefined}
              chevron
              onClick={() => onOpenSection('care_companion')}
            />
          </div>
        </Rise>

        <Rise delay={0.12}>
          <SectionTitle title="Things you can do" />
          <div className="grid grid-cols-2 gap-3">
            <ActionTile icon={Video} tone="powder" label="Request a visit" hint="Ask for a consultation" onClick={onOpenTelehealth} />
            <ActionTile icon={Upload} tone="sand" label="Upload a lab report" hint="Add a blood test or panel" onClick={onOpenLabUpload} />
            <ActionTile icon={ClipboardList} tone="lavender" label="Symptom assessment" hint="The 11-item rating for your doctor" onClick={onOpenMrs} />
            <ActionTile icon={Wind} tone="sage" label="Breathing exercise" hint="Calming 4-7-8 breathing" onClick={onOpenBreathing} />
          </div>
        </Rise>
      </div>
    </TabPage>
  );
};
