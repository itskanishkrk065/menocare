import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Video,
  FlaskConical,
  MessageSquare,
  Settings,
  Plus,
  Menu,
  ChevronRight,
} from 'lucide-react';
import { SlideDrawer } from '../shared';

/** Workspace destinations reachable from the mobile bottom navigation. */
export type DoctorNavTabId =
  | 'overview'
  | 'patients'
  | 'consultations'
  | 'diagnostics'
  | 'messages'
  | 'settings';

interface DoctorBottomNavProps {
  /** Workspace tab to highlight (ideally the resolved tab — e.g. `'patients'` while a chart is open). */
  activeTab: string;
  onSelectTab: (tab: DoctorNavTabId) => void;
  /**
   * Set to `true` while a patient chart is open so the "Patients" slot stays highlighted.
   * When omitted, the nav falls back to the dashboard's own `#patient=<id>` deep link.
   */
  isViewingPatient?: boolean;
  onOpenSchedule?: () => void;
  criticalAlertsCount?: number;
  patientsCount?: number;
  appointmentsCount?: number;
}

/** Shared touch-slot sizing: every one of the 5 slots is a full-height, ≥48px target. */
const SLOT_CLASS =
  'flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] transition-colors cursor-pointer';

/** The dashboard mirrors an open patient chart into the URL as `#patient=<id>`. */
function isPatientChartDeepLinked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.hash.replace(/^#/, '')).has('patient');
  } catch {
    return false;
  }
}

export const DoctorBottomNav: React.FC<DoctorBottomNavProps> = ({
  activeTab,
  onSelectTab,
  isViewingPatient,
  onOpenSchedule,
  criticalAlertsCount = 0,
  patientsCount = 0,
  appointmentsCount = 0,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  // A patient chart belongs to the Patients workspace — keep that slot lit while it is open.
  const resolvedActiveTab =
    (isViewingPatient ?? isPatientChartDeepLinked()) ? 'patients' : activeTab;

  const navigateMore = (tab: DoctorNavTabId) => {
    onSelectTab(tab);
    setMoreOpen(false);
  };

  const isMoreActive =
    resolvedActiveTab === 'consultations' ||
    resolvedActiveTab === 'diagnostics' ||
    resolvedActiveTab === 'settings';

  return (
    <>
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--card-border)] shadow-warm-lg pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md"
        style={{ backgroundColor: 'color-mix(in srgb, var(--card-bg) 94%, transparent)' }}
        aria-label="Doctor Mobile Navigation"
      >
        <div className="flex items-center justify-around h-16 px-2 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            aria-current={resolvedActiveTab === 'overview' ? 'page' : undefined}
            className={`${SLOT_CLASS} ${
              resolvedActiveTab === 'overview'
                ? 'text-[var(--primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <div
              className={`relative px-3 py-1 rounded-full transition-colors ${
                resolvedActiveTab === 'overview' ? 'bg-[var(--accent-soft)]' : ''
              }`}
            >
              <LayoutDashboard className="w-[18px] h-[18px]" aria-hidden="true" />
              {criticalAlertsCount > 0 && (
                <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-[var(--blush-fill)] text-[var(--blush-text)] border border-[var(--urgent-border)] text-[9px] font-bold rounded-full flex items-center justify-center tabular-nums">
                  {criticalAlertsCount}
                </span>
              )}
            </div>
            <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">Overview</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('patients')}
            aria-current={resolvedActiveTab === 'patients' ? 'page' : undefined}
            className={`${SLOT_CLASS} ${
              resolvedActiveTab === 'patients'
                ? 'text-[var(--primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <div
              className={`px-3 py-1 rounded-full transition-colors ${
                resolvedActiveTab === 'patients' ? 'bg-[var(--accent-soft)]' : ''
              }`}
            >
              <Users className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">Patients</span>
          </button>

          {/* Center Primary Action: Schedule Visit (whole slot — button + label — is the touch target) */}
          <button
            type="button"
            onClick={() => (onOpenSchedule ? onOpenSchedule() : onSelectTab('consultations'))}
            className="group flex flex-col items-center justify-center flex-1 min-w-[56px] min-h-[48px] -mt-3 cursor-pointer"
            aria-label="Schedule consultation"
          >
            <span
              aria-hidden="true"
              className="w-12 h-12 rounded-full bg-[var(--primary)] group-hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] shadow-warm-md flex items-center justify-center border-[3px] border-[var(--card-bg)] transition-[background-color,transform] duration-150 group-active:scale-[0.98]"
            >
              <Plus className="w-5 h-5" />
            </span>
            <span className="text-[10.5px] font-semibold text-[var(--primary)] mt-0.5 whitespace-nowrap">Schedule</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('messages')}
            aria-current={resolvedActiveTab === 'messages' ? 'page' : undefined}
            className={`${SLOT_CLASS} ${
              resolvedActiveTab === 'messages'
                ? 'text-[var(--primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <div
              className={`px-3 py-1 rounded-full transition-colors ${
                resolvedActiveTab === 'messages' ? 'bg-[var(--accent-soft)]' : ''
              }`}
            >
              <MessageSquare className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">Messages</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="Open More Workspace Tools"
            className={`${SLOT_CLASS} ${
              isMoreActive
                ? 'text-[var(--primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <div
              className={`px-3 py-1 rounded-full transition-colors ${
                isMoreActive ? 'bg-[var(--accent-soft)]' : ''
              }`}
            >
              <Menu className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <span className="text-[10.5px] font-semibold mt-0.5 whitespace-nowrap">More</span>
          </button>
        </div>
      </nav>

      <SlideDrawer
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Clinician Workspace"
        subtitle={`${patientsCount} active patients · ${appointmentsCount} visits today`}
        widthClassName="sm:max-w-xs"
      >
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => navigateMore('consultations')}
            className={`w-full flex items-center justify-between p-3 rounded-xl text-left text-[13px] font-semibold min-h-[48px] transition-colors ${
              resolvedActiveTab === 'consultations'
                ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                : 'hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Video className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Consultations</span>
            </div>
            <div className="flex items-center gap-2">
              {appointmentsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--accent-soft)] text-[var(--primary)] tabular-nums">
                  {appointmentsCount}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateMore('diagnostics')}
            className={`w-full flex items-center justify-between p-3 rounded-xl text-left text-[13px] font-semibold min-h-[48px] transition-colors ${
              resolvedActiveTab === 'diagnostics'
                ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                : 'hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <FlaskConical className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Labs &amp; Diagnostics</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => navigateMore('settings')}
            className={`w-full flex items-center justify-between p-3 rounded-xl text-left text-[13px] font-semibold min-h-[48px] transition-colors ${
              resolvedActiveTab === 'settings'
                ? 'bg-[var(--accent-soft)] text-[var(--primary)]'
                : 'hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Settings className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Settings</span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        </div>
      </SlideDrawer>
    </>
  );
};
