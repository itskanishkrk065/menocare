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
    name: 'Oxblood & Aged Gold',
    description: 'Deep literary oxblood paired with warm vellum and burnished aged gold.',
    swatches: ['#6E2233', '#D48C94', '#B88A44', '#F6F1EC', '#E7DDD8', '#21161A'],
    chartSeries: ['#6E2233', '#B88A44', '#3D6B5E', '#A85C4A', '#5E5378', '#87645A'],
    darkChartSeries: ['#D48C94', '#D4AF6A', '#75B09E', '#D99482', '#A69AC4', '#BD968B'],
  },
  {
    id: 'teal',
    name: 'Prussian Ink & Burnished Gold',
    description: 'Commanding Prussian blue grounded by glacier linen and warm gold.',
    swatches: ['#173F5F', '#6BA6CE', '#C28B37', '#F2F4F7', '#DCE3EA', '#122030'],
    chartSeries: ['#173F5F', '#C28B37', '#2E706E', '#A65D4D', '#5B6488', '#7B6D5A'],
    darkChartSeries: ['#6BA6CE', '#DFB45F', '#6EB5B2', '#D48D7E', '#9AA3C7', '#B5A690'],
  },
  {
    id: 'lavender',
    name: 'Velvet Plum & Copper',
    description: 'Rich smoked plum balanced with soft porcelain and warm terracotta copper.',
    swatches: ['#593053', '#C294BD', '#BA6E4E', '#F5F1F3', '#E4DCE0', '#1F1822'],
    chartSeries: ['#593053', '#BA6E4E', '#3D6E6B', '#B08A45', '#874D66', '#626F8C'],
    darkChartSeries: ['#C294BD', '#D99374', '#76ADA9', '#D1AD6B', '#BD829B', '#98A6C4'],
  },
  {
    id: 'terracotta',
    name: 'Kiln Sienna & Verdigris',
    description: 'Earthy kiln-fired sienna offset by mineral verdigris and raw travertine.',
    swatches: ['#9E4427', '#DE8364', '#2E6F65', '#F7F2EB', '#E6DDD3', '#211A15'],
    chartSeries: ['#9E4427', '#2E6F65', '#B88438', '#5E6B85', '#85525F', '#62734D'],
    darkChartSeries: ['#DE8364', '#63B0A3', '#D6A65C', '#93A1BD', '#B88390', '#96A87D'],
  },
  {
    id: 'olive',
    name: 'Heritage Olive & Saffron Ochre',
    description: 'Botanical olive moss paired with warm cotton paper and saffron ochre.',
    swatches: ['#4A5732', '#9FB376', '#C4822B', '#F4F3EC', '#E2E0D5', '#1B2016'],
    chartSeries: ['#4A5732', '#C4822B', '#3D6E6B', '#A35847', '#675D7D', '#806A52'],
    darkChartSeries: ['#9FB376', '#E0A854', '#73ABA8', '#D18B7A', '#A196BA', '#B59E85'],
  },
  {
    id: 'espresso',
    name: 'Roasted Umber & Aegean Teal',
    description: 'Warm espresso umber contrasted with cool Aegean teal and cream parchment.',
    swatches: ['#5C3D2E', '#CFA288', '#2D7278', '#F5F0EA', '#E5DDD4', '#1F1A16'],
    chartSeries: ['#5C3D2E', '#2D7278', '#B88240', '#8C535E', '#576882', '#5F7356'],
    darkChartSeries: ['#CFA288', '#6FB3B8', '#D9A768', '#C28591', '#8FA1BD', '#94AA8A'],
  },
  {
    id: 'indigo',
    name: 'Midnight Indigo & Apricot Clay',
    description: 'Architectural indigo ink balanced with cool bone and warm apricot clay.',
    swatches: ['#2E3A6E', '#899BE0', '#CC6B49', '#F3F3F7', '#DFDFEA', '#161A2B'],
    chartSeries: ['#2E3A6E', '#CC6B49', '#38706A', '#BA8A3D', '#755682', '#5C728A'],
    darkChartSeries: ['#899BE0', '#E58E6F', '#6EB0A8', '#D9AE62', '#AC8EBA', '#91A8C2'],
  },
];

export const PALETTE_MAP: Record<AccentPalette, PaletteDefinition> = OFFICIAL_PALETTES.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<AccentPalette, PaletteDefinition>
);
