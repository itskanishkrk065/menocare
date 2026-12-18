import type {
  DashboardLayout,
  DashboardLayoutItem,
  DashboardRegistryEntry,
  DashboardRuntimeContext,
} from './types';
import type {
  ComponentVisibilityRule,
  DashboardPresetId,
} from '../types/personalisation';

export interface DashboardPresetDefinition {
  id: DashboardPresetId;
  name: string;
  description: string;
  componentIds: string[];
  configOverrides?: Record<string, Partial<DashboardLayoutItem>>;
}

export const DASHBOARD_PRESETS: DashboardPresetDefinition[] = [
  {
    id: 'essentials',
    name: 'My Essentials',
    description: 'Core health status, observations, today’s check-in, and next steps.',
    componentIds: [
      'greeting_today',
      'current_health_status',
      'important_observations',
      'todays_checkin',
      'next_steps',
      'quick_log',
    ],
    configOverrides: {
      todays_checkin: { size: 'M' },
      quick_log: { size: 'M' },
    },
  },
  {
    id: 'symptom_focus',
    name: 'Symptom Focus',
    description: 'Symptom trends, comparisons, distribution, Good Days, My Week, and My Wins.',
    componentIds: [
      'greeting_today',
      'current_health_status',
      'important_observations',
      'next_steps',
      'todays_checkin',
      'symptom_trends',
      'symptom_comparison',
      'symptom_distribution',
      'good_days',
      'my_week',
      'my_wins',
    ],
    configOverrides: {
      symptom_trends: { size: 'L' },
      symptom_comparison: { size: 'M' },
      symptom_distribution: { size: 'M' },
      good_days: { size: 'M' },
      my_week: { size: 'M' },
      my_wins: { size: 'S' },
      todays_checkin: { size: 'S' },
    },
  },
  {
    id: 'sleep_recovery',
    name: 'Sleep & Recovery',
    description: 'Sleep quality, mood & energy, hot flashes, and sleep symptom trends.',
    componentIds: [
      'greeting_today',
      'current_health_status',
      'important_observations',
      'next_steps',
      'todays_checkin',
      'sleep_recovery',
      'mood_energy',
      'hot_flashes_night_sweats',
      'symptom_trends',
    ],
    configOverrides: {
      sleep_recovery: { size: 'M' },
      mood_energy: { size: 'M' },
      hot_flashes_night_sweats: { size: 'S' },
      todays_checkin: { size: 'S' },
      symptom_trends: { size: 'L', config: { symptom_code: 'SL_SQ', show_comparison: true } },
    },
  },
  {
    id: 'cycle_focus',
    name: 'Cycle Focus',
    description: 'Cycle & period tracking, cycle observations, calendar, and comparisons.',
    componentIds: [
      'greeting_today',
      'current_health_status',
      'important_observations',
      'next_steps',
      'todays_checkin',
      'cycle_period',
      'symptom_calendar',
      'symptom_comparison',
    ],
    configOverrides: {
      cycle_period: { size: 'M' },
      symptom_calendar: { size: 'M' },
      symptom_comparison: { size: 'M' },
      todays_checkin: { size: 'S' },
    },
  },
  {
    id: 'complete',
    name: 'Complete Overview',
    description: 'All available dashboard components in a balanced default layout.',
    componentIds: [
      'greeting_today',
      'current_health_status',
      'important_observations',
      'next_steps',
      'symptom_trends',
      'todays_checkin',
      'sleep_recovery',
      'medication_care_plan',
      'symptom_comparison',
      'mood_energy',
      'symptom_distribution',
      'appointments_insights',
    ],
  },
];

export function buildPresetLayout(
  presetId: DashboardPresetId,
  registry: Record<string, DashboardRegistryEntry>,
  ctx: DashboardRuntimeContext,
  defaultLayout: DashboardLayout
): { layout: DashboardLayout; skipped: Array<{ id: string; name: string; reason: string }> } {
  if (presetId === 'complete') {
    return {
      layout: { ...defaultLayout, layout_mode: 'grid' },
      skipped: [],
    };
  }

  const preset = DASHBOARD_PRESETS.find((p) => p.id === presetId) || DASHBOARD_PRESETS[0];
  const items: DashboardLayoutItem[] = [];
  const skipped: Array<{ id: string; name: string; reason: string }> = [];

  for (const compId of preset.componentIds) {
    const entry = registry[compId];
    if (!entry) continue;
    const avail = entry.isAvailable(ctx);
    if (!avail.available && !entry.required) {
      skipped.push({
        id: compId,
        name: entry.name,
        reason: avail.reason || 'Required records are not available yet.',
      });
      continue;
    }

    const override = preset.configOverrides?.[compId] || {};
    items.push({
      instance_id: compId === 'symptom_trends' ? 'symptom_trends_main' : compId,
      component_id: compId,
      size: override.size || entry.defaultSize,
      view: override.view || entry.defaultView,
      config: { ...entry.defaultConfig, ...(override.config || {}) },
    });
  }

  return {
    layout: { version: 1, layout_mode: 'grid', items },
    skipped,
  };
}

export function isComponentVisibleForRule(
  item: DashboardLayoutItem,
  rule: ComponentVisibilityRule | undefined,
  ctx: DashboardRuntimeContext,
  isProtected: boolean
): { visible: boolean; startCollapsed: boolean } {
  if (isProtected || !rule || rule === 'always') {
    return { visible: true, startCollapsed: false };
  }
  if (rule === 'hidden') {
    return { visible: false, startCollapsed: false };
  }
  if (rule === 'collapsed') {
    return { visible: true, startCollapsed: true };
  }
  // rule === 'relevant' (deterministic application state checks only)
  switch (item.component_id) {
    case 'medication_care_plan':
      return { visible: (ctx.medications || []).length > 0, startCollapsed: false };
    case 'appointments_insights':
      return {
        visible:
          (ctx.appointments || []).length > 0 ||
          (ctx.careCompanion?.unanswered_questions_count ?? 0) > 0 ||
          ctx.savedInsightsCount > 0,
        startCollapsed: false,
      };
    case 'my_wins':
      return {
        visible: (ctx.overview.trend_buckets?.improving?.length ?? 0) > 0,
        startCollapsed: false,
      };
    case 'cycle_period':
      return {
        visible:
          ctx.cycleSnapshot !== null ||
          (ctx.history || []).some((h) => h?.bleeding?.status && h.bleeding.status !== 'none'),
        startCollapsed: false,
      };
    default:
      return { visible: true, startCollapsed: false };
  }
}

export function getContextualPresentationNotices(ctx: DashboardRuntimeContext): Array<{
  id: string;
  text: string;
  actionLabel?: string;
  actionTarget?: string;
}> {
  const notices: Array<{ id: string; text: string; actionLabel?: string; actionTarget?: string }> = [];
  if ((ctx as any)?.__doctor || !ctx?.overview?.period) return notices;

  if (ctx.overview.period.logged_days === 0) {
    notices.push({
      id: 'no_recent',
      text: 'No recent check-ins recorded yet. Complete a quick check-in to start building your overview.',
      actionLabel: 'Start Check-in',
      actionTarget: 'checkin',
    });
  } else if (ctx.overview.period.logged_days < 3) {
    notices.push({
      id: 'limited_history',
      text: `${ctx.overview.period.logged_days} day(s) logged so far — trends appear after 3 complete days.`,
    });
  }

  if ((ctx.appointments || []).length > 0) {
    notices.push({
      id: 'upcoming_visit',
      text: 'You have an upcoming visit — review your questions in Care & Visits.',
      actionLabel: 'Prepare Visit',
      actionTarget: 'telehealth',
    });
  }

  if ((ctx.careCompanion?.unanswered_questions_count ?? 0) > 0) {
    notices.push({
      id: 'doctor_questions',
      text: `${ctx.careCompanion?.unanswered_questions_count} saved question(s) ready for your doctor.`,
      actionLabel: 'View Questions',
      actionTarget: 'telehealth',
    });
  }

  return notices.slice(0, 2);
}
