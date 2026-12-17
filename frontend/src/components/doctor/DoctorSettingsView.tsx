import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Keyboard,
  LayoutGrid,
  Loader2,
  Mail,
  MessageSquareText,
  Palette,
  Plus,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Stethoscope,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import type { PortalNavLayout, PortalSidebarMode } from '../navigation/PortalNavigationShell';
import { api } from '../../api/client';
import type { DashboardLayout } from '../../dashboard/types';
import {
  DOCTOR_LAYOUT_PRESET_LIST,
  detectDoctorLayoutPreset,
} from '../../doctor-dashboard/DoctorDashboardRegistry';
import {
  applyVisualPreferences,
  applyVisualPreferencesWithWipe,
  DEFAULT_VISUAL_PREFERENCES,
  type ThemeTransitionOrigin,
  type VisualPreferences,
} from '../../utils/themeManager';
import {
  buildTelehealthRoomUrl,
  DEFAULT_CHAT_TEMPLATES,
  DEFAULT_DOCTOR_PREFERENCES,
  DEFAULT_SOAP_TEMPLATES,
  resetDoctorPreferences,
  useDoctorPreferences,
  type DoctorQueueDefaultTab,
  type DoctorWindowDays,
  type LabUnitSystem,
} from '../../utils/doctorPreferences';
import type {
  AccentPalette,
  AppearanceMode,
  ExperienceSettings,
  MotionPreference,
  TextScale,
} from '../../types/personalisation';
import { SegmentedControl, Switch, useToast } from '../shared';
import { SettingsCard, SettingsShell } from '../shared/settings/SettingsShell';
import { AppearanceSettingsPanel } from '../shared/settings/AppearanceSettingsPanel';
import { NotificationSettingsList } from '../shared/settings/NotificationSettingsList';

interface DoctorSettingsViewProps {
  user: any;
  doctorProfile: any | null;
  patients?: any[];
  appointments?: any[];
  navLayout?: PortalNavLayout;
  sidebarMode?: PortalSidebarMode;
  onNavPrefsChange?: (next: { nav_layout?: PortalNavLayout; sidebar_mode?: PortalSidebarMode }) => void;
  onProfileUpdated: (updatedProfile: any) => void;
}

type SettingsSectionId = 'profile' | 'clinical' | 'notifications' | 'appearance' | 'workspace';

const VISUAL_CACHE_KEY = 'menocare_visual_prefs_v1';
const LEGACY_VISUAL_KEY = 'menocare_doctor_visual_prefs';
const LOCAL_LAYOUT_CACHE_BASE_KEY = 'menocare_doctor_overview_layout_v2';

/**
 * Resolves the per-clinician overview layout cache key (mirrors DailyCommandCenter) so
 * layouts never leak between clinicians sharing a device.
 */
function getScopedDoctorLayoutCacheKey(user?: any): string {
  const directUid = user?.id || user?.user_id || user?.profile_id || user?.email;
  if (directUid) return `${LOCAL_LAYOUT_CACHE_BASE_KEY}_${String(directUid)}`;
  try {
    const rawUser = localStorage.getItem('menocare_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const uid = parsed?.id || parsed?.user_id || parsed?.user?.id || parsed?.email;
      if (uid) return `${LOCAL_LAYOUT_CACHE_BASE_KEY}_${String(uid)}`;
    }
  } catch {
    // ignore storage errors
  }
  return `${LOCAL_LAYOUT_CACHE_BASE_KEY}_default`;
}

function toBackendLayoutPayload(nextLayout: DashboardLayout) {
  return {
    version: nextLayout.version || 1,
    page_id: 'doctor_overview',
    layout_mode: nextLayout.layout_mode === 'free' ? ('free' as const) : ('grid' as const),
    items: (nextLayout.items || []).map((it, idx) => {
      const orientation: 'horizontal' | 'vertical' =
        it.orientation === 'vertical' ? 'vertical' : 'horizontal';
      const validSize: 'S' | 'M' | 'L' =
        it.size === 'S' || it.size === 'M' || it.size === 'L' ? it.size : 'M';
      const fallbackWidth = validSize === 'L' ? 12 : validSize === 'M' ? 6 : 4;
      const widthUnits =
        typeof it.width_units === 'number' && Number.isFinite(it.width_units)
          ? Math.max(2, Math.min(12, Math.round(it.width_units)))
          : fallbackWidth;
      const cleanConfig: Record<string, any> = { ...(it.config || {}) };
      delete cleanConfig.x;
      delete cleanConfig.y;
      return {
        instance_id: it.instance_id,
        component_id: it.component_id,
        visible: true,
        order: idx,
        width_units: widthUnits,
        ...(typeof it.height_units === 'number' && Number.isFinite(it.height_units)
          ? { height_units: Math.max(4, Math.min(40, Math.round(it.height_units))) }
          : {}),
        size: validSize,
        size_preset: it.size_preset === 'custom' ? ('custom' as const) : validSize,
        orientation,
        view: it.view === 'chart' || it.view === 'summary' ? it.view : ('summary' as const),
        ...(typeof it.x === 'number' && Number.isFinite(it.x)
          ? { x: Number(Math.max(0, Math.min(100, it.x)).toFixed(2)) }
          : {}),
        ...(typeof it.y === 'number' && Number.isFinite(it.y)
          ? { y: Math.max(0, Math.round(it.y)) }
          : {}),
        config: cleanConfig,
      };
    }),
  };
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getTodayFileDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatDoctorDisplayName(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return 'your clinician';
  return /^dr\.?\s/i.test(trimmed) ? trimmed : `Dr. ${trimmed}`;
}

const KEYBOARD_SHORTCUT_ROWS: Array<{ keys: string[]; label: string; category: string }> = [
  { keys: ['⌘', 'K'], label: 'Open Quick-Jump Command Palette', category: 'Global' },
  { keys: ['Esc'], label: 'Close modal, drawer, or telehealth studio', category: 'Global' },
  { keys: ['Enter'], label: 'Send patient message (Shift + Enter for new line)', category: 'Messaging' },
  { keys: ['g', 'o'], label: 'Go to Overview Dashboard', category: 'Workspace' },
  { keys: ['g', 'p'], label: 'Go to Patients Directory', category: 'Workspace' },
  { keys: ['g', 'c'], label: 'Go to Consultations Calendar', category: 'Workspace' },
  { keys: ['g', 'l'], label: 'Go to Labs & Diagnostics', category: 'Workspace' },
  { keys: ['g', 'm'], label: 'Go to Patient Messages', category: 'Workspace' },
  { keys: ['g', 's'], label: 'Go to Clinician Settings', category: 'Workspace' },
];

export const DoctorSettingsView: React.FC<DoctorSettingsViewProps> = ({
  user,
  doctorProfile,
  patients,
  appointments,
  navLayout = 'vertical',
  sidebarMode = 'collapsible',
  onNavPrefsChange,
  onProfileUpdated,
}) => {
  const toast = useToast();
  const [prefs, updatePrefs] = useDoctorPreferences();
  const layoutCacheKey = useMemo(() => getScopedDoctorLayoutCacheKey(user), [user]);
  const [resolvedEmail, setResolvedEmail] = useState<string>(user?.email || doctorProfile?.email || '');
  const [section, setSection] = useState<SettingsSectionId>('profile');

  // 1. Profile & Pairing state
  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState(doctorProfile?.full_name || user?.full_name || '');
  const [specialty, setSpecialty] = useState(doctorProfile?.specialty || '');
  const [licenseNumber, setLicenseNumber] = useState(doctorProfile?.license_number || '');
  const [clinicName, setClinicName] = useState(doctorProfile?.clinic_name || '');
  const [clinicPhone, setClinicPhone] = useState(doctorProfile?.clinic_phone || '');
  const [clinicAddress, setClinicAddress] = useState(doctorProfile?.clinic_address || '');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // 2. Clinical Defaults state
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    DOCTOR_LAYOUT_PRESET_LIST[0]?.id || 'editorial_bento'
  );
  const [isApplyingPreset, setIsApplyingPreset] = useState(false);
  const [telehealthUrlDraft, setTelehealthUrlDraft] = useState<string>(prefs.telehealthUrlTemplate);
  const [templateTab, setTemplateTab] = useState<'chat' | 'soap'>('chat');

  // New Chat Quick Reply form
  const [newChatLabel, setNewChatLabel] = useState('');
  const [newChatBody, setNewChatBody] = useState('');

  // New SOAP Snippet form
  const [newSoapLabel, setNewSoapLabel] = useState('');
  const [newSoapSubjective, setNewSoapSubjective] = useState('');
  const [newSoapAssessment, setNewSoapAssessment] = useState('');
  const [newSoapPlan, setNewSoapPlan] = useState('');

  // 4. Appearance & Workspace state (synced with themeManager menocare_visual_prefs_v1)
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>('light');
  const [palette, setPalette] = useState<AccentPalette>('sage');
  const [textScale, setTextScale] = useState<TextScale>('standard');
  const [motionPref, setMotionPref] = useState<MotionPreference>('standard');
  const [fontFamily, setFontFamily] = useState<'default' | 'sans' | 'dyslexia'>('default');
  const [layoutSize, setLayoutSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [extraExpSettings, setExtraExpSettings] = useState<Partial<ExperienceSettings>>({});

  // 5. Shortcuts & Data state
  const [exportingCohort, setExportingCohort] = useState(false);
  const [exportingConsults, setExportingConsults] = useState(false);
  const [resettingLayout, setResettingLayout] = useState(false);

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
      api
        .getMe()
        .then((me) => {
          if (me?.email) setResolvedEmail(me.email);
        })
        .catch(() => {});
    }
  }, [doctorProfile, user]);

  useEffect(() => {
    setTelehealthUrlDraft(prefs.telehealthUrlTemplate);
  }, [prefs.telehealthUrlTemplate]);

  // Hydrate visual preferences from unified themeManager cache (with legacy fallback)
  useEffect(() => {
    try {
      const rawUnified = localStorage.getItem(VISUAL_CACHE_KEY);
      const rawLegacy = !rawUnified ? localStorage.getItem(LEGACY_VISUAL_KEY) : null;
      const source = rawUnified || rawLegacy;
      if (source) {
        const parsed = JSON.parse(source) as Partial<VisualPreferences>;
        setAppearanceMode(parsed.appearance_mode || DEFAULT_VISUAL_PREFERENCES.appearance_mode);
        setPalette(parsed.accent_palette || DEFAULT_VISUAL_PREFERENCES.accent_palette);
        setTextScale(parsed.text_scale || DEFAULT_VISUAL_PREFERENCES.text_scale);
        setMotionPref(parsed.motion_preference || DEFAULT_VISUAL_PREFERENCES.motion_preference);
        const exp = parsed.experience_settings || {};
        setExtraExpSettings(exp);
        setFontFamily(exp.font_family || 'default');
        setLayoutSize(exp.layout_size || 'medium');
      }
    } catch {
      // ignore invalid cache
    }
  }, []);

  // Preselect currently active doctor dashboard preset if detectable
  useEffect(() => {
    let active = true;
    const detectFromLayout = (raw: any) => {
      if (!raw || !Array.isArray(raw.items)) return;
      const detected = detectDoctorLayoutPreset(raw as DashboardLayout);
      if (detected && active) {
        setSelectedPresetId(detected);
      }
    };

    try {
      const cachedRaw = localStorage.getItem(layoutCacheKey);
      if (cachedRaw) detectFromLayout(JSON.parse(cachedRaw));
    } catch {
      // ignore local cache parse error
    }

    api
      .getPageLayout('doctor_overview')
      .then((res) => {
        if (active) detectFromLayout(res);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [layoutCacheKey]);

  const selectedPreset = useMemo(
    () =>
      DOCTOR_LAYOUT_PRESET_LIST.find((p) => p.id === selectedPresetId) ||
      DOCTOR_LAYOUT_PRESET_LIST[0],
    [selectedPresetId]
  );

  const inviteMessageText = useMemo(() => {
    const code = doctorProfile?.active_code || 'PENDING';
    const docLabel = formatDoctorDisplayName(fullName || doctorProfile?.full_name || user?.full_name);
    const clinicPart = (clinicName || doctorProfile?.clinic_name || '').trim();
    const practiceLine = clinicPart ? `${docLabel} (${clinicPart})` : docLabel;
    return [
      `Hi! You're invited to connect your MenoCare profile with ${practiceLine}.`,
      '',
      `Clinic Pairing Code: ${code}`,
      '',
      'How to connect:',
      '1. Sign in to MenoCare and open Settings → Profile.',
      `2. Enter pairing code ${code} to securely share your symptom check-ins and verified labs before your visit.`,
    ].join('\n');
  }, [doctorProfile?.active_code, doctorProfile?.full_name, doctorProfile?.clinic_name, fullName, clinicName, user?.full_name]);

  const resolvedTelehealthPreview = useMemo(
    () => buildTelehealthRoomUrl('demo8421', null, telehealthUrlDraft),
    [telehealthUrlDraft]
  );

  // Handlers — Profile & Pairing
  const handleCancelEdit = () => {
    setFullName(doctorProfile?.full_name || user?.full_name || '');
    setSpecialty(doctorProfile?.specialty || '');
    setLicenseNumber(doctorProfile?.license_number || '');
    setClinicName(doctorProfile?.clinic_name || '');
    setClinicPhone(doctorProfile?.clinic_phone || '');
    setClinicAddress(doctorProfile?.clinic_address || '');
    setSaveError(null);
    setIsEditing(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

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
      toast.success('Profile updated', 'Your clinician details are now synced.');
    } catch (err: any) {
      setSaveError(err?.message || 'Unable to save profile changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyCode = async () => {
    if (!doctorProfile?.active_code) return;
    try {
      await navigator.clipboard.writeText(doctorProfile.active_code);
      setCopiedCode(true);
      toast.success('Pairing code copied', doctorProfile.active_code);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      toast.error('Copy failed', 'Clipboard access was blocked by your browser.');
    }
  };

  const handleCopyInviteMessage = async () => {
    if (!doctorProfile?.active_code) return;
    try {
      await navigator.clipboard.writeText(inviteMessageText);
      setCopiedInvite(true);
      toast.success('Patient invite message copied', 'Ready to paste into email or SMS.');
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      toast.error('Copy failed', 'Clipboard access was blocked by your browser.');
    }
  };

  // Handlers — Clinical Defaults
  const handleApplyLayoutPreset = async () => {
    if (!selectedPreset || isApplyingPreset) return;
    const nextLayout = selectedPreset.buildLayout();
    setIsApplyingPreset(true);
    try {
      try {
        localStorage.setItem(layoutCacheKey, JSON.stringify(nextLayout));
      } catch {
        // ignore storage errors
      }
      await api.savePageLayout('doctor_overview', toBackendLayoutPayload(nextLayout));
      toast.success(
        `${selectedPreset.name} saved to dashboard`,
        'Your Overview workspace will use this layout.'
      );
    } catch {
      toast.info(
        `${selectedPreset.name} applied locally`,
        'Saved to this browser for your dashboard.'
      );
    } finally {
      setIsApplyingPreset(false);
    }
  };

  const handleSaveTelehealthTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = telehealthUrlDraft.trim() || DEFAULT_DOCTOR_PREFERENCES.telehealthUrlTemplate;
    setTelehealthUrlDraft(cleaned);
    updatePrefs({ telehealthUrlTemplate: cleaned });
    toast.success('Telehealth URL template saved', 'New video sessions will use this room template.');
  };

  const handleAddChatTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newChatLabel.trim();
    const body = newChatBody.trim();
    if (!label || !body) {
      toast.warning('Enter label and message', 'Both fields are required for a quick reply.');
      return;
    }
    const nextItem = {
      id: `chat-${Date.now()}`,
      label,
      body,
    };
    updatePrefs({ chatTemplates: [...prefs.chatTemplates, nextItem] });
    setNewChatLabel('');
    setNewChatBody('');
    toast.success('Quick reply added', `"${label}" is now available in patient messaging.`);
  };

  const handleDeleteChatTemplate = (id: string) => {
    if (prefs.chatTemplates.length <= 1) {
      toast.info('Keep at least one quick reply', 'Add another reply or restore defaults first.');
      return;
    }
    updatePrefs({ chatTemplates: prefs.chatTemplates.filter((t) => t.id !== id) });
    toast.success('Quick reply removed');
  };

  const handleAddSoapTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newSoapLabel.trim();
    const subj = newSoapSubjective.trim();
    const assess = newSoapAssessment.trim();
    const planText = newSoapPlan.trim();
    if (!label || (!subj && !assess && !planText)) {
      toast.warning('Incomplete SOAP snippet', 'Add a label and at least one S/A/P section.');
      return;
    }
    const nextItem = {
      id: `soap-${Date.now()}`,
      label,
      subjective: subj,
      assessment: assess,
      plan: planText,
    };
    updatePrefs({ soapTemplates: [...prefs.soapTemplates, nextItem] });
    setNewSoapLabel('');
    setNewSoapSubjective('');
    setNewSoapAssessment('');
    setNewSoapPlan('');
    toast.success('SOAP snippet added', `"${label}" is now available in charts & telehealth.`);
  };

  const handleDeleteSoapTemplate = (id: string) => {
    if (prefs.soapTemplates.length <= 1) {
      toast.info('Keep at least one SOAP snippet', 'Add another snippet or restore defaults first.');
      return;
    }
    updatePrefs({ soapTemplates: prefs.soapTemplates.filter((t) => t.id !== id) });
    toast.success('SOAP snippet removed');
  };

  // Handlers — Appearance (synced with themeManager menocare_visual_prefs_v1)
  const updateVisual = (
    next: Partial<{
      appearance_mode: AppearanceMode;
      accent_palette: AccentPalette;
      text_scale: TextScale;
      motion_preference: MotionPreference;
      font_family: 'default' | 'sans' | 'dyslexia';
      layout_size: 'small' | 'medium' | 'large';
    }>,
    transitionOrigin?: ThemeTransitionOrigin
  ) => {
    const nextExp: Partial<ExperienceSettings> = {
      ...extraExpSettings,
      font_family: next.font_family ?? fontFamily,
      layout_size: next.layout_size ?? layoutSize,
    };
    const merged: VisualPreferences = {
      ...DEFAULT_VISUAL_PREFERENCES,
      appearance_mode: next.appearance_mode ?? appearanceMode,
      accent_palette: next.accent_palette ?? palette,
      text_scale: next.text_scale ?? textScale,
      motion_preference: next.motion_preference ?? motionPref,
      experience_settings: nextExp,
    };
    setAppearanceMode(merged.appearance_mode);
    setPalette(merged.accent_palette);
    setTextScale(merged.text_scale);
    setMotionPref(merged.motion_preference);
    setFontFamily(nextExp.font_family || 'default');
    setLayoutSize(nextExp.layout_size || 'medium');
    setExtraExpSettings(nextExp);

    // Persists directly to menocare_visual_prefs_v1 and updates document attributes live
    if (next.appearance_mode !== undefined || next.accent_palette !== undefined) {
      applyVisualPreferencesWithWipe(merged, transitionOrigin, true);
    } else {
      applyVisualPreferences(merged, true);
    }
    try {
      localStorage.setItem(LEGACY_VISUAL_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage errors
    }
  };

  const handleRestoreVisualDefaults = () => {
    updateVisual({
      appearance_mode: DEFAULT_VISUAL_PREFERENCES.appearance_mode,
      accent_palette: DEFAULT_VISUAL_PREFERENCES.accent_palette,
      text_scale: DEFAULT_VISUAL_PREFERENCES.text_scale,
      motion_preference: DEFAULT_VISUAL_PREFERENCES.motion_preference,
      font_family: 'default',
      layout_size: 'medium',
    });
    onNavPrefsChange?.({ nav_layout: 'vertical', sidebar_mode: 'collapsible' });
    toast.success('Appearance restored', 'Theme, palette, typography, and navigation reset.');
  };

  // Handlers — Notifications & Queue
  const toggleNotif = (key: keyof typeof prefs.notifications, checked: boolean) => {
    updatePrefs({
      notifications: {
        ...prefs.notifications,
        [key]: checked,
      },
    });
    toast.success('Notification preference saved');
  };

  // Handlers — Data Exports & Workspace Resets
  const handleExportCohortCsv = async () => {
    if (exportingCohort) return;
    setExportingCohort(true);
    try {
      let rowsSource: any[] = [];
      try {
        const fetched = await api.listAuthorizedPatients();
        rowsSource = Array.isArray(fetched) ? fetched : [];
      } catch {
        rowsSource = Array.isArray(patients) ? patients : [];
      }

      if (rowsSource.length === 0) {
        toast.info('No linked patients to export', 'Authorized patients will appear once paired.');
        return;
      }

      const headers = [
        'Patient ID',
        'Full Name',
        'Email',
        'Age',
        'STRAW+10 Stage',
        'Unreviewed Alerts',
        'High Priority',
        'Active Medications',
        'Linked At',
      ];
      const rows = rowsSource.map((p) => {
        const meds = Array.isArray(p.current_medications)
          ? p.current_medications.join('; ')
          : p.current_medications || '';
        return [
          p.patient_id || p.id || '',
          p.full_name || '',
          p.email || '',
          p.age ?? '',
          p.straw_stage || '',
          p.unacknowledged_alerts_count ?? 0,
          p.has_high_priority_alerts ? 'Yes' : 'No',
          meds,
          p.linked_at || '',
        ];
      });
      downloadCsvFile(`menocare-patient-cohort-${getTodayFileDate()}.csv`, headers, rows);
      toast.success('Cohort CSV exported', `${rows.length} patient records downloaded.`);
    } catch (err: any) {
      toast.error('Export failed', err?.message || 'Unable to export cohort CSV.');
    } finally {
      setExportingCohort(false);
    }
  };

  const handleExportConsultationsCsv = async () => {
    if (exportingConsults) return;
    setExportingConsults(true);
    try {
      let rowsSource: any[] = [];
      try {
        const fetched = await api.listAppointments();
        rowsSource = Array.isArray(fetched) ? fetched : [];
      } catch {
        rowsSource = Array.isArray(appointments) ? appointments : [];
      }

      if (rowsSource.length === 0) {
        toast.info('No consultations to export', 'Scheduled and past consultations will export here.');
        return;
      }

      const headers = [
        'Consultation ID',
        'Patient Name',
        'Patient ID',
        'Date',
        'Status',
        'Reason / Clinical Notes',
        'Video Meeting Link',
      ];
      const rows = rowsSource.map((a) => [
        a.id || '',
        a.patient_name || '',
        a.patient_id || '',
        a.requested_date || a.date_time || '',
        a.status || '',
        a.reason || '',
        a.meeting_link || '',
      ]);
      downloadCsvFile(`menocare-consultations-${getTodayFileDate()}.csv`, headers, rows);
      toast.success('Consultations CSV exported', `${rows.length} consultation records downloaded.`);
    } catch (err: any) {
      toast.error('Export failed', err?.message || 'Unable to export consultations CSV.');
    } finally {
      setExportingConsults(false);
    }
  };

  const handleResetDashboardLayout = async () => {
    if (resettingLayout) return;
    setResettingLayout(true);
    try {
      // Await the server reset first — never report success or drop cache if the server rejects it.
      await api.resetPageLayout('doctor_overview');
      try {
        localStorage.removeItem(layoutCacheKey);
      } catch {
        // Local cache cleanup is best-effort once server reset succeeds
      }
      setSelectedPresetId(DOCTOR_LAYOUT_PRESET_LIST[0]?.id || 'editorial_bento');
      toast.success('Dashboard layout reset', 'Overview restored to the default editorial layout.');
    } catch (err: any) {
      toast.error(
        'Could not reset dashboard layout',
        err?.message || 'The server rejected the reset. Please check your connection and try again.'
      );
    } finally {
      setResettingLayout(false);
    }
  };

  const handleResetLocalPreferences = () => {
    const restored = resetDoctorPreferences();
    setTelehealthUrlDraft(restored.telehealthUrlTemplate);
    toast.success(
      'Local clinical preferences reset',
      'Windows, lab units, templates, quiet hours, and shortcuts restored to defaults.'
    );
  };

  const inputClass =
    'w-full h-11 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[var(--text-primary)] disabled:opacity-75 disabled:bg-[var(--surface-tint)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors';

  return (
    <SettingsShell
      title="Settings"
      subtitle="Manage your clinician credentials, clinical defaults, triage alerts, appearance, and workspace tools."
      roleBadge="Clinician Account"
      roleIcon={<Shield className="w-3.5 h-3.5" aria-hidden="true" />}
      sections={[
        {
          id: 'profile',
          label: 'Profile & Pairing',
          description: 'Credentials & patient invite',
          icon: User,
          group: 'Account',
        },
        {
          id: 'clinical',
          label: 'Clinical Defaults',
          description: 'Windows, presets & templates',
          icon: SlidersHorizontal,
          group: 'Clinical',
        },
        {
          id: 'notifications',
          label: 'Triage & Notifications',
          description: 'Alerts, queue & quiet hours',
          icon: Bell,
          group: 'Clinical',
        },
        {
          id: 'appearance',
          label: 'Appearance & Workspace',
          description: 'Theme, typography & nav',
          icon: Palette,
          group: 'Display',
        },
        {
          id: 'workspace',
          label: 'Shortcuts & Data',
          description: 'Hotkeys, exports & reset',
          icon: Keyboard,
          group: 'Display',
        },
      ]}
      activeSection={section}
      onSelectSection={(id) => setSection(id as SettingsSectionId)}
    >
      {/* =================================================================== */}
      {/* 1. PROFILE & PAIRING (Account)                                      */}
      {/* =================================================================== */}
      {section === 'profile' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveProfile}>
            <SettingsCard
              title="Clinician & Practice Details"
              description="Shown to patients connected to your clinic."
              icon={<Stethoscope className="w-4 h-4" aria-hidden="true" />}
              headerAction={
                !isEditing ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSaveError(null);
                      setIsEditing(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-semibold bg-[var(--surface-tint)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                    <span>Edit Profile</span>
                  </button>
                ) : undefined
              }
            >
              {/* Compact Non-Duplicative Account Email Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] text-[12.5px]">
                <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                  <Mail className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <span>Account Email</span>
                </span>
                <span className="font-medium text-[var(--text-primary)] truncate">
                  {resolvedEmail || '—'}
                </span>
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-[12.5px] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{saveError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
                <div>
                  <label
                    htmlFor="doc-full-name"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Full Name *
                  </label>
                  <input
                    id="doc-full-name"
                    type="text"
                    disabled={!isEditing}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-specialty"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Specialty
                  </label>
                  <input
                    id="doc-specialty"
                    type="text"
                    disabled={!isEditing}
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Gynecology & Menopause Care…"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-license"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    License / Registration Number
                  </label>
                  <input
                    id="doc-license"
                    type="text"
                    spellCheck={false}
                    disabled={!isEditing}
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    placeholder="Optional…"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-clinic-phone"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Clinic Phone
                  </label>
                  <input
                    id="doc-clinic-phone"
                    type="tel"
                    disabled={!isEditing}
                    value={clinicPhone}
                    onChange={(e) => setClinicPhone(e.target.value)}
                    placeholder="Optional…"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="doc-clinic-name"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Clinic / Practice Name
                  </label>
                  <input
                    id="doc-clinic-name"
                    type="text"
                    disabled={!isEditing}
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    placeholder="Midlife Women’s Health Clinic…"
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="doc-clinic-address"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Clinic Address
                  </label>
                  <textarea
                    id="doc-clinic-address"
                    rows={2}
                    disabled={!isEditing}
                    value={clinicAddress}
                    onChange={(e) => setClinicAddress(e.target.value)}
                    placeholder="Optional…"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[var(--text-primary)] disabled:opacity-75 disabled:bg-[var(--surface-tint)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] transition-colors"
                  />
                </div>
              </div>

              {isEditing && (
                <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[12.5px] font-medium bg-[var(--surface-tint)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="mc-press inline-flex items-center gap-1.5 h-10 px-5 rounded-full text-[12.5px] font-semibold bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isSaving ? 'Saving…' : 'Save Changes'}</span>
                  </button>
                </div>
              )}
            </SettingsCard>
          </form>

          {/* Practice Pairing Card */}
          <SettingsCard
            title="Practice Pairing & Patient Invite"
            description="Share your secure clinic pairing code so patients can link their longitudinal logs and verified labs to your roster."
            icon={<Shield className="w-4 h-4" aria-hidden="true" />}
          >
            <div className="rounded-2xl p-4 sm:p-5 bg-[var(--accent-wash)] border border-[var(--accent-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)] block">
                  Active Clinic Pairing Code
                </span>
                <span
                  translate="no"
                  className="font-mono text-[22px] sm:text-[24px] font-semibold tracking-[0.08em] text-[var(--primary)] block"
                >
                  {doctorProfile?.active_code || 'Pending'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!doctorProfile?.active_code}
                  onClick={handleCopyCode}
                  className="mc-press min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[12.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  )}
                  <span>{copiedCode ? 'Code Copied' : 'Copy Pairing Code'}</span>
                </button>

                <button
                  type="button"
                  disabled={!doctorProfile?.active_code}
                  onClick={handleCopyInviteMessage}
                  className="mc-press min-h-[40px] sm:min-h-0 sm:h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  {copiedInvite ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <MessageSquareText className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedInvite ? 'Invite Copied' : 'Copy Patient Invite Message'}</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl p-3.5 bg-[var(--surface-panel)] border border-[var(--border-hairline)] space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] block">
                Onboarding Invite Preview
              </span>
              <pre className="text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap font-sans leading-relaxed m-0">
                {inviteMessageText}
              </pre>
            </div>
          </SettingsCard>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. CLINICAL DEFAULTS (Clinical)                                     */}
      {/* =================================================================== */}
      {section === 'clinical' && (
        <div className="space-y-5">
          <SettingsCard
            title="Clinical Workspace Defaults"
            description="Configure default lookback windows, dashboard layout presets, lab units, and telehealth video room URLs."
            icon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
          >
            <div className="divide-y divide-[var(--border-hairline)]">
              {/* Default Reporting Window */}
              <div className="py-4 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Default Reporting Window
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
                    Initial timeframe loaded across patient charts, symptom trajectories, and practice metrics.
                  </p>
                </div>
                <div className="shrink-0 self-start sm:self-center">
                  <SegmentedControl<DoctorWindowDays>
                    ariaLabel="Default reporting window"
                    size="sm"
                    value={prefs.defaultWindowDays}
                    onChange={(days) => {
                      updatePrefs({ defaultWindowDays: days });
                      toast.success(`Default reporting window set to ${days} days`);
                    }}
                    options={[
                      { value: 7, label: '7d' },
                      { value: 30, label: '30d' },
                      { value: 60, label: '60d' },
                      { value: 90, label: '90d' },
                    ]}
                  />
                </div>
              </div>

              {/* Lab Reference Display Units */}
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Lab Reference Display Units
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
                    Switch verified hormone, thyroid, and metabolic analytes between US Conventional (pg/mL, ng/dL) and SI International (pmol/L, nmol/L).
                  </p>
                </div>
                <div className="shrink-0 self-start sm:self-center">
                  <SegmentedControl<LabUnitSystem>
                    ariaLabel="Lab reference display units"
                    size="sm"
                    value={prefs.labUnitSystem}
                    onChange={(unitSystem) => {
                      updatePrefs({ labUnitSystem: unitSystem });
                      toast.success(
                        unitSystem === 'si'
                          ? 'SI International units enabled'
                          : 'Conventional US units enabled'
                      );
                    }}
                    options={[
                      { value: 'conventional', label: 'Conventional US' },
                      { value: 'si', label: 'SI International' },
                    ]}
                  />
                </div>
              </div>

              {/* Default Dashboard Layout Preset */}
              <div className="py-4 space-y-3">
                <div className="space-y-0.5">
                  <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--text-primary)]">
                    <LayoutGrid className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                    <span>Default Dashboard Layout Preset</span>
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
                    Choose a curated widget composition for your Overview Command Center and apply it directly to your account.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <select
                    aria-label="Dashboard layout preset"
                    value={selectedPresetId}
                    onChange={(e) => setSelectedPresetId(e.target.value)}
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                  >
                    {DOCTOR_LAYOUT_PRESET_LIST.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({preset.category})
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={isApplyingPreset}
                    onClick={handleApplyLayoutPreset}
                    className="mc-press h-10 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] shrink-0 cursor-pointer"
                  >
                    {isApplyingPreset ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Saving…</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Apply &amp; Save to Dashboard</span>
                      </>
                    )}
                  </button>
                </div>

                {selectedPreset && (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {selectedPreset.tagline}
                  </p>
                )}
              </div>

              {/* Telehealth Video Room URL Template */}
              <form onSubmit={handleSaveTelehealthTemplate} className="pt-4 space-y-3">
                <div className="space-y-0.5">
                  <label
                    htmlFor="doc-telehealth-url"
                    className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--text-primary)]"
                  >
                    <Video className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                    <span>Telehealth Video Room URL Template</span>
                  </label>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
                    Use <code className="px-1.5 py-0.5 rounded bg-[var(--surface-tint)] border border-[var(--border-hairline)] text-[11px] font-mono text-[var(--primary)]">{'{patient_slug}'}</code> for per-patient rooms (Jitsi, Doxy.me, Zoom, or Google Meet).
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    id="doc-telehealth-url"
                    type="text"
                    spellCheck={false}
                    value={telehealthUrlDraft}
                    onChange={(e) => setTelehealthUrlDraft(e.target.value)}
                    placeholder="https://meet.jit.si/MenoCare-{patient_slug}"
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[13px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      className="mc-press h-10 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save URL</span>
                    </button>
                    {telehealthUrlDraft !== DEFAULT_DOCTOR_PREFERENCES.telehealthUrlTemplate && (
                      <button
                        type="button"
                        onClick={() => {
                          setTelehealthUrlDraft(DEFAULT_DOCTOR_PREFERENCES.telehealthUrlTemplate);
                          updatePrefs({
                            telehealthUrlTemplate: DEFAULT_DOCTOR_PREFERENCES.telehealthUrlTemplate,
                          });
                          toast.success('Reset to default Jitsi template');
                        }}
                        className="h-10 px-3 rounded-full bg-[var(--surface-tint)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-[11.5px] text-[var(--text-muted)] truncate">
                  Preview:{' '}
                  <span className="font-mono text-[var(--text-secondary)]">
                    {resolvedTelehealthPreview}
                  </span>
                </p>
              </form>
            </div>
          </SettingsCard>

          {/* Reusable Clinical Templates Manager */}
          <SettingsCard
            title="Reusable Clinical Templates"
            description="Manage custom quick replies for patient chat and structured SOAP note snippets."
            icon={<MessageSquareText className="w-4 h-4" aria-hidden="true" />}
            headerAction={
              <SegmentedControl<'chat' | 'soap'>
                size="sm"
                ariaLabel="Template type"
                value={templateTab}
                onChange={setTemplateTab}
                options={[
                  { value: 'chat', label: 'Chat Replies', badge: prefs.chatTemplates.length },
                  { value: 'soap', label: 'SOAP Snippets', badge: prefs.soapTemplates.length },
                ]}
              />
            }
          >
            {templateTab === 'chat' ? (
              <div className="space-y-4">
                <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] overflow-hidden">
                  {prefs.chatTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)] block">
                          {tpl.label}
                        </span>
                        <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                          {tpl.body}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteChatTemplate(tpl.id)}
                        aria-label={`Delete ${tpl.label}`}
                        title="Delete quick reply"
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--blush-text)] hover:bg-[var(--blush-fill)] transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleAddChatTemplate}
                  className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                      Add Patient Chat Quick Reply
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updatePrefs({ chatTemplates: DEFAULT_CHAT_TEMPLATES });
                        toast.success('Default chat replies restored');
                      }}
                      className="text-[11.5px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      Restore defaults
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5">
                    <input
                      type="text"
                      value={newChatLabel}
                      onChange={(e) => setNewChatLabel(e.target.value)}
                      placeholder="Short label (e.g. Post-Visit Follow-Up)"
                      className="w-full h-9 px-3 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    />
                    <textarea
                      rows={2}
                      value={newChatBody}
                      onChange={(e) => setNewChatBody(e.target.value)}
                      placeholder="Write a reusable clinical message for patients…"
                      className="w-full p-3 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] resize-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="mc-press h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Quick Reply</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] overflow-hidden">
                  {prefs.soapTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1 text-[12px]">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)] block">
                          {tpl.label}
                        </span>
                        {tpl.subjective && (
                          <p className="text-[var(--text-secondary)] leading-snug">
                            <strong className="text-[var(--text-primary)]">S:</strong> {tpl.subjective}
                          </p>
                        )}
                        {tpl.assessment && (
                          <p className="text-[var(--text-secondary)] leading-snug">
                            <strong className="text-[var(--text-primary)]">A:</strong> {tpl.assessment}
                          </p>
                        )}
                        {tpl.plan && (
                          <p className="text-[var(--text-secondary)] leading-snug">
                            <strong className="text-[var(--text-primary)]">P:</strong> {tpl.plan}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteSoapTemplate(tpl.id)}
                        aria-label={`Delete ${tpl.label}`}
                        title="Delete SOAP snippet"
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--blush-text)] hover:bg-[var(--blush-fill)] transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleAddSoapTemplate}
                  className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                      Add SOAP Note Snippet
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updatePrefs({ soapTemplates: DEFAULT_SOAP_TEMPLATES });
                        toast.success('Default SOAP snippets restored');
                      }}
                      className="text-[11.5px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      Restore defaults
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5">
                    <input
                      type="text"
                      value={newSoapLabel}
                      onChange={(e) => setNewSoapLabel(e.target.value)}
                      placeholder="Snippet title (e.g. Sleep & Bone Health Review)"
                      className="w-full h-9 px-3 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <textarea
                        rows={2}
                        value={newSoapSubjective}
                        onChange={(e) => setNewSoapSubjective(e.target.value)}
                        placeholder="Subjective (S)…"
                        className="w-full p-2.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] resize-none"
                      />
                      <textarea
                        rows={2}
                        value={newSoapAssessment}
                        onChange={(e) => setNewSoapAssessment(e.target.value)}
                        placeholder="Assessment (A)…"
                        className="w-full p-2.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] resize-none"
                      />
                      <textarea
                        rows={2}
                        value={newSoapPlan}
                        onChange={(e) => setNewSoapPlan(e.target.value)}
                        placeholder="Plan (P)…"
                        className="w-full p-2.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] resize-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="mc-press h-9 px-4 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add SOAP Snippet</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </SettingsCard>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. TRIAGE & NOTIFICATIONS (Clinical)                                */}
      {/* =================================================================== */}
      {section === 'notifications' && (
        <NotificationSettingsList
          title="Triage & Clinical Notifications"
          description="Control which clinical events surface in your queue and configure quiet hours."
          items={[
            {
              id: 'doc-urgent',
              title: 'Urgent Clinical Reviews',
              description:
                'Highlight new red-flag symptom or bleeding observations in your review queue.',
              checked: prefs.notifications.urgentReviews,
              onChange: (checked) => toggleNotif('urgentReviews', checked),
            },
            {
              id: 'doc-appts',
              title: 'Consultation Requests & Updates',
              description:
                'Notify when a patient requests, confirms, or cancels a telehealth visit.',
              checked: prefs.notifications.appointments,
              onChange: (checked) => toggleNotif('appointments', checked),
            },
            {
              id: 'doc-msgs',
              title: 'Patient Messages',
              description: 'Notify when a linked patient sends a secure clinical message.',
              checked: prefs.notifications.patientMessages,
              onChange: (checked) => toggleNotif('patientMessages', checked),
            },
            {
              id: 'doc-labs',
              title: 'New Lab Uploads',
              description:
                'Notify when a patient uploads or verifies a laboratory report.',
              checked: prefs.notifications.labReports,
              onChange: (checked) => toggleNotif('labReports', checked),
            },
          ]}
        >
          {/* Default Review Queue View */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                Default Review Queue View
              </span>
              <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
                Choose whether your Overview triage queue opens on all pending items or urgent red flags only.
              </p>
            </div>
            <div className="shrink-0 self-start sm:self-center">
              <SegmentedControl<DoctorQueueDefaultTab>
                ariaLabel="Default review queue view"
                size="sm"
                value={prefs.defaultQueueTab}
                onChange={(tab) => {
                  updatePrefs({ defaultQueueTab: tab });
                  toast.success(
                    tab === 'urgent'
                      ? 'Queue defaults to Urgent Only'
                      : 'Queue defaults to All Pending'
                  );
                }}
                options={[
                  { value: 'pending', label: 'Pending' },
                  { value: 'urgent', label: 'Urgent Only' },
                ]}
              />
            </div>
          </div>

          {/* Quiet Hours */}
          <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                Quiet Hours
              </span>
              <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
                {prefs.quietHoursStart && prefs.quietHoursEnd
                  ? `Non-urgent workspace chimes paused ${prefs.quietHoursStart} – ${prefs.quietHoursEnd}.`
                  : 'Pause non-urgent notification banners outside your clinical hours.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <span>Start</span>
                <input
                  type="time"
                  aria-label="Quiet hours start time"
                  value={prefs.quietHoursStart}
                  onChange={(e) => updatePrefs({ quietHoursStart: e.target.value })}
                  className="h-9 px-2.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                />
              </label>
              <span className="text-[var(--text-muted)]" aria-hidden="true">
                –
              </span>
              <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <span>End</span>
                <input
                  type="time"
                  aria-label="Quiet hours end time"
                  value={prefs.quietHoursEnd}
                  onChange={(e) => updatePrefs({ quietHoursEnd: e.target.value })}
                  className="h-9 px-2.5 rounded-xl bg-[var(--input)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
                />
              </label>
              {(prefs.quietHoursStart || prefs.quietHoursEnd) && (
                <button
                  type="button"
                  onClick={() => {
                    updatePrefs({ quietHoursStart: '', quietHoursEnd: '' });
                    toast.success('Quiet hours cleared');
                  }}
                  className="h-9 px-3 rounded-full bg-[var(--surface-tint)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </NotificationSettingsList>
      )}

      {/* =================================================================== */}
      {/* 4. APPEARANCE & WORKSPACE (Display)                                 */}
      {/* =================================================================== */}
      {section === 'appearance' && (
        <AppearanceSettingsPanel
          appearanceMode={appearanceMode}
          accentPalette={palette}
          textScale={textScale}
          motionPref={motionPref}
          fontFamily={fontFamily}
          layoutSize={layoutSize}
          navLayout={navLayout}
          sidebarMode={sidebarMode}
          showExtendedTypography={true}
          showNavigationControls={Boolean(onNavPrefsChange)}
          onChangeAppearance={(mode, event) => updateVisual({ appearance_mode: mode }, event)}
          onChangePalette={(pal, event) => updateVisual({ accent_palette: pal }, event)}
          onChangeTextScale={(scale) => updateVisual({ text_scale: scale })}
          onChangeMotion={(motion) => updateVisual({ motion_preference: motion })}
          onChangeFontFamily={(font) => updateVisual({ font_family: font })}
          onChangeLayoutSize={(size) => updateVisual({ layout_size: size })}
          onChangeNavLayout={(layout) => onNavPrefsChange?.({ nav_layout: layout })}
          onChangeSidebarMode={(mode) => onNavPrefsChange?.({ sidebar_mode: mode })}
          onRestoreDefaults={handleRestoreVisualDefaults}
        />
      )}

      {/* =================================================================== */}
      {/* 5. SHORTCUTS & DATA (Display)                                       */}
      {/* =================================================================== */}
      {section === 'workspace' && (
        <div className="space-y-5">
          {/* Keyboard Shortcuts */}
          <SettingsCard
            title="Keyboard Shortcuts"
            description="Navigate your clinical workspace rapidly without leaving the keyboard."
            icon={<Keyboard className="w-4 h-4" aria-hidden="true" />}
          >
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
              <label htmlFor="switch-single-key-shortcuts" className="min-w-0 flex-1 cursor-pointer">
                <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Single-Key Workspace Shortcuts
                </span>
                <span className="block text-[12px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  Enable two-step navigation sequences (<span className="font-mono">g o</span>,{' '}
                  <span className="font-mono">g p</span>, <span className="font-mono">g c</span>,{' '}
                  <span className="font-mono">g l</span>, <span className="font-mono">g m</span>,{' '}
                  <span className="font-mono">g s</span>) outside text inputs.
                </span>
              </label>
              <Switch
                id="switch-single-key-shortcuts"
                checked={prefs.enableKeyboardShortcuts}
                onChange={(checked) => {
                  updatePrefs({ enableKeyboardShortcuts: checked });
                  toast.success(
                    checked ? 'Workspace shortcuts enabled' : 'Workspace shortcuts paused'
                  );
                }}
                ariaLabel="Toggle single-key workspace shortcuts"
              />
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {KEYBOARD_SHORTCUT_ROWS.map((row) => {
                const isWorkspaceSeq = row.category === 'Workspace';
                return (
                  <div
                    key={row.label}
                    className={`py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-[12.5px] ${
                      isWorkspaceSeq && !prefs.enableKeyboardShortcuts ? 'opacity-50' : ''
                    }`}
                  >
                    <span className="text-[var(--text-primary)]">{row.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {row.keys.map((key, idx) => (
                        <React.Fragment key={`${row.label}-${key}-${idx}`}>
                          {idx > 0 && row.keys.length === 2 && row.keys[0] === 'g' && (
                            <span className="text-[10.5px] text-[var(--text-muted)]">then</span>
                          )}
                          <kbd className="px-2 py-0.5 rounded-md bg-[var(--surface-tint)] border border-[var(--border-subtle)] font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                            {key}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </SettingsCard>

          {/* Clinical Data Exports */}
          <SettingsCard
            title="Clinical Data Exports"
            description="Download live CSV snapshots of your authorized patient cohort and scheduled consultations."
            icon={<FileSpreadsheet className="w-4 h-4" aria-hidden="true" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[13.5px] font-semibold text-[var(--text-primary)] block">
                    Authorized Patient Cohort
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    Exports active linked patients, STRAW+10 stage, alert counts, and medications.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exportingCohort}
                  onClick={handleExportCohortCsv}
                  className="mc-press h-9 px-4 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:text-[var(--primary)] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  {exportingCohort ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" aria-hidden="true" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  )}
                  <span>{exportingCohort ? 'Exporting…' : 'Export Cohort CSV'}</span>
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--surface-tint)] border border-[var(--border-hairline)] flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[13.5px] font-semibold text-[var(--text-primary)] block">
                    Consultations Ledger
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    Exports upcoming, completed, and cancelled consultations with visit notes and links.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exportingConsults}
                  onClick={handleExportConsultationsCsv}
                  className="mc-press h-9 px-4 rounded-full bg-[var(--card-bg)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-wash)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:text-[var(--primary)] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] cursor-pointer"
                >
                  {exportingConsults ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--primary)]" aria-hidden="true" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  )}
                  <span>{exportingConsults ? 'Exporting…' : 'Export Consultations CSV'}</span>
                </button>
              </div>
            </div>
          </SettingsCard>

          {/* Reset Controls */}
          <SettingsCard
            title="Workspace Reset"
            description="Restore your Overview widget layout or clear locally stored clinical defaults without affecting patient records."
            icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
          >
            <div className="divide-y divide-[var(--border-hairline)]">
              <div className="py-3.5 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Reset Dashboard Layout
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Restores the Overview Command Center widgets to the default Editorial Bento preset.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resettingLayout}
                  onClick={handleResetDashboardLayout}
                  className="mc-press h-9 px-4 rounded-full bg-[var(--surface-tint)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-secondary)] text-[12.5px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>{resettingLayout ? 'Resetting…' : 'Reset Dashboard Layout'}</span>
                </button>
              </div>

              <div className="py-3.5 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Reset Local Preferences
                  </span>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Clears custom reporting window, lab unit display, telehealth template, quick replies, SOAP snippets, and quiet hours.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetLocalPreferences}
                  className="mc-press h-9 px-4 rounded-full bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Local Preferences</span>
                </button>
              </div>
            </div>
          </SettingsCard>
        </div>
      )}
    </SettingsShell>
  );
};
