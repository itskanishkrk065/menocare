import React from 'react';
import { ArrowRight, ShieldCheck, Stethoscope, Activity } from 'lucide-react';

interface LandingPageProps {
  onGetStarted?: () => void;
  onSignIn?: (role?: 'patient' | 'doctor') => void;
  onNavigate?: (view: 'login' | 'register', role?: 'patient' | 'doctor') => void;
  onQuickDemoLogin?: (email: string, role: 'patient' | 'doctor') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onSignIn,
  onNavigate,
}) => {
  const handleStart = (role: 'patient' | 'doctor' = 'patient') => {
    if (role === 'doctor' && onSignIn) {
      onSignIn('doctor');
      return;
    }
    if (onGetStarted) onGetStarted();
    else if (onSignIn) onSignIn(role);
    else if (onNavigate) onNavigate('login', role);
  };

  return (
    <div className="min-h-screen mc-canvas-bg text-[var(--text-primary)] flex flex-col">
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
              onClick={() => handleStart('doctor')}
              className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] transition-colors cursor-pointer"
            >
              Clinician Sign In
            </button>
            <button
              type="button"
              onClick={() => handleStart('patient')}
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
            Evidence-based daily tracking, validated STRAW+10 and MRS clinical insights, and direct clinician collaboration in one calm, private workspace.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleStart('patient')}
              className="mc-press h-12 px-7 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] font-semibold text-[14.5px] shadow-warm-md transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Enter Patient Portal</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleStart('doctor')}
              className="mc-press h-12 px-6 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-semibold text-[14px] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Stethoscope className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Clinician Workspace</span>
            </button>
          </div>

          <div className="pt-8 border-t border-[var(--card-border)] grid grid-cols-1 sm:grid-cols-3 gap-4 text-left max-w-2xl mx-auto">
            <div className="flex items-start gap-2.5">
              <Activity className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">Structured Clinical Data</p>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">MRS-11 &amp; STRAW+10 symptom tracking</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Stethoscope className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">Shared Care Team</p>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">Direct messaging, labs &amp; visit prep</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">Private by Design</p>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">Consent-based clinician pairing</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
