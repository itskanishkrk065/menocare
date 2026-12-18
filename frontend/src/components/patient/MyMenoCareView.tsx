import React, { useState, useEffect } from 'react';
import {
  User,
  Heart,
  Check,
  Lock,
  Palette,
  Bell,
  Stethoscope,
} from 'lucide-react';
import { NotificationCentrePanel } from './ExperienceNotificationsAndHealth';
import { OnboardingPersonalisationWizard } from './OnboardingPersonalisationWizard';
import { api } from '../../api/client';
import {
  applyVisualPreferences,
  applyVisualPreferencesWithWipe,
  DEFAULT_VISUAL_PREFERENCES,
  type ThemeTransitionOrigin,
} from '../../utils/themeManager';
import { SettingsShell, SettingsCard } from '../shared/settings/SettingsShell';
import { AppearanceSettingsPanel } from '../shared/settings/AppearanceSettingsPanel';
import { useToast } from '../shared';
import { translateStage } from '../../utils/terminology';
import type {
  PersonalisationProfile,
  HealthPriorityCode,
  AppearanceMode,
  AccentPalette,
  TextScale,
  DisplayDensity,
  MotionPreference,
  ExperienceSettings,
} from '../../types/personalisation';
import {
  DEFAULT_EXPERIENCE_SETTINGS,
  HEALTH_PRIORITY_OPTIONS,
} from '../../types/personalisation';

export type SettingsTabId = 'profile' | 'notifications' | 'appearance';

interface MyMenoCareViewProps {
  initialTab?: SettingsTabId;
  onPersonalisationUpdated?: (profile: PersonalisationProfile) => void;
  onOpenReport?: () => void;
}

/**
 * STRAW+10 stage labels keyed by the canonical backend stage identifiers
 * (see `backend/app/analytics/eligibility.py` → `CANONICAL_STRAW_STAGES`).
 * Legacy aliases are kept so older stored profiles still resolve to a friendly label.
 */
export const STAGE_LABELS: Record<string, string> = {
  reproductive_late: 'Late Reproductive',
  early_transition: 'Early Perimenopause',
  late_transition: 'Late Perimenopause',
  early_postmenopause: 'Early Postmenopause',
  late_postmenopause: 'Late Postmenopause',
  induced_or_surgical: 'Induced or Surgical Menopause',
  // Legacy & mobile aliases (mirroring backend STRAW_STAGE_ALIASES)
  reproductive: 'Late Reproductive',
  late_reproductive: 'Late Reproductive',
  premenopause: 'Late Reproductive',
  perimenopause: 'Early Perimenopause',
  early_perimenopause: 'Early Perimenopause',
  late_perimenopause: 'Late Perimenopause',
  postmenopause: 'Early Postmenopause',
  postmenopausal: 'Early Postmenopause',
  postmenopause_early: 'Early Postmenopause',
  postmenopause_late: 'Late Postmenopause',
  surgical_menopause: 'Induced or Surgical Menopause',
  surgical: 'Induced or Surgical Menopause',
  induced_menopause: 'Induced or Surgical Menopause',
};

function formatLinkedClinician(name?: string | null): string {
  const cleaned = String(name || '').trim().replace(/^(?:dr\.?\s+)+/i, '').trim();
  return cleaned ? `Dr. ${cleaned}` : 'Not linked yet';
}

/** Resolves any stage key (canonical, legacy, or raw) to a patient-friendly label. */
export function formatStageLabel(stage?: string | null): string {
  const raw = String(stage || '').trim();
  if (!raw) return '—';
  if (STAGE_LABELS[raw]) return STAGE_LABELS[raw];
  const normalized = raw.toLowerCase().replace(/[\s-]+/g, '_');
  if (STAGE_LABELS[normalized]) return STAGE_LABELS[normalized];
  const translated = translateStage(normalized, 'patient');
  if (translated && translated !== normalized) return translated;
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const MyMenoCareView: React.FC<MyMenoCareViewProps> = ({
  initialTab = 'profile',
  onPersonalisationUpdated,
  onOpenReport,
}) => {
  const toast = useToast();
  const [profile, setProfile] = useState<PersonalisationProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabId>(initialTab);
  const [showSetupWizard, setShowSetupWizard] = useState(false);

  useEffect(() => {
    setActiveSettingsTab(initialTab);
  }, [initialTab]);

  // Form states
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameSavedMsg, setNameSavedMsg] = useState<string | null>(null);

  // Clinician pairing state
  const [practiceCodeInput, setPracticeCodeInput] = useState('');
  const [isLinkingDoctor, setIsLinkingDoctor] = useState(false);
  const [confirmUnlinkDoctor, setConfirmUnlinkDoctor] = useState(false);
  const [isUnlinkingDoctor, setIsUnlinkingDoctor] = useState(false);

  const [priorities, setPriorities] = useState<HealthPriorityCode[]>([]);
  const [priorityLimitMsg, setPriorityLimitMsg] = useState<string | null>(null);
  const [savingPriorities, setSavingPriorities] = useState(false);
  const [prioritiesSavedMsg, setPrioritiesSavedMsg] = useState<string | null>(null);

  // Phase 5: Appearance & Accessibility state
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>('light');
  const [accentPalette, setAccentPalette] = useState<AccentPalette>('sage');
  const [textScale, setTextScale] = useState<TextScale>('standard');
  const [displayDensity, setDisplayDensity] = useState<DisplayDensity>('comfortable');
  const [motionPref, setMotionPref] = useState<MotionPreference>('standard');
  const [expSettings, setExpSettings] = useState<ExperienceSettings>(DEFAULT_EXPERIENCE_SETTINGS);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const [p] = await Promise.all([api.getPersonalisation()]);
        if (!mounted) return;
        setProfile(p);
        setDisplayNameInput(p.preferred_display_name || '');
        setPriorities(p.health_priorities || []);
        setAppearanceMode(p.appearance_mode || 'light');
        setAccentPalette(p.accent_palette || 'sage');
        setTextScale(p.text_scale || 'standard');
        setDisplayDensity(p.display_density || 'comfortable');
        setMotionPref(p.motion_preference || 'standard');
        setExpSettings({ ...DEFAULT_EXPERIENCE_SETTINGS, ...(p.experience_settings || {}) });
      } catch (err: any) {
        if (mounted) {
          setErrorMsg(err?.message || 'Unable to load your personalisation settings.');
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setNameSavedMsg(null);
    setErrorMsg(null);
    try {
      const updated = await api.updatePersonalisation({
        preferred_display_name: displayNameInput.trim() || null,
      });
      setProfile(updated);
      setDisplayNameInput(updated.preferred_display_name || '');
      setNameSavedMsg('Saved');
      onPersonalisationUpdated?.(updated);
      setTimeout(() => setNameSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save display name.');
    } finally {
      setSavingName(false);
    }
  };

  const handleLinkDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = practiceCodeInput.trim().toUpperCase();
    if (!cleanCode) return;
    setIsLinkingDoctor(true);
    setErrorMsg(null);
    try {
      const res = await api.linkDoctor(cleanCode);
      setPracticeCodeInput('');
      setConfirmUnlinkDoctor(false);
      const updated = await api.getPersonalisation();
      setProfile(updated);
      onPersonalisationUpdated?.(updated);
      toast.success(
        'Clinician connected',
        res?.message || 'Your care record is now paired with your clinician.'
      );
    } catch (err: any) {
      const msg = err?.message || 'Could not connect with that practice code.';
      setErrorMsg(msg);
      toast.error('Could not connect clinician', msg);
    } finally {
      setIsLinkingDoctor(false);
    }
  };

  const handleUnlinkDoctor = async () => {
    setIsUnlinkingDoctor(true);
    setErrorMsg(null);
    try {
      await api.unlinkDoctor();
      setConfirmUnlinkDoctor(false);
      const updated = await api.getPersonalisation();
      setProfile(updated);
      onPersonalisationUpdated?.(updated);
      toast.info(
        'Clinician disconnected',
        'Access to your longitudinal health records has been revoked.'
      );
    } catch (err: any) {
      const msg = err?.message || 'Could not disconnect clinician right now.';
      setErrorMsg(msg);
      toast.error('Disconnect failed', msg);
    } finally {
      setIsUnlinkingDoctor(false);
    }
  };

  const handleTogglePriority = async (code: HealthPriorityCode) => {
    setPriorityLimitMsg(null);
    setPrioritiesSavedMsg(null);
    setErrorMsg(null);

    const exists = priorities.includes(code);
    if (!exists && priorities.length >= 3) {
      setPriorityLimitMsg('You can select up to three primary priorities. Remove one first to add another.');
      return;
    }

    const next = exists ? priorities.filter((p) => p !== code) : [...priorities, code];
    setPriorities(next);
    setSavingPriorities(true);
    try {
      const updated = await api.updatePersonalisation({ health_priorities: next });
      setProfile(updated);
      setPriorities(updated.health_priorities);
      setPrioritiesSavedMsg('Saved');
      onPersonalisationUpdated?.(updated);
      setTimeout(() => setPrioritiesSavedMsg(null), 2000);
    } catch (err: any) {
      setPriorities(priorities);
      setErrorMsg(err?.message || 'Could not update priorities.');
    } finally {
      setSavingPriorities(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="mc-studio-card p-6 animate-pulse h-36" />
        <div className="mc-studio-card p-6 animate-pulse h-64" />
      </div>
    );
  }

  if (showSetupWizard) {
    return (
      <OnboardingPersonalisationWizard
        initialExp={expSettings}
        initialAppearance={appearanceMode}
        initialAccent={accentPalette}
        initialTextScale={textScale}
        initialMotion={motionPref}
        onComplete={async () => {
          setShowSetupWizard(false);
          try {
            const p = await api.getPersonalisation();
            setProfile(p);
            setExpSettings({ ...DEFAULT_EXPERIENCE_SETTINGS, ...(p.experience_settings || {}) });
            onPersonalisationUpdated?.(p);
          } catch {
            // The wizard itself saved fine; only this screen's refresh failed — say so.
            toast.error(
              'Could not reload your saved settings',
              'Your choices were saved, but this screen could not refresh. Reload the page to see them.'
            );
          }
        }}
      />
    );
  }

  const persistVisualPatch = async (
    patch: Partial<{
      appearance_mode: AppearanceMode;
      accent_palette: AccentPalette;
      text_scale: TextScale;
      display_density: DisplayDensity;
      motion_preference: MotionPreference;
      experience_settings: ExperienceSettings;
    }>,
    options?: { suppressErrorToast?: boolean; transitionOrigin?: ThemeTransitionOrigin }
  ): Promise<boolean> => {
    const nextMode = patch.appearance_mode ?? appearanceMode;
    const nextPal = patch.accent_palette ?? accentPalette;
    const nextScale = patch.text_scale ?? textScale;
    const nextDensity = patch.display_density ?? displayDensity;
    const nextMotion = patch.motion_preference ?? motionPref;
    const nextExp = patch.experience_settings ?? expSettings;

    setErrorMsg(null);
    setAppearanceMode(nextMode);
    setAccentPalette(nextPal);
    setTextScale(nextScale);
    setDisplayDensity(nextDensity);
    setMotionPref(nextMotion);
    setExpSettings(nextExp);

    const visualPayload = {
      appearance_mode: nextMode,
      accent_palette: nextPal,
      text_scale: nextScale,
      display_density: nextDensity,
      motion_preference: nextMotion,
      experience_settings: nextExp,
    };
    if (patch.appearance_mode !== undefined || patch.accent_palette !== undefined) {
      applyVisualPreferencesWithWipe(visualPayload, options?.transitionOrigin);
    } else {
      applyVisualPreferences(visualPayload);
    }

    try {
      const updated = await api.updatePersonalisation({
        appearance_mode: nextMode,
        accent_palette: nextPal,
        text_scale: nextScale,
        display_density: nextDensity,
        motion_preference: nextMotion,
        experience_settings: nextExp,
      });
      setProfile(updated);
      onPersonalisationUpdated?.(updated);
      return true;
    } catch (err: any) {
      // Keep the optimistic visual update on this device, but surface the failure honestly.
      setErrorMsg(
        err?.message ||
          'This appearance change could not be saved to your account.'
      );
      if (!options?.suppressErrorToast) {
        toast.error(
          'Change not saved to your account',
          'It is applied on this device for now and may reset when you sign in again.'
        );
      }
      return false;
    }
  };

  return (
    <SettingsShell
      title="Settings"
      subtitle="Manage your profile, reminders, and how MenoCare looks."
      roleBadge="Private Patient Space"
      roleIcon={<Lock className="w-3.5 h-3.5" aria-hidden="true" />}
      sections={[
        { id: 'profile', label: 'Profile', description: 'Identity & priorities', icon: User },
        { id: 'notifications', label: 'Notifications', description: 'Reminders & quiet hours', icon: Bell },
        { id: 'appearance', label: 'Appearance', description: 'Theme, palette & nav', icon: Palette },
      ]}
      activeSection={activeSettingsTab}
      onSelectSection={(id) => setActiveSettingsTab(id as SettingsTabId)}
    >
      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-[12.5px] font-medium bg-[var(--blush-fill)] border-[var(--urgent-border)] text-[var(--blush-text)]"
        >
          {errorMsg}
        </div>
      )}

      {activeSettingsTab === 'profile' && (
        <>
          <SettingsCard
            title="Profile & Care Details"
            description="Your account summary and how MenoCare greets you."
            icon={<User className="w-4 h-4" aria-hidden="true" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-[12.5px]">
              <div className="p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Account Name</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {profile?.full_name || '—'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Email</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {profile?.email || '—'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Menopause Stage</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {formatStageLabel(profile?.straw_stage)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--accent-wash)] border border-[var(--accent-border)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Care Team</span>
                <span className="font-semibold text-[var(--primary)] mt-0.5 block truncate">
                  {formatLinkedClinician(profile?.linked_doctor_name)}
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveDisplayName} className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
              <div className="flex-1 max-w-md">
                <label htmlFor="preferred-display-name" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  Preferred Display Name
                </label>
                <input
                  id="preferred-display-name"
                  type="text"
                  maxLength={80}
                  placeholder={profile?.full_name?.split(' ')[0] || 'How should we greet you?…'}
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                />
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  disabled={savingName}
                  className="mc-press h-11 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold transition-colors disabled:opacity-55 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  {savingName ? 'Saving…' : 'Save Name'}
                </button>
                {nameSavedMsg && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--primary)]">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    {nameSavedMsg}
                  </span>
                )}
              </div>
            </form>
          </SettingsCard>

          <SettingsCard
            title="Clinician Pairing"
            description="Connect your health record to your healthcare provider using their practice code, or revoke access anytime."
            icon={<Stethoscope className="w-4 h-4" aria-hidden="true" />}
          >
            {profile?.linked_doctor_name ? (
              <div className="p-4 rounded-xl bg-[var(--accent-wash)] border border-[var(--accent-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[11px] font-semibold text-[var(--primary)]">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>Connected</span>
                    </span>
                    <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                      {formatLinkedClinician(profile.linked_doctor_name)}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Authorized to review your longitudinal symptom trends, verified labs, and shared visit summaries.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  {confirmUnlinkDoctor ? (
                    <>
                      <button
                        type="button"
                        disabled={isUnlinkingDoctor}
                        onClick={() => setConfirmUnlinkDoctor(false)}
                        className="min-h-[40px] px-3.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[12px] font-semibold transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isUnlinkingDoctor}
                        onClick={handleUnlinkDoctor}
                        className="mc-press min-h-[40px] px-4 rounded-full border border-[var(--urgent-border)] bg-[var(--blush-fill)] text-[var(--blush-text)] text-[12px] font-semibold transition-colors disabled:opacity-55 cursor-pointer"
                      >
                        {isUnlinkingDoctor ? 'Disconnecting…' : 'Confirm Disconnect'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlinkDoctor(true)}
                      className="mc-press min-h-[40px] px-4 rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] hover:bg-[var(--blush-fill)] hover:border-[var(--urgent-border)] text-[var(--text-secondary)] hover:text-[var(--blush-text)] text-[12px] font-semibold transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    >
                      Disconnect Clinician
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleLinkDoctor} className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1 max-w-md">
                    <label
                      htmlFor="clinician-practice-code"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Clinician Practice Code
                    </label>
                    <input
                      id="clinician-practice-code"
                      type="text"
                      spellCheck={false}
                      maxLength={40}
                      placeholder="e.g. DR-SHARMA-91A"
                      value={practiceCodeInput}
                      onChange={(e) => setPracticeCodeInput(e.target.value.toUpperCase())}
                      className="w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13.5px] font-mono tracking-wider text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLinkingDoctor || !practiceCodeInput.trim()}
                    className="mc-press h-11 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold transition-colors disabled:opacity-55 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                  >
                    {isLinkingDoctor ? 'Connecting…' : 'Connect Clinician'}
                  </button>
                </div>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Ask your doctor for their MenoCare practice code. Personal journal notes remain private unless you explicitly share them.
                </p>
              </form>
            )}
          </SettingsCard>

          <SettingsCard
            title="Health Priorities"
            description="Select up to 3 areas to spotlight on your dashboard and weekly reflections."
            icon={<Heart className="w-4 h-4" aria-hidden="true" />}
            headerAction={
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-[var(--surface-tint)] border border-[var(--border-hairline)] text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {priorities.length} / 3
                </span>
                {prioritiesSavedMsg && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--primary)]">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    {prioritiesSavedMsg}
                  </span>
                )}
              </div>
            }
          >
            {priorityLimitMsg && (
              <div
                role="status"
                className="p-3 rounded-xl border text-[12px] font-medium bg-[var(--butter-fill)] border-[var(--caution-border)] text-[var(--butter-text)]"
              >
                {priorityLimitMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {HEALTH_PRIORITY_OPTIONS.map((opt) => {
                const selected = priorities.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    disabled={savingPriorities}
                    aria-pressed={selected}
                    onClick={() => handleTogglePriority(opt.code)}
                    className={`text-left p-3.5 rounded-xl border transition-[background-color,border-color] duration-150 min-h-[54px] flex items-center justify-between gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                      selected
                        ? 'bg-[var(--accent-soft)] border-[var(--primary)]'
                        : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                      {opt.label}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                        selected
                          ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                          : 'bg-[var(--card-bg)] border-[var(--border-strong)]'
                      }`}
                      aria-hidden="true"
                    >
                      {selected && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </SettingsCard>
        </>
      )}

      {activeSettingsTab === 'notifications' && (
        <NotificationCentrePanel
          profile={profile}
          expSettings={expSettings}
          onChangeExp={setExpSettings}
          onUpdated={(updated) => {
            setProfile(updated);
            onPersonalisationUpdated?.(updated);
          }}
        />
      )}

      {activeSettingsTab === 'appearance' && (
        <AppearanceSettingsPanel
          appearanceMode={appearanceMode}
          accentPalette={accentPalette}
          textScale={textScale}
          motionPref={motionPref}
          fontFamily={expSettings.font_family || 'default'}
          layoutSize={expSettings.layout_size || 'medium'}
          navLayout={expSettings.nav_layout || 'vertical'}
          sidebarMode={expSettings.sidebar_mode || 'expanded'}
          showExtendedTypography
          showNavigationControls
          onChangeAppearance={(mode, event) =>
            persistVisualPatch({ appearance_mode: mode }, { transitionOrigin: event })
          }
          onChangePalette={(pal, event) =>
            persistVisualPatch({ accent_palette: pal }, { transitionOrigin: event })
          }
          onChangeTextScale={(scale) => persistVisualPatch({ text_scale: scale })}
          onChangeMotion={(motion) => persistVisualPatch({ motion_preference: motion })}
          onChangeFontFamily={(font) =>
            persistVisualPatch({ experience_settings: { ...expSettings, font_family: font } })
          }
          onChangeLayoutSize={(size) =>
            persistVisualPatch({ experience_settings: { ...expSettings, layout_size: size } })
          }
          onChangeNavLayout={(layout) =>
            persistVisualPatch({ experience_settings: { ...expSettings, nav_layout: layout } })
          }
          onChangeSidebarMode={(mode) =>
            persistVisualPatch({
              experience_settings: {
                ...expSettings,
                sidebar_mode: mode,
                sidebar_collapsed: mode === 'compact',
              },
            })
          }
          onRestoreDefaults={async () => {
            const resetExp: ExperienceSettings = {
              ...expSettings,
              font_family: 'default',
              layout_size: 'medium',
              line_spacing: 'standard',
              reading_width: 'standard',
              focus_reading_mode: false,
              high_contrast: false,
              reduced_color_intensity: false,
              colorblind_palette: false,
              larger_chart_labels: false,
              clearer_focus_borders: false,
              larger_controls: false,
              simplify_experience: false,
              nav_layout: 'vertical',
              sidebar_mode: 'expanded',
              sidebar_collapsed: false,
            };
            const saved = await persistVisualPatch(
              {
                ...DEFAULT_VISUAL_PREFERENCES,
                experience_settings: resetExp,
              },
              { suppressErrorToast: true }
            );
            if (saved) {
              toast.success('Defaults restored', 'Theme, palette, and workspace layout reset.');
            } else {
              toast.error(
                'Defaults not saved to your account',
                'Default appearance is applied on this device only. Please try again.'
              );
            }
          }}
        />
      )}
    </SettingsShell>
  );
};
