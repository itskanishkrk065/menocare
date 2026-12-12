import type {
  DashboardComponentOrientation,
  DashboardComponentSize,
  DashboardLayoutItem,
} from './types';

export const FREE_GUTTER_PCT = 1.4;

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

const OVERLAP_EPS_PX = 0.5;

export function getFreeWidthPct(
  size: DashboardComponentSize,
  orientation: DashboardComponentOrientation = 'horizontal'
): number {
  const safeSize: DashboardComponentSize =
    size === 'S' || size === 'M' || size === 'L' ? size : 'M';
  return orientation === 'vertical'
    ? VERTICAL_SIZE_WIDTH_PCT[safeSize]
    : SIZE_WIDTH_PCT[safeSize];
}

export function getItemWidthPct(item: DashboardLayoutItem): number {
  if (typeof item.width_units === 'number' && Number.isFinite(item.width_units)) {
    const clamped = Math.max(2, Math.min(12, Math.round(item.width_units)));
    if (clamped >= 12) return 100;
    return Number((((clamped / 12) * (100 + FREE_GUTTER_PCT)) - FREE_GUTTER_PCT).toFixed(2));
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

  const horizontalOverlap =
    aL < bR + gapPx - OVERLAP_EPS_PX && aR + gapPx - OVERLAP_EPS_PX > bL;
  const verticalOverlap =
    a.topPx < b.topPx + b.heightPx + gapPx - OVERLAP_EPS_PX &&
    a.topPx + a.heightPx + gapPx - OVERLAP_EPS_PX > b.topPx;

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

  const gapPct = Math.max(FREE_GUTTER_PCT, (gapPx / safeWidth) * 100);
  const ceilPct = (v: number) => Math.ceil(v * 100) / 100;
  const floorPct = (v: number) => Math.floor(v * 100) / 100;
  const candidates: Array<{ x: number; y: number }> = [];

  for (const o of others) {
    const rightX = ceilPct(o.leftPct + o.widthPct + gapPct);
    const leftX = floorPct(o.leftPct - widthPct - gapPct);
    candidates.push({ x: clampedX, y: o.topPx - heightPx - gapPx });
    candidates.push({ x: clampedX, y: o.topPx + o.heightPx + gapPx });
    candidates.push({ x: leftX, y: clampedY });
    candidates.push({ x: rightX, y: clampedY });
    candidates.push({ x: leftX, y: o.topPx });
    candidates.push({ x: rightX, y: o.topPx });
    candidates.push({ x: o.leftPct, y: o.topPx - heightPx - gapPx });
    candidates.push({ x: o.leftPct, y: o.topPx + o.heightPx + gapPx });
  }

  let best: { x: number; y: number; dist: number } | null = null;
  for (const cand of candidates) {
    if (cand.y < 0 || cand.x < -0.5 || cand.x > maxX + 0.5) continue;
    const cx = Math.max(0, Math.min(maxX, cand.x));
    const cy = Math.max(0, Math.round(cand.y));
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
  gapPx = 12,
  fixedTopCount = 2
): DashboardLayoutItem[] {
  const safeWidth = Math.max(containerWidthPx, 320);
  const gapPct = Math.max(FREE_GUTTER_PCT, (gapPx / safeWidth) * 100);
  const placed: CanvasRect[] = [];

  return items.map((item, idx) => {
    if (idx < fixedTopCount) {
      return item;
    }

    const widthPct = getItemWidthPct(item);
    const heightPx = Math.max(100, heightsById[item.instance_id] || 200);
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

    const yCandidates = Array.from(
      new Set([
        0,
        ...placed.map((p) => Math.round(p.topPx + p.heightPx + gapPx)),
        ...placed.map((p) => p.topPx),
      ])
    ).sort((a, b) => a - b);

    const xCandidates = Array.from(
      new Set([
        0,
        ...placed
          .map((p) => Math.ceil((p.leftPct + p.widthPct + gapPct) * 100) / 100)
          .filter((x) => x <= maxX + 0.15),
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
  skipAnchorShift?: boolean;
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
    skipAnchorShift = false,
    liveOverrides,
  } = params;
  const safeW = Math.max(containerWidthPx, 320);

  const sorted = [...items].sort((a, b) => {
    const ay = liveOverrides?.[a.instance_id]?.topPx ?? (typeof a.y === 'number' ? a.y : 0);
    const by = liveOverrides?.[b.instance_id]?.topPx ?? (typeof b.y === 'number' ? b.y : 0);
    // When pinnedId is specified, place it before anything it might vertically overlap at or below its top
    if (pinnedId && a.instance_id !== b.instance_id) {
      const aIsPinned = a.instance_id === pinnedId;
      const bIsPinned = b.instance_id === pinnedId;
      if (aIsPinned && Math.abs(ay - by) < 16) return -1;
      if (bIsPinned && Math.abs(ay - by) < 16) return 1;
    }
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

  // If pinnedId exists, always place the pinned card FIRST at its exact chosen coordinates
  // so other widgets gracefully move out of its way instead of pushing the dragged/resized widget away.
  const ordered = pinnedId
    ? [
        ...sorted.filter((it) => it.instance_id === pinnedId),
        ...sorted.filter((it) => it.instance_id !== pinnedId),
      ]
    : sorted;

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

  for (const item of ordered) {
    const ov = liveOverrides?.[item.instance_id];
    const widthPct = ov?.widthPct ?? getItemWidthPct(item);
    const rawX = ov?.leftPct ?? (typeof item.x === 'number' ? item.x : 0);
    const x = Number(Math.max(0, Math.min(100 - widthPct, rawX)).toFixed(2));
    const baseY = Math.max(0, Math.round(ov?.topPx ?? (typeof item.y === 'number' ? item.y : 0)));
    const h = ov?.heightPx ?? (measuredHeights[item.instance_id] || anchorHeights[item.instance_id] || 220);
    const anchorH = anchorHeights[item.instance_id] || h;

    const aL = (x / 100) * safeW;
    const aR = aL + (widthPct / 100) * safeW;

    let y = baseY;

    if (!skipAnchorShift && item.instance_id !== pinnedId) {
      let maxShift = 0;
      let hasRelevantAbove = false;
      for (const p of placed) {
        const bL = (p.leftPct / 100) * safeW;
        const bR = bL + (p.widthPct / 100) * safeW;
        const horizOverlap = aL < bR + gapPx - OVERLAP_EPS_PX && aR + gapPx - OVERLAP_EPS_PX > bL;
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
      y = Math.max(0, Math.round(baseY + (hasRelevantAbove ? maxShift : 0)));
    }

    // Multi-pass overlap resolution guarantees zero collisions with any previously placed card
    if (item.instance_id !== pinnedId) {
      let guard = 0;
      let moved = true;
      while (moved && guard <= placed.length + 2) {
        moved = false;
        guard += 1;
        for (const p of placed) {
          const bL = (p.leftPct / 100) * safeW;
          const bR = bL + (p.widthPct / 100) * safeW;
          const horizOverlap = aL < bR + gapPx - OVERLAP_EPS_PX && aR + gapPx - OVERLAP_EPS_PX > bL;
          const vertOverlap =
            y < p.bottomPx + gapPx - OVERLAP_EPS_PX &&
            y + h + gapPx - OVERLAP_EPS_PX > p.topPx;
          if (horizOverlap && vertOverlap) {
            y = Math.round(p.bottomPx + gapPx);
            moved = true;
          }
        }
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
