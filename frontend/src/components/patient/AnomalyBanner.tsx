import React, { useState } from 'react';
import { Info, CheckCircle, ArrowRight } from 'lucide-react';
import { api } from '../../api/client';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';

interface AnomalyBannerProps {
  alerts: any[];
  history?: any[];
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

export const AnomalyBanner: React.FC<AnomalyBannerProps> = ({
  alerts,
  history = [],
  onAppointmentBooked,
}) => {
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
  const [requestedDate, setRequestedDate] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!alerts || alerts.length === 0) return null;

  // Consolidate into one primary observation (prioritising urgent RED_PMB if present)
  const primaryAlert =
    alerts.find((a) => String(a?.condition_code || '').toUpperCase() === 'RED_PMB') || alerts[0];
  const extraCount = alerts.length - 1;

  // Compute factual supporting evidence from actual patient history when available
  const allBleedingDays = history.filter((h) => h?.bleeding?.status && h.bleeding.status !== 'none');
  const maxStrip = 14;
  const bleedingDays = allBleedingDays.slice(0, maxStrip);
  const isTruncated = allBleedingDays.length > maxStrip;
  const recordedPeriodCount = allBleedingDays.length;
  const recentCheckInCount = history.length;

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
    <div className="space-y-3" role="region" aria-label="Important Health Observations">
      {[primaryAlert].map((alert) => {
        const copy = getPatientFriendlyAlertCopy(alert);
        const isExpanded = selectedAlert && selectedAlert.id === alert.id;

        return (
          <div
            key={alert.id}
            className="rounded-2xl p-4 sm:p-5 border transition-colors"
            style={{
              backgroundColor: OVERVIEW_COLORS.peachFill,
              borderColor: OVERVIEW_COLORS.cardBorder,
              borderLeftWidth: '4px',
              borderLeftColor: OVERVIEW_COLORS.peachAccent,
              boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
            }}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shrink-0 mt-0.5">
                  <Info
                    className="w-4 h-4"
                    style={{ color: OVERVIEW_COLORS.blushText }}
                    aria-hidden="true"
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
                      Pattern in Your Health Records
                    </h3>
                    {extraCount > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]">
                        +{extraCount} additional {extraCount === 1 ? 'note' : 'notes'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {copy.body}
                  </p>
                  {/* Compact evidence strip */}
                  {bleedingDays.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] font-medium text-[var(--text-secondary)] mr-1">
                        Recorded bleeding days{isTruncated ? ` (last ${maxStrip})` : ''}:
                      </span>
                      {bleedingDays.map((day: any, idx: number) => {
                        const hasDiscomfort =
                          Number(day?.responses?.ROT_GI_PELV || day?.responses?.PH_PELV || 0) > 0;
                        return (
                          <span
                            key={day.date || idx}
                            title={`${day.date || 'Day'}${hasDiscomfort ? ' · Pelvic discomfort logged' : ''}`}
                            className="w-2.5 h-2.5 rounded-full border"
                            style={{
                              backgroundColor: hasDiscomfort
                                ? OVERVIEW_COLORS.blushStrong
                                : 'transparent',
                              borderColor: hasDiscomfort
                                ? OVERVIEW_COLORS.blushStrong
                                : OVERVIEW_COLORS.peachAccent,
                            }}
                          />
                        );
                      })}
                      <span className="text-[10px] text-[var(--text-secondary)] ml-1">
                        (filled = discomfort logged)
                      </span>
                    </div>
                  ) : (
                    /* TODO: Backend alert payload or history needs per-day pelvic discomfort flags linked to bleeding dates */
                    recentCheckInCount > 0 && (
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Based on {recentCheckInCount} recorded {recentCheckInCount === 1 ? 'check-in' : 'check-ins'}
                        {recordedPeriodCount > 0 ? ` and ${recordedPeriodCount} recorded bleeding days` : ''}.
                      </p>
                    )
                  )}
                  <p className="text-xs text-[var(--text-primary)]">
                    <span className="font-semibold">What you can do:</span> {copy.nextStep}{' '}
                    <span className="text-[var(--text-secondary)]">
                      If this gets worse or you have severe pain or very heavy bleeding, contact your doctor sooner.
                    </span>
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] italic">
                    Pattern noticed in your logs — not a diagnosis.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedAlert(isExpanded ? null : alert)}
                className="w-full md:w-auto shrink-0 h-9 px-4 rounded-xl bg-[var(--card-bg)] hover:bg-oat-light text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5"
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
