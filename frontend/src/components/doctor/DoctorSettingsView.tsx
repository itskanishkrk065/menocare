import React, { useState, useEffect } from 'react';
import {
  User,
  Palette,
  Bell,
  Shield,
  Check,
  Edit3,
  X,
  Copy,
  AlertCircle,
  Stethoscope,
  Layout,
} from 'lucide-react';
import type { PortalNavLayout, PortalSidebarMode } from '../navigation/PortalNavigationShell';
import { api } from '../../api/client';
import { OFFICIAL_PALETTES } from '../../theme/palettes';
import {
  applyVisualPreferences,
  DEFAULT_VISUAL_PREFERENCES,
} from '../../utils/themeManager';
import type {
  AppearanceMode,
  AccentPalette,
  TextScale,
  MotionPreference,
} from '../../types/personalisation';

interface DoctorSettingsViewProps {
  user: any;
  doctorProfile: any | null;
  navLayout?: PortalNavLayout;
  sidebarMode?: PortalSidebarMode;
  onNavPrefsChange?: (next: { nav_layout?: PortalNavLayout; sidebar_mode?: PortalSidebarMode }) => void;
  onProfileUpdated: (updatedProfile: any) => void;
}

const NOTIF_STORAGE_KEY = 'menocare_doctor_notif_prefs';
const VISUAL_STORAGE_KEY = 'menocare_doctor_visual_prefs';

export const DoctorSettingsView: React.FC<DoctorSettingsViewProps> = ({
  user,
  doctorProfile,
  navLayout = 'vertical',
  sidebarMode = 'collapsible',
  onNavPrefsChange,
  onProfileUpdated,
}) => {
  const [resolvedEmail, setResolvedEmail] = useState<string>(user?.email || doctorProfile?.email || '');
  const [section, setSection] = useState<'profile' | 'appearance' | 'notifications'>('profile');

  // Professional profile edit state
  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState(doctorProfile?.full_name || user?.full_name || '');
  const [specialty, setSpecialty] = useState(doctorProfile?.specialty || '');
  const [licenseNumber, setLicenseNumber] = useState(doctorProfile?.license_number || '');
  const [clinicName, setClinicName] = useState(doctorProfile?.clinic_name || '');
  const [clinicPhone, setClinicPhone] = useState(doctorProfile?.clinic_phone || '');
  const [clinicAddress, setClinicAddress] = useState(doctorProfile?.clinic_address || '');

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Appearance & Accessibility (reusing shared Patient Portal themeManager)
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>('light');
  const [palette, setPalette] = useState<AccentPalette>('sage');
  const [textScale, setTextScale] = useState<TextScale>('standard');
  const [motionPref, setMotionPref] = useState<MotionPreference>('standard');

  // Notification preferences
  const [notifPrefs, setNotifPrefs] = useState({
    urgentReviews: true,
    appointments: true,
    patientMessages: true,
    labReports: true,
  });
  const [notifSaved, setNotifSaved] = useState(false);

  useEffect(() => {
    setFullName(doctorProfile?.full_name || user?.full_name || '');
    setSpecialty(doctorProfile?.specialty || '');
    setLicenseNumber(doctorProfile?.license_number || '');
    setClinicName(doctorProfile?.clinic_name || '');
    setClinicPhone(doctorProfile?.clinic_phone || '');
    setClinicAddress(doctorProfile?.clinic_address || '');
    if (user?.email || doctorProfile?.email) {
      setResolvedEmail(user?.email || doctorProfile?.email);
    } else {
      api.getMe().then((me) => {
        if (me?.email) setResolvedEmail(me.email);
      }).catch(() => {});
    }
  }, [doctorProfile, user]);

  useEffect(() => {
    try {
      const savedVisual = localStorage.getItem(VISUAL_STORAGE_KEY);
      if (savedVisual) {
        const parsed = JSON.parse(savedVisual);
        setAppearanceMode(parsed.appearance_mode || 'light');
        setPalette(parsed.accent_palette || 'sage');
        setTextScale(parsed.text_scale || 'standard');
        setMotionPref(parsed.motion_preference || 'standard');
      }
      const savedNotif = localStorage.getItem(NOTIF_STORAGE_KEY);
      if (savedNotif) {
        setNotifPrefs((prev) => ({ ...prev, ...JSON.parse(savedNotif) }));
      }
    } catch {
      // ignore invalid storage
    }
  }, []);

  const handleCancelEdit = () => {
    setFullName(doctorProfile?.full_name || user?.full_name || '');
    setSpecialty(doctorProfile?.specialty || '');
    setLicenseNumber(doctorProfile?.license_number || '');
    setClinicName(doctorProfile?.clinic_name || '');
    setClinicPhone(doctorProfile?.clinic_phone || '');
    setClinicAddress(doctorProfile?.clinic_address || '');
    setSaveError(null);
    setSaveSuccess(null);
    setIsEditing(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setSaveError('Full name is required.');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await api.updateDoctorProfile({
        full_name: trimmedName,
        specialty: specialty.trim() || null,
        license_number: licenseNumber.trim() || null,
        clinic_name: clinicName.trim() || null,
        clinic_phone: clinicPhone.trim() || null,
        clinic_address: clinicAddress.trim() || null,
      });
      onProfileUpdated(updated);
      setIsEditing(false);
      setSaveSuccess('Professional profile saved.');
    } catch (err: any) {
      setSaveError(err.message || 'Unable to save profile changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const updateVisual = (
    next: Partial<{
      appearance_mode: AppearanceMode;
      accent_palette: AccentPalette;
      text_scale: TextScale;
      motion_preference: MotionPreference;
    }>
  ) => {
    const merged = {
      ...DEFAULT_VISUAL_PREFERENCES,
      appearance_mode: next.appearance_mode ?? appearanceMode,
      accent_palette: next.accent_palette ?? palette,
      text_scale: next.text_scale ?? textScale,
      motion_preference: next.motion_preference ?? motionPref,
    };
    setAppearanceMode(merged.appearance_mode);
    setPalette(merged.accent_palette);
    setTextScale(merged.text_scale);
    setMotionPref(merged.motion_preference);
    applyVisualPreferences(merged);
    localStorage.setItem(VISUAL_STORAGE_KEY, JSON.stringify(merged));
  };

  const toggleNotif = (key: keyof typeof notifPrefs) => {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(next));
    setNotifSaved(true);
    setTimeout(() => setNotifSaved(false), 1800);
  };

  return (
    <div className="space-y-6 w-full">
      {/* Top Page Title Card (Aligned with Patient Settings) */}
      <header
        className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
      >
        <h1 className="font-serif text-xl sm:text-2xl font-normal text-[var(--text-primary)]">
          Settings
        </h1>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-secondary)] self-start sm:self-auto">
          <Shield className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
          <span>Clinician Account</span>
        </span>
      </header>

      {/* Settings Sub-Navigation (Aligned with Patient Settings Tablist) */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Settings sections"
      >
        {(
          [
            { id: 'profile', label: 'Professional Profile', icon: User },
            { id: 'appearance', label: 'Appearance & Accessibility', icon: Palette },
            { id: 'notifications', label: 'Notifications', icon: Bell },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(item.id)}
              className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-sage-dark'
                  : 'bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Professional Profile & Account */}
      {section === 'profile' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] space-y-5"
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
          >
            <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-4">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)] shrink-0">
                  <Stethoscope className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-sans text-[17px] font-semibold text-[var(--text-primary)]">
                    Clinician &amp; Practice Details
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Shown to patients connected to your clinic
                  </p>
                </div>
              </div>

              {!isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setSaveSuccess(null);
                    setSaveError(null);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:border-[var(--primary)] text-[var(--text-primary)] transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit Profile</span>
                </button>
              )}
            </div>

            {/* 4-column Clinician Summary Strip (Aligned with Patient Settings) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Clinician Name</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {fullName || '—'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Account Email</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {resolvedEmail || '—'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Specialty</span>
                <span className="font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {specialty || '—'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-[11px] text-[var(--text-secondary)] block">Clinic Pairing Code</span>
                <span className="font-mono font-semibold text-[var(--text-primary)] mt-0.5 block truncate">
                  {doctorProfile?.active_code || '—'}
                </span>
              </div>
            </div>

            {saveError && (
              <div role="alert" aria-live="polite" className="p-3 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{saveError}</span>
              </div>
            )}

            {saveSuccess && (
              <div role="status" aria-live="polite" className="p-3 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] text-xs flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{saveSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label htmlFor="doc-full-name" className="block font-medium text-charcoal-muted mb-1">
                  Full Name *
                </label>
                <input
                  id="doc-full-name"
                  type="text"
                  disabled={!isEditing}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal disabled:opacity-75 focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div>
                <label htmlFor="doc-specialty" className="block font-medium text-charcoal-muted mb-1">
                  Specialty
                </label>
                <input
                  id="doc-specialty"
                  type="text"
                  disabled={!isEditing}
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="e.g. Gynecology & Menopause Care"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal disabled:opacity-75 focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div>
                <label htmlFor="doc-license" className="block font-medium text-charcoal-muted mb-1">
                  License / Registration Number
                </label>
                <input
                  id="doc-license"
                  type="text"
                  disabled={!isEditing}
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal disabled:opacity-75 focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div>
                <label htmlFor="doc-clinic-phone" className="block font-medium text-charcoal-muted mb-1">
                  Clinic Phone
                </label>
                <input
                  id="doc-clinic-phone"
                  type="tel"
                  disabled={!isEditing}
                  value={clinicPhone}
                  onChange={(e) => setClinicPhone(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal disabled:opacity-75 focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="doc-clinic-name" className="block font-medium text-charcoal-muted mb-1">
                  Clinic / Practice Name
                </label>
                <input
                  id="doc-clinic-name"
                  type="text"
                  disabled={!isEditing}
                  value={clinicName}
                  onChange={(e) => setClinicName(e.target.value)}
                  placeholder="e.g. Midlife Women's Health Clinic"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal disabled:opacity-75 focus:outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="doc-clinic-address" className="block font-medium text-charcoal-muted mb-1">
                  Clinic Address
                </label>
                <textarea
                  id="doc-clinic-address"
                  rows={2}
                  disabled={!isEditing}
                  value={clinicAddress}
                  onChange={(e) => setClinicAddress(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal disabled:opacity-75 focus:outline-none focus:border-[var(--primary)]"
                />
              </div>
            </div>

            {isEditing && (
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--card-border)]">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            )}
          </form>

          {/* Account & Practice Pairing Summary */}
          <div className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[var(--primary)]" />
              <h2 className="font-sans text-[17px] font-semibold text-[var(--text-primary)]">
                Account &amp; Pairing Code
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)]">
                <span className="text-charcoal-muted block">Account Email</span>
                <span className="font-semibold text-charcoal mt-0.5 block">{resolvedEmail || '—'}</span>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] flex items-center justify-between gap-2">
                <div>
                  <span className="text-charcoal-muted block">Clinic Pairing Code</span>
                  <span className="font-mono font-bold text-[var(--primary)] mt-0.5 block">
                    {doctorProfile?.active_code || 'Pending'}
                  </span>
                </div>
                {doctorProfile?.active_code && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(doctorProfile.active_code);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] text-charcoal hover:border-[var(--primary)] inline-flex items-center gap-1"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-[var(--primary)]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Appearance & Accessibility */}
      {section === 'appearance' && (
        <div className="space-y-6 text-xs">
          {/* Navigation Layout Preferences (Parity with Patient Portal) */}
          {onNavPrefsChange && (
            <div
              className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] space-y-5"
              style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
            >
              <div className="flex items-center gap-3 border-b border-[var(--card-border)] pb-4">
                <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)] shrink-0">
                  <Layout className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-sans text-[17px] font-semibold text-[var(--text-primary)]">
                    Workspace Navigation
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Choose between a collapsible vertical sidebar or horizontal top bar on desktop.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <span className="font-semibold text-[var(--text-primary)] block">Navigation Layout</span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'vertical', label: 'Vertical Sidebar' },
                        { id: 'horizontal', label: 'Horizontal Top Bar' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onNavPrefsChange({ nav_layout: opt.id })}
                        className={`px-4 py-2 rounded-xl font-medium transition-colors ${
                          navLayout === opt.id
                            ? 'bg-[var(--primary)] text-white'
                            : 'bg-[var(--surface-secondary)] border border-[var(--card-border)] text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {navLayout === 'vertical' && (
                  <div className="space-y-2">
                    <span className="font-semibold text-[var(--text-primary)] block">Sidebar Mode</span>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'expanded', label: 'Expanded' },
                          { id: 'collapsible', label: 'Collapsible' },
                          { id: 'compact', label: 'Compact Icons' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onNavPrefsChange({ sidebar_mode: opt.id })}
                          className={`px-4 py-2 rounded-xl font-medium transition-colors ${
                            sidebarMode === opt.id
                              ? 'bg-[var(--primary)] text-white'
                              : 'bg-[var(--surface-secondary)] border border-[var(--card-border)] text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div
            className="bg-[var(--card-bg)] rounded-2xl p-6 border border-[var(--card-border)] space-y-6"
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
          >
            <div>
              <h3 className="font-sans text-[16px] font-semibold text-[var(--text-primary)] mb-3">Theme Mode</h3>
            <div className="flex flex-wrap gap-2">
              {(['light', 'dark', 'system'] as AppearanceMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateVisual({ appearance_mode: mode })}
                  className={`px-4 py-2 rounded-xl font-medium capitalize transition-colors ${
                    appearanceMode === mode
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--surface-secondary)] border border-[var(--card-border)] text-charcoal'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="font-sans text-[16px] font-semibold text-[var(--text-primary)] mb-3">Colour Palette</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OFFICIAL_PALETTES.map((p) => {
                const active = palette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updateVisual({ accent_palette: p.id })}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] border-[var(--primary)]'
                        : 'bg-[var(--surface-secondary)] border-[var(--card-border)] hover:border-[var(--primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-charcoal">{p.name}</span>
                      <div className="flex gap-1">
                        {p.swatches.slice(0, 3).map((hex, idx) => (
                          <span
                            key={idx}
                            className="w-3.5 h-3.5 rounded-full border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-charcoal-muted mt-1">{p.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--card-border)]">
            <div>
              <h4 className="font-semibold text-[var(--text-primary)] mb-2">Text Size</h4>
              <div className="flex gap-2">
                {(['standard', 'large', 'xlarge'] as TextScale[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateVisual({ text_scale: s })}
                    className={`px-3 py-1.5 rounded-lg font-medium capitalize ${
                      textScale === s
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                        : 'bg-[var(--surface-secondary)] border border-[var(--card-border)] text-[var(--text-primary)]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-[var(--text-primary)] mb-2">Motion</h4>
              <div className="flex gap-2">
                {(['standard', 'reduced'] as MotionPreference[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateVisual({ motion_preference: m })}
                    className={`px-3 py-1.5 rounded-lg font-medium capitalize ${
                      motionPref === m
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)]'
                        : 'bg-[var(--surface-secondary)] border border-[var(--card-border)] text-[var(--text-primary)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* 3. Notification Preferences */}
      {section === 'notifications' && (
        <div
          className="bg-[var(--card-bg)] rounded-2xl p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
        >
          <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-4">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center border border-[var(--accent-border)] shrink-0">
                <Bell className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2 className="font-sans text-[17px] font-semibold text-[var(--text-primary)]">
                Clinical Notification Preferences
              </h2>
            </div>
            {notifSaved && (
              <span className="text-xs font-medium text-[var(--primary)]">Saved</span>
            )}
          </div>

          <div className="divide-y divide-[var(--card-border)]">
            {[
              {
                key: 'urgentReviews' as const,
                title: 'Urgent Clinical Reviews',
                desc: 'Highlight new red-flag symptom or bleeding observations in your review queue.',
              },
              {
                key: 'appointments' as const,
                title: 'Consultation Requests & Updates',
                desc: 'Notify when a patient requests, confirms, or cancels a telehealth visit.',
              },
              {
                key: 'patientMessages' as const,
                title: 'Patient Messages',
                desc: 'Notify when a linked patient sends a secure message.',
              },
              {
                key: 'labReports' as const,
                title: 'New Lab Uploads',
                desc: 'Notify when a patient uploads or verifies a new laboratory report.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="py-3.5 flex items-center justify-between gap-4 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={notifPrefs[item.key]}
                  onChange={() => toggleNotif(item.key)}
                  className="w-4 h-4 accent-[var(--primary)]"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
