import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronRight, Loader2 } from 'lucide-react';
import { Pill } from '../../controls';
import { FALLBACK_PATIENT_NAME, buildNameMap, isOpenAlert, severitySpec, timeAgo } from '../format';
import { SectionHead, SectionLink } from '../ui';

const SHOWN = 4;
/** How long the Review button stays busy when the list has not confirmed the change yet. */
const BUSY_MS = 8000;

type Busy = Record<string, number>;

/** Drops the buttons whose observation left the list, or that have waited long enough. */
function stillBusy(busy: Busy, openIds: Set<string>, now: number): Busy {
  return Object.fromEntries(
    Object.entries(busy).filter(([id, since]) => openIds.has(id) && now - since < BUSY_MS)
  );
}

/**
 * "Needs attention now": the most severe unreviewed observations.
 * The row opens the patient; the button at its end marks the observation reviewed.
 */
export const AttentionList: React.FC<{
  /** Unreviewed observations, most severe first. */
  alerts: any[];
  patients: any[];
  onOpenPatient: (patientId: string) => void;
  onAcknowledge: (alertId: string) => void;
  onSeeAll: () => void;
}> = ({ alerts, patients, onOpenPatient, onAcknowledge, onSeeAll }) => {
  const names = useMemo(() => buildNameMap(patients), [patients]);
  const shown = alerts.slice(0, SHOWN);
  const remaining = alerts.length - shown.length;

  // The portal reloads its data after a review. Until the observation leaves the list the button
  // shows that it is on its way, and gives up if nothing changed.
  const [busy, setBusy] = useState<Busy>({});
  useEffect(() => {
    const now = Date.now();
    const openIds = new Set(alerts.filter(isOpenAlert).map((alert) => String(alert.id)));
    const kept = stillBusy(busy, openIds, now);
    if (Object.keys(kept).length !== Object.keys(busy).length) {
      setBusy(kept);
      return;
    }
    if (Object.keys(kept).length === 0) return;
    const soonest = Math.min(...Object.values(kept));
    const timer = window.setTimeout(
      () => setBusy((current) => stillBusy(current, openIds, Date.now())),
      BUSY_MS - (now - soonest) + 50
    );
    return () => window.clearTimeout(timer);
  }, [alerts, busy]);

  return (
    <div>
      <SectionHead
        title="Needs attention now"
        count={alerts.length}
        countUrgent
        action={alerts.length > 0 ? <SectionLink label="Open queue" onPress={onSeeAll} arrow /> : undefined}
      />
      {alerts.length === 0 ? (
        <div className="mc-dr-list">
          <div className="mc-dr-free">
            <span className="mc-dr-free__title">Nothing to review</span>
            <span className="mc-dr-free__sub">Every observation has been seen. New ones appear here as patients check in.</span>
          </div>
        </div>
      ) : (
        <div className="mc-dr-list" role="list" aria-label="Observations that need attention">
          {shown.map((alert) => {
            const id = String(alert.id);
            const patientId = String(alert.patient_id ?? '');
            const name = names[patientId] || String(alert.patient_name ?? '').trim() || FALLBACK_PATIENT_NAME;
            const condition = String(alert.condition_name ?? '').trim() || 'Observation';
            const severity = severitySpec(alert.severity_level);
            const isBusy = Boolean(busy[id]);
            return (
              <div className="mc-dr-alert" role="listitem" key={id}>
                <button
                  type="button"
                  className="mc-dr-alert__main"
                  disabled={!patientId}
                  onClick={() => onOpenPatient(patientId)}
                >
                  <span className="mc-dr-alert__name">{name}</span>
                  <span className="mc-dr-alert__meta">
                    <Pill tone={severity.tone}>{severity.label}</Pill>
                    <span className="mc-dr-alert__when">{timeAgo(alert.created_at)}</span>
                  </span>
                  <span className="mc-dr-alert__condition">{condition}</span>
                </button>
                <button
                  type="button"
                  className="mc-dr-ack"
                  disabled={isBusy}
                  aria-label={`Mark as reviewed: ${condition}, ${name}`}
                  onClick={() => {
                    setBusy((current) => ({ ...current, [id]: Date.now() }));
                    onAcknowledge(id);
                  }}
                >
                  {isBusy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
                  {isBusy ? 'Saving…' : 'Review'}
                </button>
              </div>
            );
          })}
          {remaining > 0 ? (
            <button type="button" className="mc-dr-alert__more" onClick={onSeeAll}>
              {remaining} more in the queue
              <ChevronRight aria-hidden="true" />
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
};
