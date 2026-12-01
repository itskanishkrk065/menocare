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

interface PatientNextActionsCardProps {
  actions: NextActionItem[];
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
  onTriggerAction,
  className = '',
}) => {
  if (actions.length === 0) {
    return (
      <div
        className={`p-6 bg-cream rounded-2xl border border-[#E2DBD0] shadow-warm-sm flex items-center justify-between ${className}`}
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sage-soft text-sage-dark flex items-center justify-center border border-sage/20">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-serif text-lg font-semibold text-charcoal">
              You&apos;re All Caught Up Today
            </h3>
            <p className="text-xs text-charcoal-muted">
              Your check-in, medications, and records are up to date for today.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`p-5 sm:p-6 bg-cream rounded-2xl border border-[#E2DBD0] shadow-warm-sm space-y-4 ${className}`}
    >
      <div className="flex items-center justify-between border-b border-[#E2DBD0]/70 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-sage-dark" aria-hidden="true" />
          <div>
            <h3 className="font-serif text-lg font-semibold text-charcoal">
              What Should You Do Next?
            </h3>
            <p className="text-xs text-charcoal-muted">
              Actions tailored strictly to your current records and today&apos;s status.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {actions.map((act) => {
          const Icon = actionIcon(act.id);
          const isHigh = act.priority === 'high';
          return (
            <div
              key={act.id}
              className="p-4 rounded-xl bg-ivory border border-[#E2DBD0] flex flex-col justify-between space-y-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[10px] uppercase font-bold tracking-wider ${
                      isHigh ? 'text-[#9B4828]' : 'text-sage-dark'
                    }`}
                  >
                    {isHigh ? 'Needs Attention' : 'Recommended'}
                  </span>
                  <Icon
                    className={`w-4 h-4 ${isHigh ? 'text-peach' : 'text-sage-dark'}`}
                    aria-hidden="true"
                  />
                </div>
                <h4 className="text-xs font-bold text-charcoal">{act.title}</h4>
                <p className="text-[11px] text-charcoal-muted leading-relaxed">
                  {act.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onTriggerAction(act.target)}
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  isHigh
                    ? 'bg-sage-dark hover:bg-[#2F4836] text-white'
                    : 'bg-cream hover:bg-oat-light text-charcoal border border-[#E2DBD0]'
                }`}
              >
                <span>{act.action_label}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
