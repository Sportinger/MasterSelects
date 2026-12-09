import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ status: {} as Record<string, { status: string; message: string }>, clips: [] as unknown[], prepared: vi.fn(async () => undefined) }));
vi.mock('../../src/services/parameterSources/audioParameterRuntime', () => ({
  audioParameterLoudness: (id: string) => h.status[id] ?? { status: 'missing', message: 'Choose an audio source.' },
  prepareAudioParameterSources: h.prepared,
}));
vi.mock('../../src/stores/timeline', () => ({ useTimelineStore: { getState: () => ({ clips: h.clips }) } }));
vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: { getState: () => ({ compositions: [{ timelineData: { clips: [driven('inner', 'nested-song')] } }] }) } }));

import { audioDrivenExportNotes, prepareAudioDrivenExport } from '../../src/services/parameterSources/audioDrivenExport';

/** Envelope -> Remap -> opacity, plus a loose Envelope that drives nothing. */
function driven(name: string, audioClipId: string, enabled = true): any {
  const node = (id: string, operator: string, constants = {}) => ({ id, operator, constants });
  return { id: name, name, startTime: 1, duration: 4, nodeGraph: { parameterSources: {
    graph: { nodes: [node('env', 'control.audio-envelope', { audioClipId }), node('map', 'control.remap'), node('loose', 'control.audio-envelope')],
      edges: [{ from: 'env', to: 'map' }] },
    targets: { opacity: { source: { nodeId: 'map', portId: 'value' }, enabled } } } } };
}

describe('sound-driven export', () => {
  beforeEach(() => { h.status = { song: { status: 'ready', message: '' }, offline: { status: 'failed', message: '"song.wav" is offline.' }, running: { status: 'busy', message: '' } }; });
  afterEach(() => { h.clips = []; h.prepared.mockClear(); });

  it('names the clip and the reason, only where a driven parameter loses its sound', () => {
    expect(audioDrivenExportNotes([driven('Title', 'offline')])).toEqual([
      { clipId: 'Title', startTime: 1, duration: 4, note: '"Title" exports without its Audio Envelope: "song.wav" is offline.' }]);
    expect(audioDrivenExportNotes([driven('a', 'song'), driven('b', 'running'), driven('c', 'offline', false)])).toEqual([]);
  });

  it('covers flock Audio Level and clips inside a composition clip', () => {
    const flock = { id: 'f', name: 'Flock', startTime: 0, duration: 1, flock: { nodes: [
      { operator: 'flock.audio', params: { clipId: 'offline' } }, { operator: 'flock.audio', params: { clipId: '' } }] } } as any;
    const comp = { id: 'c', name: 'Comp', startTime: 2, duration: 1, nestedClips: [driven('inner', 'offline')] } as any;
    expect(audioDrivenExportNotes([flock, comp]).map(note => note.note)).toEqual([
      '"Flock" exports without its Audio Level: "song.wav" is offline.', '"Comp" exports without its Audio Envelope: "song.wav" is offline.']);
  });

  it('prepares the sources of the timeline and of every composition before the export', async () => {
    h.clips = [driven('Title', 'song')];
    await prepareAudioDrivenExport();
    expect(h.prepared).toHaveBeenCalledWith(['song', 'nested-song']);
  });
});
