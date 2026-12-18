import React from 'react';
import { ArrowRight, Stethoscope } from 'lucide-react';
import type { ThemeTransitionOrigin } from '../utils/themeManager';
import { BreathingAura, MagneticWrapper } from '../components/shared';

interface LandingPageProps {
  onGetStarted?: (origin?: ThemeTransitionOrigin) => void;
  onSignIn?: (role?: 'patient' | 'doctor', origin?: ThemeTransitionOrigin) => void;
  onNavigate?: (view: 'login' | 'register', role?: 'patient' | 'doctor', origin?: ThemeTransitionOrigin) => void;
  onQuickDemoLogin?: (email: string, role: 'patient' | 'doctor') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onSignIn,
  onNavigate,
}) => {
  const handleStart = (
    role: 'patient' | 'doctor' = 'patient',
    origin?: ThemeTransitionOrigin
  ) => {
    if (role === 'doctor' && onSignIn) {
      onSignIn('doctor', origin);
      return;
    }
    if (onGetStarted) onGetStarted(origin);
    else if (onSignIn) onSignIn(role, origin);
    else if (onNavigate) onNavigate('login', role, origin);
  };

  return (
    <div className="relative min-h-screen mc-canvas-bg text-[var(--text-primary)] flex flex-col overflow-hidden">
      <BreathingAura />
      {/* Top Bar */}
      <header
        className="sticky top-0 z-40 border-b border-[var(--border-hairline)] backdrop-blur-md"
        style={{ backgroundColor: 'color-mix(in srgb, var(--page-bg) 90%, transparent)' }}
      >
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/menocare-icon.png"
              alt="MenoCare"
              width={36}
              height={36}
              className="w-9 h-9 rounded-xl object-contain shrink-0"
            />
            <span
              translate="no"
              className="font-serif font-medium text-[22px] tracking-[-0.02em] text-[var(--text-primary)]"
            >
              MenoCare
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={(e) => handleStart('doctor', e)}
              className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] transition-colors cursor-pointer"
            >
              Clinician Sign In
            </button>
            <button
              type="button"
              onClick={(e) => handleStart('patient', e)}
              className="mc-press px-5 py-2 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[13px] font-semibold transition-colors shadow-warm-xs cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Main Editorial Hero */}
      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-16">
        <div className="max-w-3xl mx-auto text-center space-y-7 mc-animate-modal">
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[58px] font-normal text-[var(--text-primary)] tracking-[-0.025em] leading-[1.1] text-balance">
            Your body is changing.{' '}
            <span className="italic text-[var(--primary)]">
              Your experience deserves to be understood.
            </span>
          </h1>

          <p className="text-[16px] sm:text-[18px] text-[var(--text-secondary)] max-w-xl mx-auto leading-relaxed">
            Evidence-based tracking, clinical insights, and direct clinician collaboration in one calm, private workspace.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <MagneticWrapper>
              <button
                type="button"
                onClick={(e) => handleStart('patient', e)}
                className="mc-press h-12 px-7 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] font-semibold text-[14.5px] shadow-warm-md transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Enter Patient Portal</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </MagneticWrapper>
            <button
              type="button"
              onClick={(e) => handleStart('doctor', e)}
              className="mc-press h-12 px-6 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-semibold text-[14px] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Stethoscope className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Clinician Workspace</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
