import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClipboardClipData } from '../../src/stores/timeline/types';
import { DEFAULT_TRACKS, DEFAULT_TRANSFORM, useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { vectorAnimationRuntimeManager } from '../../src/services/vectorAnimation/VectorAnimationRuntimeManager';

function createFile(name: string, type: string): File {
  return new File(['media'], name, { type });
}

function createClipboardClip(overrides: Partial<ClipboardClipData>): ClipboardClipData {
  return {
    id: 'source-clip',
    trackId: 'video-1',
    trackType: 'video',
    name: 'Source Clip',
    mediaFileId: 'media-video',
    startTime: 0,
    duration: 5,
    inPoint: 0,
    outPoint: 5,
    sourceType: 'video',
    naturalDuration: 5,
    transform: structuredClone(DEFAULT_TRANSFORM),
    effects: [],
    ...overrides,
  };
}

async function flushPasteReload(): Promise<void> {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('clipboard paste data-only media reload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useTimelineStore.setState({
      tracks: DEFAULT_TRACKS,
      clips: [],
      clipKeyframes: new Map(),
      selectedClipIds: new Set(),
      primarySelectedClipId: null,
      clipboardData: null,
      playheadPosition: 10,
      duration: 60,
      targetTrackIdByType: {},
      expandedTracks: new Set(),
    });
  });

  it('pastes video and audio clips without creating runtime media elements or blob URLs', async () => {
    const videoFile = createFile('video.mp4', 'video/mp4');
    const audioFile = createFile('audio.wav', 'audio/wav');
    vi.mocked(useMediaStore.getState).mockReturnValue({
      files: [
        { id: 'media-video', name: 'video.mp4', file: videoFile, duration: 12 },
        { id: 'media-audio', name: 'audio.wav', file: audioFile, duration: 8 },
      ],
    } as unknown as ReturnType<typeof useMediaStore.getState>);

    const createElement = vi.spyOn(document, 'createElement');
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:unexpected-paste-media');

    useTimelineStore.setState({
      clipboardData: [
        createClipboardClip({
          id: 'source-video',
          trackId: 'video-1',
          trackType: 'video',
          name: 'video.mp4',
          mediaFileId: 'media-video',
          sourceType: 'video',
          naturalDuration: 12,
          duration: 12,
          outPoint: 12,
          linkedClipId: 'source-audio',
        }),
        createClipboardClip({
          id: 'source-audio',
          trackId: 'audio-1',
          trackType: 'audio',
          name: 'audio.wav',
          mediaFileId: 'media-audio',
          sourceType: 'audio',
          naturalDuration: 8,
          duration: 8,
          outPoint: 8,
          linkedClipId: 'source-video',
        }),
      ],
    });

    useTimelineStore.getState().pasteClips();
    await flushPasteReload();

    const pasted = useTimelineStore.getState().clips.toSorted((left, right) => left.trackId.localeCompare(right.trackId));
    const pastedAudio = pasted.find(clip => clip.source?.type === 'audio')!;
    const pastedVideo = pasted.find(clip => clip.source?.type === 'video')!;

    expect(createElement.mock.calls.some(([tag]) => tag === 'video' || tag === 'audio')).toBe(false);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(pastedVideo.file).toBe(videoFile);
    expect(pastedVideo.isLoading).toBe(false);
    expect(pastedVideo.needsReload).toBe(false);
    expect(pastedVideo.source).toEqual({ type: 'video', naturalDuration: 12, mediaFileId: 'media-video' });
    expect(pastedVideo.source).not.toHaveProperty('videoElement');
    expect(pastedVideo.source).not.toHaveProperty('webCodecsPlayer');
    expect(pastedAudio.file).toBe(audioFile);
    expect(pastedAudio.isLoading).toBe(false);
    expect(pastedAudio.needsReload).toBe(false);
    expect(pastedAudio.source).toEqual({ type: 'audio', naturalDuration: 8, mediaFileId: 'media-audio' });
    expect(pastedAudio.source).not.toHaveProperty('audioElement');
  });

  it('pastes onto free tracks when the target tracks are occupied, and at a given time when asked', async () => {
    const videoFile = createFile('video.mp4', 'video/mp4');
    const audioFile = createFile('audio.wav', 'audio/wav');
    vi.mocked(useMediaStore.getState).mockReturnValue({
      files: [
        { id: 'media-video', name: 'video.mp4', file: videoFile, duration: 12 },
        { id: 'media-audio', name: 'audio.wav', file: audioFile, duration: 12 },
      ],
    } as unknown as ReturnType<typeof useMediaStore.getState>);
    const source = (trackId: string, sourceType: 'video' | 'audio', id: string, linkedClipId: string) => createClipboardClip({
      id, trackId, trackType: sourceType, sourceType, linkedClipId,
      mediaFileId: sourceType === 'video' ? 'media-video' : 'media-audio',
      name: sourceType === 'video' ? 'video.mp4' : 'audio.wav',
      naturalDuration: 12, startTime: 10, duration: 5, outPoint: 5,
    });
    useTimelineStore.setState({ clipboardData: [source('video-1', 'video', 'sv', 'sa'), source('audio-1', 'audio', 'sa', 'sv')] });

    useTimelineStore.getState().pasteClips();
    await flushPasteReload();
    let state = useTimelineStore.getState();
    const firstIds = new Set(state.clips.map(clip => clip.id));
    expect(state.clips.map(clip => [clip.trackId, clip.startTime]).toSorted()).toEqual([['audio-1', 10], ['video-1', 10]]);

    useTimelineStore.getState().pasteClips();
    await flushPasteReload();
    state = useTimelineStore.getState();
    const second = state.clips.filter(clip => !firstIds.has(clip.id));
    expect(second).toHaveLength(2);
    for (const clip of second) {
      expect(clip.startTime).toBe(10);
      expect(clip.trackId).not.toBe(clip.source?.type === 'video' ? 'video-1' : 'audio-1');
      expect(state.tracks.find(track => track.id === clip.trackId)?.type).toBe(clip.source?.type);
    }
    expect(state.clips.filter(clip => firstIds.has(clip.id)).map(clip => clip.trackId).toSorted()).toEqual(['audio-1', 'video-1']);

    const beforeThird = new Set(state.clips.map(clip => clip.id));
    useTimelineStore.getState().pasteClips({ startTime: 15 });
    await flushPasteReload();
    const third = useTimelineStore.getState().clips.filter(clip => !beforeThird.has(clip.id));
    expect(third.map(clip => [clip.trackId, clip.startTime]).toSorted()).toEqual([['audio-1', 15], ['video-1', 15]]);
  });

  it('keeps pasted video clips attached to the same source analysis cache', async () => {
    const videoFile = createFile('video.mp4', 'video/mp4');
    const analysis = {
      frames: [{
        timestamp: 2,
        motion: 0.2,
        globalMotion: 0.1,
        localMotion: 0.3,
        focus: 0.8,
        brightness: 0.5,
        faceCount: 0,
      }],
      sampleInterval: 500,
    };
    vi.mocked(useMediaStore.getState).mockReturnValue({
      files: [{ id: 'media-video', name: 'video.mp4', file: videoFile, duration: 12 }],
    } as unknown as ReturnType<typeof useMediaStore.getState>);
    useTimelineStore.setState({
      clipboardData: [
        createClipboardClip({
          analysis,
          analysisStatus: 'ready',
          faceAnalysisStatus: 'ready',
          inPoint: 1,
          outPoint: 4,
          duration: 3,
        }),
      ],
    });

    useTimelineStore.getState().pasteClips();
    await flushPasteReload();

    const pasted = useTimelineStore.getState().clips[0];
    expect(pasted.analysis).toBe(analysis);
    expect(pasted.analysisStatus).toBe('ready');
    expect(pasted.faceAnalysisStatus).toBe('ready');
    expect(pasted.inPoint).toBe(1);
    expect(pasted.outPoint).toBe(4);
  });

  it('pastes model clips with media-owned urls instead of unmanaged object urls', async () => {
    const modelFile = createFile('hero.glb', 'model/gltf-binary');
    vi.mocked(useMediaStore.getState).mockReturnValue({
      files: [
        {
          id: 'media-model',
          name: 'hero.glb',
          type: 'model',
          file: modelFile,
          url: 'blob:http://localhost/media-model-primary',
          duration: 10,
        },
      ],
    } as unknown as ReturnType<typeof useMediaStore.getState>);

    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:unexpected-model-paste');
    useTimelineStore.setState({
      clipboardData: [
        createClipboardClip({
          id: 'source-model',
          trackId: 'video-1',
          trackType: 'video',
          name: 'hero.glb',
          mediaFileId: 'media-model',
          sourceType: 'model',
          naturalDuration: 3600,
          duration: 10,
          outPoint: 10,
        }),
      ],
    });

    useTimelineStore.getState().pasteClips();
    await flushPasteReload();

    const pastedModel = useTimelineStore.getState().clips.find(clip => clip.source?.type === 'model')!;
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(pastedModel.file).toBe(modelFile);
    expect(pastedModel.isLoading).toBe(false);
    expect(pastedModel.needsReload).toBe(false);
    expect(pastedModel.source).toEqual({
      type: 'model',
      modelUrl: 'blob:http://localhost/media-model-primary',
      naturalDuration: 3600,
      mediaFileId: 'media-model',
    });
  });

  it('pastes vector animation clips without preparing runtime canvases', async () => {
    const lottieFile = createFile('anim.lottie', 'application/json');
    vi.mocked(useMediaStore.getState).mockReturnValue({
      files: [
        {
          id: 'media-lottie',
          name: 'anim.lottie',
          type: 'lottie',
          file: lottieFile,
          duration: 6,
        },
      ],
    } as unknown as ReturnType<typeof useMediaStore.getState>);

    const prepareClipSource = vi.spyOn(vectorAnimationRuntimeManager, 'prepareClipSource');
    useTimelineStore.setState({
      clipboardData: [
        createClipboardClip({
          id: 'source-lottie',
          trackId: 'video-1',
          trackType: 'video',
          name: 'anim.lottie',
          mediaFileId: 'media-lottie',
          sourceType: 'lottie',
          naturalDuration: 6,
          duration: 6,
          outPoint: 6,
        }),
      ],
    });

    useTimelineStore.getState().pasteClips();
    await flushPasteReload();

    const pastedVector = useTimelineStore.getState().clips.find(clip => clip.source?.type === 'lottie')!;
    expect(prepareClipSource).not.toHaveBeenCalled();
    expect(pastedVector.file).toBe(lottieFile);
    expect(pastedVector.isLoading).toBe(false);
    expect(pastedVector.needsReload).toBe(false);
    expect(pastedVector.source).toEqual(expect.objectContaining({
      type: 'lottie',
      naturalDuration: 6,
      mediaFileId: 'media-lottie',
    }));
    expect(pastedVector.source).not.toHaveProperty('textCanvas');
  });
});
