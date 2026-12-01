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

    const widthPct = getFreeWidthPct(item.size, item.orientation || 'horizontal');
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
