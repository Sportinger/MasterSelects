// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { AudioArtifactStore } from '../../../src/services/audio/AudioArtifactStore';
import { findSavedSourceWaveform, oneTabPerSource, sampleSourceContent } from '../../../src/services/audio/sourceWaveformPersistence';

vi.mock('../../../src/services/audio/audioAnalysisManifestKeys', () => ({ isAudioAnalysisArtifactStaleForInput: () => false }));
vi.mock('../../../src/services/audio/sourceWaveformPreview', () => ({ generateSourceWaveformPreview: vi.fn() }));
vi.mock('../../../src/services/audio/WaveformPyramidGenerator', () => ({ createWaveformPyramidAnalyzerVersion: () => '1' }));
const bytes = (changed = -1) => { const data = new Uint8Array(1000).map((_, at) => at % 251); if (changed >= 0) data[changed] ^= 1; return data; };

describe('saved source waveforms', () => {
  it('are found again for the copy in the project folder, not for other content of the same size', async () => {
    const original = new File([bytes()], 'a.mp4', { lastModified: 1 });
    const artifact = { createdAt: 1, metadata: { sourceFileName: 'a.mp4', sourceFileSize: 1000, sourceLastModified: 1, sourceContentSample: await sampleSourceContent(original), waveformManifest: {} } };
    const find = (file: File) => findSavedSourceWaveform(file, 'm', undefined, { listAnalysisArtifacts: async () => [artifact] } as unknown as AudioArtifactStore);
    expect(await find(new File([bytes()], 'a (1).mp4', { lastModified: 2 }))).not.toBeNull();
    expect(await find(new File([bytes(500)], 'a.mp4', { lastModified: 2 }))).toBeNull();
  });
  it('are made by one tab; the others take its result, and do it themselves when it hangs or saved nothing', async () => {
    let finish!: () => void; const first = oneTabPerSource('m', async () => null, () => new Promise<string>(resolve => { finish = () => resolve('made'); })), work = vi.fn(async () => 'again');
    await vi.waitFor(() => expect(finish).toBeDefined());
    expect(await oneTabPerSource('m', async () => 'saved', work, undefined, 50)).toBe('again');
    const second = oneTabPerSource('m', async () => 'saved', work), third = oneTabPerSource<string>('m', async () => null, work);
    await new Promise(resolve => setTimeout(resolve, 30)); expect(work).toHaveBeenCalledOnce(); finish();
    expect(await Promise.all([first, second, third])).toEqual(['made', 'saved', 'again']);
  });
});
