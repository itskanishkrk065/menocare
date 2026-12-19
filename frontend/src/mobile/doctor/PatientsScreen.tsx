import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronDown, Search, SearchX, Users, X } from 'lucide-react';
import { TabPage } from '../TabPage';
import { EmptyState, SegmentedControl, Skeleton } from '../controls';
import { useMobileChrome } from '../MobileRoot';
import { DoctorMoreButton } from './DoctorMobileShell';
import type { DoctorPatientsScreenProps } from './contracts';
import { ageOf, isOpenAlert, patientIdOf, plural, stageKey, stageLabel } from './format';
import { PickerSheet } from './patients/PickerSheet';
import { PatientRow } from './patients/PatientRow';
import {
  AGE_BANDS,
  ANY,
  availableStages,
  filterPatients,
  isFiltered,
  NO_FILTERS,
  SORT_LABELS,
  talliesOf,
  type PatientFilters,
  type PriorityFilter,
  type SortKey,
} from './patients/filtering';
import './mobile-doctor.css';

const PAGE = 30;

/**
 * The panel as a list: search, the desktop directory's three facets as one control and two
 * chips, and a row per patient that opens the record. Scheduling a visit is a swipe away, and a
 * button away for anyone who does not swipe.
 */
export const PatientsScreen: React.FC<DoctorPatientsScreenProps> = ({
  patients,
  alerts,
  isLoading,
  onSelectPatient,
  onOpenScheduleModal,
  onRefresh,
}) => {
  const { pushSheet } = useMobileChrome();
  const [filters, setFilters] = useState<PatientFilters>(NO_FILTERS);
  const [limit, setLimit] = useState(PAGE);

  const results = useMemo(() => filterPatients(patients, filters), [patients, filters]);
  const stages = useMemo(() => availableStages(patients), [patients]);
  const tallies = useMemo(() => talliesOf(patients), [patients]);
  const filtered = isFiltered(filters);

  // Observations the doctor has not reviewed, by patient. Until the alerts arrive, the panel's
  // own count stands in.
  const openByPatient = useMemo(() => {
    const map: Record<string, number> = {};
    if (alerts.length === 0) return map;
    for (const alert of alerts) {
      const patientId = String(alert?.patient_id ?? '');
      if (patientId && isOpenAlert(alert)) map[patientId] = (map[patientId] ?? 0) + 1;
    }
    return map;
  }, [alerts]);
  const openAlertsOf = (patient: any) =>
    alerts.length > 0 ? openByPatient[patientIdOf(patient)] ?? 0 : Number(patient?.unacknowledged_alerts_count) || 0;

  const update = (patch: Partial<PatientFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setLimit(PAGE);
  };

  const countIn = (test: (patient: any) => boolean) => patients.filter((patient) => patient && test(patient)).length;

  const pickStage = () =>
    pushSheet({
      key: 'patients-stage',
      title: 'Stage',
      content: (
        <PickerSheet
          label="Stage"
          value={filters.stage}
          onPick={(key) => update({ stage: key })}
          options={[
            { key: ANY, label: 'All stages', hint: plural(patients.length, 'patient') },
            ...stages.map((stage) => ({
              key: stage.key,
              label: stage.label,
              hint: plural(countIn((patient) => stageKey(patient.straw_stage) === stage.key), 'patient'),
            })),
          ]}
        />
      ),
    });

  const pickAge = () =>
    pushSheet({
      key: 'patients-age',
      title: 'Age',
      content: (
        <PickerSheet
          label="Age band"
          value={filters.ageBand}
          onPick={(key) => update({ ageBand: key })}
          options={[
            { key: ANY, label: 'Any age', hint: plural(patients.length, 'patient') },
            ...AGE_BANDS.map((band) => ({
              key: band.key,
              label: band.label,
              hint: plural(countIn((patient) => band.includes(ageOf(patient))), 'patient'),
            })),
          ]}
        />
      ),
    });

  const pickSort = () =>
    pushSheet({
      key: 'patients-sort',
      title: 'Sort',
      content: (
        <PickerSheet
          label="Sort"
          value={filters.sort}
          onPick={(key) => update({ sort: key as SortKey })}
          options={(Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({ key, label: SORT_LABELS[key] }))}
        />
      ),
    });

  const stageName = stages.find((stage) => stage.key === filters.stage)?.label ?? stageLabel(filters.stage);
  const ageName = AGE_BANDS.find((band) => band.key === filters.ageBand)?.label;
  const shown = results.slice(0, limit);
  const hidden = results.length - shown.length;

  return (
    <TabPage
      title="Patients"
      largeTitle="Patients"
      subtitle={patients.length === 0 ? 'Your panel' : `${plural(patients.length, 'patient')} · ${tallies.attention} to review`}
      onRefresh={onRefresh}
      right={<DoctorMoreButton />}
    >
      {isLoading && patients.length === 0 ? (
        <div className="mc-mob-section space-y-3" role="status" aria-label="Loading your patients">
          <Skeleton className="h-[46px] rounded-full" />
          <Skeleton className="h-[46px] rounded-full" />
          <Skeleton className="h-[286px]" />
          <Skeleton className="h-[210px]" />
        </div>
      ) : (
        <div className="mc-mob-section space-y-3">
          {patients.length === 0 ? (
            <div className="mc-dr-list">
              <EmptyState
                icon={Users}
                title="No patients yet"
                description="Your panel is empty. Patients appear here once they pair with you using your practice code."
              />
            </div>
          ) : (
            <>
              <div className="mc-dr-sticky">
                <label className="mc-dr-search">
                  <Search aria-hidden="true" />
                  <input
                    type="text"
                    className="mc-dr-search__input"
                    value={filters.query}
                    placeholder="Search by name"
                    aria-label="Search patients"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(event) => update({ query: event.target.value })}
                  />
                  {filters.query ? (
                    <button
                      type="button"
                      className="mc-dr-round mc-dr-round--inset"
                      aria-label="Clear search"
                      onClick={() => update({ query: '' })}
                    >
                      <X />
                    </button>
                  ) : null}
                </label>

                <SegmentedControl
                  label="Filter patients by review status"
                  value={filters.priority}
                  onChange={(id) => update({ priority: id as PriorityFilter })}
                  options={[
                    { id: 'all', label: 'All' },
                    { id: 'attention', label: 'Needs review' },
                    { id: 'stable', label: 'Monitored' },
                  ]}
                />

                <div className="mc-dr-chips" role="group" aria-label="More filters">
                  <button type="button" className="mc-dr-chip" data-active={filters.stage !== ANY} aria-haspopup="dialog" onClick={pickStage}>
                    Stage<span className="mc-dr-chip__value">{filters.stage === ANY ? 'Any' : stageName}</span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                  <button type="button" className="mc-dr-chip" data-active={filters.ageBand !== ANY} aria-haspopup="dialog" onClick={pickAge}>
                    Age<span className="mc-dr-chip__value">{filters.ageBand === ANY ? 'Any' : ageName}</span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                  <button type="button" className="mc-dr-chip" aria-haspopup="dialog" onClick={pickSort}>
                    <ArrowUpDown aria-hidden="true" />
                    Sort<span className="mc-dr-chip__value">{SORT_LABELS[filters.sort]}</span>
                  </button>
                </div>
              </div>

              {/* The count, with the way back when the list is narrowed. */}
              <div className="mc-dr-countrow">
                <p className="mc-dr-count" role="status">
                  {filtered ? `${results.length} of ${plural(patients.length, 'patient')}` : plural(patients.length, 'patient')}
                </p>
                {filtered ? (
                  <button type="button" className="mc-dr-link" onClick={() => update(NO_FILTERS)}>
                    <X aria-hidden="true" />
                    Clear
                  </button>
                ) : null}
              </div>

              {results.length === 0 ? (
                <div className="mc-dr-list">
                  <EmptyState
                    icon={SearchX}
                    title={filters.query.trim() ? `No matches for “${filters.query.trim()}”` : 'No patients match these filters'}
                    description="Try a name, stage or medication, or clear the search and filters."
                    action={{ label: 'Clear search and filters', onClick: () => update(NO_FILTERS) }}
                  />
                </div>
              ) : (
                <div className="mc-dr-list" role="list" aria-label="Patients">
                  {shown.map((patient) => (
                    <PatientRow
                      key={patientIdOf(patient)}
                      patient={patient}
                      openAlerts={openAlertsOf(patient)}
                      onOpen={() => {
                        const patientId = patientIdOf(patient);
                        if (patientId) onSelectPatient(patientId);
                      }}
                      onSchedule={() => {
                        const patientId = patientIdOf(patient);
                        if (patientId) onOpenScheduleModal(patientId);
                      }}
                    />
                  ))}
                  {hidden > 0 ? (
                    <button type="button" className="mc-dr-alert__more" onClick={() => setLimit((current) => current + PAGE)}>
                      Show {plural(hidden, 'more patient')}
                    </button>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </TabPage>
  );
};
