import React from 'react';
import {
  Activity,
  TrendingUp,
  Plus,
  Calendar,
  Menu,
} from 'lucide-react';

interface PatientBottomNavProps {
  activeTab: string;
  onSelectTab: (tab: any) => void;
  onOpenCheckIn: () => void;
  onOpenMore: () => void;
  hasUnloggedToday?: boolean;
}

export const PatientBottomNav: React.FC<PatientBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenCheckIn,
  onOpenMore,
  hasUnloggedToday = true,
}) => {
  const isCareActive = activeTab === 'medications' || activeTab === 'calendar';
  const isInsightsActive = activeTab === 'insights' || activeTab === 'journey';

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--card-border)] shadow-warm-lg pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md"
      style={{ backgroundColor: 'color-mix(in srgb, var(--card-bg) 94%, transparent)' }}
      aria-label="Patient Mobile Navigation"
    >
      <div className="flex items-center justify-around h-16 px-2 max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          aria-current={activeTab === 'overview' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors cursor-pointer ${
            activeTab === 'overview' ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <div className={`px-3 py-1 rounded-full transition-colors ${activeTab === 'overview' ? 'bg-[var(--accent-soft)]' : ''}`}>
            <Activity className="w-[18px] h-[18px]" aria-hidden="true" />
          </div>
          <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('insights')}
          aria-current={isInsightsActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors cursor-pointer ${
            isInsightsActive ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <div className={`px-3 py-1 rounded-full transition-colors ${isInsightsActive ? 'bg-[var(--accent-soft)]' : ''}`}>
            <TrendingUp className="w-[18px] h-[18px]" aria-hidden="true" />
          </div>
          <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">Insights</span>
        </button>

        {/* Center Primary Action (whole slot — button + label — is a ≥48px touch target) */}
        <button
          type="button"
          onClick={onOpenCheckIn}
          className="group flex flex-col items-center justify-center flex-1 min-w-[56px] min-h-[48px] -mt-3 cursor-pointer"
          aria-label="Start Daily Check-in"
        >
          <span
            aria-hidden="true"
            className="relative w-12 h-12 rounded-full bg-[var(--primary)] group-hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] shadow-warm-md flex items-center justify-center border-[3px] border-[var(--card-bg)] transition-[background-color,transform] duration-150 group-active:scale-[0.98]"
          >
            <Plus className="w-5 h-5" />
            {hasUnloggedToday && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--accent-secondary)] border-2 border-[var(--card-bg)]"
              />
            )}
          </span>
          <span className="text-[10.5px] font-semibold text-[var(--primary)] mt-0.5 whitespace-nowrap">Check-in</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('calendar')}
          aria-current={isCareActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors cursor-pointer ${
            isCareActive ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <div className={`px-3 py-1 rounded-full transition-colors ${isCareActive ? 'bg-[var(--accent-soft)]' : ''}`}>
            <Calendar className="w-[18px] h-[18px]" aria-hidden="true" />
          </div>
          <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">Calendar</span>
        </button>

        <button
          type="button"
          onClick={onOpenMore}
          className="flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          aria-label="Open More Options"
        >
          <div className="px-3 py-1 rounded-full">
            <Menu className="w-[18px] h-[18px]" aria-hidden="true" />
          </div>
          <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">More</span>
        </button>
      </div>
    </nav>
  );
};
