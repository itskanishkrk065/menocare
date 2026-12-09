import React from 'react';
import type {
  DashboardComponentCategory,
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRegistryEntry,
} from '../dashboard/types';
import {
  DOCTOR_WIDGET_REGISTRY,
  SIZE_TO_UNITS,
  type DoctorWidgetGroup,
} from './doctorWidgetRegistry';
import { DoctorWidgetRenderer, type DoctorDrillDown } from './DoctorWidgets';

export interface DoctorRuntimeExtras {
  widgetsData: any;
  patients: any[];
  alerts: any[];
  appointments: any[];
  activityFeed: any[];
  patientNameMap: Record<string, string>;
  windowDays: number;
  onDrillDown: (target: DoctorDrillDown) => void;
  onSelectPatient: (patientId: string) => void;
  onInspectAlert: (alert: any) => void;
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

const DEFAULT_HEIGHT_UNITS: Record<string, number> = {
  doc_kpi_total_patients: 7,
  doc_kpi_attention: 14,
  doc_kpi_upcoming_visits: 7,
  doc_kpi_followups: 7,
  doc_quick_metrics: 8,
  doc_clinical_status: 22,
  doc_stage_distribution: 16,
  doc_age_distribution: 15,
  doc_patient_growth: 15,
  doc_clinical_queue: 22,
  doc_review_status: 15,
  doc_patients_attention: 14,
  doc_followup_status: 14,
  doc_lab_review_status: 15,
  doc_checkin_participation: 16,
  doc_engagement_trend: 15,
  doc_medication_adherence: 15,
  doc_symptom_progress: 15,
  doc_biomarker_monitoring: 16,
  doc_bleeding_patterns: 15,
  doc_symptom_severity_profile: 16,
  doc_symptom_heatmap: 16,
  doc_upcoming_appointments: 16,
  doc_appointment_distribution: 15,
  doc_consultation_activity: 14,
  doc_outstanding_workload: 14,
  doc_recent_activity: 15,
};

const KPI_WIDGET_IDS = new Set([
  'doc_kpi_total_patients',
  'doc_kpi_attention',
  'doc_kpi_upcoming_visits',
  'doc_kpi_followups',
]);

function buildDoctorRegistry(): Record<string, DashboardRegistryEntry> {
  const out: Record<string, DashboardRegistryEntry> = {};

  for (const meta of Object.values(DOCTOR_WIDGET_REGISTRY)) {
    const isKpi = KPI_WIDGET_IDS.has(meta.id);
    out[meta.id] = {
      id: meta.id,
      name: meta.title,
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
      getAccessibleSummary: () => `${meta.title}: ${meta.denominator}`,
      render: (ctx: any, item: DashboardLayoutItem) => {
        const doc: DoctorRuntimeExtras | undefined = ctx?.__doctor;
        if (!doc) {
          return <div className="text-xs text-[var(--text-secondary)]">Loading widget…</div>;
        }
        if (isKpi) {
          return (
            <DoctorWidgetRenderer
              widgetId={meta.id}
              data={doc.widgetsData}
              patients={doc.patients}
              alerts={doc.alerts}
              appointments={doc.appointments}
              activityFeed={doc.activityFeed}
              patientNameMap={doc.patientNameMap}
              size={item.size}
              widthUnits={item.width_units}
              heightUnits={item.height_units}
              onDrillDown={doc.onDrillDown}
              onSelectPatient={doc.onSelectPatient}
              onInspectAlert={doc.onInspectAlert}
            />
          );
        }
        return (
          <div
            className="bg-[var(--card-bg)] rounded-[22px] border border-[var(--card-border)] p-5 sm:p-6 h-full flex flex-col gap-4"
            style={{ boxShadow: '0 1px 3px rgba(60, 50, 30, 0.05)' }}
          >
            <div>
              <h3 className="font-sans text-[15px] leading-snug font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {meta.title}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                {meta.denominator}
              </p>
            </div>
            <div className="flex-1 min-h-0">
              <DoctorWidgetRenderer
                widgetId={meta.id}
                data={doc.widgetsData}
                patients={doc.patients}
                alerts={doc.alerts}
                appointments={doc.appointments}
                activityFeed={doc.activityFeed}
                patientNameMap={doc.patientNameMap}
                size={item.size}
                widthUnits={item.width_units}
                onDrillDown={doc.onDrillDown}
                onSelectPatient={doc.onSelectPatient}
                onInspectAlert={doc.onInspectAlert}
              />
            </div>
          </div>
        );
      },
    };
  }

  return out;
}

export const DOCTOR_DASHBOARD_REGISTRY = buildDoctorRegistry();

export function getDefaultDoctorDashboardLayout(): DashboardLayout {
  const items: DashboardLayoutItem[] = [
    {
      instance_id: 'doc_kpi_attention',
      component_id: 'doc_kpi_attention',
      size: 'M',
      size_preset: 'M',
      width_units: 5,
      height_units: 14,
      x: 0,
      y: 0,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_kpi_total_patients',
      component_id: 'doc_kpi_total_patients',
      size: 'M',
      size_preset: 'M',
      width_units: 7,
      height_units: 7,
      x: 41.7,
      y: 0,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_kpi_upcoming_visits',
      component_id: 'doc_kpi_upcoming_visits',
      size: 'S',
      size_preset: 'S',
      width_units: 4,
      height_units: 7,
      x: 41.7,
      y: 152,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_kpi_followups',
      component_id: 'doc_kpi_followups',
      size: 'S',
      size_preset: 'S',
      width_units: 3,
      height_units: 7,
      x: 75,
      y: 152,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_clinical_queue',
      component_id: 'doc_clinical_queue',
      size: 'M',
      size_preset: 'M',
      width_units: 7,
      height_units: 22,
      x: 0,
      y: 304,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_clinical_status',
      component_id: 'doc_clinical_status',
      size: 'M',
      size_preset: 'M',
      width_units: 5,
      height_units: 22,
      x: 58.3,
      y: 304,
      view: 'chart',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_upcoming_appointments',
      component_id: 'doc_upcoming_appointments',
      size: 'S',
      size_preset: 'S',
      width_units: 4,
      height_units: 16,
      x: 0,
      y: 768,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_stage_distribution',
      component_id: 'doc_stage_distribution',
      size: 'S',
      size_preset: 'S',
      width_units: 4,
      height_units: 16,
      x: 33.3,
      y: 768,
      view: 'chart',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_checkin_participation',
      component_id: 'doc_checkin_participation',
      size: 'S',
      size_preset: 'S',
      width_units: 4,
      height_units: 16,
      x: 66.6,
      y: 768,
      view: 'chart',
      orientation: 'horizontal',
      config: {},
    },
    {
      instance_id: 'doc_recent_activity',
      component_id: 'doc_recent_activity',
      size: 'L',
      size_preset: 'L',
      width_units: 12,
      height_units: 15,
      x: 0,
      y: 1112,
      view: 'summary',
      orientation: 'horizontal',
      config: {},
    },
  ];

  return {
    version: 1,
    layout_mode: 'grid',
    items,
  };
}
