import React, { useState } from 'react';
import {
  ShieldCheck,
  FileText,
  Navigation,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../api/client';
import type { ExperienceSettings, PersonalisationProfile } from '../../types/personalisation';
import { formatDoctorDisplayName } from './MyCareCompanionView';

const REPORT_SECTION_OPTIONS = [
  { id: 'summary', label: 'Current Health Summary' },
  { id: 'trends', label: 'Symptom Trends & Score' },
  { id: 'observations', label: 'Health Observations' },
  { id: 'medications', label: 'Medication History' },
  { id: 'cycle', label: 'Cycle & Bleeding Records' },
  { id: 'questions', label: 'Doctor Questions' },
];

const OPTIONAL_NAV_TABS = [
  { id: 'calendar', label: 'Calendar & Meds' },
  { id: 'telehealth', label: 'Visits & Chat' },
  { id: 'insights', label: 'Insights' },
  { id: 'reports', label: 'Reports' },
];

const LEARNING_TOPICS = [
  {
    id: 'basics',
    title: 'Menopause Basics',
    summary: 'Perimenopause and menopause are natural transitions driven by shifting estrogen and progesterone levels.',
    detail: 'Tracking symptoms over time helps you and your clinician see which changes are steady and which fluctuate.',
  },
  {
    id: 'hot_flashes',
    title: 'Hot Flashes',
    summary: 'Hormone shifts can temporarily narrow the brain’s comfort zone for body temperature.',
    detail: 'Noting triggers like warm rooms or late caffeine alongside your logs can help you spot patterns.',
  },
  {
    id: 'sleep',
    title: 'Sleep',
    summary: 'Night sweats and shifting hormone rhythms often affect how deeply you stay asleep.',
    detail: 'Consistent bedtimes and cooler sleeping environments are common supportive habits to discuss with your clinician.',
  },
  {
    id: 'mood',
    title: 'Mood & Emotional Wellbeing',
    summary: 'Fluctuating hormones can affect neurotransmitters involved in calm mood and stress resilience.',
    detail: 'Sharing mood trends alongside sleep quality gives your care team clearer context.',
  },
  {
    id: 'energy',
    title: 'Energy & Fatigue',
    summary: 'Disrupted sleep and hormonal shifts can contribute to daytime tiredness or brain fog.',
    detail: 'Persistent fatigue is worth discussing with your doctor, who may check routine labs like iron or thyroid.',
  },
  {
    id: 'cycle',
    title: 'Cycle Changes',
    summary: 'Cycles often become shorter, longer, heavier, or more spaced out during perimenopause.',
    detail: 'Any bleeding after 12 consecutive months without a period should always be reviewed promptly by your doctor.',
  },
  {
    id: 'visits',
    title: 'Preparing for Doctor Visits',
    summary: 'Bringing a concise summary of your top symptoms and 2–3 questions makes appointments more productive.',
    detail: 'Use Care & Visits or Preview Report to organize what you want to share.',
  },
];

interface PrivacyAndLearningPanelProps {
  profile: PersonalisationProfile | null;
  expSettings: ExperienceSettings;
  onChangeExp: (next: ExperienceSettings) => void;
  onUpdated?: (updated: PersonalisationProfile) => void;
  onOpenReport?: () => void;
}

export const PrivacyAndLearningPanel: React.FC<PrivacyAndLearningPanelProps> = ({
  profile,
  expSettings,
  onChangeExp,
  onUpdated,
  onOpenReport,
}) => {
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedTopic, setExpandedTopic] = useState<string | null>(null);

  const toggleReportSection = (id: string) => {
    const current = expSettings.default_report_sections || [];
    const next = current.includes(id)
      ? current.filter((x) => x !== id)
      : [...current, id];
    onChangeExp({ ...expSettings, default_report_sections: next });
  };

  const toggleHiddenTab = (tabId: string) => {
    const hidden = expSettings.hidden_tabs || [];
    const nextHidden = hidden.includes(tabId)
      ? hidden.filter((t) => t !== tabId)
      : [...hidden, tabId];
    onChangeExp({ ...expSettings, hidden_tabs: nextHidden });
  };

  const toggleTopic = (topicId: string) => {
    const topics = expSettings.preferred_topics || [];
    const nextTopics = topics.includes(topicId)
      ? topics.filter((t) => t !== topicId)
      : [...topics, topicId];
    onChangeExp({ ...expSettings, preferred_topics: nextTopics });
  };

  const handleSave = async (overrideExp?: ExperienceSettings) => {
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const updated = await api.updatePersonalisation({
        experience_settings: overrideExp || expSettings,
      });
      onUpdated?.(updated);
      setSavedMsg('Privacy, navigation & learning preferences saved');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[var(--blush-fill)] border border-[var(--urgent-border)] text-[var(--blush-text)] text-xs font-medium"
        >
          {errorMsg}
        </div>
      )}

      {/* Stage 5A: Privacy & Sharing Controls */}
      <section className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Privacy &amp; Sharing Controls
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Private journal entries and personal preferences remain private unless you explicitly choose to share them.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-1">
            <div className="font-semibold text-[var(--text-primary)]">Care Team Link</div>
            <div className="text-[var(--text-secondary)]">
              {profile?.linked_doctor_name
                ? `Linked to ${formatDoctorDisplayName(profile.linked_doctor_name)}. Only clinical assessments, labs, and explicitly shared items are visible.`
                : 'No clinician linked yet.'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] space-y-1">
            <div className="font-semibold text-[var(--text-primary)]">Journal &amp; Goals Privacy</div>
            <div className="text-[var(--text-secondary)]">
              Personal goals, journal entries, and appearance preferences are strictly private to you.
            </div>
          </div>
        </div>

        <label className="p-3.5 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={expSettings.share_notes_in_reports}
            onChange={(e) =>
              onChangeExp({ ...expSettings, share_notes_in_reports: e.target.checked })
            }
            className="mt-0.5"
          />
          <span className="space-y-0.5">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Allow eligible personal notes in doctor-preparation reports
            </span>
            <span className="block text-[11px] text-[var(--text-secondary)]">
              Off by default. You can always review and confirm before sharing any report.
            </span>
          </span>
        </label>
      </section>

      {/* Stage 5B: Configurable Health Reports */}
      <section className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Personal Health Report Sections
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose which sections to include when you preview a report.
              </p>
            </div>
          </div>
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              className="mc-press min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--page-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--primary)] hover:bg-[var(--sage-fill)] transition-colors cursor-pointer"
            >
              <span>Preview Report</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {REPORT_SECTION_OPTIONS.map((sec) => {
            const checked = (expSettings.default_report_sections || []).includes(sec.id);
            return (
              <label
                key={sec.id}
                className={`min-h-[44px] p-3 rounded-xl border cursor-pointer flex items-center gap-2 text-xs font-medium ${
                  checked
                    ? 'bg-[var(--sage-fill)] border-[var(--primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleReportSection(sec.id)}
                />
                <span>{sec.label}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Stage 6A: Custom Navigation */}
      <section className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <div>
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                Custom Navigation
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Show or hide optional top navigation tabs. Dashboard and Settings always stay visible.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const resetExp = { ...expSettings, hidden_tabs: [], pinned_tabs: [] };
              onChangeExp(resetExp);
              handleSave(resetExp);
            }}
            className="mc-press min-h-[40px] px-3 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-hover)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restore Default Navigation</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {OPTIONAL_NAV_TABS.map((tab) => {
            const isVisible = !(expSettings.hidden_tabs || []).includes(tab.id);
            return (
              <label
                key={tab.id}
                className={`min-h-[44px] p-3 rounded-xl border cursor-pointer flex items-center gap-2 text-xs font-medium ${
                  isVisible
                    ? 'bg-[var(--sage-fill)] border-[var(--primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)] text-[var(--text-secondary)]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isVisible}
                  onChange={() => toggleHiddenTab(tab.id)}
                />
                <span className="min-w-0 whitespace-normal leading-tight">{tab.label}</span>
              </label>
            );
          })}
        </div>
      </section>

      {/* Stage 6B: Personalised Learning Centre */}
      <section className="bg-[var(--card-bg)] rounded-2xl p-4 sm:p-5 border border-[var(--card-border)] space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
          <div>
            <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Personalised Learning Centre
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Clinician-reviewed educational guides. Educational only — not a diagnosis or treatment advice.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {LEARNING_TOPICS.map((topic) => {
            const isPreferred = (expSettings.preferred_topics || []).includes(topic.id);
            const isOpen = expandedTopic === topic.id;
            return (
              <div
                key={topic.id}
                className={`p-4 rounded-xl border space-y-2 ${
                  isPreferred
                    ? 'bg-[var(--accent-soft)] border-[var(--primary)]'
                    : 'bg-[var(--page-bg)] border-[var(--card-border)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-serif text-sm font-semibold text-[var(--text-primary)]">
                    {topic.title}
                  </h3>
                  <button
                    type="button"
                    onClick={() => toggleTopic(topic.id)}
                    aria-pressed={isPreferred}
                    className={`mc-press shrink-0 min-h-[40px] sm:min-h-[36px] px-3 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                      isPreferred
                        ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                        : 'bg-[var(--card-bg)] text-[var(--text-secondary)] border-[var(--card-border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isPreferred ? 'Following' : 'Follow'}
                  </button>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {topic.summary}
                </p>
                <button
                  type="button"
                  onClick={() => setExpandedTopic(isOpen ? null : topic.id)}
                  aria-expanded={isOpen}
                  className="min-h-[40px] sm:min-h-[36px] px-1 -mx-1 rounded-md text-xs font-semibold text-[var(--primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{isOpen ? 'Less' : 'Read more'}</span>
                  {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {isOpen && (
                  <p className="text-xs text-[var(--text-primary)] pt-1 border-t border-[var(--card-border)]">
                    {topic.detail}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave()}
          className="mc-press min-h-[44px] px-5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--text-on-accent)] text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Privacy & Experience'}
        </button>
        {savedMsg && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {savedMsg}
          </span>
        )}
      </div>
    </div>
  );
};
