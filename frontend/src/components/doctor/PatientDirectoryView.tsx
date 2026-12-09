import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  ArrowRight,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Pill,
  X,
  Mail,
  Activity,
} from 'lucide-react';

interface PatientDirectoryViewProps {
  patients: any[];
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

const getInitials = (name?: string | null): string => {
  const parts = String(name || 'P').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (parts[0]?.[0] || 'P').toUpperCase();
};

export const PatientDirectoryView: React.FC<PatientDirectoryViewProps> = ({
  patients = [],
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
  const [previewPatientId, setPreviewPatientId] = useState<string | null>(null);

  React.useEffect(() => {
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
    return patients.filter((p) => {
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
  }, [patients, searchTerm, priorityFilter, selectedStage, selectedAgeBand]);

  const attentionCount = patients.filter(
    (p) => p.has_high_priority_alerts || (p.unacknowledged_alerts_count ?? 0) > 0
  ).length;
  const stableCount = Math.max(0, patients.length - attentionCount);

  const previewPatient = useMemo(() => {
    if (!previewPatientId) return null;
    return (
      filteredPatients.find((p) => (p.patient_id || p.id) === previewPatientId) ||
      patients.find((p) => (p.patient_id || p.id) === previewPatientId) ||
      null
    );
  }, [previewPatientId, filteredPatients, patients]);

  const hasActiveFilters =
    selectedStage !== 'ALL' || priorityFilter !== 'all' || selectedAgeBand !== 'ALL';

  return (
    <div className="space-y-5 w-full">
      {/* Editorial Cohort Workspace Header */}
      <header
        className="bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-4"
        style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2">
                {onBackToOverview && (
                  <button
                    type="button"
                    onClick={onBackToOverview}
                    className="text-xs font-semibold text-[var(--primary)] hover:underline"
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
                  className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {onBackToOverview ? '· Clear filters' : 'Clear filters'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="font-serif text-xl sm:text-2xl font-normal tracking-[-0.01em] text-[var(--text-primary)]">
                Patient Cohort
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--card-border)] font-semibold text-[var(--text-primary)]">
                  {patients.length} linked
                </span>
                {attentionCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--blush-fill)] text-[var(--blush-text)] font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--blush-strong)]" aria-hidden="true" />
                    {attentionCount} needing review
                  </span>
                )}
                <span className="hidden sm:inline-block text-[var(--text-muted)]">
                  {stableCount} stable
                </span>
              </div>
            </div>
          </div>

          <div className="relative w-full lg:w-80 shrink-0">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search patients"
              placeholder="Search name, stage, or medication…"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-[var(--card-border)]">
          <div
            className="flex flex-wrap items-center gap-2 text-xs"
            role="tablist"
            aria-label="Filter patients by review status"
          >
            {[
              { id: 'all', label: `All (${patients.length})` },
              { id: 'attention', label: `Needs Attention (${attentionCount})` },
              { id: 'stable', label: `Stable (${stableCount})` },
            ].map((tab) => {
              const active = priorityFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPriorityFilter(tab.id as any)}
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

          {availableStages.length > 2 && (
            <select
              value={selectedStage}
              onChange={(e) => setSelectedStage(e.target.value)}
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
        </div>
      </header>

      {/* Editorial Clinical Directory + Selective Preview Panel */}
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
        <div
          className={`grid grid-cols-1 gap-5 items-start ${
            previewPatient ? 'xl:grid-cols-12' : ''
          }`}
        >
          {/* Patient Cohort List */}
          <div
            className={`bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] divide-y divide-[var(--card-border)] overflow-hidden ${
              previewPatient ? 'xl:col-span-7' : ''
            }`}
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
          >
            {filteredPatients.map((patient) => {
              const pid = patient.patient_id || patient.id;
              const alertCount = patient.unacknowledged_alerts_count ?? 0;
              const isUrgent = Boolean(patient.has_high_priority_alerts);
              const medsList = formatMedsList(patient.current_medications);
              const isPreviewed = previewPatientId === pid;

              return (
                <div
                  key={pid}
                  role="button"
                  tabIndex={0}
                  onClick={() => setPreviewPatientId(isPreviewed ? null : pid)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPreviewPatientId(isPreviewed ? null : pid);
                    }
                  }}
                  className={`p-4 sm:px-5 sm:py-4 border-l-[3px] motion-safe:transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]/50 ${
                    isPreviewed
                      ? 'bg-[var(--surface-soft)] border-l-[var(--primary)]'
                      : isUrgent
                      ? 'border-l-[var(--blush-strong)]/60 hover:bg-[var(--surface-soft)]'
                      : alertCount > 0
                      ? 'border-l-[var(--butter-strong)]/60 hover:bg-[var(--surface-soft)]'
                      : 'border-l-transparent hover:bg-[var(--surface-soft)]'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                    {/* Group 1: Identity + Stage & Age */}
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl font-semibold text-xs flex items-center justify-center shrink-0 border ${
                          isUrgent
                            ? 'bg-[var(--blush-fill)] text-[var(--blush-text)] border-[var(--card-border)]'
                            : alertCount > 0
                            ? 'bg-[var(--butter-fill)] text-[var(--butter-text)] border-[var(--card-border)]'
                            : 'bg-[var(--sage-fill)] text-[var(--sage-text)] border-[var(--card-border)]'
                        }`}
                        aria-hidden="true"
                      >
                        {getInitials(patient.full_name)}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                            {patient.full_name}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                            {formatStageLabel(patient.straw_stage)}
                            {patient.age ? ` · ${patient.age} yrs` : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                          {patient.email && <span className="truncate">{patient.email}</span>}
                          {medsList.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] truncate max-w-full sm:max-w-[320px]">
                              <Pill className="w-3 h-3 text-[var(--primary)] shrink-0" aria-hidden="true" />
                              <span className="truncate">{medsList.join(', ')}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Group 2: Review Status + Actions */}
                    <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--card-border)]">
                      {alertCount > 0 ? (
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full tabular-nums ${
                            isUrgent
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                          }`}
                        >
                          <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{alertCount} pending</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)]">
                          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Monitored</span>
                        </span>
                      )}

                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenScheduleModal(pid);
                          }}
                          className="h-8 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:border-[var(--primary)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 motion-safe:transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span>Schedule</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPatient(pid);
                          }}
                          className="h-8 px-3 rounded-xl bg-[var(--primary)] hover:opacity-90 text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 motion-safe:transition-opacity"
                        >
                          <span>Open Chart</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selective Contextual Patient Detail Preview (Desktop Split View) */}
          {previewPatient && (
            <aside
              aria-label="Selected patient preview"
              className="xl:col-span-5 bg-[var(--card-bg)] rounded-[22px] p-5 sm:p-6 border border-[var(--card-border)] space-y-4 xl:sticky xl:top-20"
              style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
            >
              {(() => {
                const pid = previewPatient.patient_id || previewPatient.id;
                const alertCount = previewPatient.unacknowledged_alerts_count ?? 0;
                const isUrgent = Boolean(previewPatient.has_high_priority_alerts);
                const medsList = formatMedsList(previewPatient.current_medications);

                return (
                  <>
                    <div className="flex items-start justify-between gap-3 border-b border-[var(--card-border)] pb-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-xl font-semibold text-sm flex items-center justify-center shrink-0 border border-[var(--card-border)] ${
                            isUrgent
                              ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                              : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                          }`}
                        >
                          {getInitials(previewPatient.full_name)}
                        </div>
                        <div className="min-w-0">
                          <h2 className="font-sans text-base font-semibold text-[var(--text-primary)] truncate">
                            {previewPatient.full_name}
                          </h2>
                          {previewPatient.email && (
                            <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 truncate mt-0.5">
                              <Mail className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{previewPatient.email}</span>
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewPatientId(null)}
                        aria-label="Close patient preview"
                        className="w-8 h-8 rounded-lg bg-[var(--surface-soft)] border border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)]">
                        <span className="text-[11px] text-[var(--text-secondary)] block">
                          STRAW+10 Stage
                        </span>
                        <span className="font-semibold text-[var(--text-primary)] mt-0.5 block">
                          {formatStageLabel(previewPatient.straw_stage)}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)]">
                        <span className="text-[11px] text-[var(--text-secondary)] block">Age</span>
                        <span className="font-semibold text-[var(--text-primary)] mt-0.5 block tabular-nums">
                          {previewPatient.age ? `${previewPatient.age} years` : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--card-border)] space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                          <span>Clinical Review Status</span>
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${
                            alertCount > 0
                              ? isUrgent
                                ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                                : 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                              : 'bg-[var(--sage-fill)] text-[var(--sage-text)]'
                          }`}
                        >
                          {alertCount > 0 ? `${alertCount} pending` : 'Monitored'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {alertCount > 0
                          ? `${alertCount} unreviewed clinical observation${alertCount > 1 ? 's' : ''} awaiting clinician inspection.`
                          : 'No unreviewed observations currently pending.'}
                      </p>
                    </div>

                    <div className="space-y-2">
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

                    <div className="flex items-center gap-2.5 pt-2 border-t border-[var(--card-border)]">
                      <button
                        type="button"
                        onClick={() => onOpenScheduleModal(pid)}
                        className="flex-1 h-9 px-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                        <span>Schedule Visit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPatient(pid)}
                        className="flex-1 h-9 px-3 rounded-xl bg-[var(--primary)] hover:opacity-90 text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <span>Open Full Chart</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </>
                );
              })()}
            </aside>
          )}
        </div>
      )}
    </div>
  );
};
