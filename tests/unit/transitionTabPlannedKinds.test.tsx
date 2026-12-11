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

describe('TransitionTab planned kinds (X9) and clamp notice (X16)', () => {
  afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

  it('dev build: shows planned Dissolve kinds as disabled buttons that say so, and never switches to them', () => {
    const outgoing = videoClip('out', 0);
    const incoming = videoClip('in', 3);
    outgoing.transitionOut = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'in' };
    incoming.transitionIn = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'out' };
    const apply = vi.fn(() => ({ success: true, warnings: [] }));
    useTimelineStore.setState({ clips: [outgoing, incoming], applyTimelineEditOperation: apply } as never);

    render(<TransitionTab clip={outgoing} edge="out" transitionId="t1" />);

    for (const label of ['Smooth', 'Flow', 'Luma']) {
      const button = screen.getByRole('button', { name: label });
      expect(button, label).toHaveAttribute('aria-disabled', 'true');
      expect(button, label).toHaveAttribute('title', 'Planned: not available yet');
      fireEvent.click(button);
    }
    expect(apply).not.toHaveBeenCalled();

    const blur = screen.getByRole('button', { name: 'Blur' });
    expect(blur).not.toHaveAttribute('aria-disabled');
    expect(blur).not.toHaveAttribute('title');
    fireEvent.click(blur);
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ type: 'transition-update-type', transitionType: 'blur-dissolve' }), expect.anything());
  });

  it('production build: does not offer planned kinds at all, like the Transitions panel', () => {
    vi.stubEnv('DEV', false);
    const outgoing = videoClip('out', 0);
    const incoming = videoClip('in', 3);
    outgoing.transitionOut = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'in' };
    incoming.transitionIn = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'out' };
    useTimelineStore.setState({ clips: [outgoing, incoming], applyTimelineEditOperation: vi.fn(() => ({ success: true, warnings: [] })) } as never);

    render(<TransitionTab clip={outgoing} edge="out" transitionId="t1" />);
    for (const label of ['Smooth', 'Flow', 'Luma']) expect(screen.queryByRole('button', { name: label }), label).toBeNull();
    expect(screen.getByRole('button', { name: 'Blur' })).not.toHaveAttribute('aria-disabled');
  });

  it('says so when a kind change clamped the length to the new kind\'s maximum (X16)', () => {
    const outgoing = videoClip('out', 0);
    const incoming = videoClip('in', 3);
    outgoing.transitionOut = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'in' };
    incoming.transitionIn = { id: 't1', type: 'crossfade', duration: 1, linkedClipId: 'out' };
    const message = 'Blur Dissolve lasts at most 3 s; the requested 4.5 s was set to 3 s.';
    const apply = vi.fn(() => ({ success: true, warnings: [{ code: 'clamped', message }] }));
    useTimelineStore.setState({ clips: [outgoing, incoming], applyTimelineEditOperation: apply } as never);

    render(<TransitionTab clip={outgoing} edge="out" transitionId="t1" />);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Blur' }));
    expect(screen.getByRole('status')).toHaveTextContent(message);
  });

  it('says when a saved transition is longer than its kind\'s maximum and what the next change does (X16)', () => {
    const outgoing = videoClip('out', 0);
    const incoming = videoClip('in', 3);
    outgoing.transitionOut = { id: 't1', type: 'flash', duration: 4.5, linkedClipId: 'in' };
    incoming.transitionIn = { id: 't1', type: 'flash', duration: 4.5, linkedClipId: 'out' };
    useTimelineStore.setState({ clips: [outgoing, incoming], applyTimelineEditOperation: vi.fn(() => ({ success: true, warnings: [] })) } as never);

    render(<TransitionTab clip={outgoing} edge="out" transitionId="t1" />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved at 4.5 s, longer than the 3 s maximum of Flash. It keeps playing at this length; the next length or kind change sets it to 3 s.',
    );
  });
});

