import React, { useState, useEffect } from 'react';
import {
  User,
  Heart,
  Target,
  SlidersHorizontal,
  Check,
  Plus,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowDown,
  Lock,
  Palette,
  Bell,
  ShieldCheck,
  RotateCcw,
  Stethoscope,
} from 'lucide-react';
import {
  NotificationCentrePanel,
  AdaptiveDensityAndAnalyticsPanel,
} from './ExperienceNotificationsAndHealth';
import { PrivacyAndLearningPanel } from './ExperiencePrivacyAndLearning';
import { OnboardingPersonalisationWizard } from './OnboardingPersonalisationWizard';
import { api } from '../../api/client';
import {
  applyVisualPreferences,
  DEFAULT_VISUAL_PREFERENCES,
} from '../../utils/themeManager';
import { SettingsShell, SettingsCard } from '../shared/settings/SettingsShell';
import { AppearanceSettingsPanel } from '../shared/settings/AppearanceSettingsPanel';
import { useToast } from '../shared';
import { translateStage } from '../../utils/terminology';
import type {
  PersonalisationProfile,
  PersonalGoal,
  HealthPriorityCode,
  ExplanationStyle,
  DashboardSectionKey,
  SecondarySectionKey,
  SupportedLanguage,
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
  SUGGESTED_PERSONAL_GOALS,
  DASHBOARD_SECTION_LABELS,
  SECONDARY_SECTION_KEYS,
  DEFAULT_DASHBOARD_SECTION_ORDER,
} from '../../types/personalisation';

export type SettingsTabId = 'profile' | 'goals' | 'preferences' | 'notifications' | 'privacy_learning' | 'appearance';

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
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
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

  // Goal form
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalDescription, setNewGoalDescription] = useState('');
  const [newGoalReviewDate, setNewGoalReviewDate] = useState('');
  const [isCreatingGoal, setIsCreatingGoal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editReviewDate, setEditReviewDate] = useState('');

  // Preferences form
  const [explanationStyle, setExplanationStyle] = useState<ExplanationStyle>('concise');
  const [defaultPeriod, setDefaultPeriod] = useState<7 | 30 | 60 | 90>(30);
  const [sectionOrder, setSectionOrder] = useState<DashboardSectionKey[]>([]);
  const [hiddenSecondary, setHiddenSecondary] = useState<SecondarySectionKey[]>([]);
  const [weeklyReflectionsEnabled, setWeeklyReflectionsEnabled] = useState<boolean>(true);
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsSavedMsg, setPrefsSavedMsg] = useState<string | null>(null);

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
        const [p, g] = await Promise.all([
          api.getPersonalisation(),
          api.listPersonalGoals(),
        ]);
        if (!mounted) return;
        setProfile(p);
        setDisplayNameInput(p.preferred_display_name || '');
        setPriorities(p.health_priorities || []);
        setExplanationStyle(p.explanation_style || 'concise');
        setDefaultPeriod(p.default_reporting_period || 30);
        setSectionOrder(p.dashboard_section_order || []);
        setHiddenSecondary(p.hidden_secondary_sections || []);
        setWeeklyReflectionsEnabled(p.weekly_reflections_enabled ?? true);
        setLanguage(p.language || 'en');
        setAppearanceMode(p.appearance_mode || 'light');
        setAccentPalette(p.accent_palette || 'sage');
        setTextScale(p.text_scale || 'standard');
        setDisplayDensity(p.display_density || 'comfortable');
        setMotionPref(p.motion_preference || 'standard');
        setExpSettings({ ...DEFAULT_EXPERIENCE_SETTINGS, ...(p.experience_settings || {}) });
        setGoals(g || []);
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

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) return;
    setIsCreatingGoal(true);
    setErrorMsg(null);
    try {
      const created = await api.createPersonalGoal({
        title: newGoalTitle.trim(),
        description: newGoalDescription.trim() || null,
        review_date: newGoalReviewDate || null,
      });
      setGoals((prev) => [created, ...prev]);
      setNewGoalTitle('');
      setNewGoalDescription('');
      setNewGoalReviewDate('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create goal.');
    } finally {
      setIsCreatingGoal(false);
    }
  };

  const handleAddSuggestedGoal = async (title: string, description: string) => {
    setErrorMsg(null);
    try {
      const created = await api.createPersonalGoal({ title, description });
      setGoals((prev) => [created, ...prev]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not add suggested goal.');
    }
  };

  const handleToggleGoalStatus = async (goal: PersonalGoal) => {
    setErrorMsg(null);
    const nextStatus = goal.status === 'active' ? 'completed' : 'active';
    try {
      const updated = await api.updatePersonalGoal(goal.id, { status: nextStatus });
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? updated : g)));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update goal status.');
    }
  };

  const handleStartEditGoal = (goal: PersonalGoal) => {
    setEditingGoalId(goal.id);
    setEditTitle(goal.title);
    setEditDescription(goal.description || '');
    setEditReviewDate(goal.review_date || '');
  };

  const handleSaveEditGoal = async (goalId: string) => {
    if (!editTitle.trim()) return;
    setErrorMsg(null);
    try {
      const updated = await api.updatePersonalGoal(goalId, {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        review_date: editReviewDate || null,
        clear_review_date: !editReviewDate,
      });
      setGoals((prev) => prev.map((g) => (g.id === goalId ? updated : g)));
      setEditingGoalId(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save goal changes.');
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    setErrorMsg(null);
    try {
      await api.deletePersonalGoal(goalId);
      setGoals((prev) => prev.filter((g) => g.id !== goalId));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete goal.');
    }
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sectionOrder.length) return;
    const next = [...sectionOrder];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setSectionOrder(next);
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPrefsSavedMsg(null);
    setErrorMsg(null);
    try {
      const updated = await api.updatePersonalisation({
        explanation_style: explanationStyle,
        default_reporting_period: defaultPeriod,
        dashboard_section_order: sectionOrder,
        hidden_secondary_sections: hiddenSecondary,
        weekly_reflections_enabled: weeklyReflectionsEnabled,
        experience_settings: expSettings,
        language,
      });
      setProfile(updated);
      setPrefsSavedMsg('Preferences saved');
      onPersonalisationUpdated?.(updated);
      setTimeout(() => setPrefsSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save preferences.');
    } finally {
      setSavingPrefs(false);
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

  const activeGoals = goals.filter((g) => g.status === 'active');
  const completedGoals = goals.filter((g) => g.status === 'completed');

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
    options?: { suppressErrorToast?: boolean }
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

    applyVisualPreferences({
      appearance_mode: nextMode,
      accent_palette: nextPal,
      text_scale: nextScale,
      display_density: nextDensity,
      motion_preference: nextMotion,
      experience_settings: nextExp,
    });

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
      subtitle="Personalise your care priorities, visual appearance, workspace layout, and reminders."
      roleBadge="Private Patient Space"
      roleIcon={<Lock className="w-3.5 h-3.5" aria-hidden="true" />}
      sections={[
        { id: 'profile', label: 'Profile', description: 'Identity & priorities', icon: User, group: 'Account' },
        { id: 'notifications', label: 'Notifications', description: 'Reminders & quiet hours', icon: Bell, group: 'Account' },
        { id: 'appearance', label: 'Appearance', description: 'Theme, palette & nav', icon: Palette, group: 'Display' },
        { id: 'preferences', label: 'Reading & Layout', description: 'Detail & section order', icon: SlidersHorizontal, group: 'Display' },
        { id: 'goals', label: 'Personal Goals', description: 'Self-paced intentions', icon: Target, group: 'Care & Privacy' },
        { id: 'privacy_learning', label: 'Privacy & Guides', description: 'Consent & learning', icon: ShieldCheck, group: 'Care & Privacy' },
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

      {activeSettingsTab === 'goals' && (
        <SettingsCard
          title="Personal Goals"
          description="Keep gentle, personal intentions at your own pace — no scores or reminders that pressure you."
          icon={<Target className="w-4 h-4" aria-hidden="true" />}
        >
          {/* Suggested Goals */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
              <Target className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Suggested starting goals</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {SUGGESTED_PERSONAL_GOALS.map((sug) => {
                const alreadyAdded = goals.some(
                  (g) => g.title.toLowerCase() === sug.title.toLowerCase()
                );
                return (
                  <div
                    key={sug.title}
                    className="p-3.5 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {sug.title}
                      </div>
                      <p className="text-[11.5px] text-[var(--text-secondary)] mt-1 leading-snug">
                        {sug.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddSuggestedGoal(sug.title, sug.description)}
                      className="mc-press self-start min-h-[40px] px-3 py-2 rounded-full bg-[var(--card-bg)] hover:bg-[var(--accent-wash)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--primary)] disabled:opacity-50 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>{alreadyAdded ? 'Added' : 'Add goal'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Create Goal Form */}
          <form
            onSubmit={handleCreateGoal}
            className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-3.5"
          >
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">
              Create a personal goal
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label htmlFor="goal-title" className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                  Goal title
                </label>
                <input
                  id="goal-title"
                  type="text"
                  required
                  maxLength={160}
                  placeholder="e.g. Wind down 30 minutes before bed"
                  value={newGoalTitle}
                  onChange={(e) => setNewGoalTitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="goal-description" className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                  Notes (optional)
                </label>
                <input
                  id="goal-description"
                  type="text"
                  maxLength={1000}
                  placeholder="Optional context or what helps"
                  value={newGoalDescription}
                  onChange={(e) => setNewGoalDescription(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="goal-review-date" className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                  Review date (optional)
                </label>
                <input
                  id="goal-review-date"
                  type="date"
                  value={newGoalReviewDate}
                  onChange={(e) => setNewGoalReviewDate(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isCreatingGoal || !newGoalTitle.trim()}
                className="mc-press h-10 px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isCreatingGoal ? 'Adding…' : 'Add Goal'}</span>
              </button>
            </div>
          </form>

          {/* Active & Completed Goals */}
          {goals.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              You do not have any personal goals yet. Add one above or pick a suggested goal to get started.
            </div>
          ) : (
            <div className="space-y-5">
              {activeGoals.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-[11.5px] font-semibold text-[var(--text-muted)] uppercase tracking-wider tabular-nums">
                    Active Goals ({activeGoals.length})
                  </h3>
                  <div className="space-y-2.5">
                    {activeGoals.map((goal) => (
                      <div
                        key={goal.id}
                        className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-2.5"
                      >
                        {editingGoalId === goal.id ? (
                          <div className="space-y-2.5">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full h-10 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <input
                                type="text"
                                placeholder="Optional description"
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                className="w-full h-10 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              />
                              <input
                                type="date"
                                value={editReviewDate}
                                onChange={(e) => setEditReviewDate(e.target.value)}
                                className="w-full h-10 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingGoalId(null)}
                                className="mc-press min-h-[40px] px-4 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditGoal(goal.id)}
                                className="mc-press min-h-[40px] px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                                {goal.title}
                              </div>
                              {goal.description && (
                                <p className="text-[12.5px] text-[var(--text-secondary)]">
                                  {goal.description}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-[var(--text-muted)] tabular-nums pt-0.5">
                                <span>Created {goal.created_at.slice(0, 10)}</span>
                                {goal.review_date && <span>Review by {goal.review_date}</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleGoalStatus(goal)}
                                className="mc-press min-h-[40px] px-3.5 rounded-full bg-[var(--accent-soft)] hover:bg-[var(--accent-wash)] text-[var(--primary)] border border-[var(--accent-border)] text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Mark done</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditGoal(goal)}
                                aria-label={`Edit goal ${goal.title}`}
                                className="mc-press min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGoal(goal.id)}
                                aria-label={`Delete goal ${goal.title}`}
                                className="mc-press min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] hover:bg-[var(--blush-fill)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--status-error)] flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {completedGoals.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <h3 className="text-[11.5px] font-semibold text-[var(--text-muted)] uppercase tracking-wider tabular-nums">
                    Completed ({completedGoals.length})
                  </h3>
                  <div className="space-y-2">
                    {completedGoals.map((goal) => (
                      <div
                        key={goal.id}
                        className="p-3.5 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--text-secondary)] line-through">
                            {goal.title}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                            Created {goal.created_at.slice(0, 10)}
                            {goal.completed_at ? ` · Completed ${goal.completed_at.slice(0, 10)}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleGoalStatus(goal)}
                            className="mc-press min-h-[40px] px-3 py-2 rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[11.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>Reopen</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGoal(goal.id)}
                            aria-label={`Delete goal ${goal.title}`}
                            className="mc-press min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] hover:bg-[var(--blush-fill)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--status-error)] flex items-center justify-center transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SettingsCard>
      )}

      {activeSettingsTab === 'preferences' && (
        <SettingsCard
          title="Reading & Layout"
          description="Tailor how summaries are explained, your default time window, and saved layout preferences."
          icon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
        >
          <form onSubmit={handleSavePreferences} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Explanation style */}
              <div className="space-y-2">
                <span className="block text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Preferred explanation style
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: 'concise', label: 'Concise', hint: 'Short, scannable notes' },
                      { value: 'detailed', label: 'Detailed', hint: 'More context & detail' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={explanationStyle === opt.value}
                      onClick={() => setExplanationStyle(opt.value)}
                      className={`mc-press p-3 rounded-2xl border text-left transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                        explanationStyle === opt.value
                          ? 'bg-[var(--accent-soft)] border-[var(--primary)]'
                          : 'bg-[var(--surface-tint)] border-[var(--border-hairline)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">{opt.label}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{opt.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Default reporting period */}
              <div className="space-y-2">
                <span className="block text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Default reporting period
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {([7, 30, 60, 90] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={defaultPeriod === days}
                      onClick={() => setDefaultPeriod(days)}
                      className={`mc-press h-10 rounded-full border text-xs font-semibold tabular-nums transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                        defaultPeriod === days
                          ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                          : 'bg-[var(--surface-tint)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {days} days
                    </button>
                  ))}
                </div>
              </div>

              {/* Supported language */}
              <div className="space-y-2">
                <label htmlFor="language-select" className="block text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Language
                </label>
                <select
                  id="language-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  <option value="en">English (Supported)</option>
                </select>
                <p className="text-[11.5px] text-[var(--text-secondary)]">
                  Only English is currently supported across MenoCare.
                </p>
              </div>
            </div>

            {/* Personalised secondary dashboard section ordering & visibility */}
            <div className="space-y-3 pt-1 border-t border-[var(--border-hairline)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3">
                <div>
                  <span className="text-[13px] font-semibold text-[var(--text-primary)] block">
                    Secondary Overview sections
                  </span>
                  <span className="text-[11.5px] text-[var(--text-secondary)]">
                    Fixed essential sections (Greeting, Current Health Status, Health Observations, Next Steps) always stay at the top.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSectionOrder([...DEFAULT_DASHBOARD_SECTION_ORDER]);
                    setHiddenSecondary([]);
                  }}
                  className="mc-press min-h-[40px] px-3 py-2 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset to default</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sectionOrder
                  .filter((key): key is SecondarySectionKey =>
                    SECONDARY_SECTION_KEYS.includes(key as SecondarySectionKey)
                  )
                  .map((key, idx, arr) => {
                    const fullIdx = sectionOrder.indexOf(key);
                    const isHidden = hiddenSecondary.includes(key);
                    return (
                      <div
                        key={key}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-tint)] ${
                          isHidden ? 'opacity-70' : ''
                        }`}
                      >
                        <label className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--text-primary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!isHidden}
                            onChange={() =>
                              setHiddenSecondary((prev) =>
                                prev.includes(key)
                                  ? prev.filter((k) => k !== key)
                                  : [...prev, key]
                              )
                            }
                            className="rounded border-[var(--border-subtle)] text-[var(--primary)]"
                          />
                          <span>{DASHBOARD_SECTION_LABELS[key] || key}</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSection(fullIdx, -1)}
                            aria-label={`Move ${DASHBOARD_SECTION_LABELS[key]} up`}
                            className="mc-press min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === arr.length - 1}
                            onClick={() => moveSection(fullIdx, 1)}
                            aria-label={`Move ${DASHBOARD_SECTION_LABELS[key]} down`}
                            className="mc-press min-w-[40px] min-h-[40px] rounded-full bg-[var(--card-bg)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Weekly reflection preference (Phase 3) */}
            <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] cursor-pointer">
              <input
                type="checkbox"
                checked={weeklyReflectionsEnabled}
                onChange={(e) => setWeeklyReflectionsEnabled(e.target.checked)}
                className="rounded border-[var(--border-subtle)] text-[var(--primary)]"
              />
              <div>
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)] block">
                  Show weekly personal reflections in My Health Journey
                </span>
                <span className="text-[11.5px] text-[var(--text-secondary)]">
                  Optional weekly summaries grounded in your recorded check-ins.
                </span>
              </div>
            </label>

            <AdaptiveDensityAndAnalyticsPanel
              expSettings={expSettings}
              onChangeExp={setExpSettings}
            />

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={savingPrefs}
                className="mc-press h-11 px-6 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold transition-colors disabled:opacity-50 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
              >
                {savingPrefs ? 'Saving…' : 'Save Preferences'}
              </button>
              {prefsSavedMsg && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {prefsSavedMsg}
                </span>
              )}
            </div>
          </form>
        </SettingsCard>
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

      {activeSettingsTab === 'privacy_learning' && (
        <PrivacyAndLearningPanel
          profile={profile}
          expSettings={expSettings}
          onChangeExp={setExpSettings}
          onUpdated={(updated) => {
            setProfile(updated);
            onPersonalisationUpdated?.(updated);
          }}
          onOpenReport={onOpenReport}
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
          onChangeAppearance={(mode) => persistVisualPatch({ appearance_mode: mode })}
          onChangePalette={(pal) => persistVisualPatch({ accent_palette: pal })}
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
