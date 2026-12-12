import React, { useState } from 'react';
import {
  Stethoscope,
  User,
  Lock,
  Mail,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  ChevronRight,
  ChevronDown,
  Activity,
  FileText,
} from 'lucide-react';
import { api, setAuthToken } from '../api/client';
import { OnboardingPersonalisationWizard } from '../components/patient/OnboardingPersonalisationWizard';
import { SegmentedControl } from '../components/shared';

interface LoginPageProps {
  onLoginSuccess: (user: any) => void;
  onBackToHome?: () => void;
  initialMode?: 'login' | 'register';
  initialRole?: 'patient' | 'doctor';
}

/** Representative "days since last period" used as the slider default for each STRAW+10 stage. */
const STRAW_AMENORRHEA_HINTS: Record<string, number> = {
  reproductive_late: 14,
  early_transition: 15,
  late_transition: 75,
  early_postmenopause: 400,
};

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onBackToHome,
  initialMode = 'login',
  initialRole = 'patient',
}) => {
  const showDemoTray = Boolean(
    import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true'
  );
  const [isRegister, setIsRegister] = useState(initialMode === 'register');
  const [role, setRole] = useState<'patient' | 'doctor'>(initialRole);
  const [showDemoAccounts, setShowDemoAccounts] = useState(true);

  // Step indicator for patient onboarding wizard (1 to 4)
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Common credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');

  // Patient clinical onboarding details
  const [birthYear, setBirthYear] = useState<number>(1980);
  const [strawStage, setStrawStage] = useState<string>('early_transition');
  const [amenorrheaDays, setAmenorrheaDays] = useState<number>(15);
  const [amenorrheaTouched, setAmenorrheaTouched] = useState(false);
  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [doctorPracticeCode, setDoctorPracticeCode] = useState<string>('');

  // Doctor extra fields
  const [clinicName, setClinicName] = useState('');
  const [clinicPhone, setClinicPhone] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingPatientAuth, setPendingPatientAuth] = useState<any | null>(null);

  const toggleCondition = (cond: string) => {
    setSelectedConditions((prev) =>
      prev.includes(cond) ? prev.filter((c) => c !== cond) : [...prev, cond]
    );
  };

  // Representative "days since last period" per STRAW+10 stage. Applied only until the user
  // moves the slider themselves, so the submitted stage and amenorrhea never contradict.
  const selectStrawStage = (stageId: string) => {
    setStrawStage(stageId);
    if (!amenorrheaTouched) {
      const stageHint = STRAW_AMENORRHEA_HINTS[stageId];
      if (stageHint !== undefined) setAmenorrheaDays(stageHint);
    }
  };

  const handleQuickDemoLogin = async (demoEmail: string, demoRole: 'patient' | 'doctor') => {
    if (!showDemoTray) return;
    setIsLoading(true);
    setError(null);
    setRole(demoRole);
    setEmail(demoEmail);
    setPassword('Password123#');

    try {
      const res = await api.login({ email: demoEmail, password: 'Password123#' });
      setAuthToken(res.access_token);
      localStorage.setItem('menocare_user', JSON.stringify(res));
      onLoginSuccess(res);
    } catch (err: any) {
      setError(err.message || 'Demo sign-in failed. Please check that the server is running.');
      setIsLoading(false);
    }
  };

  const validateStep1 = (): boolean => {
    if (!fullName.trim()) {
      setError('Please enter your full name before continuing.');
      return false;
    }
    if (!email.trim()) {
      setError('Please enter your email address before continuing.');
      return false;
    }
    if (!password.trim()) {
      setError('Please enter a password before continuing.');
      return false;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return false;
    }
    return true;
  };

  const handleStepChange = (targetStep: number) => {
    // Leaving Step 1 (or navigating to any step > 1) always runs full credential validation.
    if (targetStep > 1 && !validateStep1()) {
      return;
    }
    setError(null);
    setCurrentStep(targetStep);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRegister && role === 'patient' && currentStep < 4) {
      handleStepChange(currentStep + 1);
      return;
    }
    if (isRegister && !validateStep1()) {
      setCurrentStep(1);
      return;
    }
    setIsLoading(true);
    setError(null);

    try {
      if (isRegister) {
        const payload: any = {
          email,
          password,
          full_name: fullName,
          role,
        };
        if (role === 'patient') {
          payload.birth_year = Number(birthYear) || 1980;
          // Canonical STRAW+10 ids — `early_postmenopause` is what keeps the RED_PMB
          // postmenopausal-bleeding red flag armed for newly registered postmenopausal patients.
          payload.straw_stage = strawStage;
          payload.amenorrhea_days = Number(amenorrheaDays) || 0;
          payload.prior_conditions = selectedConditions;
          if (doctorPracticeCode.trim()) {
            payload.doctor_practice_code = doctorPracticeCode.trim().toUpperCase();
          }
        } else {
          payload.clinic_name = clinicName.trim() || undefined;
          payload.clinic_phone = clinicPhone.trim() || undefined;
          payload.license_number = licenseNumber.trim() || undefined;
          payload.invite_code = inviteCode.trim() || undefined;
        }

        const res = await api.register(payload);
        setAuthToken(res.access_token);
        localStorage.setItem('menocare_user', JSON.stringify(res));
        if (role === 'patient') {
          setPendingPatientAuth(res);
          return;
        }
        onLoginSuccess(res);
      } else {
        const res = await api.login({ email, password });
        setAuthToken(res.access_token);
        localStorage.setItem('menocare_user', JSON.stringify(res));
        onLoginSuccess(res);
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please verify your email and password.');
    } finally {
      setIsLoading(false);
    }
  };

  if (pendingPatientAuth) {
    return (
      <OnboardingPersonalisationWizard
        onComplete={() => onLoginSuccess(pendingPatientAuth)}
      />
    );
  }

  return (
    <div className="min-h-screen mc-canvas-bg text-[var(--text-primary)] font-sans antialiased flex flex-col">
      {/* Unified Top Bar */}
      <header
        className="w-full border-b border-[var(--border-hairline)] backdrop-blur-md sticky top-0 z-20"
        style={{ backgroundColor: 'color-mix(in srgb, var(--card-bg) 90%, transparent)' }}
      >
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/menocare-icon.png"
              alt="MenoCare"
              width={34}
              height={34}
              className="w-[34px] h-[34px] rounded-xl object-contain shrink-0"
            />
            <span
              translate="no"
              className="font-serif text-[20px] font-medium tracking-[-0.02em] text-[var(--text-primary)]"
            >
              MenoCare
            </span>
          </div>

          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--card-border)] text-[12.5px] font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Overview</span>
            </button>
          )}
        </div>
      </header>

      {/* Split Editorial Workspace */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-5 sm:px-8 py-8 sm:py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Column: Calm Editorial Positioning */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-4">
              <h1 className="font-serif text-3xl sm:text-4xl lg:text-[44px] font-normal text-[var(--text-primary)] leading-[1.12] tracking-[-0.025em]">
                Clear, compassionate care for your{' '}
                <span className="italic text-[var(--primary)]">menopause journey</span>.
              </h1>
              <p className="text-[14.5px] text-[var(--text-secondary)] leading-relaxed max-w-md">
                {role === 'doctor'
                  ? 'Review longitudinal symptom trajectories, differential screenings, verified labs, and patient messages in one focused clinical workspace.'
                  : 'Log daily symptoms in under two minutes, spot personal patterns over time, and arrive at consultations prepared.'}
              </p>
            </div>

            <div className="hidden lg:block pt-5 border-t border-[var(--card-border)] space-y-3.5">
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                  <Activity className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Validated Clinical Instruments
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Built around STRAW+10 staging, MRS-11 scoring, and NAMS/BMS guidelines.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                  <FileText className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Shared Patient &amp; Clinician Context
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Seamless doctor pairing, visit preparation summaries, and lab verification.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Consent-First Privacy
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Journal entries stay private unless you explicitly choose to share them.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Clean Elevated Auth Card */}
          <div className="lg:col-span-7">
            <div className="bg-[var(--card-bg)] rounded-3xl border border-[var(--card-border)] shadow-warm-lg p-6 sm:p-8 space-y-5">
              {/* Role Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <SegmentedControl<'patient' | 'doctor'>
                  ariaLabel="Select account role"
                  value={role}
                  onChange={(nextRole) => {
                    setRole(nextRole);
                    setError(null);
                  }}
                  options={[
                    {
                      value: 'patient',
                      label: 'Patient',
                      icon: <User className="w-3.5 h-3.5 text-[var(--primary)]" />,
                    },
                    {
                      value: 'doctor',
                      label: 'Doctor / Clinician',
                      icon: <Stethoscope className="w-3.5 h-3.5 text-[var(--primary)]" />,
                    },
                  ]}
                />

                <button
                  type="button"
                  onClick={() => {
                    setIsRegister(!isRegister);
                    setError(null);
                    setCurrentStep(1);
                  }}
                  className="min-h-[40px] inline-flex items-center text-[12.5px] font-semibold text-[var(--primary)] hover:underline underline-offset-4 self-start sm:self-auto cursor-pointer"
                >
                  {isRegister ? 'Already have an account? Sign in' : 'New to MenoCare? Create account'}
                </button>
              </div>

              <div className="border-b border-[var(--card-border)] pb-3">
                <h2 className="font-sans text-[18px] font-semibold text-[var(--text-primary)] tracking-[-0.01em]">
                  {isRegister
                    ? `Create ${role === 'doctor' ? 'Clinician' : 'Patient'} Account`
                    : `Sign in to ${role === 'doctor' ? 'Clinician Workspace' : 'Patient Portal'}`}
                </h2>
              </div>

              {/* Error Alert */}
              {error && (
                <div
                  role="alert"
                  className="p-3.5 bg-[var(--blush-fill)] border border-[var(--urgent-border)] rounded-xl text-[var(--blush-text)] text-[12.5px] font-medium flex items-center gap-2.5"
                >
                  <span className="w-2 h-2 rounded-full bg-[var(--blush-strong)] shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* Form Body */}
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Registration Steps Indicator for Patient */}
                {isRegister && role === 'patient' && (
                  <div className="flex items-center justify-between gap-2 pb-1">
                    {[
                      { step: 1, label: 'Account' },
                      { step: 2, label: 'Details' },
                      { step: 3, label: 'Stage' },
                      { step: 4, label: 'History' },
                    ].map((s) => (
                      <button
                        type="button"
                        key={s.step}
                        onClick={() => handleStepChange(s.step)}
                        className={`flex items-center gap-1.5 min-h-[40px] text-[12px] transition-colors cursor-pointer ${
                          currentStep === s.step
                            ? 'text-[var(--primary)] font-semibold'
                            : currentStep > s.step
                            ? 'text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold tabular-nums ${
                            currentStep === s.step
                              ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                              : currentStep > s.step
                              ? 'bg-[var(--accent-soft)] text-[var(--primary)] border border-[var(--accent-border)]'
                              : 'bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                          }`}
                        >
                          {s.step}
                        </span>
                        <span className="hidden sm:inline">{s.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Step 1: Base Credentials */}
                {(!isRegister || currentStep === 1) && (
                  <div className="space-y-3.5">
                    {isRegister && (
                      <div>
                        <label htmlFor="auth-fullname" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                          Full Legal Name
                        </label>
                        <input
                          id="auth-fullname"
                          name="full_name"
                          type="text"
                          autoComplete="name"
                          required
                          value={fullName}
                          onChange={(e) => {
                            setFullName(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder={role === 'doctor' ? 'Dr. Jane Smith, MD…' : 'Jane Doe…'}
                          className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[var(--text-primary)] text-[13.5px] focus:outline-none focus:border-[var(--primary)] transition-colors"
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="auth-email" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          spellCheck={false}
                          required
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="name@example.com…"
                          className="w-full h-11 pl-10 pr-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[var(--text-primary)] text-[13.5px] focus:outline-none focus:border-[var(--primary)] transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="auth-password" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={isRegister ? 'new-password' : 'current-password'}
                          required
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Enter your password…"
                          className="w-full h-11 pl-10 pr-11 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[var(--text-primary)] text-[13.5px] focus:outline-none focus:border-[var(--primary)] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] p-2.5 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                        </button>
                      </div>
                      {isRegister && (
                        <p className="text-[11.5px] text-[var(--text-muted)] mt-1.5">
                          Use at least 8 characters.
                        </p>
                      )}
                    </div>

                    {isRegister && role === 'doctor' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <label htmlFor="auth-clinic" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                            Clinic Name
                          </label>
                          <input
                            id="auth-clinic"
                            type="text"
                            value={clinicName}
                            onChange={(e) => setClinicName(e.target.value)}
                            placeholder="Women's Health Clinic…"
                            className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-license" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                            License / NPI Number
                          </label>
                          <input
                            id="auth-license"
                            type="text"
                            spellCheck={false}
                            value={licenseNumber}
                            onChange={(e) => setLicenseNumber(e.target.value)}
                            placeholder="MD-849201…"
                            className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-clinic-phone" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                            Clinic Phone
                          </label>
                          <input
                            id="auth-clinic-phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            value={clinicPhone}
                            onChange={(e) => setClinicPhone(e.target.value)}
                            placeholder="+1 (555) 019-9999…"
                            className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[13px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-invite-code" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                            Clinician Invite Code (Optional)
                          </label>
                          <input
                            id="auth-invite-code"
                            type="text"
                            spellCheck={false}
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value)}
                            placeholder="Provided by your practice…"
                            className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[13px] text-[var(--text-primary)] font-mono tracking-wider focus:outline-none focus:border-[var(--primary)]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Patient Onboarding Step 2: Demographics & Practice Code */}
                {isRegister && role === 'patient' && currentStep === 2 && (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="auth-birth-year" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Birth Year (Approx. age: <span className="tabular-nums font-semibold text-[var(--text-primary)]">{new Date().getFullYear() - birthYear} yrs</span>)
                      </label>
                      <input
                        id="auth-birth-year"
                        type="number"
                        inputMode="numeric"
                        min="1940"
                        max="2005"
                        value={birthYear}
                        onChange={(e) => setBirthYear(Number(e.target.value))}
                        className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[var(--text-primary)] text-[13.5px] tabular-nums focus:outline-none focus:border-[var(--primary)]"
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-practice-code" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Doctor Practice Code (Optional)
                      </label>
                      <input
                        id="auth-practice-code"
                        type="text"
                        spellCheck={false}
                        value={doctorPracticeCode}
                        onChange={(e) => setDoctorPracticeCode(e.target.value.toUpperCase())}
                        placeholder="DR-SHARMA-91A"
                        className="w-full h-11 px-3.5 bg-[var(--input)] border border-[var(--card-border)] rounded-xl text-[var(--text-primary)] text-[13.5px] font-mono tracking-wider focus:outline-none focus:border-[var(--primary)]"
                      />
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-1.5">
                        Links your care profile directly to your clinician’s workspace. You can change or revoke this anytime.
                      </p>
                    </div>
                  </div>
                )}

                {/* Patient Onboarding Step 3: STRAW+10 Menopause Stage */}
                {isRegister && role === 'patient' && currentStep === 3 && (
                  <div className="space-y-3.5">
                    <span className="block text-[12.5px] font-medium text-[var(--text-secondary)]">
                      Current Menstrual Pattern (STRAW+10)
                    </span>
                    <div className="space-y-2">
                      {[
                        {
                          // Canonical STRAW+10 ids (must match backend `eligibility.normalize_straw_stage`).
                          id: 'reproductive_late',
                          title: 'Late Reproductive (-3a/-3b)',
                          desc: 'Regular cycles with subtle flow changes or early mild symptoms.',
                        },
                        {
                          id: 'early_transition',
                          title: 'Early Menopausal Transition (-2)',
                          desc: 'Persistent cycle difference of 7+ days between consecutive cycles.',
                        },
                        {
                          id: 'late_transition',
                          title: 'Late Menopausal Transition (-1)',
                          desc: '60+ days between periods with more noticeable vasomotor symptoms.',
                        },
                        {
                          id: 'early_postmenopause',
                          title: 'Postmenopause (+1/+2)',
                          desc: '12 or more continuous months without menses.',
                        },
                      ].map((item) => {
                        const selected = strawStage === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => selectStrawStage(item.id)}
                            className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[var(--accent-soft)] border-[var(--primary)] text-[var(--text-primary)]'
                                : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <p className="text-[13px] font-semibold text-[var(--text-primary)]">{item.title}</p>
                            <p className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">{item.desc}</p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-2">
                      <label htmlFor="auth-amenorrhea" className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Days since last period:{' '}
                        <span className="text-[var(--primary)] font-semibold tabular-nums">{amenorrheaDays} days</span>
                      </label>
                      <input
                        id="auth-amenorrhea"
                        type="range"
                        min="0"
                        max="400"
                        value={amenorrheaDays}
                        onChange={(e) => {
                          setAmenorrheaDays(Number(e.target.value));
                          setAmenorrheaTouched(true);
                        }}
                        className="w-full accent-[var(--primary)] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {/* Patient Onboarding Step 4: Medical History */}
                {isRegister && role === 'patient' && currentStep === 4 && (
                  <div className="space-y-3">
                    <span className="block text-[12.5px] font-medium text-[var(--text-secondary)]">
                      Relevant Medical History (For HRT Safety Screening)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        'History of DVT / Blood Clots',
                        'Breast or Endometrial Cancer',
                        'Hypertension / Heart Disease',
                        'Hysterectomy (Surgical Menopause)',
                        'Oophorectomy (Ovaries Removed)',
                        'Migraine with Aura',
                        'Active Tobacco Smoking',
                        'Severe Osteopenia / Osteoporosis',
                      ].map((condition) => {
                        const isSelected = selectedConditions.includes(condition);
                        return (
                          <button
                            key={condition}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleCondition(condition)}
                            className={`p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--accent-soft)] border-[var(--primary)] text-[var(--text-primary)] font-semibold'
                                : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <span className="text-[12px] leading-snug">{condition}</span>
                            <span
                              aria-hidden="true"
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                                  : 'border-[var(--border-strong)]'
                              }`}
                            >
                              {isSelected && <CheckCircle2 className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Form Buttons */}
                <div className="pt-2 flex items-center justify-between gap-3">
                  {isRegister && role === 'patient' && currentStep > 1 && (
                    <button
                      type="button"
                      onClick={() => setCurrentStep(currentStep - 1)}
                      className="h-11 px-4 rounded-xl border border-[var(--card-border)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      <span>Back</span>
                    </button>
                  )}

                  {isRegister && role === 'patient' && currentStep < 4 ? (
                    <button
                      type="button"
                      onClick={() => handleStepChange(currentStep + 1)}
                      className="mc-press ml-auto h-11 px-6 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[13.5px] font-semibold shadow-warm-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Continue</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="mc-press w-full h-11 px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[13.5px] font-semibold shadow-warm-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-55 cursor-pointer"
                    >
                      {isLoading ? (
                        <>
                          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden="true" />
                          <span>Signing in…</span>
                        </>
                      ) : (
                        <>
                          <span>{isRegister ? 'Complete Setup & Enter' : 'Sign In'}</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </form>

              {/* Collapsible Demo Profiles Tray (Dev / Opt-in Only) */}
              {showDemoTray && !isRegister && (
                <div className="pt-4 border-t border-[var(--card-border)] space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setShowDemoAccounts((v) => !v)}
                    aria-expanded={showDemoAccounts}
                    className="min-h-[40px] w-full flex items-center justify-between text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    <span>Quick Demo Accounts ({role === 'patient' ? 'Patient' : 'Clinician'})</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-150 ${showDemoAccounts ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  {showDemoAccounts && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {role === 'patient' ? (
                        <>
                          <button
                            type="button"
                            disabled={isLoading}
                            onClick={() => handleQuickDemoLogin('patient1@menocare.com', 'patient')}
                            className="p-3 rounded-xl bg-[var(--surface-tint)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[12.5px] text-[var(--text-primary)] truncate">Sarah Jenkins</p>
                              <p className="text-[11.5px] text-[var(--text-secondary)] truncate">Early Transition · Age 48</p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={isLoading}
                            onClick={() => handleQuickDemoLogin('patient2@menocare.com', 'patient')}
                            className="p-3 rounded-xl bg-[var(--surface-tint)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[12.5px] text-[var(--text-primary)] truncate">Maria Rodriguez</p>
                              <p className="text-[11.5px] text-[var(--text-secondary)] truncate">Late Transition · Age 52</p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => handleQuickDemoLogin('dr.sharma@apollo.com', 'doctor')}
                          className="sm:col-span-2 p-3 rounded-xl bg-[var(--surface-tint)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[12.5px] text-[var(--text-primary)] truncate">Dr. Ananya Sharma, MD</p>
                            <p className="text-[11.5px] text-[var(--text-secondary)] truncate font-mono">DR-SHARMA-91A</p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full px-6 py-4 border-t border-[var(--card-border)] text-center text-[12px] text-[var(--text-muted)]">
        <p>© 2026 MenoCare Clinical Health</p>
      </footer>
    </div>
  );
};
