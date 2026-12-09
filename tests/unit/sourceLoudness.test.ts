import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  files: [] as any[], cache: new Map<string, any>(), stored: new Map<string, any>(),
  decoded: 4, source: true, generate: vi.fn(), invalidateCache: vi.fn(),
}));
vi.mock('../../src/stores/timeline', () => ({ useTimelineStore: { getState: () => ({ clips: [], isExporting: false, invalidateCache: h.invalidateCache }) } }));
vi.mock('../../src/stores/mediaStore', () => ({ useMediaStore: { getState: () => ({ files: h.files, compositions: [] }),
  setState: (update: any) => { h.files = update({ files: h.files }).files; } } }));
vi.mock('../../src/services/render/renderHostPort', () => ({ renderHostPort: { requestRender: vi.fn() } }));
vi.mock('../../src/services/project/repository/transaction/editorTransactionBinding', () => ({ runEditorBackgroundWrite: (_label: string, run: () => unknown) => run() }));
vi.mock('../../src/services/audio/timelineLoudnessEnvelopeCache', () => ({
  getCachedTimelineLoudnessEnvelope: (ref?: string) => ref ? h.cache.get(ref) ?? null : null,
  loadTimelineLoudnessEnvelope: async (ref: string) => { const value = h.stored.get(ref) ?? null; if (value) h.cache.set(ref, value); return value; },
  primeTimelineLoudnessEnvelopeCache: (refs: string[], envelope: any) => refs.forEach(ref => h.cache.set(ref, envelope)),
  readTimelineLoudnessEnvelope: async () => ({ sampleRate: 100, duration: h.decoded, curves: [] }),
}));
vi.mock('../../src/stores/mediaStore/slices/fileManage/sourceResolution', () => ({
  mediaFileCanHaveAudio: () => true, resolveMediaFileSourceFile: async () => h.source ? { size: 10 } : null }));
vi.mock('../../src/engine/audio/AudioExtractor', () => ({ audioExtractor: { extractAudio: async () => ({ duration: h.decoded }) } }));
vi.mock('../../src/services/audio/LoudnessEnvelopeGenerator', () => ({ LoudnessEnvelopeGenerator: class { generate = h.generate; } }));
vi.mock('../../src/services/audio/timelineWaveformPyramidCache', () => ({ createCurrentAudioArtifactStore: () => ({}) }));
vi.mock('../../src/services/audio/ProcessedWaveformPyramidService', () => ({ createFileAudioSourceFingerprint: async () => 'print' }));
vi.mock('../../src/services/audio/ClipAudioAnalysisOrchestrator', () => ({ SOURCE_AUDIO_ANALYSIS_DECODER_ID: 'd', CLIP_AUDIO_ANALYSIS_DECODER_VERSION: '1' }));

import { prepareSourceLoudness, resolveSourceLoudness, shareSourceLoudness } from '../../src/services/audio/sourceLoudness';

let id = 0;
const clipOf = (mediaFileId: string, extra = {}) => ({ id: `clip-${mediaFileId}`, name: 'song.wav', mediaFileId, ...extra }) as any;
function media(extra = {}) {
  const file = { id: `media-${++id}`, name: 'song.wav', duration: 4, ...extra };
  h.files = [file];
  return file.id;
}

describe('source loudness', () => {
  beforeEach(() => {
    h.cache.clear(); h.stored.clear(); h.decoded = 4; h.source = true;
    h.generate.mockImplementation(async () => ({ manifest: {}, artifact: { id: 'a', manifestRef: { artifactId: 'new-ref' } }, analysisRef: { artifactId: 'b' } }));
  });
  afterEach(() => { vi.clearAllMocks(); });

  it('analyzes a missing source once, stores it on the media file and drops stale frames', async () => {
    const clip = clipOf(media());
    expect(resolveSourceLoudness(clip)).toMatchObject({ status: 'busy', message: 'Analyzing loudness of "song.wav"…' });
    resolveSourceLoudness(clip);
    expect((await prepareSourceLoudness(clip)).status).toBe('ready');
    expect(h.generate).toHaveBeenCalledTimes(1);
    expect(h.files[0].audioAnalysisRefs.loudnessEnvelopeId).toBe('new-ref');
    expect(h.invalidateCache).toHaveBeenCalled();
  });

  it('loads a saved analysis after reopening and analyzes again only when its data is gone', async () => {
    h.stored.set('saved', { duration: 4 });
    expect(await prepareSourceLoudness(clipOf(media({ audioAnalysisRefs: { loudnessEnvelopeId: 'saved' } })))).toMatchObject({ status: 'ready', refId: 'saved' });
    expect(h.generate).not.toHaveBeenCalled();
    expect(await prepareSourceLoudness(clipOf(media({ audioAnalysisRefs: { loudnessEnvelopeId: 'lost' } })))).toMatchObject({ status: 'ready', refId: 'new-ref' });
  });

  it('uses the whole-file analysis a clip generated, but never its processed one', () => {
    const mediaId = media(), processed = clipOf(mediaId, { audioState: { processedAnalysisRefs: { loudnessEnvelopeId: 'processed' } } });
    h.cache.set('processed', { duration: 2 }); h.cache.set('shared', { duration: 4 });
    expect(resolveSourceLoudness(processed, { start: false }).status).toBe('missing');
    shareSourceLoudness(mediaId, 'shared', 4);
    expect(resolveSourceLoudness(processed, { start: false })).toMatchObject({ status: 'ready', refId: 'shared' });
  });

  it('names the reason, does not retry every frame, and retries after a relink or on request', async () => {
    const clip = clipOf(media());
    h.source = false;
    expect(await prepareSourceLoudness(clip)).toEqual({ status: 'failed', message: '"song.wav" is offline. Relink it to analyze its loudness.' });
    expect(resolveSourceLoudness(clip).status).toBe('failed');
    h.source = true;
    h.files = [{ ...h.files[0], url: 'blob:relinked' }];
    expect(resolveSourceLoudness(clip).status).toBe('busy');
    expect((await prepareSourceLoudness(clip)).status).toBe('ready');

    h.decoded = 1;
    const broken = clipOf(media());
    expect(await prepareSourceLoudness(broken)).toMatchObject({ status: 'failed', message: 'The audio of "song.wav" could not be decoded.' });
    h.decoded = 4;
    expect((await prepareSourceLoudness(broken, { explicit: true })).status).toBe('ready');
  });
});
