/**
 * Finding one patient in the panel: the same search and the same three facets as the desktop
 * directory (review status, stage, age band), plus its sort. Pure, so it can run under `node --test`.
 */
import { ageOf, patientIdOf, patientNameOf, stageKey, stageLabel } from '../format';

export type PriorityFilter = 'all' | 'attention' | 'stable';
export type SortKey = 'priority' | 'name' | 'age';

export interface AgeBand {
  key: string;
  label: string;
  includes: (age: number | null) => boolean;
}

/** The age bands the desktop directory offers. A patient whose age is not known is in none of them. */
export const AGE_BANDS: readonly AgeBand[] = [
  { key: 'under_40', label: 'Under 40', includes: (age) => age !== null && age <= 39 },
  { key: '40_44', label: '40–44', includes: (age) => age !== null && age >= 40 && age <= 44 },
  { key: '45_49', label: '45–49', includes: (age) => age !== null && age >= 45 && age <= 49 },
  { key: '50_54', label: '50–54', includes: (age) => age !== null && age >= 50 && age <= 54 },
  { key: '55_plus', label: '55+', includes: (age) => age !== null && age >= 55 },
];

export const ANY = 'ALL';

export interface PatientFilters {
  query: string;
  priority: PriorityFilter;
  /** A stage key, or ANY. */
  stage: string;
  /** An age band key, or ANY. */
  ageBand: string;
  sort: SortKey;
}

export const NO_FILTERS: PatientFilters = { query: '', priority: 'all', stage: ANY, ageBand: ANY, sort: 'priority' };

export const SORT_LABELS: Record<SortKey, string> = { priority: 'Priority', name: 'Name', age: 'Age' };

/** The stages in the panel, each once, in alphabetical order. */
export function availableStages(patients: any[] | null | undefined): Array<{ key: string; label: string }> {
  const stages = new Map<string, string>();
  for (const patient of patients || []) {
    const key = stageKey(patient?.straw_stage);
    if (!key || key === 'unclassified') continue;
    if (!stages.has(key)) stages.set(key, stageLabel(patient.straw_stage));
  }
  return Array.from(stages.entries())
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The same test as the desktop directory: name, email, stage or medication. */
function searchTextOf(patient: any): string {
  const rawMeds = patient?.current_medications;
  const meds = Array.isArray(rawMeds) ? rawMeds : String(rawMeds ?? '').split(',');
  return [patient?.full_name, patient?.email, patient?.straw_stage, ...meds].map((part) => String(part ?? '')).join(' ').toLowerCase();
}

function urgencyOf(patient: any): number {
  if (patient?.has_high_priority_alerts) return 2;
  return (Number(patient?.unacknowledged_alerts_count) || 0) > 0 ? 1 : 0;
}

function openAlertCountOf(patient: any): number {
  return Number(patient?.unacknowledged_alerts_count) || 0;
}

export function sortPatients(list: any[], sort: SortKey): any[] {
  return [...list].sort((a, b) => {
    if (sort === 'name') return patientNameOf(a).localeCompare(patientNameOf(b));
    if (sort === 'age') {
      // Oldest first; a patient whose age is not known waits at the end.
      return (ageOf(b) ?? -1) - (ageOf(a) ?? -1) || patientNameOf(a).localeCompare(patientNameOf(b));
    }
    // Priority: high-priority flags, then the number of open observations, then the name.
    return (
      urgencyOf(b) - urgencyOf(a) ||
      openAlertCountOf(b) - openAlertCountOf(a) ||
      patientNameOf(a).localeCompare(patientNameOf(b)) ||
      patientIdOf(a).localeCompare(patientIdOf(b))
    );
  });
}

export function filterPatients(patients: any[] | null | undefined, filters: PatientFilters): any[] {
  const query = String(filters.query ?? '').trim().toLowerCase();
  const band = AGE_BANDS.find((candidate) => candidate.key === filters.ageBand);
  const list = (patients || []).filter((patient) => {
    if (!patient) return false;
    const review = urgencyOf(patient) > 0;
    if (filters.priority === 'attention' && !review) return false;
    if (filters.priority === 'stable' && review) return false;
    if (filters.stage !== ANY && stageKey(patient.straw_stage) !== filters.stage) return false;
    if (band && !band.includes(ageOf(patient))) return false;
    if (!query) return true;
    return searchTextOf(patient).includes(query);
  });
  return sortPatients(list, filters.sort);
}

export function talliesOf(patients: any[] | null | undefined): { all: number; attention: number; stable: number } {
  let attention = 0;
  for (const patient of patients || []) {
    if (patient && urgencyOf(patient) > 0) attention += 1;
  }
  return { all: (patients || []).length, attention, stable: Math.max(0, (patients || []).length - attention) };
}

/** Whether anything narrows the list (the sort alone does not). */
export function isFiltered(filters: PatientFilters): boolean {
  return Boolean(String(filters.query ?? '').trim()) || filters.priority !== 'all' || filters.stage !== ANY || filters.ageBand !== ANY;
}
