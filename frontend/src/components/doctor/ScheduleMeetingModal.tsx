import React, { useState, useEffect, useRef } from 'react';
import { Video, Calendar, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';
import { useIsMobile } from '../../mobile/useIsMobile';
import { ModalShell, useToast } from '../shared';
import { getLocalTodayISO } from '../shared/calendar/MenoCalendarGrid';
import { buildTelehealthRoomUrl } from '../../utils/doctorPreferences';

interface ScheduleMeetingModalProps {
  open?: boolean;
  patients: any[];
  defaultPatientId?: string | null;
  onClose: () => void;
  onScheduled: () => void;
}

const formatStageLabel = (stage?: string | null): string => {
  if (!stage) return 'Early Transition';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

export const ScheduleMeetingModal: React.FC<ScheduleMeetingModalProps> = ({
  open = true,
  patients,
  defaultPatientId,
  onClose,
  onScheduled,
}) => {
  const toast = useToast();
  // iOS zooms the page into any field under 16px. The frame sizes its own fields; this modal sits outside it.
  const isMobile = useIsMobile();
  const fieldText = isMobile ? 'text-[16px]' : 'text-[13px]';
  const [patientId, setPatientId] = useState<string>(
    defaultPatientId || (patients.length > 0 ? patients[0].patient_id || patients[0].id : '')
  );
  const [dateStr, setDateStr] = useState<string>(getLocalTodayISO());
  const [reason, setReason] = useState<string>(
    'Clinical follow-up on reported menopause symptoms and recent lab panel.'
  );
  // Seed from the doctor's configured telehealthUrlTemplate (per-patient room slug) instead of a
  // hard-coded random Jitsi URL, and re-derive whenever the selected patient changes.
  const [meetingLink, setMeetingLink] = useState<string>(() => buildTelehealthRoomUrl(patientId));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMeetingLink(buildTelehealthRoomUrl(patientId));
  }, [patientId]);

  useEffect(() => {
    if (open) {
      setSuccess(false);
      setError(null);
      if (defaultPatientId) {
        setPatientId(defaultPatientId);
      } else if (!patientId && patients.length > 0) {
        setPatientId(patients[0].patient_id || patients[0].id);
      }
    }
  }, [open, defaultPatientId, patients, patientId]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!patientId) {
      setError('Please select a patient before scheduling.');
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await api.doctorCreateAppointment({
        patient_id: patientId,
        requested_date: dateStr,
        reason,
        meeting_link: meetingLink.trim() || buildTelehealthRoomUrl(patientId),
      });
      setSuccess(true);
      toast.success('Consultation scheduled', 'The patient calendar and virtual room are updated.');
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onScheduled();
        onClose();
      }, 950);
    } catch (err: any) {
      setError(err.message || 'Unable to schedule consultation. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Schedule Clinical Consultation"
      subtitle="Create a confirmed appointment with a virtual session room."
      icon={<Video className="w-4 h-4" aria-hidden="true" />}
    >
      {success ? (
        <div className="py-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-[16px] font-sans font-semibold text-[var(--text-primary)]">
            Consultation Scheduled
          </h3>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Virtual room is ready and the patient record has been updated.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-[12.5px] rounded-xl flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="doc-appt-patient" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
              Select Patient
            </label>
            <select
              id="doc-appt-patient"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className={`w-full h-11 bg-[var(--input)] border border-[var(--card-border)] rounded-xl px-3.5 ${fieldText} text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none`}
            >
              {patients.map((p) => {
                const pid = p.patient_id || p.id;
                return (
                  <option key={pid} value={pid}>
                    {p.full_name || 'Patient'} ({formatStageLabel(p.straw_stage)})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label htmlFor="doc-appt-date" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
              Session Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="doc-appt-date"
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className={`w-full h-11 pl-10 pr-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl ${fieldText} text-[var(--text-primary)] tabular-nums focus:border-[var(--primary)] focus:outline-none`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="doc-appt-reason" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
              Clinical Agenda / Notes
            </label>
            <textarea
              id="doc-appt-reason"
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={`w-full p-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl ${fieldText} text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none`}
            />
          </div>

          <div>
            <label htmlFor="doc-appt-link" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
              Encrypted Video Room Link
            </label>
            <input
              id="doc-appt-link"
              type="url"
              spellCheck={false}
              required
              value={meetingLink}
              onChange={(e) => setMeetingLink(e.target.value)}
              className={`w-full h-11 px-3.5 bg-[var(--surface-secondary)] border border-[var(--card-border)] rounded-xl ${isMobile ? 'text-[16px]' : 'text-[12.5px]'} text-[var(--text-primary)] font-mono focus:border-[var(--primary)] focus:outline-none`}
            />
            <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)] leading-relaxed">
              Pre-filled from your telehealth URL template (Settings → Clinical Defaults) for the selected patient.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--card-border)]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="mc-press h-10 px-5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] rounded-lg text-[12.5px] font-semibold transition-colors shadow-warm-xs disabled:opacity-55 cursor-pointer"
            >
              {isSubmitting ? 'Scheduling…' : 'Confirm Appointment'}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
};
