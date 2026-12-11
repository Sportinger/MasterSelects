import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ParameterSourceNumberRow } from '../../src/components/panels/properties/ParameterSourceNumberRow';
import { useMIDIStore } from '../../src/stores/midiStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { createControlNode } from '../../src/services/parameterSources/controlOperators';
import type { TimelineClip } from '../../src/types/timeline';

/** L16: most effect number rows are source-aware rows; they must offer MIDI Learn like the plain effect row. */
function clipWith(driven: boolean): TimelineClip {
  const node = createControlNode('values.number', 'level');
  node.constants = { value: 0.5 };
  return {
    id: 'clip-1', trackId: 'track-1', name: 'Clip', startTime: 0, duration: 5, inPoint: 0, outPoint: 5,
    source: { type: 'image' }, transform: undefined, effects: [{ id: 'scan', type: 'slit-scan', name: 'Slit Scan', enabled: true,
      params: { delay: 2, mapAmount: 0.1, mapNoiseAmount: 0.2 } }],
    nodeGraph: { version: 1, nodes: [], parameterSources: { version: 1, clipTimeOffset: 0,
      graph: { version: 1, nodes: [node], edges: [], layout: {} },
      targets: driven ? { 'effect.scan.mapAmount': { source: { nodeId: 'level', portId: 'value' } } } : {} } },
  } as unknown as TimelineClip;
}

const initial = useTimelineStore.getState();
beforeEach(() => useTimelineStore.setState({ clips: [], tracks: [{ id: 'track-1', type: 'video', locked: false }] as never, clipKeyframes: new Map() }));
afterEach(() => { cleanup(); useMIDIStore.getState().cancelLearning(); useTimelineStore.setState({ clips: initial.clips, tracks: initial.tracks }); });

describe('MIDI Learn on source-aware effect rows (L16)', () => {
  it('learns the effect parameter from the row label', () => {
    useTimelineStore.setState({ clips: [clipWith(false)] });
    render(<ParameterSourceNumberRow clipId="clip-1" property="effect.scan.mapAmount" />);
    const label = screen.getByText('Map mix');
    fireEvent.contextMenu(label);
    fireEvent.click(screen.getByText('Learn MIDI'));
    const learn = useMIDIStore.getState().learnTarget;
    expect(learn?.kind).toBe('parameter');
    expect(learn && 'property' in learn ? learn.property : null).toBe('effect.scan.mapAmount');
  });

  it('offers no Learn while a node drives the value (MIDI would be ignored there)', () => {
    useTimelineStore.setState({ clips: [clipWith(true)] });
    render(<ParameterSourceNumberRow clipId="clip-1" property="effect.scan.mapAmount" />);
    fireEvent.contextMenu(screen.getByText('Map mix'));
    expect(screen.queryByText('Learn MIDI')).toBeNull();
  });
});
