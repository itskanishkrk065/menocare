import React, { useEffect, useRef, useState } from 'react';
import { Check, SlidersHorizontal, ShieldAlert } from 'lucide-react';
import { api } from '../../api/client';
import type {
  AdaptiveDensityLevel,
  ExperienceSettings,
  PersonalisationProfile,
} from '../../types/personalisation';
import { NotificationSettingsList } from '../shared/settings/NotificationSettingsList';
import { useToast } from '../shared';

interface NotificationCentrePanelProps {
  profile: PersonalisationProfile | null;
  expSettings: ExperienceSettings;
  onChangeExp: (next: ExperienceSettings) => void;
  onUpdated?: (updated: PersonalisationProfile) => void;
}

export const NotificationCentrePanel: React.FC<NotificationCentrePanelProps> = ({
  profile,
  expSettings,
  onChangeExp,
  onUpdated,
}) => {
  const toast = useToast();
  const [apptEnabled, setApptEnabled] = useState<boolean>(
    profile?.reminder_appointments_enabled ?? true
  );
  const [checkinEnabled, setCheckinEnabled] = useState<boolean>(
    profile?.reminder_checkin_enabled ?? false
  );
  const [medTime, setMedTime] = useState<string>(
    profile?.reminder_medication_time || ''
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Tracks unsaved edits so a late-arriving `profile` update never clobbers what the
  // patient is currently typing. Resets if a different account's profile loads.
  const hasUnsavedChangesRef = useRef(false);
  const lastProfileEmailRef = useRef<string | null>(profile?.email ?? null);

  // `profile` usually arrives after first render (and again after every save), so the
  // reminder fields must follow it instead of only reading it in the initial state.
  useEffect(() => {
    if (!profile) return;
    const incomingEmail = profile.email ?? null;
    if (incomingEmail && lastProfileEmailRef.current && incomingEmail !== lastProfileEmailRef.current) {
      hasUnsavedChangesRef.current = false;
    }
    lastProfileEmailRef.current = incomingEmail;
    if (hasUnsavedChangesRef.current) return;
    setApptEnabled(profile.reminder_appointments_enabled ?? true);
    setCheckinEnabled(profile.reminder_checkin_enabled ?? false);
    setMedTime(profile.reminder_medication_time || '');
  }, [profile]);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await api.updatePersonalisation({
        reminder_appointments_enabled: apptEnabled,
        reminder_checkin_enabled: checkinEnabled,
        reminder_medication_time: medTime.trim() || null,
        experience_settings: expSettings,
      });
      hasUnsavedChangesRef.current = false;
      onUpdated?.(updated);
      toast.success('Notification preferences saved');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save notification preferences.');
    } finally {
      setSaving(false);
    }
  };

  const quietHoursStart = expSettings.quiet_hours_start || '';
  const quietHoursEnd = expSettings.quiet_hours_end || '';
  const quietHoursLabel =
    quietHoursStart && quietHoursEnd
      ? `Quiet hours from ${quietHoursStart} to ${quietHoursEnd}`
      : quietHoursStart
      ? `Quiet hours from ${quietHoursStart}`
      : quietHoursEnd
      ? `Quiet hours end at ${quietHoursEnd} — add a start time to turn them on`
      : 'No quiet hours set';

  return (
    <NotificationSettingsList
      title="Notifications & Reminders"
      description="Choose which gentle reminders you want, when they appear, and quiet hours."
      items={[
        {
          id: 'pat-checkin',
          title: 'Daily Check-In Reminders',
          description: 'Gentle prompt when today’s symptom check-in is open.',
          checked: checkinEnabled,
          onChange: (v) => {
            hasUnsavedChangesRef.current = true;
            setCheckinEnabled(v);
          },
        },
        {
          id: 'pat-appts',
          title: 'Appointment Reminders',
          description: 'Upcoming consultation and visit-preparation notices.',
          checked: apptEnabled,
          onChange: (v) => {
            hasUnsavedChangesRef.current = true;
            setApptEnabled(v);
          },
        },
        {
          id: 'pat-followup',
          title: 'Follow-Up Reminders',
          description: 'Saved doctor questions and next-step prompts.',
          checked: expSettings.follow_up_reminders,
          onChange: (v) => onChangeExp({ ...expSettings, follow_up_reminders: v }),
        },
        {
          id: 'pat-updates',
          title: 'Health Insights & Milestones',
          description: 'Calm notifications when new personal patterns or milestones unlock.',
          checked: expSettings.app_updates,
          onChange: (v) => onChangeExp({ ...expSettings, app_updates: v }),
        },
      ]}
    >
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-[12.5px] font-medium"
        >
          {errorMsg}
        </div>
      )}

      {/* Schedule, Quiet Hours, Frequency & Channel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="space-y-1.5">
          <label htmlFor="notif-med-time" className="text-[12px] font-medium text-[var(--text-secondary)] block">
            Medication Reminder Time
          </label>
          <input
            id="notif-med-time"
            type="time"
            value={medTime}
            onChange={(e) => {
              hasUnsavedChangesRef.current = true;
              setMedTime(e.target.value);
            }}
            className="w-full h-10 px-3 rounded-xl bg-[var(--input)] border border-[var(--card-border)] text-[13px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="notif-quiet-start" className="text-[12px] font-medium text-[var(--text-secondary)] block">
            Quiet Hours Start
          </label>
          <input
            id="notif-quiet-start"
            type="time"
            value={quietHoursStart}
            onChange={(e) =>
              onChangeExp({ ...expSettings, quiet_hours_start: e.target.value || null })
            }
            className="w-full h-10 px-3 rounded-xl bg-[var(--input)] border border-[var(--card-border)] text-[13px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="notif-quiet-end" className="text-[12px] font-medium text-[var(--text-secondary)] block">
            Quiet Hours End <span className="text-[var(--text-muted)]">(optional)</span>
          </label>
          <input
            id="notif-quiet-end"
            type="time"
            value={quietHoursEnd}
            onChange={(e) =>
              onChangeExp({ ...expSettings, quiet_hours_end: e.target.value || null })
            }
            className="w-full h-10 px-3 rounded-xl bg-[var(--input)] border border-[var(--card-border)] text-[13px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="notif-freq" className="text-[12px] font-medium text-[var(--text-secondary)] block">
            Reminder Frequency
          </label>
          <select
            id="notif-freq"
            value={expSettings.reminder_frequency}
            onChange={(e) =>
              onChangeExp({
                ...expSettings,
                reminder_frequency: e.target.value as ExperienceSettings['reminder_frequency'],
              })
            }
            className="w-full h-10 px-3 rounded-xl bg-[var(--input)] border border-[var(--card-border)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="as_needed">As needed</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="notif-channel" className="text-[12px] font-medium text-[var(--text-secondary)] block">
            Delivery Channel
          </label>
          <select
            id="notif-channel"
            value={expSettings.reminder_channel}
            onChange={(e) =>
              onChangeExp({
                ...expSettings,
                reminder_channel: e.target.value as ExperienceSettings['reminder_channel'],
              })
            }
            className="w-full h-10 px-3 rounded-xl bg-[var(--input)] border border-[var(--card-border)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
          >
            <option value="in_app">In-app only</option>
            <option value="email">Email</option>
            <option value="both">In-app + Email</option>
          </select>
        </div>
      </div>

      {/* Live Preview */}
      <div className="p-3.5 rounded-xl bg-[var(--accent-wash)] border border-[var(--accent-border)] space-y-1">
        <p className="text-[12.5px] font-medium text-[var(--text-primary)]">
          {medTime ? `Medication reminder at ${medTime}` : 'No medication time scheduled'} ·{' '}
          {quietHoursLabel}
        </p>
        <p className="text-[11.5px] text-[var(--text-secondary)] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
          <span>Clinically important safety notices remain visible regardless of reminder settings.</span>
        </p>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="mc-press min-h-[44px] px-5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-55 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Saving…' : 'Save Notifications'}</span>
        </button>
      </div>
    </NotificationSettingsList>
  );
};

interface AdaptiveDensityAndAnalyticsPanelProps {
  expSettings: ExperienceSettings;
  onChangeExp: (next: ExperienceSettings) => void;
}

export const AdaptiveDensityAndAnalyticsPanel: React.FC<AdaptiveDensityAndAnalyticsPanelProps> = ({
  expSettings,
  onChangeExp,
}) => {
  const levels: Array<{ id: AdaptiveDensityLevel; label: string; desc: string }> = [
    {
      id: 'simple',
      label: 'Keep it simple',
      desc: 'Main status, one observation, short text, and essential actions.',
    },
    {
      id: 'more',
      label: 'Show me more',
      desc: 'Relevant charts, supporting metrics, and period comparisons.',
    },
    {
      id: 'detailed',
      label: 'Give me more detail',
      desc: 'Full analytics, historical comparisons, and methodology notes.',
    },
  ];

  return (
    <div className="pt-4 border-t border-[var(--card-border)] space-y-4">
      <div className="flex items-center gap-2">
        <SlidersHorizontal className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
        <h3 className="font-serif text-base font-semibold text-[var(--text-primary)]">
          Adaptive Information Density &amp; Analytics
        </h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {levels.map((lvl) => {
          const active = expSettings.adaptive_density === lvl.id;
          return (
            <button
              key={lvl.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChangeExp({ ...expSettings, adaptive_density: lvl.id })}
              className={`mc-press p-3 rounded-xl border text-left transition-colors space-y-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)] ${
                active
                  ? 'bg-[var(--sage-fill)] border-[var(--primary)]'
                  : 'bg-[var(--page-bg)] border-[var(--card-border)]'
              }`}
            >
              <div className="text-xs font-semibold text-[var(--text-primary)]">{lvl.label}</div>
              <div className="text-[11px] text-[var(--text-secondary)]">{lvl.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="pref-chart-view" className="text-xs font-semibold text-[var(--text-primary)] block">
            Preferred component view
          </label>
          <select
            id="pref-chart-view"
            value={expSettings.preferred_chart_view}
            onChange={(e) =>
              onChangeExp({
                ...expSettings,
                preferred_chart_view: e.target.value as ExperienceSettings['preferred_chart_view'],
              })
            }
            className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--ring-soft)]"
          >
            <option value="chart">Chart view</option>
            <option value="summary">Summary view</option>
            <option value="both">Chart + Summary</option>
          </select>
        </div>

        <label className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center gap-2.5 cursor-pointer self-end">
          <input
            type="checkbox"
            checked={expSettings.show_comparisons}
            onChange={(e) => onChangeExp({ ...expSettings, show_comparisons: e.target.checked })}
          />
          <span className="text-xs font-medium text-[var(--text-primary)]">
            Show previous-period comparisons
          </span>
        </label>
      </div>
    </div>
  );
};
