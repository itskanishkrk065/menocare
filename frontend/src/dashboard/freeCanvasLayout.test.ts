import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  initializeFreePositions,
  rectsOverlap,
  resolveNonOverlappingPosition,
  SIZE_WIDTH_PCT,
} from './freeCanvasLayout.ts';
import type { DashboardLayoutItem } from './types.ts';

describe('freeCanvasLayout', () => {
  it('allows placing a card in open space below a shorter card without overlapping', () => {
    const tallLeft = {
      id: 'left',
      leftPct: 0,
      widthPct: SIZE_WIDTH_PCT.M,
      topPx: 0,
      heightPx: 420,
    };
    const shortRight = {
      id: 'right',
      leftPct: 51,
      widthPct: SIZE_WIDTH_PCT.M,
      topPx: 0,
      heightPx: 90,
    };

    const res = resolveNonOverlappingPosition({
      candidateXPct: 51,
      candidateYPx: 110,
      widthPct: SIZE_WIDTH_PCT.M,
      heightPx: 180,
      others: [tallLeft, shortRight],
      containerWidthPx: 1120,
      gapPx: 12,
    });

    assert.equal(res.adjusted, false);
    assert.equal(res.x, 51);
    assert.equal(res.y, 110);
  });

  it('nudges a dropped card to nearest non-overlapping spot when dropped on top of another card', () => {
    const obstacle = {
      id: 'obs',
      leftPct: 0,
      widthPct: SIZE_WIDTH_PCT.M,
      topPx: 0,
      heightPx: 200,
    };

    const res = resolveNonOverlappingPosition({
      candidateXPct: 10,
      candidateYPx: 100,
      widthPct: SIZE_WIDTH_PCT.M,
      heightPx: 150,
      others: [obstacle],
      containerWidthPx: 1120,
      gapPx: 12,
    });

    assert.equal(res.adjusted, true);
    const placed = {
      id: 'moved',
      leftPct: res.x,
      widthPct: SIZE_WIDTH_PCT.M,
      topPx: res.y,
      heightPx: 150,
    };
    assert.equal(rectsOverlap(placed, obstacle, 1120, 12), false);
  });

  it('initializes free positions without any overlapping cards', () => {
    const items: DashboardLayoutItem[] = [
      { instance_id: 'greeting_today', component_id: 'greeting_today', size: 'L', view: 'chart', config: {} },
      { instance_id: 'current_health_status', component_id: 'current_health_status', size: 'L', view: 'chart', config: {} },
      { instance_id: 'a', component_id: 'symptom_trends', size: 'M', view: 'chart', config: {} },
      { instance_id: 'b', component_id: 'important_observations', size: 'M', view: 'chart', config: {} },
      { instance_id: 'c', component_id: 'next_steps', size: 'M', view: 'chart', config: {} },
      { instance_id: 'd', component_id: 'todays_checkin', size: 'S', view: 'chart', config: {} },
    ];
    const heights = { a: 360, b: 90, c: 120, d: 180 };
    const result = initializeFreePositions(items, heights, 1120, 16);

    const free = result.slice(2);
    for (let i = 0; i < free.length; i++) {
      assert.equal(typeof free[i].x, 'number');
      assert.equal(typeof free[i].y, 'number');
      for (let j = i + 1; j < free.length; j++) {
        const ra = {
          id: free[i].instance_id,
          leftPct: free[i].x!,
          widthPct: SIZE_WIDTH_PCT[free[i].size],
          topPx: free[i].y!,
          heightPx: heights[free[i].instance_id as keyof typeof heights],
        };
        const rb = {
          id: free[j].instance_id,
          leftPct: free[j].x!,
          widthPct: SIZE_WIDTH_PCT[free[j].size],
          topPx: free[j].y!,
          heightPx: heights[free[j].instance_id as keyof typeof heights],
        };
        assert.equal(rectsOverlap(ra, rb, 1120, 16), false);
      }
    }
  });
});
