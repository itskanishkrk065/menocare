import React from 'react';
import {
  Sparkles,
  ArrowRight,
  PlusCircle,
  TrendingUp,
  Pill,
  FlaskConical,
  FileText,
  MessageSquare,
} from 'lucide-react';
import type { NextActionItem } from '../../types/patientOverview';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';

interface PatientNextActionsCardProps {
  actions: NextActionItem[];
  hasActiveObservation?: boolean;
  appointments?: any[];
  onTriggerAction: (target: string) => void;
  className?: string;
}

function actionIcon(id: string) {
  switch (id) {
    case 'complete_checkin':
      return PlusCircle;
    case 'review_worsening':
      return TrendingUp;
    case 'log_medications':
      return Pill;
    case 'verify_labs':
      return FlaskConical;
    case 'prepare_visit':
      return FileText;
    default:
      return MessageSquare;
  }
}

export const PatientNextActionsCard: React.FC<PatientNextActionsCardProps> = ({
  actions,
  hasActiveObservation = false,
  appointments = [],
  onTriggerAction,
  className = '',
}) => {
  const hasConfirmedAppt = appointments.some(
    (a) => a && (a.status === 'scheduled' || a.status === 'confirmed')
  );

  // Avoid duplicating greeting check-in action or consolidated doctor observation; cap at 3 prioritised actions
  const filteredActions = actions
    .filter((a) => a.id !== 'complete_checkin')
    .filter((a) => !(hasActiveObservation && a.target === 'chat'))
    .slice(0, 3)
    .map((act) => {
      if (act.id === 'prepare_visit' && !hasConfirmedAppt) {
        return {
          ...act,
          description: "Preview your report so it's ready when your visit is confirmed.",
        };
      }
      if (act.id === 'log_medications') {
        const m = act.description.match(/^(\d+)\s+of\s+\d+\s+active medication/i);
        if (m) {
          const n = Number(m[1]);
          return {
            ...act,
            description: `${n} ${n === 1 ? 'medication is' : 'medications are'} still unrecorded today.`,
          };
        }
      }
      return act;
    });

  if (filteredActions.length === 0) {
    return (
      <div
        className={`p-4 sm:p-5 bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] flex items-center justify-between ${className}`}
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center border border-[#C7DFCD]"
            style={{ backgroundColor: OVERVIEW_COLORS.sageFill, color: OVERVIEW_COLORS.sageText }}
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
              You&apos;re All Caught Up
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Your medications, labs, and care-team items have no extra follow-ups right now.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const gridColsClass =
    filteredActions.length === 1
      ? 'grid-cols-1'
      : filteredActions.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div
      className={`p-4 sm:p-5 bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] space-y-3 ${className}`}
      style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
    >
      <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <div>
            <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
              What Should You Do Next?
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Your next steps
            </p>
          </div>
        </div>
      </div>

      <div className={`grid ${gridColsClass} gap-3`}>
        {filteredActions.map((act) => {
          const Icon = actionIcon(act.id);
          const isHigh = act.priority === 'high';
          return (
            <div
              key={act.id}
              className="p-3.5 rounded-xl border flex flex-col justify-between space-y-2.5"
              style={{
                backgroundColor: isHigh ? OVERVIEW_COLORS.blushFill : OVERVIEW_COLORS.sageFill,
                borderColor: isHigh ? '#EBC2B7' : '#C7DFCD',
              }}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span
                    className="text-[11px] uppercase font-bold tracking-wider"
                    style={{ color: isHigh ? OVERVIEW_COLORS.blushText : OVERVIEW_COLORS.sageText }}
                  >
                    {isHigh ? 'Worth Discussing' : 'Recommended'}
                  </span>
                  <Icon
                    className="w-4 h-4"
                    style={{ color: isHigh ? OVERVIEW_COLORS.blushStrong : OVERVIEW_COLORS.sageStrong }}
                    aria-hidden="true"
                  />
                </div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">{act.title}</h4>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {act.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onTriggerAction(act.target)}
                className="w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors bg-[var(--card-bg)] hover:bg-oat-light text-[var(--text-primary)] border border-[var(--card-border)]"
              >
                <span>{act.action_label}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
