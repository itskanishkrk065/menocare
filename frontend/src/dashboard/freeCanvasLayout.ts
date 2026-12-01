import type {
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardLayoutItem,
} from './types';

export const SIZE_WIDTH_PCT: Record<DashboardComponentSize, number> = {
  S: 32.2,
  M: 49.0,
  L: 100,
};

export const VERTICAL_SIZE_WIDTH_PCT: Record<DashboardComponentSize, number> = {
  S: 24.0,
  M: 32.2,
  L: 49.0,
};

export function getFreeWidthPct(
  size: DashboardComponentSize,
  orientation: DashboardComponentOrientation = 'horizontal'
): number {
  return orientation === 'vertical'
    ? VERTICAL_SIZE_WIDTH_PCT[size]
    : SIZE_WIDTH_PCT[size];
}

export function getItemWidthPct(item: DashboardLayoutItem): number {
  if (typeof item.width_units === 'number' && Number.isFinite(item.width_units)) {
    const clamped = Math.max(2, Math.min(12, Math.round(item.width_units)));
    if (clamped >= 12) return 100;
    return Number((((clamped / 12) * 100) - 0.9).toFixed(2));
  }
  return getFreeWidthPct(item.size, item.orientation || 'horizontal');
}

export interface CanvasRect {
  id: string;
  leftPct: number;
  widthPct: number;
  topPx: number;
  heightPx: number;
}

export function rectsOverlap(
  a: CanvasRect,
  b: CanvasRect,
  containerWidthPx: number,
  gapPx = 12
): boolean {
  const safeWidth = Math.max(containerWidthPx, 320);
  const aL = (a.leftPct / 100) * safeWidth;
  const aR = aL + (a.widthPct / 100) * safeWidth;
  const bL = (b.leftPct / 100) * safeWidth;
  const bR = bL + (b.widthPct / 100) * safeWidth;

  const horizontalOverlap = aL < bR + gapPx && aR + gapPx > bL;
  const verticalOverlap =
    a.topPx < b.topPx + b.heightPx + gapPx &&
    a.topPx + a.heightPx + gapPx > b.topPx;

  return horizontalOverlap && verticalOverlap;
}

export function hasAnyOverlap(
  candidate: CanvasRect,
  others: CanvasRect[],
  containerWidthPx: number,
  gapPx = 12
): boolean {
  return others.some((other) => rectsOverlap(candidate, other, containerWidthPx, gapPx));
}

export function resolveNonOverlappingPosition(params: {
  candidateXPct: number;
  candidateYPx: number;
  widthPct: number;
  heightPx: number;
  others: CanvasRect[];
  containerWidthPx: number;
  gapPx?: number;
}): { x: number; y: number; adjusted: boolean } {
  const {
    candidateXPct,
    candidateYPx,
    widthPct,
    heightPx,
    others,
    containerWidthPx,
    gapPx = 12,
  } = params;

  const safeWidth = Math.max(containerWidthPx, 320);
  const maxX = Math.max(0, 100 - widthPct);
  const clampedX = Math.max(0, Math.min(maxX, candidateXPct));
  const clampedY = Math.max(0, candidateYPx);

  const direct: CanvasRect = {
    id: '__candidate__',
    leftPct: clampedX,
    widthPct,
    topPx: clampedY,
    heightPx,
  };

  if (!hasAnyOverlap(direct, others, safeWidth, gapPx)) {
    return {
      x: Number(clampedX.toFixed(2)),
      y: Math.round(clampedY),
      adjusted: false,
    };
  }

  const gapPct = (gapPx / safeWidth) * 100;
  const candidates: Array<{ x: number; y: number }> = [];

  for (const o of others) {
    // Above, below, left, right of each obstacle
    candidates.push({ x: clampedX, y: o.topPx - heightPx - gapPx });
    candidates.push({ x: clampedX, y: o.topPx + o.heightPx + gapPx });
    candidates.push({ x: o.leftPct - widthPct - gapPct, y: clampedY });
    candidates.push({ x: o.leftPct + o.widthPct + gapPct, y: clampedY });
    candidates.push({ x: o.leftPct, y: o.topPx - heightPx - gapPx });
    candidates.push({ x: o.leftPct, y: o.topPx + o.heightPx + gapPx });
  }

  // Filter to in-bounds, non-overlapping candidates and pick closest to (clampedX, clampedY)
  let best: { x: number; y: number; dist: number } | null = null;
  for (const cand of candidates) {
    if (cand.y < 0 || cand.x < -0.5 || cand.x > maxX + 0.5) continue;
    const cx = Math.max(0, Math.min(maxX, cand.x));
    const cy = Math.max(0, cand.y);
    const rect: CanvasRect = {
      id: '__candidate__',
      leftPct: cx,
      widthPct,
      topPx: cy,
      heightPx,
    };
    if (hasAnyOverlap(rect, others, safeWidth, gapPx)) continue;

    const dxPx = ((cx - clampedX) / 100) * safeWidth;
    const dyPx = cy - clampedY;
    const dist = Math.hypot(dxPx, dyPx);
    if (!best || dist < best.dist) {
      best = { x: cx, y: cy, dist };
    }
  }

  if (best) {
    return {
      x: Number(best.x.toFixed(2)),
      y: Math.round(best.y),
      adjusted: true,
    };
  }

  const maxBottom = others.reduce(
    (acc, o) => Math.max(acc, o.topPx + o.heightPx),
    0
  );
  return {
    x: Number(clampedX.toFixed(2)),
    y: Math.round(maxBottom + gapPx),
    adjusted: true,
  };
}

export function initializeFreePositions(
  items: DashboardLayoutItem[],
  heightsById: Record<string, number>,
  containerWidthPx = 1120,
  gapPx = 16
): DashboardLayoutItem[] {
  const safeWidth = Math.max(containerWidthPx, 320);
  const gapPct = (gapPx / safeWidth) * 100;
  const placed: CanvasRect[] = [];

  return items.map((item, idx) => {
    if (idx < 2) {
      return item;
    }

    const widthPct = getItemWidthPct(item);
    const heightPx = Math.max(120, heightsById[item.instance_id] || 220);
    const maxX = Math.max(0, 100 - widthPct);

    // Preserve existing valid non-overlapping coordinates if already set
    if (typeof item.x === 'number' && typeof item.y === 'number') {
      const existingRect: CanvasRect = {
        id: item.instance_id,
        leftPct: Math.max(0, Math.min(maxX, item.x)),
        widthPct,
        topPx: Math.max(0, item.y),
        heightPx,
      };
      if (!hasAnyOverlap(existingRect, placed, safeWidth, gapPx)) {
        placed.push(existingRect);
        return {
          ...item,
          x: Number(existingRect.leftPct.toFixed(2)),
          y: Math.round(existingRect.topPx),
        };
      }
    }

    // Scan candidate Y then X positions to pack cleanly into open spaces
    const yCandidates = Array.from(
      new Set([0, ...placed.map((p) => Math.round(p.topPx + p.heightPx + gapPx)), ...placed.map((p) => p.topPx)])
    ).sort((a, b) => a - b);

    const xCandidates = Array.from(
      new Set([
        0,
        ...placed
          .map((p) => Number((p.leftPct + p.widthPct + gapPct).toFixed(2)))
          .filter((x) => x <= maxX + 0.01),
      ])
    ).sort((a, b) => a - b);

    let chosen: CanvasRect | null = null;
    for (const cy of yCandidates) {
      for (const cx of xCandidates) {
        const clampedX = Math.max(0, Math.min(maxX, cx));
        const rect: CanvasRect = {
          id: item.instance_id,
          leftPct: clampedX,
          widthPct,
          topPx: cy,
          heightPx,
        };
        if (!hasAnyOverlap(rect, placed, safeWidth, gapPx)) {
          chosen = rect;
          break;
        }
      }
      if (chosen) break;
    }

    if (!chosen) {
      const maxBottom = placed.reduce((acc, p) => Math.max(acc, p.topPx + p.heightPx), 0);
      chosen = {
        id: item.instance_id,
        leftPct: 0,
        widthPct,
        topPx: maxBottom > 0 ? maxBottom + gapPx : 0,
        heightPx,
      };
    }

    placed.push(chosen);
    return {
      ...item,
      x: Number(chosen.leftPct.toFixed(2)),
      y: Math.round(chosen.topPx),
    };
  });
}

export function resolveFreeReflow(params: {
  items: DashboardLayoutItem[];
  measuredHeights: Record<string, number>;
  anchorHeights: Record<string, number>;
  containerWidthPx: number;
  gapPx?: number;
  pinnedId?: string;
  liveOverrides?: Record<
    string,
    { leftPct?: number; topPx?: number; widthPct?: number; heightPx?: number }
  >;
}): Record<string, { x: number; y: number }> {
  const {
    items,
    measuredHeights,
    anchorHeights,
    containerWidthPx,
    gapPx = 12,
    pinnedId,
    liveOverrides,
  } = params;
  const safeW = Math.max(containerWidthPx, 320);

  const sorted = [...items].sort((a, b) => {
    const ay = liveOverrides?.[a.instance_id]?.topPx ?? (typeof a.y === 'number' ? a.y : 0);
    const by = liveOverrides?.[b.instance_id]?.topPx ?? (typeof b.y === 'number' ? b.y : 0);
    const dy = ay - by;
    if (dy !== 0) return dy;
    if (pinnedId) {
      if (a.instance_id === pinnedId) return -1;
      if (b.instance_id === pinnedId) return 1;
    }
    const ax = liveOverrides?.[a.instance_id]?.leftPct ?? (typeof a.x === 'number' ? a.x : 0);
    const bx = liveOverrides?.[b.instance_id]?.leftPct ?? (typeof b.x === 'number' ? b.x : 0);
    return ax - bx;
  });

  const placed: Array<{
    id: string;
    leftPct: number;
    widthPct: number;
    baseTopPx: number;
    topPx: number;
    anchorH: number;
    bottomPx: number;
  }> = [];

  const out: Record<string, { x: number; y: number }> = {};

  for (const item of sorted) {
    const ov = liveOverrides?.[item.instance_id];
    const widthPct = ov?.widthPct ?? getItemWidthPct(item);
    const rawX = ov?.leftPct ?? (typeof item.x === 'number' ? item.x : 0);
    const x = Math.max(0, Math.min(100 - widthPct, rawX));
    const baseY = Math.max(0, ov?.topPx ?? (typeof item.y === 'number' ? item.y : 0));
    const h = ov?.heightPx ?? (measuredHeights[item.instance_id] || anchorHeights[item.instance_id] || 220);
    const anchorH = anchorHeights[item.instance_id] || h;

    const aL = (x / 100) * safeW;
    const aR = aL + (widthPct / 100) * safeW;

    // Calculate net vertical shift from any card originally above this one in the same horizontal band
    let maxShift = 0;
    let hasRelevantAbove = false;
    for (const p of placed) {
      const bL = (p.leftPct / 100) * safeW;
      const bR = bL + (p.widthPct / 100) * safeW;
      const horizOverlap = aL < bR + gapPx && aR + gapPx > bL;
      const wasAbove = p.baseTopPx + p.anchorH <= baseY + gapPx + 8;
      if (horizOverlap && wasAbove) {
        const pOrigBottom = p.baseTopPx + p.anchorH;
        const shift = p.bottomPx - pOrigBottom;
        if (!hasRelevantAbove || shift > maxShift) {
          maxShift = shift;
          hasRelevantAbove = true;
        }
      }
    }

    let y = Math.max(0, Math.round(baseY + (hasRelevantAbove ? maxShift : 0)));

    // Guarantee zero overlap with all previously placed cards
    for (const p of placed) {
      const bL = (p.leftPct / 100) * safeW;
      const bR = bL + (p.widthPct / 100) * safeW;
      const horizOverlap = aL < bR + gapPx && aR + gapPx > bL;
      const vertOverlap = y < p.bottomPx + gapPx && y + h + gapPx > p.topPx;
      if (horizOverlap && vertOverlap) {
        y = Math.round(p.bottomPx + gapPx);
      }
    }

    placed.push({
      id: item.instance_id,
      leftPct: x,
      widthPct,
      baseTopPx: baseY,
      topPx: y,
      anchorH,
      bottomPx: y + h,
    });
    out[item.instance_id] = { x, y };
  }

  return out;
}
