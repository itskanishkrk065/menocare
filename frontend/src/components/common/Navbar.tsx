import React from 'react';
import { Stethoscope, User, LogOut, Search } from 'lucide-react';
import { clearAuthToken } from '../../api/client';

interface NavbarProps {
  user: { full_name: string; role: string; email: string };
  onLogout: () => void;
}

function getInitials(name?: string): string {
  if (!name) return 'M';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Navbar: React.FC<NavbarProps> = ({ user, onLogout }) => {
  const isDoctor = user.role === 'doctor';

  const triggerCommandPalette = () => {
    window.dispatchEvent(new CustomEvent('menocare:open-command-palette'));
  };

  return (
    <header
      className="backdrop-blur-md border-b border-[var(--card-border)] sticky top-0 z-40 transition-colors"
      style={{ backgroundColor: 'color-mix(in srgb, var(--card-bg) 88%, transparent)' }}
    >
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/menocare-icon.png"
            alt="MenoCare"
            width={34}
            height={34}
            className="w-[34px] h-[34px] rounded-xl object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                translate="no"
                className="font-serif text-[20px] font-medium tracking-[-0.02em] text-[var(--text-primary)] leading-none"
              >
                MenoCare
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)]/70">
                {isDoctor ? (
                  <Stethoscope className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : (
                  <User className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
                <span>{isDoctor ? 'Clinician' : 'Patient'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Utility Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {isDoctor && (
            <button
              type="button"
              onClick={triggerCommandPalette}
              aria-label="Quick jump search"
              className="hidden md:inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span>Quick jump…</span>
              <kbd
                translate="no"
                className="ml-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-muted)]"
              >
                ⌘&nbsp;K
              </kbd>
            </button>
          )}

          {/* Account Chip */}
          <div className="flex items-center gap-2 h-9 pl-1.5 pr-3 rounded-full bg-[var(--surface-secondary)]/80 border border-[var(--card-border)] text-[12.5px] text-[var(--text-primary)]">
            <span
              aria-hidden="true"
              className="w-6 h-6 rounded-full bg-[var(--primary)] text-[var(--text-on-accent)] text-[10.5px] font-semibold flex items-center justify-center shrink-0"
            >
              {getInitials(user.full_name)}
            </span>
            <span className="font-medium truncate max-w-[115px] sm:max-w-[180px]">
              {user.full_name}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              clearAuthToken();
              onLogout();
            }}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:bg-[var(--blush-fill)]/60 border border-transparent hover:border-[var(--blush-strong)]/25 transition-colors shrink-0 cursor-pointer"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
