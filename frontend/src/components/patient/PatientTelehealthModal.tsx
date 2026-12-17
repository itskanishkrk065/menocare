import React, { useEffect, useState } from 'react';
import { Video, Calendar, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';
import { ModalShell, useToast } from '../shared';
import { formatLocalISO } from '../shared/calendar/MenoCalendarGrid';

interface PatientTelehealthModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctorName?: string | null;
  onSuccess: () => void;
}

function getTomorrowLocalISO(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return formatLocalISO(tomorrow);
}

export const PatientTelehealthModal: React.FC<PatientTelehealthModalProps> = ({
  isOpen,
  onClose,
  doctorName,
  onSuccess,
}) => {
  const toast = useToast();
  const hasLinkedDoctor = Boolean(doctorName && doctorName.trim());
  const tomorrowStr = getTomorrowLocalISO();

  const [requestedDate, setRequestedDate] = useState<string>(tomorrowStr);
  const [reasonCategory, setReasonCategory] = useState('symptom_flare');
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRequestedDate(getTomorrowLocalISO());
    setReasonCategory('symptom_flare');
    setDetails('');
    setError(null);
    setIsSubmitting(false);
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasLinkedDoctor) {
      setError('Link with your clinician in Settings first to request a consultation.');
      return;
    }
    setIsSubmitting(true);
    setError(null);

    const fullReason = `[${reasonCategory.toUpperCase()}] ${details.trim() || 'General clinical consultation request'}`;

    try {
      await api.requestAppointment({
        requested_date: requestedDate,
        reason: fullReason,
      });
      toast.success('Consultation requested', 'Your care team has been notified.');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Unable to request appointment. Please check that your doctor is linked.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      title="Request Doctor Consultation"
      subtitle={hasLinkedDoctor ? `With ${doctorName}` : 'No linked clinician yet'}
      icon={<Video className="w-4 h-4" aria-hidden="true" />}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!hasLinkedDoctor && (
          <div
            role="status"
            className="p-3.5 bg-[var(--butter-fill)] border border-[var(--caution-border)] text-[var(--butter-text)] text-[12.5px] rounded-xl flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>Link with your clinician in Settings first</strong> to request appointments and coordinate care directly.
            </span>
          </div>
        )}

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
          <label htmlFor="pat-appt-date" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
            Preferred Date
          </label>
          <div className="relative">
            <Calendar className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="pat-appt-date"
              type="date"
              min={tomorrowStr}
              required
              disabled={!hasLinkedDoctor}
              value={requestedDate}
              onChange={(e) => setRequestedDate(e.target.value)}
              className="w-full h-11 pl-10 pr-3.5 bg-[var(--input)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] tabular-nums focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:opacity-60"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pat-appt-reason" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
            Reason for Visit
          </label>
          <select
            id="pat-appt-reason"
            disabled={!hasLinkedDoctor}
            value={reasonCategory}
            onChange={(e) => setReasonCategory(e.target.value)}
            className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:opacity-60"
          >
            <option value="symptom_flare">Frequent Hot Flashes, Night Sweats or Sleep Changes</option>
            <option value="hrt_review">Hormone Therapy (HRT) Review &amp; Discussion</option>
            <option value="cycle_irregularity">Irregular Bleeding or Heavy Flow</option>
            <option value="general_checkup">Routine Menopause Health Check-In</option>
          </select>
        </div>

        <div>
          <label htmlFor="pat-appt-notes" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5">
            Notes for Your Doctor (Optional)
          </label>
          <textarea
            id="pat-appt-notes"
            rows={3}
            disabled={!hasLinkedDoctor}
            placeholder="Share what you would like to discuss during your visit…"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            className="w-full p-3.5 bg-[var(--input)] border border-[var(--border-subtle)] rounded-xl text-[13px] text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] disabled:opacity-60"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] h-11 sm:h-10 px-4 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] rounded-full transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !hasLinkedDoctor}
            className="mc-press min-h-[44px] h-11 sm:h-10 px-5 text-[12.5px] font-semibold text-[var(--text-on-accent)] bg-[var(--primary)] hover:bg-[var(--primary-hover)] rounded-full shadow-warm-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isSubmitting ? 'Submitting…' : 'Request Appointment'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
