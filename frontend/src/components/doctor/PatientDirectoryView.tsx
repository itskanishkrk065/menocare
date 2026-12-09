import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Search,
  ArrowRight,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Pill,
  X,
  ChevronRight,
  Clock,
} from 'lucide-react';

interface PatientDirectoryViewProps {
  patients: any[];
  alerts?: any[];
  appointments?: any[];
  initialStage?: string;
  initialPriority?: 'all' | 'attention' | 'stable';
  initialAgeBand?: string;
  onBackToOverview?: () => void;
  onSelectPatient: (patientId: string) => void;
  onOpenScheduleModal: (patientId: string) => void;
}

const formatMedsList = (meds: any): string[] => {
  if (Array.isArray(meds)) return meds.map((m) => String(m || '').trim()).filter(Boolean);
  if (typeof meds === 'string') {
    return meds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const formatMedsText = (meds: any): string => formatMedsList(meds).join(', ');

const formatStageLabel = (stage?: string | null): string => {
  if (!stage) return 'Unspecified';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const PAGE_SIZE = 30;

export const PatientDirectoryView: React.FC<PatientDirectoryViewProps> = ({
  patients = [],
  alerts = [],
  appointments = [],
  initialStage,
  initialPriority,
  initialAgeBand,
  onBackToOverview,
  onSelectPatient,
  onOpenScheduleModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'attention' | 'stable'>(
    initialPriority || 'all'
  );
  const [selectedStage, setSelectedStage] = useState(initialStage || 'ALL');
  const [selectedAgeBand, setSelectedAgeBand] = useState(initialAgeBand || 'ALL');
  const [sortBy, setSortBy] = useState<'priority' | 'name' | 'age'>('priority');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [selectedDossierId, setSelectedDossierId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  useEffect(() => {
    if (initialPriority) setPriorityFilter(initialPriority);
    if (initialStage) setSelectedStage(initialStage);
    if (initialAgeBand) setSelectedAgeBand(initialAgeBand);
  }, [initialPriority, initialStage, initialAgeBand]);

  const availableStages = useMemo(() => {
    const stages = Array.from(
      new Set(patients.map((p) => p.straw_stage).filter(Boolean))
    ) as string[];
    return ['ALL', ...stages];
  }, [patients]);

  const filteredPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = patients.filter((p) => {
      const hasAttention =
        p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0;
      if (priorityFilter === 'attention' && !hasAttention) return false;
      if (priorityFilter === 'stable' && hasAttention) return false;
      if (selectedStage !== 'ALL' && p.straw_stage !== selectedStage) return false;
      if (selectedAgeBand !== 'ALL') {
        const age = p.age;
        if (selectedAgeBand === 'Under 40' && !(age != null && age <= 39)) return false;
        if (selectedAgeBand === '40–44' && !(age != null && age >= 40 && age <= 44)) return false;
        if (selectedAgeBand === '45–49' && !(age != null && age >= 45 && age <= 49)) return false;
        if (selectedAgeBand === '50–54' && !(age != null && age >= 50 && age <= 54)) return false;
        if (selectedAgeBand === '55+' && !(age != null && age >= 55)) return false;
      }
      if (!q) return true;
      const medsText = formatMedsText(p.current_medications).toLowerCase();
      return (
        (p.full_name || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        (p.straw_stage || '').toLowerCase().includes(q) ||
        medsText.includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.full_name || '').localeCompare(String(b.full_name || ''));
      }
      if (sortBy === 'age') {
        return (b.age ?? 0) - (a.age ?? 0);
      }
      // Priority first: urgent -> pending -> stable/monitored
      const aUrg = a.has_high_priority_alerts ? 2 : (a.unacknowledged_alerts_count ?? 0) > 0 ? 1 : 0;
      const bUrg = b.has_high_priority_alerts ? 2 : (b.unacknowledged_alerts_count ?? 0) > 0 ? 1 : 0;
      if (bUrg !== aUrg) return bUrg - aUrg;
      const aCnt = a.unacknowledged_alerts_count ?? 0;
      const bCnt = b.unacknowledged_alerts_count ?? 0;
      if (bCnt !== aCnt) return bCnt - aCnt;
      return String(a.full_name || '').localeCompare(String(b.full_name || ''));
    });
  }, [patients, searchTerm, priorityFilter, selectedStage, selectedAgeBand, sortBy]);

  const urgentCount = patients.filter((p) => Boolean(p.has_high_priority_alerts)).length;
  const attentionCount = patients.filter(
    (p) => p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0
  ).length;
  const standardAttentionCount = Math.max(0, attentionCount - urgentCount);
  const stableCount = Math.max(0, patients.length - attentionCount);

  const visiblePatients = useMemo(
    () => filteredPatients.slice(0, visibleLimit),
    [filteredPatients, visibleLimit]
  );

  // Group into clinically valid review states
  const attentionGroup = useMemo(
    () =>
      visiblePatients.filter(
        (p) => p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0
      ),
    [visiblePatients]
  );
  const monitoredGroup = useMemo(
    () =>
      visiblePatients.filter(
        (p) => !(p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0)
      ),
    [visiblePatients]
  );

  // Auto-select first patient in filtered cohort for the desktop Editorial Dossier
  useEffect(() => {
    if (filteredPatients.length === 0) {
      setSelectedDossierId(null);
      return;
    }
    const stillVisible = filteredPatients.some(
      (p) => (p.patient_id || p.id) === selectedDossierId
    );
    if (!stillVisible) {
      setSelectedDossierId(filteredPatients[0].patient_id || filteredPatients[0].id);
    }
  }, [filteredPatients, selectedDossierId]);

  const activePatient = useMemo(() => {
    if (!selectedDossierId) return null;
    return (
      filteredPatients.find((p) => (p.patient_id || p.id) === selectedDossierId) ||
      patients.find((p) => (p.patient_id || p.id) === selectedDossierId) ||
      null
    );
  }, [selectedDossierId, filteredPatients, patients]);

  const activePatientAlerts = useMemo(() => {
    if (!activePatient) return [];
    const pid = activePatient.patient_id || activePatient.id;
    return alerts
      .filter((a) => a.patient_id === pid && !a.is_acknowledged_by_doctor)
      .slice(0, 4);
  }, [activePatient, alerts]);

  const activePatientVisits = useMemo(() => {
    if (!activePatient) return [];
    const pid = activePatient.patient_id || activePatient.id;
    return appointments
      .filter((ap) => ap.patient_id === pid && ap.status !== 'cancelled')
      .slice(0, 3);
  }, [activePatient, appointments]);

  const hasActiveFilters =
    selectedStage !== 'ALL' || priorityFilter !== 'all' || selectedAgeBand !== 'ALL';

  const handleRowSelect = (pid: string) => {
    setSelectedDossierId(pid);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  };

  const renderDossierContent = (patient: any, isMobileSheet = false) => {
    const pid = patient.patient_id || patient.id;
    const alertCount = patient.unacknowledged_alerts_count ?? 0;
    const isUrgent = Boolean(patient.has_high_priority_alerts);
    const medsList = formatMedsList(patient.current_medications);

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--card-border)] pb-4">
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] block">
              Clinical Dossier
            </span>
            <h2 className="font-serif text-xl font-normal text-[var(--text-primary)] leading-snug">
              {patient.full_name}
            </h2>
            {patient.email && (
              <p className="text-xs text-[var(--text-secondary)] truncate">{patient.email}</p>
            )}
          </div>
          {isMobileSheet && (
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              aria-label="Close clinical dossier"
              className="w-8 h-8 rounded-lg bg-[var(--surface-soft)] border border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Demographics Wells */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)]">
            <span className="text-[11px] text-[var(--text-secondary)] block">STRAW+10 Stage</span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">
              {formatStageLabel(patient.straw_stage)}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)]">
            <span className="text-[11px] text-[var(--text-secondary)] block">Age</span>
            <span className="font-semibold text-[var(--text-primary)] mt-0.5 block tabular-nums">
              {patient.age ? `${patient.age} years` : '—'}
            </span>
          </div>
        </div>

        {/* Review Status & Real Pending Observations */}
        <div className="p-3.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">Review Status</span>
            {alertCount > 0 ? (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${
                  isUrgent
                    ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                    : 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                }`}
              >
                <AlertCircle className="w-3 h-3" aria-hidden="true" />
                {alertCount} pending review
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)]">
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                Monitored
              </span>
            )}
          </div>

          {activePatientAlerts.length > 0 ? (
            <ul className="space-y-1.5 pt-1 border-t border-[var(--card-border)]">
              {activePatientAlerts.map((al) => (
                <li
                  key={al.id}
                  className="text-xs text-[var(--text-secondary)] flex items-baseline justify-between gap-2"
                >
                  <span className="truncate text-[var(--text-primary)] font-medium">
                    {al.condition_name}
                  </span>
                  <span className="text-[11px] capitalize text-[var(--text-muted)] shrink-0">
                    {String(al.severity_level || 'review').toLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              {alertCount > 0
                ? `${alertCount} clinical observation${alertCount > 1 ? 's' : ''} awaiting review.`
                : 'No unreviewed observations currently pending.'}
            </p>
          )}
        </div>

        {/* Active Medications */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <Pill className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Active Medications</span>
          </span>
          {medsList.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">None recorded</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {medsList.map((med) => (
                <span
                  key={med}
                  className="px-2.5 py-1 rounded-lg bg-[var(--surface-soft)] border border-[var(--card-border)] text-xs text-[var(--text-primary)]"
                >
                  {med}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Clinical Visit Activity (only when real appointments exist for this patient) */}
        {activePatientVisits.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>Consultations</span>
            </span>
            <div className="divide-y divide-[var(--card-border)] rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] px-3">
              {activePatientVisits.map((ap) => (
                <div key={ap.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--text-primary)] truncate">
                    {ap.reason || 'Clinical consultation'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {String(ap.requested_date || '').slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Primary & Secondary Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 border-t border-[var(--card-border)]">
          <button
            type="button"
            onClick={() => onSelectPatient(pid)}
            className="flex-1 h-10 px-4 rounded-xl bg-[var(--primary)] hover:opacity-90 text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 motion-safe:transition-opacity"
          >
            <span>Open Full Chart</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onOpenScheduleModal(pid)}
            className="h-10 px-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 motion-safe:transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span>Schedule</span>
          </button>
        </div>
      </div>
    );
  };

  const renderPatientItem = (patient: any, variant: 'attention' | 'monitored') => {
    const pid = patient.patient_id || patient.id;
    const alertCount = patient.unacknowledged_alerts_count ?? 0;
    const isUrgent = Boolean(patient.has_high_priority_alerts);
    const meds = formatMedsText(patient.current_medications);
    const isSelected = selectedDossierId === pid;

    return (
      <button
        key={pid}
        type="button"
        onClick={() => handleRowSelect(pid)}
        onDoubleClick={() => onSelectPatient(pid)}
        aria-current={isSelected ? 'true' : undefined}
        className={`w-full text-left px-4 sm:px-5 motion-safe:transition-colors border-l-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]/50 ${
          variant === 'attention' ? 'py-3.5' : 'py-3'
        } ${
          isSelected
            ? 'bg-[var(--surface-soft)] border-l-[var(--primary)]'
            : isUrgent
            ? 'border-l-[var(--blush-strong)]/60 hover:bg-[var(--surface-soft)]/70'
            : variant === 'attention'
            ? 'border-l-[var(--butter-strong)]/60 hover:bg-[var(--surface-soft)]/70'
            : 'border-l-transparent hover:bg-[var(--surface-soft)]/70'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span
                className={`font-semibold text-[var(--text-primary)] truncate ${
                  variant === 'attention' ? 'text-[14px]' : 'text-[13px]'
                }`}
              >
                {patient.full_name}
              </span>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {formatStageLabel(patient.straw_stage)}
                {patient.age ? ` · ${patient.age}y` : ''}
              </span>
            </div>

            {variant === 'attention' ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
                {patient.email && <span className="truncate">{patient.email}</span>}
                {meds && <span className="truncate text-[var(--text-secondary)]">Rx: {meds}</span>}
              </div>
            ) : (
              meds && (
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  Rx: {meds}
                </div>
              )
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {alertCount > 0 ? (
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  isUrgent ? 'text-[var(--blush-text)]' : 'text-[var(--butter-text)]'
                }`}
              >
                {alertCount} pending
              </span>
            ) : (
              <span className="text-[11px] font-medium text-[var(--sage-text)]">Monitored</span>
            )}
            <ChevronRight
              className={`w-4 h-4 shrink-0 motion-safe:transition-transform ${
                isSelected ? 'text-[var(--primary)] translate-x-0.5' : 'text-[var(--text-muted)]'
              }`}
              aria-hidden="true"
            />
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5 w-full">
      {/* Atlas Header & Cohort Composition Bar */}
      <header
        className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-0">
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {onBackToOverview && (
                  <button
                    type="button"
                    onClick={onBackToOverview}
                    className="font-semibold text-[var(--primary)] hover:underline"
                  >
                    ← Overview
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPriorityFilter('all');
                    setSelectedStage('ALL');
                    setSelectedAgeBand('ALL');
                  }}
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {onBackToOverview ? '· Clear filters' : 'Clear filters'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="font-serif text-xl sm:text-2xl font-normal tracking-[-0.01em] text-[var(--text-primary)]">
                Patient Cohort Atlas
              </h1>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {patients.length} patients · {attentionCount} needing review · {stableCount} monitored
              </span>
            </div>

            {/* Real-Data Proportional Cohort Composition Strip */}
            {patients.length > 0 && (
              <div className="max-w-xl space-y-1.5 pt-0.5">
                <div className="h-2 w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--surface-soft)]">
                  {urgentCount > 0 && (
                    <div
                      title={`High priority: ${urgentCount}`}
                      style={{
                        width: `${(urgentCount / patients.length) * 100}%`,
                        backgroundColor: 'var(--blush-strong)',
                      }}
                      className="h-full"
                    />
                  )}
                  {standardAttentionCount > 0 && (
                    <div
                      title={`Pending review: ${standardAttentionCount}`}
                      style={{
                        width: `${(standardAttentionCount / patients.length) * 100}%`,
                        backgroundColor: 'var(--butter-strong)',
                      }}
                      className="h-full"
                    />
                  )}
                  {stableCount > 0 && (
                    <div
                      title={`Monitored & stable: ${stableCount}`}
                      style={{
                        width: `${(stableCount / patients.length) * 100}%`,
                        backgroundColor: 'var(--sage-strong)',
                      }}
                      className="h-full"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="relative w-full lg:w-80 shrink-0">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setVisibleLimit(PAGE_SIZE);
              }}
              aria-label="Search patients"
              placeholder="Search name, stage, or medication…"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
            />
          </div>
        </div>

        {/* Filter & Sort Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--card-border)]">
          <div
            className="flex flex-wrap items-center gap-2 text-xs"
            role="tablist"
            aria-label="Filter patients by review status"
          >
            {[
              { id: 'all', label: `All (${patients.length})` },
              { id: 'attention', label: `Needs Attention (${attentionCount})` },
              { id: 'stable', label: `Monitored (${stableCount})` },
            ].map((tab) => {
              const active = priorityFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setPriorityFilter(tab.id as any);
                    setVisibleLimit(PAGE_SIZE);
                  }}
                  className={`h-9 px-3.5 rounded-xl font-semibold motion-safe:transition-colors tabular-nums border ${
                    active
                      ? 'bg-[var(--primary)] text-[var(--text-on-accent)] border-[var(--primary)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--card-border)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {availableStages.length > 2 && (
              <select
                value={selectedStage}
                onChange={(e) => {
                  setSelectedStage(e.target.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
                aria-label="Filter by clinical stage"
                className="h-9 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
              >
                {availableStages.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage === 'ALL' ? 'All STRAW+10 Stages' : formatStageLabel(stage)}
                  </option>
                ))}
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              aria-label="Sort patient cohort"
              className="h-9 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
            >
              <option value="priority">Sort: Clinical Priority</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="age">Sort: Age</option>
            </select>
          </div>
        </div>
      </header>

      {/* Main Workspace: Clinically Grouped Atlas (7 cols) + Editorial Dossier (5 cols) */}
      {filteredPatients.length === 0 ? (
        <div
          className="bg-[var(--card-bg)] rounded-[22px] p-12 text-center border border-[var(--card-border)] space-y-2"
          style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
        >
          <Users className="w-8 h-8 text-[var(--text-muted)] mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">No matching patients</p>
          <p className="text-xs text-[var(--text-secondary)]">
            {patients.length === 0
              ? 'Linked patients will appear here once connected via your Practice Pairing Code in Settings.'
              : 'Try adjusting your search or filter selection.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Clinically Grouped Cohort Worklist */}
          <div className="lg:col-span-7 space-y-4">
            {attentionGroup.length > 0 && (
              <section
                aria-label="Requires clinical review"
                className="bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] overflow-hidden"
                style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
              >
                <div className="px-4 sm:px-5 py-3 bg-[var(--surface-soft)] border-b border-[var(--card-border)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Requires Clinical Review
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--blush-text)] tabular-nums">
                    {attentionGroup.length}
                  </span>
                </div>
                <div className="divide-y divide-[var(--card-border)]">
                  {attentionGroup.map((p) => renderPatientItem(p, 'attention'))}
                </div>
              </section>
            )}

            {monitoredGroup.length > 0 && (
              <section
                aria-label="Monitored and stable cohort"
                className="bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] overflow-hidden"
                style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
              >
                <div className="px-4 sm:px-5 py-3 bg-[var(--surface-soft)] border-b border-[var(--card-border)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Monitored &amp; Stable Cohort
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                    {monitoredGroup.length}
                  </span>
                </div>
                <div className="divide-y divide-[var(--card-border)]">
                  {monitoredGroup.map((p) => renderPatientItem(p, 'monitored'))}
                </div>
              </section>
            )}

            {filteredPatients.length > visiblePatients.length && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className="px-4 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] tabular-nums"
                >
                  Show more ({filteredPatients.length - visiblePatients.length} remaining)
                </button>
              </div>
            )}
          </div>

          {/* Desktop Persistent Editorial Clinical Dossier */}
          {activePatient && (
            <aside
              aria-label="Patient Clinical Dossier"
              className="hidden lg:block lg:col-span-5 bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] lg:sticky lg:top-20"
              style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
            >
              {renderDossierContent(activePatient, false)}
            </aside>
          )}
        </div>
      )}

      {/* Mobile Editorial Clinical Dossier Sheet */}
      {mobileSheetOpen && activePatient && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Patient Clinical Dossier"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto bg-[var(--card-bg)] rounded-t-[24px] sm:rounded-[22px] p-5 border border-[var(--card-border)] shadow-xl"
          >
            {renderDossierContent(activePatient, true)}
          </div>
        </div>
      )}
    </div>
  );
};
