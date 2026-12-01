import React from 'react';
import { Activity, Stethoscope, User, LogOut, ShieldCheck } from 'lucide-react';
import { clearAuthToken } from '../../api/client';

interface NavbarProps {
  user: { full_name: string; role: string; email: string };
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ user, onLogout }) => {
  return (
    <header className="bg-ivory/85 backdrop-blur-md border-b border-[var(--card-border)] sticky top-0 z-40 transition-colors">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand & Mode */}
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-sage to-teal flex items-center justify-center text-cream shadow-warm-sm">
            <Activity className="w-5 h-5 text-cream" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-charcoal">
                MenoCare
              </span>
              <span
                className={`text-[11px] font-sans font-medium px-2 py-0.5 rounded-full hidden sm:inline-block ${
                  user.role === 'doctor'
                    ? 'bg-teal-soft text-teal-dark border border-teal/20'
                    : 'bg-sage-soft text-sage-dark border border-sage/20'
                }`}
              >
                {user.role === 'doctor' ? 'Doctor Workspace' : 'Patient Portal'}
              </span>
            </div>
            <p className="text-[11px] text-charcoal-muted font-medium tracking-wide hidden sm:block">
              Clear, compassionate menopause care
            </p>
          </div>
        </div>

        {/* Live sync badge (Doctor Workspace) & User card */}
        <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
          {user.role === 'doctor' && (
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-cream border border-[var(--card-border)] text-[11px] text-charcoal-muted">
              <span className="w-2 h-2 rounded-full bg-sage-dark" />
              <span className="font-medium">Secure &amp; Connected</span>
            </div>
          )}

          <div className="flex items-center space-x-1.5 sm:space-x-2 text-xs text-charcoal bg-cream border border-[var(--card-border)] py-1.5 px-2 sm:px-3 rounded-xl font-medium shadow-warm-sm shrink-0">
            {user.role === 'doctor' ? (
              <Stethoscope className="w-3.5 h-3.5 text-teal shrink-0" />
            ) : (
              <User className="w-3.5 h-3.5 text-sage-dark shrink-0" />
            )}
            <span className="font-semibold truncate max-w-[80px] sm:max-w-none">{user.full_name}</span>
          </div>

          <button
            onClick={() => {
              clearAuthToken();
              onLogout();
            }}
            className="flex items-center space-x-1 text-xs text-charcoal-muted hover:text-error transition-colors p-2 rounded-xl hover:bg-cream border border-transparent hover:border-[var(--card-border)] min-h-[36px] min-w-[36px] justify-center shrink-0"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-medium">Sign Out</span>
          </button>
        </div>

      </div>
    </header>
  );
};
