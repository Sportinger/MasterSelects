import { describe, expect, it, vi } from 'vitest';
import { withOriginalPositionSnap } from '../../src/components/timeline/utils/clipDragSnapping';

// On another track the clip's old time position is one more snap point (radius SNAP_THRESHOLD_SECONDS = 0.15 s).
describe('old time position as a snap point on another track', () => {
  const none = vi.fn((_id: string, startTime: number) => ({ startTime, snapped: false, snapEdgeTime: 0 }));

  it('catches the clip near its old start and shows the snap line there', () => {
    expect(withOriginalPositionSnap(none, 2)('c', 2.1, 't')).toEqual({ startTime: 2, snapped: true, snapEdgeTime: 2 });
  });

  it('leaves the clip free outside the radius', () => {
    expect(withOriginalPositionSnap(none, 2)('c', 2.2, 't')).toEqual({ startTime: 2.2, snapped: false, snapEdgeTime: 0 });
  });

  it('the nearer candidate wins', () => {
    const edge = vi.fn(() => ({ startTime: 2.12, snapped: true, snapEdgeTime: 2.12 }));
    expect(withOriginalPositionSnap(edge, 2)('c', 2.1, 't').startTime).toBe(2.12);
    expect(withOriginalPositionSnap(edge, 2)('c', 2.03, 't').startTime).toBe(2);
  });
});
