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
    name: 'Royal Blush & Burgundy',
    description: 'Rich burgundy and soft rose balanced with rose ivory.',
    swatches: ['#713747', '#A65368', '#D69AA5', '#FFF7F5', '#EAD9D7', '#392B31'],
    chartSeries: ['#713747', '#A65368', '#5E7C6B', '#B8874A', '#6D6892', '#8F6C68'],
    darkChartSeries: ['#D9889B', '#E3A7B4', '#85B097', '#E0B473', '#A6A0CC', '#C9A29C'],
  },
  {
    id: 'teal',
    name: 'Coastal Teal',
    description: 'Deep coastal teal and seafoam over cool mist.',
    swatches: ['#326C70', '#548F91', '#9CC3BE', '#F5F8F5', '#DCE8E3', '#293C3D'],
    chartSeries: ['#326C70', '#548F91', '#6B8E6E', '#C28A4B', '#736D99', '#B86E5C'],
    darkChartSeries: ['#6FB8BD', '#8BC2C4', '#93BA96', '#E0B272', '#ABA5D1', '#DE9684'],
  },
  {
    id: 'lavender',
    name: 'Lavender & Plum',
    description: 'Deep plum and muted violet with airy lavender mist.',
    swatches: ['#66517D', '#8973A4', '#B8A9CF', '#FAF7FC', '#E8E0EF', '#342D3D'],
    chartSeries: ['#66517D', '#8973A4', '#5A8577', '#C28D49', '#A86B7E', '#5D7FA3'],
    darkChartSeries: ['#B49ED1', '#C8B8E0', '#82B5A5', '#E0B370', '#D999AD', '#8BB0D4'],
  },
  {
    id: 'terracotta',
    name: 'Terracotta & Olive',
    description: 'Warm terracotta, clay, and olive over sandstone ivory.',
    swatches: ['#A6533F', '#C47A60', '#87906A', '#FBF5ED', '#E9D9C9', '#3B302B'],
    chartSeries: ['#A6533F', '#C47A60', '#6E855C', '#C49545', '#687C8A', '#8B6882'],
    darkChartSeries: ['#E08F79', '#E6A891', '#9FB88C', '#E2B86A', '#93AAB8', '#BA96B0'],
  },
];

export const PALETTE_MAP: Record<AccentPalette, PaletteDefinition> = OFFICIAL_PALETTES.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<AccentPalette, PaletteDefinition>
);
