import type { AccentPalette } from '../types/personalisation';

export interface PaletteDefinition {
  id: AccentPalette;
  name: string;
  description: string;
  swatches: [string, string, string, string, string, string];
  chartSeries: [string, string, string, string, string, string];
  darkChartSeries: [string, string, string, string, string, string];
}

export const OFFICIAL_PALETTES: PaletteDefinition[] = [
  {
    id: 'sage',
    name: 'Editorial Eucalyptus',
    description: 'Deep botanical eucalyptus with warm alabaster and clay accents.',
    swatches: ['#1E4D44', '#6C9B91', '#D4653F', '#F7F6F2', '#E2E6E3', '#1B2422'],
    chartSeries: ['#1E4D44', '#D4653F', '#3D8277', '#C78D3B', '#786B9E', '#B56B58'],
    darkChartSeries: ['#56C2AD', '#EC8663', '#7BB0B6', '#DFB468', '#B69ED0', '#DE9482'],
  },
  {
    id: 'blush',
    name: 'Velvet Rosewood',
    description: 'Deep editorial rosewood balanced with warm porcelain and muted blush.',
    swatches: ['#7C2D3E', '#B45368', '#E8929E', '#FFF8F6', '#EBDCDA', '#2D1E22'],
    chartSeries: ['#7C2D3E', '#B45368', '#4F7768', '#B8874A', '#6D6892', '#8F6C68'],
    darkChartSeries: ['#E8929E', '#F2B2BC', '#85B097', '#E0B473', '#A6A0CC', '#C9A29C'],
  },
  {
    id: 'teal',
    name: 'Mineral Slate & Ocean Teal',
    description: 'Deep ocean teal over crisp mineral white and slate navy dark surfaces.',
    swatches: ['#0F766E', '#14B8A6', '#38BDF8', '#F8FAFC', '#E2E8F0', '#0F172A'],
    chartSeries: ['#0F766E', '#0284C7', '#10B981', '#D97706', '#6366F1', '#E11D48'],
    darkChartSeries: ['#2DD4BF', '#38BDF8', '#34D399', '#FBBF24', '#818CF8', '#FB7185'],
  },
  {
    id: 'lavender',
    name: 'Warm Fig & Midnight Plum',
    description: 'Rich fig plum and soft orchid grounded by warm alabaster and stone.',
    swatches: ['#581C87', '#7E22CE', '#C084FC', '#FAF7F5', '#E7E5E4', '#292524'],
    chartSeries: ['#581C87', '#9333EA', '#0F766E', '#B45309', '#BE185D', '#4F46E5'],
    darkChartSeries: ['#C084FC', '#D8B4FE', '#2DD4BF', '#F59E0B', '#F472B6', '#818CF8'],
  },
  {
    id: 'terracotta',
    name: 'Cashmere & Warm Bronze',
    description: 'Muted warm bronze and polished sand over raw silk ecru and obsidian stone.',
    swatches: ['#8C6D53', '#B08968', '#D4A373', '#F9F8F6', '#E6E2DC', '#1C1B1A'],
    chartSeries: ['#8C6D53', '#B08968', '#4F6D5A', '#C28A4B', '#5C6F7E', '#8B6877'],
    darkChartSeries: ['#D4A373', '#E5B88C', '#8AB098', '#E2B86A', '#93AAB8', '#BA96A6'],
  },
];

export const PALETTE_MAP: Record<AccentPalette, PaletteDefinition> = OFFICIAL_PALETTES.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<AccentPalette, PaletteDefinition>
);
