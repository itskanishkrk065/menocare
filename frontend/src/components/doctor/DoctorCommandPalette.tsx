import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  FlaskConical,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Search,
  Settings,
  Sparkles,
  User,
  Users,
  Video,
} from 'lucide-react';
import { ModalShell, StatusPill, useToast } from '../shared';
import { toggleThemeWithWipe } from '../../utils/themeManager';
import { playBotanicalDroplet } from '../../utils/soundEffects';

interface DoctorCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  patients: any[];
  onNavigateTab: (tab: 'overview' | 'patients' | 'consultations' | 'diagnostics' | 'messages' | 'settings') => void;
  onSelectPatient: (patientId: string) => void;
  onScheduleVisit: () => void;
}

export function DoctorCommandPalette({
  open,
  onClose,
  patients,
  onNavigateTab,
  onSelectPatient,
  onScheduleVisit,
}: DoctorCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo(
    () => [
      { id: 'act-schedule', label: 'Schedule Clinical Consultation', hint: 'Action', icon: Calendar, run: () => onScheduleVisit() },
      { id: 'nav-overview', label: 'Go to Overview', hint: 'Workspace', icon: LayoutDashboard, run: () => onNavigateTab('overview') },
      { id: 'nav-patients', label: 'Go to Patient Directory', hint: 'Workspace', icon: Users, run: () => onNavigateTab('patients') },
      { id: 'nav-consultations', label: 'Go to Consultations Calendar', hint: 'Workspace', icon: Video, run: () => onNavigateTab('consultations') },
      { id: 'nav-diagnostics', label: 'Go to Labs & Diagnostics', hint: 'Workspace', icon: FlaskConical, run: () => onNavigateTab('diagnostics') },
      { id: 'nav-messages', label: 'Go to Clinical Messages', hint: 'Workspace', icon: MessageSquare, run: () => onNavigateTab('messages') },
      { id: 'nav-settings', label: 'Go to Settings', hint: 'Workspace', icon: Settings, run: () => onNavigateTab('settings') },
      { id: 'easter-theme', label: 'Toggle Light / Dark Mode', hint: 'Appearance', icon: Moon, run: () => toggleThemeWithWipe() },
      {
        id: 'easter-celebrate',
        label: 'Celebrate Cohort Progress',
        hint: 'Easter Egg',
        icon: Sparkles,
        run: () => {
          playBotanicalDroplet('celebrate');
          toast.success('Cohort appreciation', 'Your attentive care makes every visit count.');
        },
      },
    ],
    [onNavigateTab, onScheduleVisit, toast]
  );

  const q = query.trim().toLowerCase();

  const filteredActions = useMemo(
    () => (q ? actions.filter((a) => a.label.toLowerCase().includes(q)) : actions),
    [actions, q]
  );

  const filteredPatients = useMemo(() => {
    const list = Array.isArray(patients) ? patients : [];
    if (!q) return list.slice(0, 6);
    return list
      .filter((p) => {
        const hay = `${p.full_name || ''} ${p.email || ''} ${p.straw_stage || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [patients, q]);

  const execute = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      maxWidthClassName="max-w-xl"
      bodyClassName="p-0"
      hideCloseButton
    >
      <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-[var(--card-border)]">
        <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search patients, views, or actions…"
          aria-label="Quick jump search"
          className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] focus:outline-none"
        />
        <kbd
          translate="no"
          className="px-2 py-0.5 text-[11px] font-semibold rounded bg-[var(--surface-secondary)] border border-[var(--card-border)] text-[var(--text-muted)]"
        >
          ESC
        </kbd>
      </div>

      <div className="max-h-[420px] overflow-y-auto p-2.5 space-y-3">
        {filteredPatients.length > 0 && (
          <div>
            <p className="px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
              Patients
            </p>
            <div className="space-y-0.5">
              {filteredPatients.map((p) => {
                const pid = p.patient_id || p.id;
                const unack = Number(p.unacknowledged_alerts_count || 0);
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => execute(() => onSelectPatient(pid))}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--surface-secondary)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
                        <User className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-[var(--text-primary)] truncate">
                          {p.full_name || 'Patient'}
                        </span>
                        <span className="block text-[11.5px] text-[var(--text-secondary)] truncate">
                          {p.straw_stage || 'Linked patient'}
                        </span>
                      </span>
                    </span>
                    {unack > 0 && (
                      <StatusPill tone="urgent" dot>
                        {unack} {unack === 1 ? 'flag' : 'flags'}
                      </StatusPill>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {filteredActions.length > 0 && (
          <div>
            <p className="px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
              Navigation &amp; Actions
            </p>
            <div className="space-y-0.5">
              {filteredActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => execute(act.run)}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--surface-secondary)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[13px] font-medium text-[var(--text-primary)]">
                      <Icon className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <span>{act.label}</span>
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">{act.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {filteredPatients.length === 0 && filteredActions.length === 0 && (
          <p className="py-8 text-center text-[13px] text-[var(--text-muted)]">
            No matching patients or actions for “{query}”.
          </p>
        )}
      </div>
    </ModalShell>
  );
}
