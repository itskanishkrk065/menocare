import type {
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardLayoutItem,
} from './types';

export type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export const ALL_RESIZE_DIRECTIONS: ResizeDirection[] = [
  'n',
  's',
  'e',
  'w',
  'nw',
  'ne',
  'sw',
  'se',
];

export const GRID_COLUMNS = 12;
export const HEIGHT_UNIT_PX = 20;

export interface ComponentResizeConstraint {
  resizable: boolean;
  minWidthUnits: number;
  maxWidthUnits: number;
  minHeightUnits: number;
  maxHeightUnits: number;
  preferredWidthUnits: number;
  preferredHeightUnits: number;
  directions: ResizeDirection[];
  aspectRatio?: number;
}

const DEFAULT_CONSTRAINT: ComponentResizeConstraint = {
  resizable: true,
  minWidthUnits: 3,
  maxWidthUnits: 12,
  minHeightUnits: 7,
  maxHeightUnits: 34,
  preferredWidthUnits: 6,
  preferredHeightUnits: 12,
  directions: ALL_RESIZE_DIRECTIONS,
};

export const COMPONENT_RESIZE_CONSTRAINTS: Record<string, ComponentResizeConstraint> = {
  greeting_today: {
    resizable: false,
    minWidthUnits: 12,
    maxWidthUnits: 12,
    minHeightUnits: 7,
    maxHeightUnits: 16,
    preferredWidthUnits: 12,
    preferredHeightUnits: 9,
    directions: [],
  },
  current_health_status: {
    resizable: true,
    minWidthUnits: 6,
    maxWidthUnits: 12,
    minHeightUnits: 7,
    maxHeightUnits: 20,
    preferredWidthUnits: 12,
    preferredHeightUnits: 9,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  important_observations: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 26,
    preferredWidthUnits: 12,
    preferredHeightUnits: 8,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  next_steps: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 26,
    preferredWidthUnits: 12,
    preferredHeightUnits: 8,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  todays_checkin: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 24,
    preferredWidthUnits: 4,
    preferredHeightUnits: 11,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  personal_health_goals: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 9,
    maxHeightUnits: 28,
    preferredWidthUnits: 6,
    preferredHeightUnits: 13,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  symptom_trends: {
    resizable: true,
    minWidthUnits: 5,
    maxWidthUnits: 12,
    minHeightUnits: 12,
    maxHeightUnits: 36,
    preferredWidthUnits: 12,
    preferredHeightUnits: 19,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  symptom_distribution: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 10,
    maxHeightUnits: 32,
    preferredWidthUnits: 6,
    preferredHeightUnits: 15,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  symptom_comparison: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 10,
    maxHeightUnits: 32,
    preferredWidthUnits: 6,
    preferredHeightUnits: 15,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  symptom_calendar: {
    resizable: true,
    minWidthUnits: 5,
    maxWidthUnits: 12,
    minHeightUnits: 12,
    maxHeightUnits: 36,
    preferredWidthUnits: 6,
    preferredHeightUnits: 17,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  sleep_recovery: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 28,
    preferredWidthUnits: 4,
    preferredHeightUnits: 11,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  hot_flashes_night_sweats: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 28,
    preferredWidthUnits: 4,
    preferredHeightUnits: 11,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  mood_energy: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 28,
    preferredWidthUnits: 6,
    preferredHeightUnits: 12,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  cycle_period: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 26,
    preferredWidthUnits: 4,
    preferredHeightUnits: 11,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  medication_care_plan: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 9,
    maxHeightUnits: 28,
    preferredWidthUnits: 4,
    preferredHeightUnits: 12,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  appointments_insights: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 9,
    maxHeightUnits: 28,
    preferredWidthUnits: 6,
    preferredHeightUnits: 13,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  my_week: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 24,
    preferredWidthUnits: 6,
    preferredHeightUnits: 11,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  good_days: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 7,
    maxHeightUnits: 24,
    preferredWidthUnits: 4,
    preferredHeightUnits: 10,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  quick_log: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 7,
    maxHeightUnits: 20,
    preferredWidthUnits: 4,
    preferredHeightUnits: 9,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  my_wins: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 8,
    maxHeightUnits: 24,
    preferredWidthUnits: 4,
    preferredHeightUnits: 11,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  body_map: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 10,
    maxHeightUnits: 28,
    preferredWidthUnits: 6,
    preferredHeightUnits: 14,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  time_of_day: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 9,
    maxHeightUnits: 26,
    preferredWidthUnits: 6,
    preferredHeightUnits: 12,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  what_helps: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 9,
    maxHeightUnits: 26,
    preferredWidthUnits: 6,
    preferredHeightUnits: 12,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  // Doctor portal widgets (support crisp KPI heights down to 5 units = 100px)
  doc_kpi_total_patients: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 18,
    preferredWidthUnits: 4,
    preferredHeightUnits: 6,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  doc_kpi_attention: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 24,
    preferredWidthUnits: 5,
    preferredHeightUnits: 10,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  doc_kpi_upcoming_visits: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 18,
    preferredWidthUnits: 4,
    preferredHeightUnits: 6,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  doc_kpi_followups: {
    resizable: true,
    minWidthUnits: 3,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 18,
    preferredWidthUnits: 4,
    preferredHeightUnits: 6,
    directions: ALL_RESIZE_DIRECTIONS,
  },
  doc_quick_metrics: {
    resizable: true,
    minWidthUnits: 4,
    maxWidthUnits: 12,
    minHeightUnits: 5,
    maxHeightUnits: 18,
    preferredWidthUnits: 6,
    preferredHeightUnits: 6,
    directions: ALL_RESIZE_DIRECTIONS,
  },
};

export function getResizeConstraint(componentId: string): ComponentResizeConstraint {
  return COMPONENT_RESIZE_CONSTRAINTS[componentId] || DEFAULT_CONSTRAINT;
}

export function presetToWidthUnits(
  size: DashboardComponentSize,
  orientation: DashboardComponentOrientation = 'horizontal'
): number {
  if (orientation === 'vertical') {
    if (size === 'S') return 3;
    if (size === 'M') return 4;
    return 6;
  }
  if (size === 'S') return 4;
  if (size === 'M') return 6;
  return 12;
}

export function getEffectiveWidthUnits(item: DashboardLayoutItem): number {
  const constraint = getResizeConstraint(item.component_id);
  const raw =
    typeof item.width_units === 'number' && Number.isFinite(item.width_units)
      ? item.width_units
      : presetToWidthUnits(item.size, item.orientation || 'horizontal');
  return Math.max(constraint.minWidthUnits, Math.min(constraint.maxWidthUnits, Math.round(raw)));
}

export function clampDimensions(
  componentId: string,
  widthUnits: number,
  heightUnits: number
): { widthUnits: number; heightUnits: number } {
  const c = getResizeConstraint(componentId);
  return {
    widthUnits: Math.max(c.minWidthUnits, Math.min(c.maxWidthUnits, Math.round(widthUnits))),
    heightUnits: Math.max(c.minHeightUnits, Math.min(c.maxHeightUnits, Math.round(heightUnits))),
  };
}

export const FREE_GUTTER_PCT = 1.4;

export function widthUnitsToPct(widthUnits: number): number {
  const clamped = Math.max(2, Math.min(GRID_COLUMNS, Math.round(widthUnits)));
  if (clamped >= 12) return 100;
  // Exact 12-column gutter identity: any partition summing to 12 cols sums to 100% with uniform gutters
  return Number((((clamped / GRID_COLUMNS) * (100 + FREE_GUTTER_PCT)) - FREE_GUTTER_PCT).toFixed(2));
}

export function columnIndexToXPct(colIndex: number): number {
  const clamped = Math.max(0, Math.min(GRID_COLUMNS - 1, Math.round(colIndex)));
  return Number(((clamped / GRID_COLUMNS) * (100 + FREE_GUTTER_PCT)).toFixed(2));
}

export function snapXPctToColumn(xPct: number, maxXPct: number): number {
  const step = (100 + FREE_GUTTER_PCT) / GRID_COLUMNS;
  const col = Math.round(xPct / step);
  return Math.max(0, Math.min(maxXPct, columnIndexToXPct(col)));
}

export function pctToWidthUnits(pct: number): number {
  return Math.max(2, Math.min(GRID_COLUMNS, Math.round((pct / 100) * GRID_COLUMNS)));
}

export function heightUnitsToPx(heightUnits: number): number {
  return Math.max(80, Math.round(heightUnits) * HEIGHT_UNIT_PX);
}

export function pxToHeightUnits(px: number): number {
  return Math.max(4, Math.round(px / HEIGHT_UNIT_PX));
}

const COL_SPAN_BY_UNITS: Record<number, string> = {
  2: 'col-span-12 md:col-span-4 lg:col-span-2',
  3: 'col-span-12 md:col-span-6 lg:col-span-3',
  4: 'col-span-12 md:col-span-6 lg:col-span-4',
  5: 'col-span-12 md:col-span-6 lg:col-span-5',
  6: 'col-span-12 md:col-span-6 lg:col-span-6',
  7: 'col-span-12 md:col-span-12 lg:col-span-7',
  8: 'col-span-12 md:col-span-12 lg:col-span-8',
  9: 'col-span-12 md:col-span-12 lg:col-span-9',
  10: 'col-span-12 md:col-span-12 lg:col-span-10',
  11: 'col-span-12 md:col-span-12 lg:col-span-11',
  12: 'col-span-12',
};

export function getColSpanClassForUnits(widthUnits: number): string {
  const clamped = Math.max(2, Math.min(12, Math.round(widthUnits)));
  return COL_SPAN_BY_UNITS[clamped] || 'col-span-12 lg:col-span-6';
}
