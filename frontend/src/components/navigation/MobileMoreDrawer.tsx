import React, { useEffect, useState } from 'react';
import {
  Calendar,
  FlaskConical,
  Video,
  BookOpen,
  MessageSquare,
  Stethoscope,
  LogOut,
  ChevronRight,
  ShieldCheck,
  User,
  FileText,
  Moon,
  Sun,
} from 'lucide-react';
import { clearAuthToken } from '../../api/client';
import { toggleThemeWithWipe, type ThemeTransitionOrigin } from '../../utils/themeManager';
import { SlideDrawer } from '../shared';

interface MobileMoreDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  user: any;
  onSelectTab: (tab: any) => void;
  onOpenScience: () => void;
  onOpenChat: () => void;
  onOpenTelehealth: () => void;
  onLogout: (origin?: ThemeTransitionOrigin) => void;
}

export const MobileMoreDrawer: React.FC<MobileMoreDrawerProps> = ({
  isOpen,
  onClose,
  user,
  onSelectTab,
  onOpenScience,
  onOpenChat,
  onOpenTelehealth,
  onLogout,
}) => {
  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark'
  );

  useEffect(() => {
    const sync = () => setIsDarkTheme(document.documentElement.getAttribute('data-theme') === 'dark');
    window.addEventListener('menocare:theme-changed', sync);
    return () => window.removeEventListener('menocare:theme-changed', sync);
  }, []);

  const navigateAndClose = (action: () => void) => {
    action();
    onClose();
  };

  const navRowClass =
    'w-full flex items-center justify-between p-3 rounded-xl hover:bg-[var(--surface-secondary)] text-left text-[13px] font-medium text-[var(--text-primary)] min-h-[46px] transition-colors';

  return (
    <SlideDrawer
      open={isOpen}
      onClose={onClose}
      title={user?.full_name || 'Patient Portal'}
      subtitle="Personal care navigation"
      widthClassName="sm:max-w-xs"
      footer={
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
            <ShieldCheck className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>Private &amp; encrypted health vault</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              clearAuthToken();
              onLogout(e);
            }}
            className="w-full flex items-center justify-center gap-2 p-2.5 rounded-full border border-[var(--urgent-border)] bg-[var(--blush-fill)] text-[var(--blush-text)] text-[13px] font-semibold min-h-[44px] transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-[var(--text-muted)] px-2 pb-1">
            Personal &amp; Account
          </p>
          <button type="button" onClick={() => navigateAndClose(() => onSelectTab('settings'))} className={navRowClass}>
            <span className="flex items-center gap-3">
              <User className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Settings &amp; Appearance</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => setIsDarkTheme(toggleThemeWithWipe(e) === 'dark')}
            className={navRowClass}
          >
            <span className="flex items-center gap-3">
              {isDarkTheme ? (
                <Sun className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              )}
              <span>{isDarkTheme ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
            </span>
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {isDarkTheme ? 'Dark' : 'Light'}
            </span>
          </button>
          <button type="button" onClick={() => navigateAndClose(() => onSelectTab('journey'))} className={navRowClass}>
            <span className="flex items-center gap-3">
              <BookOpen className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Health History &amp; Journal</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => navigateAndClose(() => onSelectTab('care_companion'))} className={navRowClass}>
            <span className="flex items-center gap-3">
              <Stethoscope className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Care Companion &amp; Visit Prep</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--card-border)] space-y-1">
          <p className="text-[11px] font-semibold text-[var(--text-muted)] px-2 pb-1">
            Clinical Tools &amp; Care
          </p>
          <button type="button" onClick={() => navigateAndClose(() => onSelectTab('calendar'))} className={navRowClass}>
            <span className="flex items-center gap-3">
              <Calendar className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Cycle &amp; Medications</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => navigateAndClose(() => onSelectTab('labs'))} className={navRowClass}>
            <span className="flex items-center gap-3">
              <FlaskConical className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Blood Tests &amp; Labs</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => navigateAndClose(() => onSelectTab('reports'))} className={navRowClass}>
            <span className="flex items-center gap-3">
              <FileText className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Clinical Reports</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => navigateAndClose(onOpenTelehealth)} className={navRowClass}>
            <span className="flex items-center gap-3">
              <Video className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Request Video Visit</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => navigateAndClose(onOpenChat)} className={navRowClass}>
            <span className="flex items-center gap-3">
              <MessageSquare className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Message Care Team</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--card-border)] space-y-1">
          <button type="button" onClick={() => navigateAndClose(onOpenScience)} className={navRowClass}>
            <span className="flex items-center gap-3">
              <BookOpen className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Science &amp; Methodology</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </SlideDrawer>
  );
};
