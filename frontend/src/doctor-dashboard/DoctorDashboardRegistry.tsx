import React from 'react';
import type {
  DashboardComponentCategory,
  DashboardComponentSize,
  DashboardComponentView,
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRegistryEntry,
} from '../dashboard/types';
import {
  DOCTOR_WIDGET_REGISTRY,
  type DoctorWidgetGroup,
} from './doctorWidgetRegistry';
import { columnIndexToXPct } from '../dashboard/resizeConfig';
import type { DoctorDrillDown } from './DoctorWidgets';
import { DoctorWidgetRenderer } from './lazy';
import {
  DoctorWidgetSurface,
  DoctorWidgetHeader,
  type DoctorWidgetFinish,
} from './DoctorWidgetPrimitives';

export interface DoctorRuntimeExtras {
  widgetsData: any;
  patients: any[];
  alerts: any[];
  appointments: any[];
  activityFeed: any[];
  patientNameMap: Record<string, string>;
  windowDays: number;
  defaultQueueTab?: 'pending' | 'urgent';
  onDrillDown: (target: DoctorDrillDown) => void;
  onSelectPatient: (patientId: string) => void;
  onInspectAlert: (alert: any) => void;
  onScheduleMeeting?: () => void;
}

const GROUP_TO_CATEGORY: Record<DoctorWidgetGroup, DashboardComponentCategory> = {
  'Practice Overview': 'practice_overview',
  'Patient Population': 'patient_population',
  'Clinical Attention': 'clinical_intelligence',
  'Patient Progress': 'patient_engagement',
  'Menopause Clinical Insights': 'clinical_intelligence',
  'Practice Operations': 'practice_operations',
};

export const DOCTOR_LIBRARY_CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'practice_overview', label: 'Practice Overview' },
  { id: 'patient_population', label: 'Patient Population' },
  { id: 'clinical_intelligence', label: 'Clinical Intelligence' },
  { id: 'patient_engagement', label: 'Patient Engagement' },
  { id: 'practice_operations', label: 'Practice Operations' },
];

const STUDIO_WIDGET_TITLES: Record<string, string> = {
  doc_kpi_attention: 'Needs Attention',
  doc_kpi_total_patients: 'Active Cohort',
  doc_kpi_upcoming_visits: 'Upcoming Visits',
  doc_kpi_followups: 'Pending Follow-ups',
  doc_checkin_participation: 'Weekly Check-ins',
  doc_upcoming_appointments: 'Upcoming',
  doc_clinical_queue: 'Clinical Review Queue',
  doc_clinical_status: 'Clinical Status',
  doc_recent_activity: 'Recent Activity',
  doc_stage_distribution: 'Menopausal Stage',
  doc_age_distribution: 'Age Distribution',
  doc_patient_growth: 'Patient Growth',
  doc_review_status: 'Review Status',
  doc_patients_attention: 'Attention Priority',
  doc_followup_status: 'Follow-up Status',
  doc_lab_review_status: 'Lab Reviews',
  doc_engagement_trend: 'Engagement Trend',
  doc_medication_adherence: 'Medication Adherence',
  doc_symptom_progress: 'Symptom Progress',
  doc_biomarker_monitoring: 'Biomarkers',
  doc_bleeding_patterns: 'Bleeding Patterns',
  doc_symptom_severity_profile: 'Symptom Severity',
  doc_symptom_heatmap: 'Symptom Heatmap',
  doc_appointment_distribution: 'Visit Breakdown',
  doc_consultation_activity: 'Completed Visits',
  doc_outstanding_workload: 'Open Workload',
  doc_quick_metrics: 'Practice Snapshot',
};

const KPI_WIDGET_IDS = new Set([
  'doc_kpi_total_patients',
  'doc_kpi_attention',
  'doc_kpi_upcoming_visits',
  'doc_kpi_followups',
]);

const DEFAULT_WIDGET_FINISH: Partial<Record<string, DoctorWidgetFinish>> = {
  doc_patients_attention: 'terracotta',
  doc_followup_status: 'sand',
  doc_outstanding_workload: 'sage',
};

function buildDoctorRegistry(): Record<string, DashboardRegistryEntry> {
  const out: Record<string, DashboardRegistryEntry> = {};

  for (const meta of Object.values(DOCTOR_WIDGET_REGISTRY)) {
    const isKpi = KPI_WIDGET_IDS.has(meta.id);
    const displayTitle = STUDIO_WIDGET_TITLES[meta.id] || meta.title;
    const defaultFinish: DoctorWidgetFinish = DEFAULT_WIDGET_FINISH[meta.id] || 'default';

    out[meta.id] = {
      id: meta.id,
      name: displayTitle,
      description: meta.denominator,
      category: GROUP_TO_CATEGORY[meta.group] || 'practice_overview',
      supportedSizes: meta.supportedSizes,
      defaultSize: meta.defaultSize,
      supportedOrientations: ['horizontal', 'vertical'],
      defaultOrientation: 'horizontal',
      required: false,
      multiInstance: false,
      defaultConfig: {},
      supportedViews: ['chart', 'summary'],
      defaultView: 'chart',
      wordBudget: { S: 45, M: 80, L: 140 },
      dataDependencies: [meta.dataSource],
      emptyState: 'No recorded data available in this window.',
      isAvailable: () => ({ available: true }),
      getAccessibleSummary: () => `${displayTitle}: ${meta.denominator}`,
      render: (ctx: any, item: DashboardLayoutItem) => {
        const doc: DoctorRuntimeExtras | undefined = ctx?.__doctor;
        if (!doc) {
          return <div className="text-xs text-[var(--text-secondary)]">Loading widget…</div>;
        }
        const appearance = item?.config?.appearance as Record<string, any> | undefined;
        if (isKpi) {
          return (
            <DoctorWidgetRenderer
              widgetId={meta.id}
              ctx={ctx}
              defaultQueueTab={doc.defaultQueueTab}
              data={doc.widgetsData}
              patients={doc.patients}
              alerts={doc.alerts}
              appointments={doc.appointments}
              activityFeed={doc.activityFeed}
              patientNameMap={doc.patientNameMap}
              size={item.size}
              widthUnits={item.width_units}
              heightUnits={item.height_units}
              appearance={appearance}
              onDrillDown={doc.onDrillDown}
              onSelectPatient={doc.onSelectPatient}
              onInspectAlert={doc.onInspectAlert}
              onScheduleMeeting={doc.onScheduleMeeting}
            />
          );
        }
        return (
          <DoctorWidgetSurface
            ariaLabel={displayTitle}
            finish={defaultFinish}
            appearance={appearance}
          >
            <DoctorWidgetHeader title={displayTitle} />
            <div className="flex-1 min-h-0 flex flex-col">
              <DoctorWidgetRenderer
                widgetId={meta.id}
                ctx={ctx}
                defaultQueueTab={doc.defaultQueueTab}
                data={doc.widgetsData}
                patients={doc.patients}
                alerts={doc.alerts}
                appointments={doc.appointments}
                activityFeed={doc.activityFeed}
                patientNameMap={doc.patientNameMap}
                size={item.size}
                widthUnits={item.width_units}
                heightUnits={item.height_units}
                appearance={appearance}
                onDrillDown={doc.onDrillDown}
                onSelectPatient={doc.onSelectPatient}
                onInspectAlert={doc.onInspectAlert}
                onScheduleMeeting={doc.onScheduleMeeting}
              />
            </div>
          </DoctorWidgetSurface>
        );
      },
    };
  }

  return out;
}

export const DOCTOR_DASHBOARD_REGISTRY = buildDoctorRegistry();

function makeItem(
  id: string,
  colStart: number,
  widthUnits: number,
  heightUnits: number,
  yPx: number,
  view: DashboardComponentView = 'chart',
  sizeOverride?: DashboardComponentSize
): DashboardLayoutItem {
  const size: DashboardComponentSize =
    sizeOverride || (widthUnits >= 9 ? 'L' : widthUnits >= 5 ? 'M' : 'S');
  return {
    instance_id: id,
    component_id: id,
    size,
    size_preset: size,
    width_units: widthUnits,
    height_units: heightUnits,
    x: columnIndexToXPct(colStart),
    y: yPx,
    view,
    orientation: 'horizontal',
    config: {},
  };
}

interface PresetRowItemSpec {
  id: string;
  w: number;
  view?: DashboardComponentView;
  size?: DashboardComponentSize;
}

interface PresetRowSpec {
  heightUnits: number;
  items: PresetRowItemSpec[];
}

function buildRowsLayout(rows: PresetRowSpec[]): DashboardLayout {
  const items: DashboardLayoutItem[] = [];
  let yPx = 0;

  for (const row of rows) {
    let colStart = 0;
    for (const spec of row.items) {
      items.push(
        makeItem(
          spec.id,
          colStart,
          spec.w,
          row.heightUnits,
          yPx,
          spec.view ?? 'chart',
          spec.size
        )
      );
      colStart += spec.w;
    }
    // 20px per height unit + 24px row gutter (> 12px gapPx -> zero overlap in grid or free mode)
    yPx += row.heightUnits * 20 + 24;
  }

  return {
    version: 1,
    layout_mode: 'grid',
    items,
  };
}

export type DoctorPresetCategory = 'Core' | 'Clinical' | 'Operations';

export type DoctorLayoutPresetId =
  | 'editorial_bento'
  | 'morning_triage'
  | 'analytics_studio'
  | 'telehealth_day'
  | 'endocrine_labs'
  | 'cohort_demographics'
  | 'therapeutic_outcomes'
  | 'executive_snapshot'
  | 'followup_continuity'
  | 'engagement_monitor';

export interface DoctorLayoutPreset {
  id: DoctorLayoutPresetId;
  name: string;
  tagline: string;
  category: DoctorPresetCategory;
  gridPreview: Array<number[]>;
  /** [rowIndex, colIndex] focal cell highlighted in the wireframe thumbnail */
  focalCell?: [number, number];
  buildLayout: () => DashboardLayout;
}

export const DOCTOR_LAYOUT_PRESETS: Record<DoctorLayoutPresetId, DoctorLayoutPreset> = {
  editorial_bento: {
    id: 'editorial_bento',
    name: 'Editorial Bento',
    tagline: 'Balanced command center pairing weekly check-ins, triage queue, cohort & biomarkers.',
    category: 'Core',
    gridPreview: [[5, 4, 3], [8, 4], [4, 4, 4], [12]],
    focalCell: [1, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 15,
          items: [
            { id: 'doc_checkin_participation', w: 5, view: 'chart', size: 'M' },
            { id: 'doc_kpi_attention', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_kpi_followups', w: 3, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 19,
          items: [
            { id: 'doc_clinical_queue', w: 8, view: 'summary', size: 'M' },
            { id: 'doc_upcoming_appointments', w: 4, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 14,
          items: [
            { id: 'doc_kpi_total_patients', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_stage_distribution', w: 4, view: 'chart', size: 'S' },
            { id: 'doc_biomarker_monitoring', w: 4, view: 'chart', size: 'S' },
          ],
        },
        {
          heightUnits: 13,
          items: [{ id: 'doc_recent_activity', w: 12, view: 'summary', size: 'L' }],
        },
      ]),
  },
  morning_triage: {
    id: 'morning_triage',
    name: 'Morning Triage',
    tagline: 'Action-first start-of-day view for urgent flags, open workload, queue & lab reviews.',
    category: 'Core',
    gridPreview: [[4, 4, 4], [8, 4], [6, 6]],
    focalCell: [1, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 15,
          items: [
            { id: 'doc_kpi_attention', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_kpi_followups', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_outstanding_workload', w: 4, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 18,
          items: [
            { id: 'doc_clinical_queue', w: 8, view: 'summary', size: 'M' },
            { id: 'doc_review_status', w: 4, view: 'chart', size: 'S' },
          ],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_patients_attention', w: 6, view: 'summary', size: 'M' },
            { id: 'doc_lab_review_status', w: 6, view: 'chart', size: 'M' },
          ],
        },
      ]),
  },
  analytics_studio: {
    id: 'analytics_studio',
    name: 'Analytics Studio',
    tagline: 'Longitudinal telemetry across biomarkers, symptom heatmaps, adherence & severity.',
    category: 'Clinical',
    gridPreview: [[12], [7, 5], [8, 4], [6, 6]],
    focalCell: [2, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 9,
          items: [{ id: 'doc_quick_metrics', w: 12, view: 'summary', size: 'L' }],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_biomarker_monitoring', w: 7, view: 'chart', size: 'M' },
            { id: 'doc_clinical_status', w: 5, view: 'chart', size: 'M' },
          ],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_symptom_heatmap', w: 8, view: 'chart', size: 'L' },
            { id: 'doc_medication_adherence', w: 4, view: 'chart', size: 'S' },
          ],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_engagement_trend', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_symptom_severity_profile', w: 6, view: 'chart', size: 'M' },
          ],
        },
      ]),
  },
  telehealth_day: {
    id: 'telehealth_day',
    name: 'Telehealth Clinic Day',
    tagline: 'Live consultation schedule, visit breakdown, completed volume & recent patient feed.',
    category: 'Operations',
    gridPreview: [[4, 4, 4], [7, 5], [6, 6]],
    focalCell: [1, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 15,
          items: [
            { id: 'doc_kpi_upcoming_visits', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_kpi_attention', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_kpi_followups', w: 4, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 18,
          items: [
            { id: 'doc_upcoming_appointments', w: 7, view: 'summary', size: 'M' },
            { id: 'doc_appointment_distribution', w: 5, view: 'chart', size: 'M' },
          ],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_consultation_activity', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_recent_activity', w: 6, view: 'summary', size: 'M' },
          ],
        },
      ]),
  },
  endocrine_labs: {
    id: 'endocrine_labs',
    name: 'Endocrine & Lab Focus',
    tagline: 'Hormone & iron reference bands paired with lab queue, bleeding patterns & adherence.',
    category: 'Clinical',
    gridPreview: [[8, 4], [5, 7], [6, 6]],
    focalCell: [0, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 17,
          items: [
            { id: 'doc_biomarker_monitoring', w: 8, view: 'chart', size: 'M' },
            { id: 'doc_lab_review_status', w: 4, view: 'chart', size: 'S' },
          ],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_bleeding_patterns', w: 5, view: 'chart', size: 'M' },
            { id: 'doc_symptom_severity_profile', w: 7, view: 'chart', size: 'M' },
          ],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_stage_distribution', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_medication_adherence', w: 6, view: 'chart', size: 'M' },
          ],
        },
      ]),
  },
  cohort_demographics: {
    id: 'cohort_demographics',
    name: 'Cohort & Demographics',
    tagline: 'Population overview across STRAW+10 stages, age bands, monthly growth & check-ins.',
    category: 'Clinical',
    gridPreview: [[4, 4, 4], [6, 6], [7, 5]],
    focalCell: [0, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 15,
          items: [
            { id: 'doc_kpi_total_patients', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_stage_distribution', w: 4, view: 'chart', size: 'S' },
            { id: 'doc_clinical_status', w: 4, view: 'chart', size: 'S' },
          ],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_age_distribution', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_patient_growth', w: 6, view: 'chart', size: 'M' },
          ],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_checkin_participation', w: 7, view: 'chart', size: 'M' },
            { id: 'doc_symptom_progress', w: 5, view: 'chart', size: 'M' },
          ],
        },
      ]),
  },
  therapeutic_outcomes: {
    id: 'therapeutic_outcomes',
    name: 'Therapeutic Outcomes',
    tagline: 'Track treatment response across full-width symptom heatmaps, adherence & biomarkers.',
    category: 'Clinical',
    gridPreview: [[12], [6, 6], [7, 5]],
    focalCell: [0, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 16,
          items: [{ id: 'doc_symptom_heatmap', w: 12, view: 'chart', size: 'L' }],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_symptom_progress', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_medication_adherence', w: 6, view: 'chart', size: 'M' },
          ],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_biomarker_monitoring', w: 7, view: 'chart', size: 'M' },
            { id: 'doc_symptom_severity_profile', w: 5, view: 'chart', size: 'M' },
          ],
        },
      ]),
  },
  executive_snapshot: {
    id: 'executive_snapshot',
    name: 'Executive Snapshot',
    tagline: 'High-level practice KPIs, active cohort pulse, workload & consultation throughput.',
    category: 'Core',
    gridPreview: [[12], [4, 4, 4], [6, 6]],
    focalCell: [0, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 9,
          items: [{ id: 'doc_quick_metrics', w: 12, view: 'summary', size: 'L' }],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_kpi_total_patients', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_kpi_upcoming_visits', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_outstanding_workload', w: 4, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_engagement_trend', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_consultation_activity', w: 6, view: 'chart', size: 'M' },
          ],
        },
      ]),
  },
  followup_continuity: {
    id: 'followup_continuity',
    name: 'Follow-Up & Continuity',
    tagline: 'Close care loops across follow-up due dates, workload, review queue & visits.',
    category: 'Operations',
    gridPreview: [[5, 4, 3], [8, 4], [12]],
    focalCell: [0, 2],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 15,
          items: [
            { id: 'doc_followup_status', w: 5, view: 'summary', size: 'M' },
            { id: 'doc_outstanding_workload', w: 4, view: 'summary', size: 'S' },
            { id: 'doc_kpi_followups', w: 3, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 18,
          items: [
            { id: 'doc_clinical_queue', w: 8, view: 'summary', size: 'M' },
            { id: 'doc_upcoming_appointments', w: 4, view: 'summary', size: 'S' },
          ],
        },
        {
          heightUnits: 13,
          items: [{ id: 'doc_recent_activity', w: 12, view: 'summary', size: 'L' }],
        },
      ]),
  },
  engagement_monitor: {
    id: 'engagement_monitor',
    name: 'Engagement Monitor',
    tagline: 'Surface adherence drop-offs, check-in cadence, symptom shifts & patient activity.',
    category: 'Operations',
    gridPreview: [[6, 6], [4, 4, 4], [8, 4]],
    focalCell: [0, 0],
    buildLayout: () =>
      buildRowsLayout([
        {
          heightUnits: 16,
          items: [
            { id: 'doc_checkin_participation', w: 6, view: 'chart', size: 'M' },
            { id: 'doc_engagement_trend', w: 6, view: 'chart', size: 'M' },
          ],
        },
        {
          heightUnits: 16,
          items: [
            { id: 'doc_medication_adherence', w: 4, view: 'chart', size: 'S' },
            { id: 'doc_symptom_progress', w: 4, view: 'chart', size: 'S' },
            { id: 'doc_bleeding_patterns', w: 4, view: 'chart', size: 'S' },
          ],
        },
        {
          heightUnits: 15,
          items: [
            { id: 'doc_recent_activity', w: 8, view: 'summary', size: 'M' },
            { id: 'doc_patients_attention', w: 4, view: 'summary', size: 'S' },
          ],
        },
      ]),
  },
};

export const DOCTOR_LAYOUT_PRESET_LIST: DoctorLayoutPreset[] = [
  DOCTOR_LAYOUT_PRESETS.editorial_bento,
  DOCTOR_LAYOUT_PRESETS.morning_triage,
  DOCTOR_LAYOUT_PRESETS.analytics_studio,
  DOCTOR_LAYOUT_PRESETS.telehealth_day,
  DOCTOR_LAYOUT_PRESETS.endocrine_labs,
  DOCTOR_LAYOUT_PRESETS.cohort_demographics,
  DOCTOR_LAYOUT_PRESETS.therapeutic_outcomes,
  DOCTOR_LAYOUT_PRESETS.executive_snapshot,
  DOCTOR_LAYOUT_PRESETS.followup_continuity,
  DOCTOR_LAYOUT_PRESETS.engagement_monitor,
];

function layoutSignature(layout: DashboardLayout): string {
  return (layout.items || [])
    .map((it) => `${it.component_id}:${it.width_units ?? ''}`)
    .join('|');
}

export function detectDoctorLayoutPreset(layout: DashboardLayout): DoctorLayoutPresetId | null {
  const sig = layoutSignature(layout);
  for (const preset of DOCTOR_LAYOUT_PRESET_LIST) {
    if (layoutSignature(preset.buildLayout()) === sig) {
      return preset.id;
    }
  }
  return null;
}

export function getDefaultDoctorDashboardLayout(): DashboardLayout {
  return DOCTOR_LAYOUT_PRESETS.editorial_bento.buildLayout();
}
