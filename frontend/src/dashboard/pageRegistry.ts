import type { PageComponentItem } from '../api/pageLayouts';

export interface PageComponentDefinition {
  componentId: string;
  title: string;
  description: string;
  category: 'core' | 'analytics' | 'care' | 'clinical';
  required: boolean;
  defaultIncluded: boolean;
  defaultWidthUnits: number;
  defaultHeightUnits?: number;
  resizable: boolean;
  minWidthUnits: number;
  maxWidthUnits: number;
  minHeightUnits: number;
  maxHeightUnits: number;
}

export const PAGE_COMPONENT_CATALOG: Record<string, PageComponentDefinition[]> = {
  symptoms_factors: [
    {
      componentId: 'sf_header',
      title: 'Symptoms & Factors Header',
      description: 'Page title, reporting period selector (7d/30d/60d/90d), and navigation.',
      category: 'core',
      required: true,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: false,
      minWidthUnits: 12,
      maxWidthUnits: 12,
      minHeightUnits: 4,
      maxHeightUnits: 12,
    },
    {
      componentId: 'sf_body_map',
      title: 'Body Hotspot Map',
      description: 'Interactive body map highlighting where symptoms are most frequently logged.',
      category: 'analytics',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 5,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 12,
      maxHeightUnits: 34,
    },
    {
      componentId: 'sf_daily_life_factors',
      title: 'Daily Life & Factor Connections',
      description: 'Observed symptom patterns alongside sleep, hydration, movement, and stress.',
      category: 'analytics',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 7,
      resizable: true,
      minWidthUnits: 5,
      maxWidthUnits: 12,
      minHeightUnits: 12,
      maxHeightUnits: 34,
    },
    {
      componentId: 'sf_trends_chart',
      title: 'Symptom Trends Summary',
      description: 'Recent daily check-in history and symptom trajectory.',
      category: 'analytics',
      required: false,
      defaultIncluded: false,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 30,
    },
    {
      componentId: 'sf_ranked_breakdown',
      title: 'Quick Factor & Symptom Notes',
      description: 'Compact summary of logged days and body-region counts.',
      category: 'analytics',
      required: false,
      defaultIncluded: false,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 8,
      maxHeightUnits: 24,
    },
    {
      componentId: 'sleep_recovery',
      title: 'Sleep & Recovery',
      description: 'Nightly sleep disruption count and trend direction.',
      category: 'analytics',
      required: false,
      defaultIncluded: false,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 8,
      maxHeightUnits: 24,
    },
    {
      componentId: 'mood_energy',
      title: 'Mood & Energy',
      description: 'Mood and daytime energy trends across your selected window.',
      category: 'analytics',
      required: false,
      defaultIncluded: false,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 8,
      maxHeightUnits: 24,
    },
  ],
  calendar_meds: [
    {
      componentId: 'cm_subnav',
      title: 'Calendar & Medications Switcher',
      description: 'Required header and view switcher for Cycle Calendar and Medications.',
      category: 'core',
      required: true,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: false,
      minWidthUnits: 12,
      maxWidthUnits: 12,
      minHeightUnits: 4,
      maxHeightUnits: 10,
    },
    {
      componentId: 'cm_cycle_calendar',
      title: 'Cycle & Period Calendar',
      description: 'Interactive monthly calendar showing period, spotting, and symptom markers.',
      category: 'care',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 14,
      maxHeightUnits: 36,
    },
    {
      componentId: 'cm_medication_adherence',
      title: 'Medications & Supplements',
      description: 'Active prescriptions, daily check-offs, and adherence tracking.',
      category: 'care',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 32,
    },
  ],
  care_visits: [
    {
      componentId: 'cv_subnav',
      title: 'Care & Visits Navigation',
      description: 'Required header and switcher for Visits, Question Prep, and Labs.',
      category: 'core',
      required: true,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: false,
      minWidthUnits: 12,
      maxWidthUnits: 12,
      minHeightUnits: 4,
      maxHeightUnits: 10,
    },
    {
      componentId: 'cv_appointments',
      title: 'Upcoming Appointments & Telehealth',
      description: 'Scheduled consultations and telehealth room launcher.',
      category: 'care',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 28,
    },
    {
      componentId: 'cv_care_messages',
      title: 'Messages With Your Care Team',
      description: 'Direct private messaging with your clinician.',
      category: 'care',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 28,
    },
    {
      componentId: 'cv_care_companion',
      title: 'Questions & Visit Prep',
      description: 'Prepare questions and review notes before your next appointment.',
      category: 'care',
      required: false,
      defaultIncluded: false,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 12,
      maxHeightUnits: 32,
    },
    {
      componentId: 'cv_labs_biomarkers',
      title: 'Labs & Biomarkers',
      description: 'FSH, Estradiol, TSH biomarkers and lab upload tools.',
      category: 'care',
      required: false,
      defaultIncluded: false,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 12,
      maxHeightUnits: 32,
    },
  ],
  doctor_overview: [
    {
      componentId: 'doc_practice_code',
      title: 'Practice Pairing Code',
      description: 'Shareable clinic code for patient onboarding.',
      category: 'clinical',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 5,
      maxHeightUnits: 14,
    },
    {
      componentId: 'doc_kpi_metrics',
      title: 'Clinical Cohort KPIs',
      description: 'Active cohort size, today’s appointments, critical alerts, and adherence.',
      category: 'clinical',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 6,
      maxHeightUnits: 18,
    },
    {
      componentId: 'doc_priority_triage',
      title: 'Priority Clinical Alerts & Triage',
      description: 'Required clinical safety triage queue for red-flag and persistent alerts.',
      category: 'core',
      required: true,
      defaultIncluded: true,
      defaultWidthUnits: 12,
      resizable: true,
      minWidthUnits: 6,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 34,
    },
    {
      componentId: 'doc_todays_schedule',
      title: 'Today’s Schedule & Follow-ups',
      description: 'Upcoming consultations and quick patient launch.',
      category: 'clinical',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 30,
    },
    {
      componentId: 'doc_recent_patients',
      title: 'Cohort Quick-Access',
      description: 'Recently active patients with risk badges and quick chart access.',
      category: 'clinical',
      required: false,
      defaultIncluded: true,
      defaultWidthUnits: 6,
      resizable: true,
      minWidthUnits: 4,
      maxWidthUnits: 12,
      minHeightUnits: 10,
      maxHeightUnits: 30,
    },
  ],
};

export function getDefaultPageItems(pageId: string): PageComponentItem[] {
  const defs = PAGE_COMPONENT_CATALOG[pageId] || [];
  return defs
    .filter((d) => d.defaultIncluded)
    .map((d, idx) => ({
      instance_id: d.componentId,
      component_id: d.componentId,
      visible: true,
      order: idx,
      width_units: d.defaultWidthUnits,
      height_units: d.defaultHeightUnits,
      config: {},
    }));
}

export function reconcileSavedPageItems(
  pageId: string,
  savedItems: PageComponentItem[]
): PageComponentItem[] {
  const defs = PAGE_COMPONENT_CATALOG[pageId] || [];
  const defMap = new Map(defs.map((d) => [d.componentId, d]));
  const valid = savedItems
    .filter((it) => defMap.has(it.component_id))
    .sort((a, b) => a.order - b.order);

  // Ensure every required component is present and visible
  const presentIds = new Set(valid.map((v) => v.component_id));
  for (const d of defs) {
    if (d.required && !presentIds.has(d.componentId)) {
      valid.unshift({
        instance_id: d.componentId,
        component_id: d.componentId,
        visible: true,
        order: 0,
        width_units: d.defaultWidthUnits,
        height_units: d.defaultHeightUnits,
        config: {},
      });
    }
  }

  return valid.map((it, idx) => {
    const def = defMap.get(it.component_id);
    return {
      ...it,
      order: idx,
      visible: def?.required ? true : it.visible !== false,
    };
  });
}
