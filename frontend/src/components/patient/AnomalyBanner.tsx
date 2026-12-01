import React, { useState } from 'react';
import { Info, CheckCircle, ArrowRight } from 'lucide-react';
import { api } from '../../api/client';

interface AnomalyBannerProps {
  alerts: any[];
  onAppointmentBooked: () => void;
}

interface PatientFriendlyAlertCopy {
  heading: string;
  body: string;
  nextStep: string;
  isUrgent: boolean;
}

/**
 * Maps backend clinical/differential alerts into calm, non-diagnostic,
 * patient-friendly observations. Suppresses unvalidated imaging/workup orders
 * and diagnostic inferences (e.g. ovarian cyst from symptom timing alone).
 */
function getPatientFriendlyAlertCopy(alert: any): PatientFriendlyAlertCopy {
  const code = String(alert?.condition_code || '').toUpperCase();

  if (code === 'RED_PMB') {
    return {
      heading: 'Bleeding after menopause needs a check-up',
      body: 'You recorded bleeding after 12 months without a period. Your doctor should review this promptly.',
      nextStep: 'Schedule a visit with your doctor soon.',
      isUrgent: true,
    };
  }

  if (code === 'FUNCTIONAL_OVARIAN_CYST') {
    return {
      heading: 'Something worth discussing with your doctor',
      body: 'Your symptom records show a possible connection between pelvic discomfort and your cycle timing. This may be useful information for your doctor when reviewing your symptoms and cycle history.',
      nextStep: 'Discuss this pattern at your next appointment.',
      isUrgent: false,
    };
  }

  if (code === 'PCOD_PCOS' || code === 'UTERINE_FIBROIDS') {
    return {
      heading: 'Something worth discussing with your doctor',
      body: 'Your recent cycle and symptom logs show a recurring pattern around bleeding and pelvic comfort that is worth reviewing together.',
      nextStep: 'Discuss this pattern at your next appointment.',
      isUrgent: false,
    };
  }

  if (code === 'THYROID_HYPO' || code === 'IRON_DEFICIENCY_ANEMIA') {
    return {
      heading: 'Something worth discussing with your doctor',
      body: 'Your recent fatigue logs and test records show a pattern your doctor may want to review with you.',
      nextStep: 'Discuss these records at your next appointment.',
      isUrgent: false,
    };
  }

  if (code === 'POI_EARLY_MENOPAUSE' || code === 'GSM_ATROPHIC_VAGINITIS') {
    return {
      heading: 'Something worth discussing with your doctor',
      body: 'Your logged symptoms show a recurring pattern over recent weeks that may help guide your care plan.',
      nextStep: 'Discuss this pattern at your next appointment.',
      isUrgent: false,
    };
  }

  return {
    heading: 'Something worth discussing with your doctor',
    body: 'Your recent symptom logs show a noticeable change compared with your earlier entries.',
    nextStep: 'Discuss this change at your next appointment.',
    isUrgent: false,
  };
}

export const AnomalyBanner: React.FC<AnomalyBannerProps> = ({ alerts, onAppointmentBooked }) => {
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
  const [requestedDate, setRequestedDate] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!alerts || alerts.length === 0) return null;

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlert) return;
    setIsSubmitting(true);

    try {
      await api.requestAppointment({
        alert_id: selectedAlert.id,
        requested_date: requestedDate || undefined,
        reason: reason || 'Discuss recent symptom pattern',
      });
      setSuccessMsg('Your visit request was sent to your doctor.');
      setTimeout(() => {
        setSelectedAlert(null);
        setSuccessMsg(null);
        onAppointmentBooked();
      }, 1500);
    } catch (err: any) {
      alert(err.message || 'Failed to submit appointment request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-3" role="region" aria-label="Health observations for discussion">
      {alerts.map((alert) => {
        const copy = getPatientFriendlyAlertCopy(alert);
        const isExpanded = selectedAlert && selectedAlert.id === alert.id;

        return (
          <div
            key={alert.id}
            className={`rounded-2xl p-4 sm:p-5 border shadow-warm-sm transition-colors ${
              copy.isUrgent
                ? 'bg-peach-soft/40 border-peach/40'
                : 'bg-cream border-[#E2DBD0]'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-ivory border border-[#E2DBD0] shrink-0 mt-0.5">
                  <Info
                    className={`w-4 h-4 ${copy.isUrgent ? 'text-[#9B4828]' : 'text-sage-dark'}`}
                    aria-hidden="true"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="font-serif text-base font-semibold text-charcoal">
                    {copy.heading}
                  </h3>
                  <p className="text-xs text-charcoal-muted leading-relaxed">
                    {copy.body}
                  </p>
                  <p className="text-xs text-charcoal">
                    <span className="font-semibold">What you can do:</span> {copy.nextStep}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedAlert(isExpanded ? null : alert)}
                className="w-full md:w-auto shrink-0 h-9 px-4 rounded-xl bg-sage-dark hover:bg-[#2F4836] text-white text-xs font-semibold shadow-warm-sm transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <span>Discuss with my doctor</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {isExpanded && (
              <form
                onSubmit={handleBook}
                className="mt-4 pt-4 border-t border-[#E2DBD0] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-xs font-medium text-charcoal-muted mb-1">
                      Preferred Date
                    </label>
                    <input
                      type="date"
                      required
                      value={requestedDate}
                      onChange={(e) => setRequestedDate(e.target.value)}
                      className="w-full bg-ivory border border-[#E2DBD0] rounded-xl px-3 py-2 text-xs text-charcoal focus:border-sage-dark focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-charcoal-muted mb-1">
                      Notes for Your Doctor
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Discuss recent symptom pattern..."
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="w-full bg-ivory border border-[#E2DBD0] rounded-xl px-3 py-2 text-xs text-charcoal focus:border-sage-dark focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  {successMsg ? (
                    <span className="text-xs text-sage-dark font-medium flex items-center gap-1">
                      <CheckCircle className="w-3.5 h-3.5" />
                      {successMsg}
                    </span>
                  ) : (
                    <span className="text-xs text-charcoal-muted">
                      Your doctor will review your notes and confirm a time.
                    </span>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedAlert(null)}
                      className="h-9 px-3 text-xs text-charcoal-muted hover:text-charcoal rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="h-9 px-4 bg-sage-dark hover:bg-[#2F4836] text-white rounded-xl text-xs font-semibold transition-colors shadow-warm-sm disabled:opacity-50"
                    >
                      {isSubmitting ? 'Sending...' : 'Send Request'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
};
