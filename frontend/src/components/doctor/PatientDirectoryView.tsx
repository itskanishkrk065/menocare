import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  ArrowRight,
  Calendar,
  AlertCircle,
  CheckCircle2,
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

const formatMedsText = (meds: any): string => {
  if (Array.isArray(meds)) return meds.filter(Boolean).join(', ');
  if (typeof meds === 'string') return meds.trim();
  return '';
};

const formatStageLabel = (stage?: string | null): string => {
  if (!stage) return 'Unspecified';
  return stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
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
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'attention' | 'stable'>(initialPriority || 'all');
  const [selectedStage, setSelectedStage] = useState(initialStage || 'ALL');
  const [selectedAgeBand, setSelectedAgeBand] = useState(initialAgeBand || 'ALL');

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

  return (
    <div className="space-y-5">
      {/* Header & Cohort Filters (No Pairing Code Banner) */}
      <div className="bg-[var(--card-bg)] rounded-2xl p-5 border border-[var(--card-border)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            {(selectedStage !== 'ALL' || priorityFilter !== 'all' || selectedAgeBand !== 'ALL') && onBackToOverview && (
              <div className="flex items-center gap-2 mb-1.5">
                <button
                  type="button"
                  onClick={onBackToOverview}
                  className="text-[11px] font-semibold text-[var(--primary)] hover:underline"
                >
                  ← Back to Overview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPriorityFilter('all');
                    setSelectedStage('ALL');
                    setSelectedAgeBand('ALL');
                  }}
                  className="text-[11px] text-charcoal-muted hover:text-charcoal"
                >
                  · Clear filters
                </button>
              </div>
            )}
            <h1 className="font-serif text-2xl font-semibold text-charcoal">
              Patient Cohort ({patients.length})
            </h1>
            <p className="text-xs text-charcoal-muted mt-0.5">
              Search by name, STRAW+10 stage, or active medication to open clinical charts.
            </p>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-charcoal-light absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search patients"
              placeholder="Search name, stage, or medication…"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/40"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              { id: 'all', label: `All (${patients.length})` },
              { id: 'attention', label: `Needs Attention (${attentionCount})` },
              { id: 'stable', label: `Stable (${patients.length - attentionCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPriorityFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl font-medium transition-colors tabular-nums ${
                  priorityFilter === tab.id
                    ? 'bg-[var(--primary)] text-white'
                    : 'bg-[var(--surface-secondary)] text-charcoal-muted border border-[var(--card-border)] hover:text-charcoal'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {availableStages.length > 2 && (
            <select
              value={selectedStage}
              onChange={(e) => setSelectedStage(e.target.value)}
              aria-label="Filter by clinical stage"
              className="px-3 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--card-border)] text-xs text-charcoal focus:outline-none focus:border-[var(--primary)]"
            >
              {availableStages.map((stage) => (
                <option key={stage} value={stage}>
                  {stage === 'ALL' ? 'All STRAW+10 Stages' : formatStageLabel(stage)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Structured Cohort Table (Desktop) + Compact Rows (Mobile) */}
      {filteredPatients.length === 0 ? (
        <div className="bg-[var(--card-bg)] rounded-2xl p-12 text-center border border-[var(--card-border)] space-y-2">
          <Users className="w-8 h-8 text-charcoal-light mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-charcoal">No matching patients</p>
          <p className="text-xs text-charcoal-muted">
            {patients.length === 0
              ? 'Linked patients will appear here once connected via your Practice Pairing Code in Settings.'
              : 'Try adjusting your search or filter selection.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Structured Table */}
          <div
            className="hidden md:block bg-[var(--card-bg)] rounded-2xl border border-[var(--card-border)] overflow-x-auto"
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.06)' }}
          >
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--card-border)] bg-[var(--surface-soft)] text-[11px] font-semibold uppercase tracking-wider text-charcoal-muted">
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Stage &amp; Age</th>
                  <th className="py-3 px-4">Active Medications</th>
                  <th className="py-3 px-4">Review Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--card-border)] text-xs">
                {filteredPatients.map((patient) => {
                  const pid = patient.patient_id || patient.id;
                  const alertCount = patient.unacknowledged_alerts_count ?? 0;
                  const isUrgent = patient.has_high_priority_alerts;
                  const meds = formatMedsText(patient.current_medications);

                  return (
                    <tr
                      key={pid}
                      onClick={() => onSelectPatient(pid)}
                      className="hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] font-semibold text-xs flex items-center justify-center shrink-0">
                            {(patient.full_name || 'P').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-charcoal truncate">
                              {patient.full_name}
                            </div>
                            {patient.email && (
                              <div className="text-[11px] text-charcoal-muted truncate">
                                {patient.email}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-charcoal whitespace-nowrap">
                        <div>{formatStageLabel(patient.straw_stage)}</div>
                        <div className="text-[11px] text-charcoal-muted tabular-nums">
                          {patient.age ? `${patient.age} yrs` : 'Age —'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-charcoal-muted max-w-[260px]">
                        <span className="line-clamp-1">{meds || 'None recorded'}</span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {alertCount > 0 ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                              isUrgent
                                ? 'bg-[var(--blush-fill)] text-[var(--blush-text)]'
                                : 'bg-[var(--butter-fill)] text-[var(--butter-text)]'
                            }`}
                          >
                            <AlertCircle className="w-3 h-3" aria-hidden="true" />
                            {alertCount} pending
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--sage-fill)] text-[var(--sage-text)]">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Monitored
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenScheduleModal(pid);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--surface-soft)] border border-[var(--card-border)] hover:border-[var(--primary)] text-charcoal font-medium transition-colors"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-medium transition-colors"
                          >
                            <span>Chart</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact List */}
          <div className="md:hidden space-y-3">
            {filteredPatients.map((patient) => {
              const pid = patient.patient_id || patient.id;
              const alertCount = patient.unacknowledged_alerts_count ?? 0;
              const isUrgent = patient.has_high_priority_alerts;

              return (
                <div
                  key={pid}
                  onClick={() => onSelectPatient(pid)}
                  className="bg-[var(--card-bg)] rounded-2xl p-4 border border-[var(--card-border)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-serif text-base font-semibold text-charcoal truncate">
                        {patient.full_name}
                      </h3>
                      <p className="text-xs text-charcoal-muted">
                        {patient.age ? `${patient.age} yrs · ` : ''}
                        {formatStageLabel(patient.straw_stage)}
                      </p>
                    </div>
                    {alertCount > 0 ? (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          isUrgent ? 'bg-[#FFDAD6] text-[#BA1A1A]' : 'bg-amber-50 text-amber-900'
                        }`}
                      >
                        {alertCount} pending
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--primary)] shrink-0">
                        Monitored
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--card-border)]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenScheduleModal(pid);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--surface-soft)] border border-[var(--card-border)] text-charcoal"
                    >
                      Schedule
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPatient(pid);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--primary)] text-white"
                    >
                      Open Chart
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
