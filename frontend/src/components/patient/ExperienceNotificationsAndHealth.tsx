import React, { useState } from 'react';
import { Bell, Check, SlidersHorizontal, ShieldAlert } from 'lucide-react';
import { api } from '../../api/client';
import type {
  AdaptiveDensityLevel,
  ExperienceSettings,
  PersonalisationProfile,
} from '../../types/personalisation';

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
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const updated = await api.updatePersonalisation({
        reminder_appointments_enabled: apptEnabled,
        reminder_checkin_enabled: checkinEnabled,
        reminder_medication_time: medTime.trim() || null,
        experience_settings: expSettings,
      });
      onUpdated?.(updated);
      setSavedMsg('Notification preferences saved');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save notification preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Notifications &amp; Reminders
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Choose which reminders you want, when they appear, and quiet hours.
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 rounded-xl bg-[var(--blush-fill)] text-[var(--blush-text)] text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {/* Reminder Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          {
            label: 'Daily check-in reminders',
            desc: 'Gentle prompt when today’s check-in is open',
            checked: checkinEnabled,
            onChange: setCheckinEnabled,
          },
          {
            label: 'Appointment reminders',
            desc: 'Upcoming consultation & preparation notices',
            checked: apptEnabled,
            onChange: setApptEnabled,
          },
          {
            label: 'Follow-up reminders',
            desc: 'Saved doctor questions & next-step reminders',
            checked: expSettings.follow_up_reminders,
            onChange: (v: boolean) => onChangeExp({ ...expSettings, follow_up_reminders: v }),
          },
          {
            label: 'Application updates',
            desc: 'New insights & milestone acknowledgements',
            checked: expSettings.app_updates,
            onChange: (v: boolean) => onChangeExp({ ...expSettings, app_updates: v }),
          },
        ].map((item) => (
          <label
            key={item.label}
            className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex items-start gap-2.5 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => item.onChange(e.target.checked)}
              className="mt-0.5"
            />
            <span className="space-y-0.5">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                {item.label}
              </span>
              <span className="block text-[11px] text-[var(--text-secondary)]">
                {item.desc}
              </span>
            </span>
          </label>
        ))}
      </div>

      {/* Schedule, Quiet Hours, Frequency & Channel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label htmlFor="notif-med-time" className="text-xs font-semibold text-[var(--text-primary)] block">
            Medication reminder time
          </label>
          <input
            id="notif-med-time"
            type="time"
            value={medTime}
            onChange={(e) => setMedTime(e.target.value)}
            className="w-full h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="notif-quiet-start" className="text-xs font-semibold text-[var(--text-primary)] block">
            Quiet hours start
          </label>
          <input
            id="notif-quiet-start"
            type="time"
            value={expSettings.quiet_hours_start || ''}
            onChange={(e) =>
              onChangeExp({ ...expSettings, quiet_hours_start: e.target.value || null })
            }
            className="w-full h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="notif-freq" className="text-xs font-semibold text-[var(--text-primary)] block">
            Reminder frequency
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
            className="w-full h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="as_needed">As needed</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="notif-channel" className="text-xs font-semibold text-[var(--text-primary)] block">
            Delivery channel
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
            className="w-full h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
          >
            <option value="in_app">In-app only</option>
            <option value="email">Email</option>
            <option value="both">In-app + Email</option>
          </select>
        </div>
      </div>

      {/* Live Notification Preview */}
      <div className="p-3.5 rounded-xl bg-[var(--sage-fill)] border border-[var(--primary)]/30 space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sage-text)]">
          Notification Preview ({expSettings.reminder_channel.replace('_', ' ')} · {expSettings.reminder_frequency})
        </div>
        <p className="text-xs text-[var(--text-primary)]">
          {medTime
            ? `Reminder scheduled for ${medTime}. `
            : 'No medication reminder time set. '}
          {expSettings.quiet_hours_start
            ? `Quiet hours begin at ${expSettings.quiet_hours_start}.`
            : 'No quiet hours set.'}
        </p>
        <p className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Clinically important safety notices remain visible regardless of reminder settings.</span>
        </p>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="h-10 px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Notifications'}
        </button>
        {savedMsg && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {savedMsg}
          </span>
        )}
      </div>
    </section>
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
              className={`p-3 rounded-xl border text-left transition-colors space-y-1 ${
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
            className="w-full h-10 px-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
          >
            <option value="chart">Chart view</option>
            <option value="summary">Summary view</option>
            <option value="both">Chart + Summary</option>
          </select>
        </div>

        <label className="p-3 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex items-center gap-2.5 cursor-pointer self-end h-10">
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
