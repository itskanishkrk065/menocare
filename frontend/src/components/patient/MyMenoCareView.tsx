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
  Sparkles,
  RotateCcw,
  Palette,
  Bell,
} from 'lucide-react';
import {
  NotificationCentrePanel,
  AdaptiveDensityAndAnalyticsPanel,
} from './ExperienceNotificationsAndHealth';
import { PrivacyAndLearningPanel } from './ExperiencePrivacyAndLearning';
import { OnboardingPersonalisationWizard } from './OnboardingPersonalisationWizard';
import { api } from '../../api/client';
import { OVERVIEW_COLORS } from '../../theme/overviewTokens';
import { OFFICIAL_PALETTES } from '../../theme/palettes';
import {
  applyVisualPreferences,
  DEFAULT_VISUAL_PREFERENCES,
} from '../../utils/themeManager';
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

interface MyMenoCareViewProps {
  onPersonalisationUpdated?: (profile: PersonalisationProfile) => void;
  onOpenReport?: () => void;
}

const STAGE_LABELS: Record<string, string> = {
  reproductive_late: 'Late Reproductive',
  early_transition: 'Early Perimenopause',
  late_transition: 'Late Perimenopause',
  postmenopause_early: 'Early Postmenopause',
  postmenopause_late: 'Postmenopause',
  surgical_menopause: 'Surgical Menopause',
};

export const MyMenoCareView: React.FC<MyMenoCareViewProps> = ({
  onPersonalisationUpdated,
  onOpenReport,
}) => {
  const [profile, setProfile] = useState<PersonalisationProfile | null>(null);
  const [goals, setGoals] = useState<PersonalGoal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeSettingsTab, setActiveSettingsTab] = useState<
    'profile' | 'goals' | 'preferences' | 'notifications' | 'privacy_learning' | 'appearance'
  >('profile');
  const [showSetupWizard, setShowSetupWizard] = useState(false);

  // Form states
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameSavedMsg, setNameSavedMsg] = useState<string | null>(null);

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
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [appearanceSavedMsg, setAppearanceSavedMsg] = useState<string | null>(null);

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
        <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] animate-pulse h-36" />
        <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] animate-pulse h-64" />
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
            // non-blocking
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Page Intro + Privacy Notice */}
      <div
        className="rounded-2xl p-5 border border-[var(--card-border)] flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{
          background: 'var(--status-improving-bg)',
          boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)',
        }}
      >
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
            My MenoCare
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Shape MenoCare around what matters most to you — your health priorities, personal goals, and reading preferences.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSetupWizard(true)}
            className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {expSettings.onboarding_setup_status === 'skipped'
                ? 'Resume Setup Wizard'
                : 'Setup Wizard'}
            </span>
          </button>
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
            <Lock className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>Private to you — not shared automatically with clinicians</span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-xs font-medium"
          style={{
            backgroundColor: OVERVIEW_COLORS.blushFill,
            borderColor: '#EBC2B7',
            color: OVERVIEW_COLORS.blushText,
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Organized Settings Sub-navigation */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="My MenoCare sections"
      >
        {(
          [
            { id: 'profile', label: 'Profile & Priorities', icon: User },
            { id: 'goals', label: `My Goals (${activeGoals.length})`, icon: Target },
            { id: 'preferences', label: 'Health & Dashboard', icon: SlidersHorizontal },
            { id: 'notifications', label: 'Notifications', icon: Bell },
            { id: 'privacy_learning', label: 'Privacy & Learning', icon: Lock },
            { id: 'appearance', label: 'Appearance & Accessibility', icon: Palette },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSettingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSettingsTab(tab.id)}
              className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-sage-dark'
                  : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeSettingsTab === 'profile' && (
        <>
      {/* 1. My Profile */}
      <section
        aria-label="My Profile"
        className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)]">
            <User className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              My Profile
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Your account details and how you would like MenoCare to greet you.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
            <span className="text-[11px] text-[var(--text-secondary)] block">Account Name</span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">
              {profile?.full_name || '—'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
            <span className="text-[11px] text-[var(--text-secondary)] block">Email</span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
              {profile?.email || '—'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
            <span className="text-[11px] text-[var(--text-secondary)] block">Menopause Stage</span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">
              {(profile?.straw_stage && STAGE_LABELS[profile.straw_stage]) || profile?.straw_stage || '—'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
            <span className="text-[11px] text-[var(--text-secondary)] block">Care Team</span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">
              {profile?.linked_doctor_name
                ? /^dr\.?\s/i.test(profile.linked_doctor_name.trim())
                  ? profile.linked_doctor_name.trim()
                  : `Dr. ${profile.linked_doctor_name.trim()}`
                : 'Not linked yet'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveDisplayName} className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
          <div className="flex-1 max-w-md">
            <label htmlFor="preferred-display-name" className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
              Preferred display name
            </label>
            <input
              id="preferred-display-name"
              type="text"
              maxLength={80}
              placeholder={profile?.full_name?.split(' ')[0] || 'How should we greet you?'}
              value={displayNameInput}
              onChange={(e) => setDisplayNameInput(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              disabled={savingName}
              className="h-11 px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {savingName ? 'Saving...' : 'Save Name'}
            </button>
            {nameSavedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {nameSavedMsg}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* 2. My Health Priorities */}
      <section
        aria-label="My Health Priorities"
        className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)]">
              <Heart className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                My Health Priorities
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose up to three areas you want to focus on right now. These are personal preferences, not diagnoses.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1 rounded-full bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] tabular-nums">
              {priorities.length} of 3 selected
            </span>
            {prioritiesSavedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {prioritiesSavedMsg}
              </span>
            )}
          </div>
        </div>

        {priorities.length === 0 && (
          <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
            No priorities selected yet. Tap up to three symptom areas below that feel most important to you right now — you can change them at any time.
          </div>
        )}

        {priorityLimitMsg && (
          <div
            role="status"
            className="p-3 rounded-xl border text-xs font-medium"
            style={{
              backgroundColor: OVERVIEW_COLORS.sandFill,
              borderColor: OVERVIEW_COLORS.cardBorder,
              color: OVERVIEW_COLORS.textPrimary,
            }}
          >
            {priorityLimitMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {HEALTH_PRIORITY_OPTIONS.map((opt) => {
            const selected = priorities.includes(opt.code);
            return (
              <button
                key={opt.code}
                type="button"
                disabled={savingPriorities}
                aria-pressed={selected}
                onClick={() => handleTogglePriority(opt.code)}
                className={`text-left p-3.5 rounded-xl border transition-all min-h-[88px] flex flex-col justify-between ${
                  selected
                    ? 'bg-[#E4EFE6] border-[#78A684] shadow-warm-sm'
                    : 'bg-[var(--surface-secondary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {opt.label}
                  </span>
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      selected
                        ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--text-on-accent)]'
                        : 'bg-[var(--card-bg)] border-[var(--card-border)]'
                    }`}
                    aria-hidden="true"
                  >
                    {selected && <Check className="w-3 h-3" />}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-snug">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>
        </>
      )}

      {activeSettingsTab === 'goals' && (
      <section
        aria-label="My Goals"
        className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-5"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)]">
            <Target className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              My Goals
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Keep gentle, personal intentions at your own pace — no scores or reminders that pressure you.
            </p>
          </div>
        </div>

        {/* Suggested Goals */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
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
                  className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {sug.title}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                      {sug.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => handleAddSuggestedGoal(sug.title, sug.description)}
                    className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] hover:underline disabled:opacity-50 disabled:no-underline min-h-[32px]"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>{alreadyAdded ? 'Added to your goals' : 'Add goal'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Create Goal Form */}
        <form onSubmit={handleCreateGoal} className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-3">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            Create a personal goal
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label htmlFor="goal-title" className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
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
                className="w-full h-11 px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="md:col-span-4">
              <label htmlFor="goal-description" className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Notes (optional)
              </label>
              <input
                id="goal-description"
                type="text"
                maxLength={1000}
                placeholder="Optional context or what helps"
                value={newGoalDescription}
                onChange={(e) => setNewGoalDescription(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="goal-review-date" className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Review date (optional)
              </label>
              <input
                id="goal-review-date"
                type="date"
                value={newGoalReviewDate}
                onChange={(e) => setNewGoalReviewDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isCreatingGoal || !newGoalTitle.trim()}
              className="h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isCreatingGoal ? 'Adding...' : 'Add Goal'}</span>
            </button>
          </div>
        </form>

        {/* Active & Completed Goals */}
        {goals.length === 0 ? (
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-dashed border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
            You do not have any personal goals yet. Add one above or pick a suggested goal to get started.
          </div>
        ) : (
          <div className="space-y-4">
            {activeGoals.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                  Active Goals ({activeGoals.length})
                </h3>
                <div className="space-y-2">
                  {activeGoals.map((goal) => (
                    <div
                      key={goal.id}
                      className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] space-y-2"
                    >
                      {editingGoalId === goal.id ? (
                        <div className="space-y-2.5">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Optional description"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="w-full h-10 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                            />
                            <input
                              type="date"
                              value={editReviewDate}
                              onChange={(e) => setEditReviewDate(e.target.value)}
                              className="w-full h-10 px-3 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingGoalId(null)}
                              className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-secondary)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditGoal(goal.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-sm font-semibold text-[var(--text-primary)]">
                              {goal.title}
                            </div>
                            {goal.description && (
                              <p className="text-xs text-[var(--text-secondary)]">
                                {goal.description}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)] pt-0.5">
                              <span>Created {goal.created_at.slice(0, 10)}</span>
                              {goal.review_date && <span>Review by {goal.review_date}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleGoalStatus(goal)}
                              className="h-9 px-3 rounded-xl bg-[#E4EFE6] text-[#264A30] border border-[#C7DFCD] text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Mark done</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEditGoal(goal)}
                              aria-label={`Edit goal ${goal.title}`}
                              className="h-9 w-9 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGoal(goal.id)}
                              aria-label={`Delete goal ${goal.title}`}
                              className="h-9 w-9 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)] hover:text-error flex items-center justify-center"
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
              <div className="space-y-2 pt-1">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                  Completed ({completedGoals.length})
                </h3>
                <div className="space-y-2">
                  {completedGoals.map((goal) => (
                    <div
                      key={goal.id}
                      className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-secondary)] line-through">
                          {goal.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Created {goal.created_at.slice(0, 10)}
                          {goal.completed_at ? ` · Completed ${goal.completed_at.slice(0, 10)}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleGoalStatus(goal)}
                          className="h-8 px-2.5 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Reopen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGoal(goal.id)}
                          aria-label={`Delete goal ${goal.title}`}
                          className="h-8 w-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)] hover:text-error flex items-center justify-center"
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
      </section>
      )}

      {activeSettingsTab === 'preferences' && (
      <section
        aria-label="My Preferences"
        className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-5"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)]">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              My Preferences
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Tailor how summaries are explained, your default time window, and saved layout preferences.
            </p>
          </div>
        </div>

        <form onSubmit={handleSavePreferences} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Explanation style */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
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
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      explanationStyle === opt.value
                        ? 'bg-[#E4EFE6] border-[#78A684]'
                        : 'bg-[var(--surface-secondary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{opt.hint}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Default reporting period */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Default reporting period
              </span>
              <div className="grid grid-cols-2 gap-2">
                {([7, 30, 60, 90] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={defaultPeriod === days}
                    onClick={() => setDefaultPeriod(days)}
                    className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                      defaultPeriod === days
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                        : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {days} days
                  </button>
                ))}
              </div>
            </div>

            {/* Supported language */}
            <div className="space-y-2">
              <label htmlFor="language-select" className="block text-xs font-semibold text-[var(--text-primary)]">
                Language
              </label>
              <select
                id="language-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
              >
                <option value="en">English (Supported)</option>
              </select>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Only English is currently supported across MenoCare.
              </p>
            </div>
          </div>

          {/* Personalised secondary dashboard section ordering & visibility */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-[var(--text-primary)] block">
                  Secondary Overview sections
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Fixed essential sections (Greeting, Current Health Status, Health Observations, Next Steps) always stay at the top.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSectionOrder([...DEFAULT_DASHBOARD_SECTION_ORDER]);
                  setHiddenSecondary([]);
                }}
                className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset to default</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                        isHidden
                          ? 'bg-[var(--surface-secondary)] border-[var(--card-border)] opacity-70'
                          : 'bg-[var(--surface-secondary)] border-[var(--card-border)]'
                      }`}
                    >
                      <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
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
                          className="rounded border-[var(--card-border)] text-[var(--primary)]"
                        />
                        <span>{DASHBOARD_SECTION_LABELS[key] || key}</span>
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSection(fullIdx, -1)}
                          aria-label={`Move ${DASHBOARD_SECTION_LABELS[key]} up`}
                          className="w-8 h-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arr.length - 1}
                          onClick={() => moveSection(fullIdx, 1)}
                          aria-label={`Move ${DASHBOARD_SECTION_LABELS[key]} down`}
                          className="w-8 h-8 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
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
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] cursor-pointer">
            <input
              type="checkbox"
              checked={weeklyReflectionsEnabled}
              onChange={(e) => setWeeklyReflectionsEnabled(e.target.checked)}
              className="rounded border-[var(--card-border)] text-[var(--primary)]"
            />
            <div>
              <span className="text-xs font-semibold text-[var(--text-primary)] block">
                Show weekly personal reflections in My Health Journey
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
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
              className="h-11 px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </button>
            {prefsSavedMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {prefsSavedMsg}
              </span>
            )}
          </div>
        </form>
      </section>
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
      <section
        aria-label="Appearance and Accessibility"
        className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-5"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)]">
              <Palette className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Appearance &amp; Accessibility
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Adjust theme, accent colour, text size, spacing, and motion to suit your comfort.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              setAppearanceMode(DEFAULT_VISUAL_PREFERENCES.appearance_mode);
              setAccentPalette(DEFAULT_VISUAL_PREFERENCES.accent_palette);
              setTextScale(DEFAULT_VISUAL_PREFERENCES.text_scale);
              setDisplayDensity(DEFAULT_VISUAL_PREFERENCES.display_density);
              setMotionPref(DEFAULT_VISUAL_PREFERENCES.motion_preference);
              const resetExp: ExperienceSettings = {
                ...expSettings,
                font_family: 'default',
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
                nav_layout: 'horizontal',
                sidebar_mode: 'expanded',
                sidebar_collapsed: false,
              };
              setExpSettings(resetExp);
              applyVisualPreferences({ ...DEFAULT_VISUAL_PREFERENCES, experience_settings: resetExp });
              try {
                const updated = await api.updatePersonalisation({
                  ...DEFAULT_VISUAL_PREFERENCES,
                  experience_settings: resetExp,
                });
                onPersonalisationUpdated?.(updated);
                setAppearanceSavedMsg('Restored defaults');
                setTimeout(() => setAppearanceSavedMsg(null), 2500);
              } catch {
                // non-blocking
              }
            }}
            className="text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restore Defaults</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Appearance mode */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Appearance mode
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                  { value: 'system', label: 'System' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={appearanceMode === opt.value}
                  onClick={() => {
                    setAppearanceMode(opt.value);
                    applyVisualPreferences({
                      appearance_mode: opt.value,
                      accent_palette: accentPalette,
                      text_scale: textScale,
                      display_density: displayDensity,
                      motion_preference: motionPref,
                    });
                  }}
                  className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                    appearanceMode === opt.value
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5 Official Colour Palettes */}
          <div className="md:col-span-2 lg:col-span-3 space-y-2.5">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Colour Palette (5 Official Themes · Light &amp; Dark)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {OFFICIAL_PALETTES.map((pal) => {
                const selected = accentPalette === pal.id;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setAccentPalette(pal.id);
                      applyVisualPreferences({
                        appearance_mode: appearanceMode,
                        accent_palette: pal.id,
                        text_scale: textScale,
                        display_density: displayDensity,
                        motion_preference: motionPref,
                        experience_settings: expSettings,
                      });
                    }}
                    className={`p-3 rounded-xl border text-left transition-all space-y-2 ${
                      selected
                        ? 'border-[var(--primary)] bg-[var(--accent-soft)] ring-1 ring-[var(--primary)]'
                        : 'bg-[var(--page-bg)] text-[var(--text-primary)] border-[var(--card-border)] hover:border-[var(--primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {pal.name}
                      </span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex items-center gap-1" aria-label={`${pal.name} swatches`}>
                      {pal.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-4 h-4 rounded-full border border-black/10 shrink-0"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                      {pal.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Text scale */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Text size
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: 'standard', label: 'Standard' },
                  { value: 'large', label: 'Large' },
                  { value: 'xlarge', label: 'Extra-large' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={textScale === opt.value}
                  onClick={() => {
                    setTextScale(opt.value);
                    applyVisualPreferences({
                      appearance_mode: appearanceMode,
                      accent_palette: accentPalette,
                      text_scale: opt.value,
                      display_density: displayDensity,
                      motion_preference: motionPref,
                    });
                  }}
                  className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                    textScale === opt.value
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Display density */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Display density
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'comfortable', label: 'Comfortable' },
                  { value: 'compact', label: 'Compact' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={displayDensity === opt.value}
                  onClick={() => {
                    setDisplayDensity(opt.value);
                    applyVisualPreferences({
                      appearance_mode: appearanceMode,
                      accent_palette: accentPalette,
                      text_scale: textScale,
                      display_density: opt.value,
                      motion_preference: motionPref,
                    });
                  }}
                  className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                    displayDensity === opt.value
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Motion */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Motion &amp; animations
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'standard', label: 'Standard' },
                  { value: 'reduced', label: 'Reduced motion' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={motionPref === opt.value}
                  onClick={() => {
                    setMotionPref(opt.value);
                    applyVisualPreferences({
                      appearance_mode: appearanceMode,
                      accent_palette: accentPalette,
                      text_scale: textScale,
                      display_density: displayDensity,
                      motion_preference: opt.value,
                    });
                  }}
                  className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                    motionPref === opt.value
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--card-border)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Immediate Live Theme Preview */}
        <div className="p-4 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Live Theme Preview ({OFFICIAL_PALETTES.find((p) => p.id === accentPalette)?.name || 'Sage'})
            </span>
            <div className="flex items-center gap-2">
              {(['light', 'dark'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setAppearanceMode(m);
                    applyVisualPreferences({
                      appearance_mode: m,
                      accent_palette: accentPalette,
                      text_scale: textScale,
                      display_density: displayDensity,
                      motion_preference: motionPref,
                      experience_settings: expSettings,
                    });
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize border ${
                    appearanceMode === m
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                      : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--card-border)]'
                  }`}
                >
                  {m}
                </button>
              ))}
              {profile && (accentPalette !== profile.accent_palette || appearanceMode !== profile.appearance_mode) && (
                <button
                  type="button"
                  onClick={() => {
                    setAccentPalette(profile.accent_palette);
                    setAppearanceMode(profile.appearance_mode);
                    applyVisualPreferences({
                      appearance_mode: profile.appearance_mode,
                      accent_palette: profile.accent_palette,
                      text_scale: textScale,
                      display_density: displayDensity,
                      motion_preference: motionPref,
                      experience_settings: expSettings,
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)]"
                >
                  Cancel Preview
                </button>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-7 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--primary)]">
                  Overview
                </span>
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-medium text-[var(--text-secondary)]">
                  Insights
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface-secondary)] text-[var(--text-primary)]">
                  1 Notice
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-serif text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                  6.8 / 24
                </span>
                <span className="text-xs font-semibold text-[var(--status-success)]">Mild · Easing</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value="Sample note input"
                  aria-label="Sample input preview"
                  className="h-8 px-2.5 rounded-lg bg-[var(--input)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] w-40"
                />
                <button
                  type="button"
                  className="h-8 px-3.5 rounded-lg bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold"
                >
                  Sample Action
                </button>
              </div>
            </div>
            <div className="md:col-span-5 flex items-end justify-end gap-2 h-16 shrink-0" aria-label="Sample palette chart">
              {[42, 68, 52, 84, 60, 74].map((h, i) => (
                <span
                  key={i}
                  className="w-4 rounded-t-md"
                  style={{
                    height: `${h}%`,
                    backgroundColor: `var(--chart-${i + 1})`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Stage 3: Extended Typography, Reading & Accessibility */}
        <div className="pt-4 border-t border-[var(--card-border)] space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">Font choice</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { value: 'default', label: 'Default' },
                    { value: 'sans', label: 'Sans' },
                    { value: 'dyslexia', label: 'Dyslexia' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={expSettings.font_family === opt.value}
                    onClick={() => {
                      const nextExp = { ...expSettings, font_family: opt.value };
                      setExpSettings(nextExp);
                      applyVisualPreferences({
                        appearance_mode: appearanceMode,
                        accent_palette: accentPalette,
                        text_scale: textScale,
                        display_density: displayDensity,
                        motion_preference: motionPref,
                        experience_settings: nextExp,
                      });
                    }}
                    className={`h-9 rounded-xl border text-xs font-medium ${
                      expSettings.font_family === opt.value
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                        : 'bg-[var(--page-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">Line spacing</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['standard', 'relaxed'] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={expSettings.line_spacing === val}
                    onClick={() => {
                      const nextExp = { ...expSettings, line_spacing: val };
                      setExpSettings(nextExp);
                      applyVisualPreferences({
                        appearance_mode: appearanceMode,
                        accent_palette: accentPalette,
                        text_scale: textScale,
                        display_density: displayDensity,
                        motion_preference: motionPref,
                        experience_settings: nextExp,
                      });
                    }}
                    className={`h-9 rounded-xl border text-xs font-medium capitalize ${
                      expSettings.line_spacing === val
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                        : 'bg-[var(--page-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">Reading width</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['standard', 'narrow'] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={expSettings.reading_width === val}
                    onClick={() => {
                      const nextExp = { ...expSettings, reading_width: val };
                      setExpSettings(nextExp);
                      applyVisualPreferences({
                        appearance_mode: appearanceMode,
                        accent_palette: accentPalette,
                        text_scale: textScale,
                        display_density: displayDensity,
                        motion_preference: motionPref,
                        experience_settings: nextExp,
                      });
                    }}
                    className={`h-9 rounded-xl border text-xs font-medium capitalize ${
                      expSettings.reading_width === val
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                        : 'bg-[var(--page-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Visual, Interaction & Cognitive Accessibility Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(
              [
                { key: 'high_contrast', label: 'High-contrast mode', desc: 'Stronger borders & darker secondary text' },
                { key: 'reduced_color_intensity', label: 'Reduced colour intensity', desc: 'Softer pastel saturation' },
                { key: 'colorblind_palette', label: 'Colour-blind-friendly charts', desc: 'Okabe-Ito distinct chart palette' },
                { key: 'larger_chart_labels', label: 'Larger chart labels', desc: 'Increase SVG chart label size' },
                { key: 'clearer_focus_borders', label: 'Clearer focus indicators', desc: 'Bold keyboard focus outline' },
                { key: 'larger_controls', label: 'Larger controls (46px+)', desc: 'Easier tap and click targets' },
                { key: 'focus_reading_mode', label: 'Focus Reading Mode', desc: 'Narrower, distraction-free reading' },
                { key: 'simplify_experience', label: 'Simplify My Experience', desc: 'Shorter text & fewer visual elements' },
              ] as const
            ).map((toggle) => {
              const checked = Boolean(expSettings[toggle.key]);
              return (
                <label
                  key={toggle.key}
                  className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-colors ${
                    checked
                      ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                      : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const nextExp = { ...expSettings, [toggle.key]: e.target.checked };
                      setExpSettings(nextExp);
                      applyVisualPreferences({
                        appearance_mode: appearanceMode,
                        accent_palette: accentPalette,
                        text_scale: textScale,
                        display_density: displayDensity,
                        motion_preference: motionPref,
                        experience_settings: nextExp,
                      });
                    }}
                    className="mt-0.5"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-xs font-semibold text-[var(--text-primary)]">
                      {toggle.label}
                    </span>
                    <span className="block text-[11px] text-[var(--text-secondary)]">
                      {toggle.desc}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          {/* Navigation Layout & Sidebar Display */}
          <div className="pt-4 border-t border-[var(--card-border)] space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Navigation Layout
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Choose between the top bar or a left sidebar on desktop and tablet. Mobile stays drawer/bottom-nav friendly.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-7 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'horizontal', label: 'Horizontal Top Bar' },
                      { id: 'vertical', label: 'Vertical Left Sidebar' },
                    ] as const
                  ).map((opt) => {
                    const active = (expSettings.nav_layout || 'horizontal') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setExpSettings({ ...expSettings, nav_layout: opt.id })
                        }
                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                            : 'bg-[var(--page-bg)] text-[var(--text-primary)] border-[var(--card-border)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {(expSettings.nav_layout || 'horizontal') === 'vertical' && (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-[var(--text-primary)]">
                      Sidebar display
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'expanded', label: 'Expanded' },
                          { id: 'compact', label: 'Compact (Icons)' },
                          { id: 'collapsible', label: 'Collapsible' },
                        ] as const
                      ).map((mode) => {
                        const active = (expSettings.sidebar_mode || 'expanded') === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setExpSettings({
                                ...expSettings,
                                sidebar_mode: mode.id,
                                sidebar_collapsed: mode.id === 'compact',
                              })
                            }
                            className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium ${
                              active
                                ? 'bg-[var(--sage-fill)] border-[var(--primary)] text-[var(--sage-text)] font-semibold'
                                : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Live Visual Navigation Preview */}
              <div
                className="md:col-span-5 rounded-xl p-3 bg-[var(--page-bg)] border border-[var(--card-border)] space-y-2"
                aria-label="Navigation layout preview"
              >
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Preview:{' '}
                  {(expSettings.nav_layout || 'horizontal') === 'horizontal'
                    ? 'Horizontal top bar'
                    : `Vertical sidebar (${expSettings.sidebar_mode || 'expanded'})`}
                </div>
                {(expSettings.nav_layout || 'horizontal') === 'horizontal' ? (
                  <div className="rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] p-2 space-y-2">
                    <div className="flex gap-1.5 pb-1.5 border-b border-[var(--card-border)]">
                      <span className="h-2.5 w-10 rounded bg-[var(--primary)]" />
                      <span className="h-2.5 w-10 rounded bg-[var(--card-border)]" />
                      <span className="h-2.5 w-10 rounded bg-[var(--card-border)]" />
                    </div>
                    <div className="h-10 rounded bg-[var(--accent-soft)]" />
                  </div>
                ) : (
                  <div className="rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] p-2 flex gap-2">
                    <div
                      className={`rounded bg-[var(--accent-soft)] p-1.5 flex flex-col gap-1.5 ${
                        expSettings.sidebar_mode === 'compact' ? 'w-6 items-center' : 'w-16'
                      }`}
                    >
                      <span className="h-2 w-full rounded bg-[var(--primary)]" />
                      <span className="h-2 w-full rounded bg-[var(--card-border)]" />
                      <span className="h-2 w-full rounded bg-[var(--card-border)]" />
                    </div>
                    <div className="flex-1 h-12 rounded bg-[var(--page-bg)]" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={savingAppearance}
            onClick={async () => {
              setSavingAppearance(true);
              setAppearanceSavedMsg(null);
              try {
                const updated = await api.updatePersonalisation({
                  appearance_mode: appearanceMode,
                  accent_palette: accentPalette,
                  text_scale: textScale,
                  display_density: displayDensity,
                  motion_preference: motionPref,
                  experience_settings: expSettings,
                });
                onPersonalisationUpdated?.(updated);
                setAppearanceSavedMsg('Appearance saved');
                setTimeout(() => setAppearanceSavedMsg(null), 2500);
              } catch (err: any) {
                setErrorMsg(err?.message || 'Could not save appearance settings.');
              } finally {
                setSavingAppearance(false);
              }
            }}
            className="h-11 px-5 rounded-xl bg-[var(--primary)] text-[var(--text-on-accent)] text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {savingAppearance ? 'Saving...' : 'Save Appearance'}
          </button>
          {appearanceSavedMsg && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              {appearanceSavedMsg}
            </span>
          )}
        </div>
      </section>
      )}
    </div>
  );
};
