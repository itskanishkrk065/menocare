import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { ShieldAlert, ArrowRight, Clock } from 'lucide-react';
import { api } from '../../api/client';
import { CollapsibleListItem, SwipeActionRow } from '../shared';

interface AnomalyInboxProps {
  alerts: any[];
  onSelectPatient: (patientId: string) => void;
  onRefresh: () => void;
}

export const AnomalyInbox: React.FC<AnomalyInboxProps> = ({ alerts, onSelectPatient, onRefresh }) => {
  const handleAcknowledge = async (alertId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.acknowledgeAlert(alertId);
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to acknowledge observation.');
    }
  };

  return (
    <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-4">
      <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[var(--peach-fill)] text-peach flex items-center justify-center">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <h3 className="font-sans text-[15px] font-semibold text-charcoal">Clinical Observations</h3>
        </div>

        <span className="text-xs font-medium px-2.5 py-1 bg-[var(--surface-secondary)] text-charcoal-muted rounded-full">
          {alerts.length} Pending
        </span>
      </div>

      {alerts.length === 0 ? (
        <div className="py-8 text-center text-xs text-charcoal-muted">
          No unacknowledged observations in your clinical panel.
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence initial={false}>
            {alerts.map((alert) => {
              const isUrgent = alert.severity_level === 'emergency' || alert.severity_level === 'urgent';
              const cleanAction = (alert.recommended_action || '')
                .replace(/Dr\.\s*Dr\./gi, 'Dr.')
                .trim();

              return (
                <CollapsibleListItem key={alert.id}>
                  <SwipeActionRow
                    actionLabel="Acknowledge"
                    actionTone="primary"
                    onSwipeAction={() => {
                      api.acknowledgeAlert(alert.id).then(onRefresh).catch(() => {});
                    }}
                  >
                    <div
                      onClick={() => onSelectPatient(alert.patient_id)}
                      className={`p-4 rounded-xl border cursor-pointer transition-colors ${
                        isUrgent
                          ? 'bg-[var(--peach-fill)]/60 border-[var(--peach-accent)]/50 hover:border-[var(--peach-accent)]'
                          : 'bg-[var(--surface-secondary)] border-[var(--card-border)] hover:border-[var(--primary)]'
                      }`}
                    >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                          isUrgent
                            ? 'bg-error-container text-error'
                            : 'bg-[var(--accent-soft)] text-[var(--primary)]'
                        }`}
                      >
                        {alert.severity_level || 'review'}
                      </span>
                      <span className="text-xs text-charcoal-muted flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(alert.created_at).toLocaleDateString()}</span>
                      </span>
                    </div>

                    <h4 className="text-sm font-semibold text-charcoal">{alert.condition_name}</h4>
                    <p className="text-xs text-charcoal-muted leading-relaxed">{alert.description}</p>
                    {cleanAction && (
                      <p className="text-xs font-medium text-[var(--primary)] mt-1">
                        Suggested follow-up: {cleanAction}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={(e) => handleAcknowledge(alert.id, e)}
                      className="px-3 py-1.5 text-xs bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] text-charcoal rounded-lg font-medium"
                    >
                      Acknowledge
                    </button>
                    <ArrowRight className="w-4 h-4 text-[var(--primary)]" />
                  </div>
                </div>
                    </div>
                  </SwipeActionRow>
                </CollapsibleListItem>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
