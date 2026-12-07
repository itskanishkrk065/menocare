import React from 'react';
import {
  Activity,
  TrendingUp,
  PlusCircle,
  Pill,
  Menu,
  Heart,
  Flame,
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
  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--card-bg)] backdrop-blur-lg border-t border-[var(--card-border)] shadow-warm-lg pb-[env(safe-area-inset-bottom,0px)]"
      aria-label="Mobile Navigation"
    >
      <div className="flex items-center justify-around h-16 px-2 max-w-lg mx-auto">
        
        {/* Tab 1: Overview */}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className={`flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors ${
            activeTab === 'overview' ? 'text-[var(--primary)]' : 'text-charcoal-muted hover:text-charcoal'
          }`}
        >
          <div className={`p-1 rounded-xl transition-all ${activeTab === 'overview' ? 'bg-[var(--accent-soft)]' : ''}`}>
            <Activity className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-semibold tracking-tight mt-0.5">Overview</span>
        </button>

        {/* Tab 2: Trends & Analytics */}
        <button
          type="button"
          onClick={() => onSelectTab('analytics')}
          className={`flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors ${
            activeTab === 'analytics' ? 'text-[var(--primary)]' : 'text-charcoal-muted hover:text-charcoal'
          }`}
        >
          <div className={`p-1 rounded-xl transition-all ${activeTab === 'analytics' ? 'bg-[var(--accent-soft)]' : ''}`}>
            <TrendingUp className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-semibold tracking-tight mt-0.5">Trends</span>
        </button>

        {/* Center Primary Action: Daily Check-In */}
        <div className="flex flex-col items-center justify-center flex-1 -mt-2 pb-0.5">
          <button
            type="button"
            onClick={onOpenCheckIn}
            className="w-12 h-12 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] shadow-warm-md flex items-center justify-center border-2 border-[var(--card-bg)] active:scale-95 transition-all"
            aria-label="Start Daily Check-in"
          >
            <PlusCircle className="w-6 h-6" aria-hidden="true" />
          </button>
          <span className="text-[10px] font-bold text-[var(--primary)] tracking-tight mt-0.5">Check-in</span>
        </div>

        {/* Tab 4: Care (Medications & Calendar) */}
        <button
          type="button"
          onClick={() => onSelectTab('medications')}
          className={`flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors ${
            activeTab === 'medications' || activeTab === 'calendar' ? 'text-[var(--primary)]' : 'text-charcoal-muted hover:text-charcoal'
          }`}
        >
          <div className={`p-1 rounded-xl transition-all ${activeTab === 'medications' || activeTab === 'calendar' ? 'bg-[var(--accent-soft)]' : ''}`}>
            <Pill className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-semibold tracking-tight mt-0.5">Care</span>
        </button>

        {/* Tab 5: More Drawer */}
        <button
          type="button"
          onClick={onOpenMore}
          className="flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] text-charcoal-muted hover:text-charcoal transition-colors"
          aria-label="Open More Options"
        >
          <div className="p-1 rounded-xl">
            <Menu className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-semibold tracking-tight mt-0.5">More</span>
        </button>

      </div>
    </nav>
  );
};
