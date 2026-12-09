import { afterEach, describe, expect, it, vi } from 'vitest';

const transcriber = vi.hoisted(() => ({
  queueMediaFileTranscription: vi.fn(() => 'started'),
  transcribeClip: vi.fn(async () => undefined),
}));
vi.mock('../../src/services/clipTranscriber', () => transcriber);

import { handleStartClipTranscription } from '../../src/services/aiTools/handlers/analysisStarters';
import { handleStartMediaTranscription } from '../../src/services/aiTools/handlers/media/library';
import { useAccountStore } from '../../src/stores/accountStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useSettingsStore } from '../../src/stores/settingsStore';
import { useTimelineStore } from '../../src/stores/timeline';

// tests/setup.ts mocks the settings store; choose the stored service per test.
function chooseService(transcriptionProvider: 'local' | 'hybrid') {
  vi.mocked(useSettingsStore.getState).mockReturnValue({ transcriptionProvider } as never);
}

function guestWithCredits(creditBalance: number) {
  useAccountStore.setState({
    billingSummary: { creditBalance } as never,
    creditBalance,
    isInitialized: true,
    session: { authenticated: false, guest: true } as never,
  });
}

function mediaStore() {
  return {
    ...useMediaStore.getState(),
    files: [{
      id: 'media-1', createdAt: 1, duration: 2, hasAudio: true, name: 'talk.mp4', parentId: null,
      file: new File(['video'], 'talk.mp4', { type: 'video/mp4' }), type: 'video', url: 'blob:talk',
    }],
  } as never;
}

function timelineStore() {
  return { ...useTimelineStore.getState(), clips: [{ id: 'clip-1', name: 'Talk' }] } as never;
}

afterEach(() => {
  vi.clearAllMocks();
  useAccountStore.setState({ billingSummary: null, creditBalance: 0, isInitialized: false, session: null });
});

describe('AI transcription tools check the service before they start', () => {
  it('reports why a Best Quality run cannot start with no credits, and starts nothing', async () => {
    chooseService('hybrid');
    guestWithCredits(0);

    const media = await handleStartMediaTranscription({ mediaFileId: 'media-1' }, mediaStore());
    const clip = await handleStartClipTranscription({ clipId: 'clip-1' }, timelineStore());

    for (const result of [media, clip]) {
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/did not start \(needs-credits\).*Get credits.*Local Whisper/);
    }
    expect(transcriber.queueMediaFileTranscription).not.toHaveBeenCalled();
    expect(transcriber.transcribeClip).not.toHaveBeenCalled();
  });

  it('runs Local Whisper when the user chose it, even with no credits', async () => {
    chooseService('local');
    guestWithCredits(0);

    const media = await handleStartMediaTranscription({ mediaFileId: 'media-1' }, mediaStore());
    const clip = await handleStartClipTranscription({ clipId: 'clip-1' }, timelineStore());

    expect(media).toMatchObject({ success: true, data: { provider: 'local-whisper', status: 'started' } });
    expect(clip).toMatchObject({ success: true, data: { provider: 'local-whisper', status: 'started' } });
    expect(transcriber.queueMediaFileTranscription).toHaveBeenCalledWith('media-1', 'auto', { provider: 'local' });
    expect(transcriber.transcribeClip).toHaveBeenCalledWith('clip-1', 'auto', { provider: 'local' });
  });

  it('starts Best Quality when the session has credits', async () => {
    chooseService('hybrid');
    guestWithCredits(500);

    const media = await handleStartMediaTranscription({ mediaFileId: 'media-1' }, mediaStore());

    expect(media).toMatchObject({ success: true, data: { provider: 'best-quality', status: 'started' } });
    expect(transcriber.queueMediaFileTranscription).toHaveBeenCalledWith('media-1', 'auto', { provider: 'hybrid' });
  });
});
