import React from 'react';
import { motion } from 'framer-motion';
import { Activity, ArrowRight } from 'lucide-react';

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
  const handleStart = () => {
    if (onGetStarted) onGetStarted();
    else if (onNavigate) onNavigate('register', 'patient');
  };

  const handleLogin = (role: 'patient' | 'doctor' = 'patient') => {
    if (onSignIn) onSignIn(role);
    else if (onNavigate) onNavigate('login', role);
  };

  return (
    <div className="min-h-screen bg-ivory text-charcoal flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-50 bg-ivory/90 backdrop-blur-md border-b border-outline-variant/60">
        <div className="w-[92%] max-w-[1500px] mx-auto h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sage-dark flex items-center justify-center text-ivory shadow-warm-sm">
              <Activity className="w-5 h-5 text-cream" />
            </div>
            <span className="font-serif font-semibold text-2xl tracking-tight text-charcoal flex items-center gap-1.5">
              MenoCare
              <span className="w-1.5 h-1.5 rounded-full bg-sage inline-block" />
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleLogin()}
              className="px-4 py-2 text-sm font-semibold text-charcoal hover:text-sage-dark transition-colors"
            >
              Sign In
            </button>

            <button
              type="button"
              onClick={handleStart}
              className="px-5 py-2.5 rounded-xl bg-sage-dark hover:bg-charcoal text-cream text-sm font-semibold shadow-warm-sm transition-all duration-200 active:scale-[0.98] flex items-center gap-2"
            >
              Get Started
              <ArrowRight className="w-4 h-4 text-cream" />
            </button>
          </div>
        </div>
      </header>

      {/* Single Opening Statement */}
      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="max-w-4xl mx-auto space-y-6 flex flex-col items-center text-center"
        >
          <h1 className="font-serif text-4xl sm:text-6xl lg:text-[62px] font-medium text-charcoal tracking-tight text-balance leading-[1.12]">
            Your body is changing. <br />
            <span className="text-sage-dark font-normal">
              Your experience deserves to be understood.
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-charcoal-muted max-w-xl mx-auto font-normal leading-relaxed">
            Menopause is not a decline.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleStart}
              className="px-7 py-3.5 rounded-xl bg-sage-dark hover:bg-charcoal text-cream font-semibold text-base shadow-warm-md transition-all duration-200 active:scale-[0.98] inline-flex items-center gap-2"
            >
              Get Started
              <ArrowRight className="w-4 h-4 text-cream" />
            </button>
            <button
              type="button"
              onClick={() => handleLogin()}
              className="px-6 py-3.5 rounded-xl bg-cream hover:bg-white text-charcoal font-semibold text-base border border-outline-variant shadow-warm-sm transition-all duration-200 active:scale-[0.98]"
            >
              Sign In
            </button>
          </div>
        </motion.div>
      </main>
    </div>
  );
};
