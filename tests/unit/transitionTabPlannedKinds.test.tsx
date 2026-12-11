import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TransitionTab } from '../../src/components/panels/properties/TransitionTab';
import { useTimelineStore } from '../../src/stores/timeline';
import type { TimelineClip } from '../../src/types/timeline';

function videoClip(id: string, startTime: number): TimelineClip {
  return {
    id, trackId: 'video-1', name: id, file: new File([], `${id}.mp4`), startTime, duration: 3, inPoint: 0, outPoint: 3,
    source: { type: 'video', naturalDuration: 10 },
    transform: { opacity: 1, blendMode: 'normal', position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 } },
    effects: [],
  } as unknown as TimelineClip;
}

describe('TransitionTab planned kinds (X9)', () => {
  afterEach(() => cleanup());

  it('shows planned Dissolve kinds as disabled buttons that say so, and never switches to them', () => {
    const outgoing = videoClip('out', 0);
    const incoming = videoClip('in', 3);
    outgoing.transitionOut = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'in' };
    incoming.transitionIn = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'out' };
    const apply = vi.fn();
    useTimelineStore.setState({ clips: [outgoing, incoming], applyTimelineEditOperation: apply } as never);

    render(<TransitionTab clip={outgoing} edge="out" transitionId="t1" />);

    for (const label of ['Smooth', 'Flow', 'Luma']) {
      const button = screen.getByRole('button', { name: label });
      expect(button, label).toBeDisabled();
      expect(button, label).toHaveAttribute('title', 'Planned: not available yet');
      fireEvent.click(button);
    }
    expect(apply).not.toHaveBeenCalled();

    const blur = screen.getByRole('button', { name: 'Blur' });
    expect(blur).toBeEnabled();
    expect(blur).not.toHaveAttribute('title');
    fireEvent.click(blur);
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ type: 'transition-update-type', transitionType: 'blur-dissolve' }), expect.anything());
  });
});
