import React, { createContext, useContext } from 'react';
import type { DashboardLayoutItem } from './types';

function fallbackWidthUnits(item: DashboardLayoutItem): number {
  if (typeof item.width_units === 'number' && Number.isFinite(item.width_units)) {
    return Math.max(2, Math.min(12, Math.round(item.width_units)));
  }
  const ori = item.orientation || 'horizontal';
  if (ori === 'vertical') {
    return item.size === 'S' ? 3 : item.size === 'M' ? 4 : 6;
  }
  return item.size === 'S' ? 4 : item.size === 'M' ? 6 : 12;
}

export type ContentDensity = 'compact' | 'standard' | 'expanded';

export interface AdaptiveDimensions {
  widthPx: number;
  heightPx: number;
  widthUnits: number;
  density: ContentDensity;
  availableBodyHeightPx: number;
  isNarrow: boolean;
  isWide: boolean;
  isTall: boolean;
}

export interface ComponentContentSpec {
  minUsableWidthPx: number;
  minUsableHeightPx: number;
  compactWidthPx: number;
  expandedWidthPx: number;
  expandedHeightPx: number;
  headerReservePx: number;
  estimatedRowHeightPx: number;
  supportsOverflowIndicator: boolean;
}

export const DEFAULT_CONTENT_SPEC: ComponentContentSpec = {
  minUsableWidthPx: 220,
  minUsableHeightPx: 140,
  compactWidthPx: 300,
  expandedWidthPx: 540,
  expandedHeightPx: 300,
  headerReservePx: 96,
  estimatedRowHeightPx: 44,
  supportsOverflowIndicator: true,
};

export function classifyContentDensity(
  widthPx: number,
  heightPx: number,
  spec: ComponentContentSpec = DEFAULT_CONTENT_SPEC
): ContentDensity {
  if (widthPx < spec.compactWidthPx && heightPx < 220) {
    return 'compact';
  }
  if (widthPx >= spec.expandedWidthPx || heightPx >= spec.expandedHeightPx) {
    return 'expanded';
  }
  return 'standard';
}

export function computeRowCapacity(params: {
  heightPx: number;
  headerReservePx?: number;
  rowHeightPx?: number;
  minRows?: number;
  maxRows?: number;
}): number {
  const {
    heightPx,
    headerReservePx = 96,
    rowHeightPx = 44,
    minRows = 1,
    maxRows = 20,
  } = params;
  const bodyPx = Math.max(0, heightPx - headerReservePx);
  const fit = Math.floor(bodyPx / Math.max(24, rowHeightPx));
  return Math.max(minRows, Math.min(maxRows, fit));
}

export function buildAdaptiveDimensions(
  widthPx: number,
  heightPx: number,
  item?: DashboardLayoutItem
): AdaptiveDimensions {
  const safeW = Math.max(200, Math.round(widthPx));
  const safeH = Math.max(100, Math.round(heightPx));
  const widthUnits = item ? fallbackWidthUnits(item) : Math.max(2, Math.min(12, Math.round((safeW / 1120) * 12)));
  const density = classifyContentDensity(safeW, safeH);
  return {
    widthPx: safeW,
    heightPx: safeH,
    widthUnits,
    density,
    availableBodyHeightPx: Math.max(40, safeH - 88),
    isNarrow: safeW < 340,
    isWide: safeW >= 540,
    isTall: safeH >= 280,
  };
}

export function getFallbackDimensions(item: DashboardLayoutItem): AdaptiveDimensions {
  const widthUnits = fallbackWidthUnits(item);
  const approxWidthPx = Math.round((widthUnits / 12) * 1080);
  const approxHeightPx =
    typeof item.height_units === 'number' ? Math.max(80, Math.round(item.height_units) * 20) : 220;
  return buildAdaptiveDimensions(approxWidthPx, approxHeightPx, item);
}

export const AdaptiveDimensionsContext = createContext<AdaptiveDimensions | null>(null);

export function useAdaptiveDimensions(item?: DashboardLayoutItem): AdaptiveDimensions {
  const ctx = useContext(AdaptiveDimensionsContext);
  if (ctx) return ctx;
  if (item) return getFallbackDimensions(item);
  return buildAdaptiveDimensions(540, 220);
}
