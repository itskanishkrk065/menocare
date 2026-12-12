import React, { useState } from 'react';
import { Info, CheckCircle, ArrowRight, ChevronDown, ChevronUp, Bookmark } from 'lucide-react';
import { api } from '../../api/client';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';
import { WhySeeingThisButton } from './WhySeeingThisButton';
import { useToast } from '../shared';

interface AnomalyBannerProps {
  alerts: any[];
  history?: any[];
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  isNew?: boolean;
  onAppointmentBooked: () => void;
}

export interface PatientFriendlyAlertCopy {
  heading: string;
  shortTitle: string;
  body: string;
  nextStep: string;
  whySeeing: string;
  isUrgent: boolean;
}

export function getPatientFriendlyAlertCopy(alert: any): PatientFriendlyAlertCopy {
  const code = String(alert?.condition_code || '').toUpperCase();

  if (code === 'RED_PMB') {
    return {
      heading: 'Bleeding after menopause needs a check-up',
      shortTitle: 'bleeding after menopause',
      body: 'You recorded bleeding after 12 months without a period. Your doctor should review this promptly.',
      nextStep: 'Schedule a visit with your doctor soon.',
      whySeeing: 'You are seeing this because a bleeding entry was recorded after 12 months without a period.',
      isUrgent: true,
    };
  }

  if (code === 'FUNCTIONAL_OVARIAN_CYST') {
    return {
      heading: 'Pattern in Your Health Records',
      shortTitle: 'pelvic discomfort and cycle timing',
      body: 'Pelvic discomfort may be linked to your cycle timing, which is useful to share with your doctor.',
      nextStep: 'Otherwise, discuss this at your next appointment.',
      whySeeing: 'You are seeing this because pelvic discomfort was logged close to your recorded bleeding days across recent check-ins.',
      isUrgent: false,
    };
  }

  if (code === 'PCOD_PCOS' || code === 'UTERINE_FIBROIDS') {
    return {
      heading: 'Pattern in Your Health Records',
      shortTitle: 'bleeding and pelvic comfort',
      body: 'Your recent cycle and symptom logs show a recurring pattern around bleeding and pelvic comfort that is worth reviewing together.',
      nextStep: 'Discuss this pattern at your next appointment.',
      whySeeing: 'You are seeing this because recent cycle bleeding and pelvic comfort logs showed a recurring pattern.',
      isUrgent: false,
    };
  }

  if (code === 'THYROID_HYPO' || code === 'IRON_DEFICIENCY_ANEMIA') {
    return {
      heading: 'Pattern in Your Health Records',
      shortTitle: 'fatigue and lab records',
      body: 'Your recent fatigue logs and test records show a pattern your doctor may want to review with you.',
      nextStep: 'Discuss these records at your next appointment.',
      whySeeing: 'You are seeing this because your fatigue logs and recent lab values showed a pattern worth reviewing.',
      isUrgent: false,
    };
  }

  return {
    heading: 'Pattern in Your Health Records',
    shortTitle: 'recent symptom change',
    body: 'Your recent symptom logs show a noticeable change compared with your earlier entries.',
    nextStep: 'Discuss this change at your next appointment.',
    whySeeing: 'You are seeing this because your recent check-ins showed a noticeable shift from your earlier baseline.',
    isUrgent: false,
  };
}

export const BleedingDaysEvidenceStrip: React.FC<{ history?: any[] }> = ({ history = [] }) => {
  const allBleedingDays = [...history]
    .filter((h) => h?.bleeding?.status && h.bleeding.status !== 'none')
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const maxStrip = 14;
  const bleedingDays = allBleedingDays.slice(-maxStrip);
  const isTruncated = allBleedingDays.length > maxStrip;

  if (bleedingDays.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-secondary)] mr-0.5">
          {isTruncated || bleedingDays.length === maxStrip
            ? `Last ${maxStrip} recorded bleeding days:`
            : `Last ${bleedingDays.length} recorded bleeding ${bleedingDays.length === 1 ? 'day' : 'days'}:`}
        </span>
        <span className="text-[10px] text-[var(--text-secondary)] tabular-nums">
          {bleedingDays[0]?.date}
        </span>
        {bleedingDays.map((day: any, idx: number) => {
          const pelvicPain = Number(day?.bleeding?.pelvic_pain_intensity ?? 0);
          const respPelv = Number(
            day?.responses?.ROT_GI_PELV?.intensity ??
              day?.responses?.PH_PELV?.intensity ??
              0
          );
          const hasDiscomfort = pelvicPain > 0 || respPelv > 0;
          return (
            <span
              key={day.date || idx}
              title={`${day.date || 'Day'}${hasDiscomfort ? ` · Pelvic discomfort (${Math.max(pelvicPain, respPelv)}/4)` : ' · No discomfort logged'}`}
              className="w-3 h-3 rounded-full border shrink-0"
              style={{
                backgroundColor: hasDiscomfort ? OVERVIEW_COLORS.blushStrong : 'transparent',
                borderColor: hasDiscomfort ? OVERVIEW_COLORS.blushStrong : OVERVIEW_COLORS.peachAccent,
              }}
            />
          );
        })}
        {bleedingDays.length > 1 && (
          <span className="text-[10px] text-[var(--text-secondary)] tabular-nums">
            {bleedingDays[bleedingDays.length - 1]?.date}
          </span>
        )}
      </div>
      <span className="text-[11px] text-[var(--text-secondary)] ml-auto">
        filled = discomfort logged · hollow = none
      </span>
    </div>
  );
};

export const AnomalyBanner: React.FC<AnomalyBannerProps> = ({
  alerts,
  history = [],
  collapsed = false,
  onToggleCollapse,
  isNew = false,
  onAppointmentBooked,
}) => {
  const toast = useToast();
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);
  const [requestedDate, setRequestedDate] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [bookmarkedId, setBookmarkedId] = useState<string | null>(null);

  if (!alerts || alerts.length === 0) return null;

  const primaryAlert =
    alerts.find((a) => String(a?.condition_code || '').toUpperCase() === 'RED_PMB') || alerts[0];
  const copy = getPatientFriendlyAlertCopy(primaryAlert);
  const extraCount = alerts.length - 1;
  const isExpanded = selectedAlert && selectedAlert.id === primaryAlert.id;
  const panelId = 'pattern-observation-panel';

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
      toast.success('Visit request sent to your doctor.');
      setTimeout(() => {
        setSelectedAlert(null);
        setSuccessMsg(null);
        onAppointmentBooked();
      }, 1500);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit appointment request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (collapsed && onToggleCollapse) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-expanded={false}
        aria-controls={panelId}
        onClick={onToggleCollapse}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleCollapse();
          }
        }}
        className="w-full rounded-2xl px-4 py-1.5 border shadow-warm-sm flex items-center justify-between gap-3 cursor-pointer transition-colors min-h-[52px]"
        style={{
          backgroundColor: OVERVIEW_COLORS.peachFill,
          borderColor: OVERVIEW_COLORS.cardBorder,
          borderLeftWidth: '4px',
          borderLeftColor: OVERVIEW_COLORS.peachAccent,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Info className="w-4 h-4 shrink-0" style={{ color: OVERVIEW_COLORS.blushText }} aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
            Pattern noticed: {copy.shortTitle}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] font-semibold text-[var(--text-primary)] shrink-0 tabular-nums">
            {alerts.length} {alerts.length === 1 ? 'notice' : 'notices'}
          </span>
          {isNew && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: OVERVIEW_COLORS.blushStrong }}
              title="New pattern"
            />
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)] min-h-[44px] min-w-[44px] justify-end shrink-0">
          <span>Show</span>
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
        </span>
      </div>
    );
  }

  return (
    <div id={panelId} className="space-y-3" role="region" aria-label="Important Health Observations">
      <div
        className="rounded-2xl py-4 px-5 border shadow-warm-sm transition-colors duration-200 motion-reduce:transition-none space-y-2"
        style={{
          backgroundColor: OVERVIEW_COLORS.peachFill,
          borderColor: OVERVIEW_COLORS.cardBorder,
          borderLeftWidth: '4px',
          borderLeftColor: OVERVIEW_COLORS.peachAccent,
        }}
      >
        {/* Row 1: icon + title on left; ⓘ, Hide toggle, and Discuss button on right */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] shrink-0">
              <Info className="w-4 h-4" style={{ color: OVERVIEW_COLORS.blushText }} aria-hidden="true" />
            </div>
            <h3 className="font-sans text-[15.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {copy.heading}
            </h3>
            {isNew && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                style={{ backgroundColor: OVERVIEW_COLORS.blushFill, color: OVERVIEW_COLORS.blushText }}
              >
                New
              </span>
            )}
            {extraCount > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]">
                +{extraCount} additional {extraCount === 1 ? 'note' : 'notes'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <WhySeeingThisButton explanation={copy.whySeeing} />
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.saveInsightBookmark({
                    item_type: 'observation',
                    ref_id: String(primaryAlert.id),
                    title: `${copy.heading}: ${copy.shortTitle}`,
                    category: String(primaryAlert.condition_code || ''),
                  });
                  setBookmarkedId(String(primaryAlert.id));
                } catch {
                  // non-blocking
                }
              }}
              aria-label="Save observation to My Health Journey"
              className="min-h-[44px] px-2.5 rounded-xl inline-flex items-center justify-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)]/60 transition-colors"
            >
              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{bookmarkedId === String(primaryAlert.id) ? 'Saved' : 'Save'}</span>
            </button>
            {onToggleCollapse && (
              <button
                type="button"
                aria-expanded={true}
                aria-controls={panelId}
                onClick={onToggleCollapse}
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl inline-flex items-center justify-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)]/60 transition-colors"
              >
                <span>Hide</span>
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedAlert(isExpanded ? null : primaryAlert)}
              className="h-10 px-4 rounded-xl bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] border border-[var(--card-border)] text-xs font-semibold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <span>Discuss with my doctor</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Row 2: full-width single-line description */}
        <p className="text-xs text-[var(--text-secondary)] leading-snug">
          {copy.body}
        </p>

        {/* Row 3: bleeding-day strip + right-aligned key */}
        <BleedingDaysEvidenceStrip history={history} />

        {/* Row 4: combined action/disclaimer line */}
        <p className="text-xs text-[var(--text-primary)] leading-snug">
          <span className="font-semibold">
            Contact your doctor sooner if pain is severe or bleeding is very heavy.
          </span>{' '}
          <span>{copy.nextStep}</span>{' '}
          <span className="text-[11px] text-[var(--text-secondary)] italic">
            Pattern noticed in your logs, not a diagnosis.
          </span>
        </p>

        {isExpanded && (
          <form onSubmit={handleBook} className="mt-4 pt-4 border-t border-[var(--card-border)] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Preferred Date
                </label>
                <input
                  type="date"
                  required
                  value={requestedDate}
                  onChange={(e) => setRequestedDate(e.target.value)}
                  className="w-full bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Notes for Your Doctor
                </label>
                <input
                  type="text"
                  placeholder="e.g. Discuss recent symptom pattern…"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>
            </div>

            {successMsg ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sage-text)] bg-[var(--sage-fill)] p-2.5 rounded-xl border border-[var(--accent-border)]">
                <CheckCircle className="w-4 h-4" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            ) : (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedAlert(null)}
                  className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? 'Sending…' : 'Send Visit Request'}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
