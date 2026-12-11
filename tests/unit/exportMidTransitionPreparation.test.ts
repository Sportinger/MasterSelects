import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupExportMode, prepareClipsForExport } from '../../src/engine/export/ClipPreparation';
import { collectClipsVisibleInExportRange } from '../../src/engine/export/exportRangeClips';
import { requireExportImageElement } from '../../src/engine/export/layerBuilder/sourceLookup';
import { buildLayersAtTime, cleanupLayerBuilder, initializeLayerBuilder } from '../../src/engine/export/ExportLayerBuilder';
import { createExportFrameContext } from '../../src/engine/export/frameExporter/createExportFrameContext';
import type { Layer } from '../../src/types/layers';
import { collectRenderableExportClipsInRange } from '../../src/engine/export/preloadGaussianSplats';
import type { ExportSettings } from '../../src/engine/export/types';
import type { TimelineClip, TimelineTrack } from '../../src/stores/timeline/types';
import type { MediaFile } from '../../src/stores/mediaStore/types';
import { DEFAULT_TRANSFORM } from '../../src/stores/timeline/constants';
import { findTransitionPlansOverlappingRange } from '../../src/stores/timeline/editOperations/transitionPlanner';
import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { timelineRuntimeCoordinator } from '../../src/services/timeline/timelineRuntimeCoordinator';

// The reported case (M24/M26): harbor image 0–3 s, dancer video from 3 s (source 1–4 s),
// crossfade 1.5 s over the cut (2.25–3.75 s), export range starting inside the transition.
const initialTimelineState = useTimelineStore.getState();
const initialMediaState = useMediaStore.getState();

function settings(startTime: number, endTime: number): ExportSettings {
  return { width: 640, height: 360, fps: 30, codec: 'h264', container: 'mp4', bitrate: 8_000_000, startTime, endTime };
}

function track(id = 'video'): TimelineTrack {
  return { id, name: id, type: 'video', visible: true, muted: false, solo: false } as TimelineTrack;
}

function baseClip(id: string, overrides: Partial<TimelineClip>): TimelineClip {
  return {
    id, name: id, trackId: 'video', startTime: 0, duration: 3, inPoint: 0, outPoint: 3,
    source: null, transform: structuredClone(DEFAULT_TRANSFORM), effects: [], isLoading: false,
    ...overrides,
  } as TimelineClip;
}

function transitionClips(type = 'crossfade'): { harbor: TimelineClip; dancer: TimelineClip } {
  const harbor = baseClip('harbor', {
    name: 'harbor_town.jpg', mediaFileId: 'media-harbor',
    source: { type: 'image', mediaFileId: 'media-harbor', imageElement: document.createElement('img') },
    transitionOut: { id: 't1', type, duration: 1.5, linkedClipId: 'dancer' },
  });
  const dancer = baseClip('dancer', {
    name: 'dancer_stage_motion.mp4', startTime: 3, inPoint: 1, outPoint: 4, mediaFileId: 'media-dancer',
    source: { type: 'video', mediaFileId: 'media-dancer', naturalDuration: 10 },
    transitionIn: { id: 't1', type, duration: 1.5, linkedClipId: 'harbor' },
  });
  return { harbor, dancer };
}

describe('export ranges that start or end inside a transition', () => {
  let createdVideos: HTMLVideoElement[];
  const mediaFiles = [
    { id: 'media-harbor', name: 'harbor_town.jpg', type: 'image', file: new File(['img'], 'harbor_town.jpg', { type: 'image/jpeg' }) },
    { id: 'media-dancer', name: 'dancer_stage_motion.mp4', type: 'video', duration: 10,
      file: new File(['video'], 'dancer_stage_motion.mp4', { type: 'video/mp4' }) },
  ] as MediaFile[];

  beforeEach(() => {
    timelineRuntimeCoordinator.clearResources();
    useTimelineStore.setState({ ...initialTimelineState, clipKeyframes: new Map() });
    vi.mocked(useMediaStore.getState).mockReturnValue({ ...initialMediaState, files: mediaFiles });
    createdVideos = [];
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string, options?: ElementCreationOptions) => {
      const element = createElement(tag, options);
      if (tag === 'video') {
        Object.defineProperties(element, {
          readyState: { configurable: true, value: HTMLMediaElement.HAVE_ENOUGH_DATA },
          duration: { configurable: true, value: 10 },
          seeking: { configurable: true, value: false },
          currentTime: { configurable: true, writable: true, value: 0 },
          load: { configurable: true, value: vi.fn() },
          pause: { configurable: true, value: vi.fn() },
        });
        createdVideos.push(element as HTMLVideoElement);
      }
      return element;
    }) as typeof document.createElement);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    timelineRuntimeCoordinator.clearResources();
    vi.restoreAllMocks();
    useTimelineStore.setState(initialTimelineState);
    vi.mocked(useMediaStore.getState).mockReturnValue(initialMediaState);
  });

  it('finds every transition whose body overlaps a range', () => {
    const { harbor, dancer } = transitionClips();
    const plans = (start: number, end: number) => findTransitionPlansOverlappingRange({
      clips: [harbor, dancer], startTime: start, endTime: end,
    }).map(({ plan }) => [plan.bodyStart, plan.bodyEnd]);
    expect(plans(3, 3.5)).toEqual([[2.25, 3.75]]);
    expect(plans(0, 2.25)).toEqual([]);
    expect(plans(3.75, 5)).toEqual([]);
    expect(findTransitionPlansOverlappingRange({
      clips: [harbor, dancer], startTime: 3, endTime: 3.5, trackIds: new Set(['other']),
    })).toEqual([]);
  });

  it.each([
    ['second half of the transition (outgoing clip already ended)', 3.0, 3.5],
    ['first half of the transition (incoming clip not started yet)', 2.7, 2.7 + 1 / 30],
    ['range ending in the transition body', 3.6, 3.7],
  ])('includes both participants for a range in the %s', (_label, start, end) => {
    const { harbor, dancer } = transitionClips();
    const visible = collectClipsVisibleInExportRange({
      clips: [harbor, dancer], trackIds: new Set(['video']), mediaFiles, startTime: start, endTime: end,
    });
    expect(visible.map(clip => clip.id)).toEqual(['harbor', 'dancer']);
  });

  it('keeps clips outside every transition out of a range that does not reach them', () => {
    const { harbor, dancer } = transitionClips();
    const visible = collectClipsVisibleInExportRange({
      clips: [harbor, dancer], trackIds: new Set(['video']), mediaFiles, startTime: 4, endTime: 5,
    });
    expect(visible.map(clip => clip.id)).toEqual(['dancer']);
  });

  it('prepares the outgoing image for a PRECISE range that starts after it ended (M26)', async () => {
    const { harbor, dancer } = transitionClips();
    useTimelineStore.setState({ tracks: [track()], clips: [harbor, dancer] });
    const prepared = await prepareClipsForExport(settings(3.0, 3.5), 'precise');
    expect(prepared.clipStates.get('harbor')?.exportImageElement).toBe(harbor.source?.imageElement);
    expect(prepared.clipStates.get('dancer')?.preciseVideoElement).toBe(createdVideos[0]);
    cleanupExportMode(prepared.clipStates, prepared.parallelDecoder);
  });

  it('prepares the incoming video for a PRECISE range before its start (M24)', async () => {
    const { harbor, dancer } = transitionClips('dip-to-black');
    useTimelineStore.setState({ tracks: [track()], clips: [harbor, dancer] });
    const prepared = await prepareClipsForExport(settings(2.7, 2.7 + 1 / 30), 'precise');
    expect(createdVideos).toHaveLength(1);
    expect(prepared.clipStates.get('dancer')?.preciseVideoElement).toBe(createdVideos[0]);
    expect(prepared.clipStates.get('harbor')?.exportImageElement).toBe(harbor.source?.imageElement);
    cleanupExportMode(prepared.clipStates, prepared.parallelDecoder);
  });

  it('draws both participants in the first frame of a range that starts mid-transition (M26)', async () => {
    const { harbor, dancer } = transitionClips();
    // The preview never showed the harbor: its clip carries no image element of its own.
    const offlinePreview = { ...harbor, source: { type: 'image' as const, mediaFileId: 'media-harbor' } };
    useTimelineStore.setState({ tracks: [track()], clips: [offlinePreview, dancer] });
    vi.mocked(useMediaStore.getState).mockReturnValue({
      ...initialMediaState, files: mediaFiles.map(file => file.id === 'media-harbor' ? { ...file, url: 'blob:harbor' } : file),
    });
    const image = document.createElement('img');
    Object.defineProperty(image, 'complete', { configurable: true, value: true });
    const createElement = vi.mocked(document.createElement).getMockImplementation()!;
    vi.mocked(document.createElement).mockImplementation(((tag: string, options?: ElementCreationOptions) =>
      tag === 'img' ? image : createElement(tag, options)) as typeof document.createElement);

    const prepared = await prepareClipsForExport(settings(3.0, 3.5), 'precise');
    const ctx = createExportFrameContext(3.0, 30, 1 / 60, 640, 360, useTimelineStore.getState(), useMediaStore.getState());
    initializeLayerBuilder([track()]);
    try {
      const leaves = (layers: Layer[]): Layer[] => layers.flatMap(layer =>
        layer.source?.nestedComposition ? leaves(layer.source.nestedComposition.layers) : [layer]);
      const drawn = leaves(buildLayersAtTime(ctx, prepared.clipStates, null, false));
      expect(drawn.map(layer => layer.source?.type).toSorted()).toEqual(['image', 'video']);
      expect(drawn.find(layer => layer.source?.type === 'image')?.source?.imageElement).toBe(image);
      expect(drawn.find(layer => layer.source?.type === 'video')?.source?.videoElement).toBe(createdVideos[0]);
    } finally {
      cleanupLayerBuilder();
      cleanupExportMode(prepared.clipStates, prepared.parallelDecoder);
    }
  });

  it('fails before encoding when an image the range shows cannot be prepared, naming the reason', async () => {
    const { harbor, dancer } = transitionClips();
    const offline = { ...harbor, source: { type: 'image' as const, mediaFileId: 'media-harbor' } };
    useTimelineStore.setState({ tracks: [track()], clips: [offline, dancer] });
    vi.mocked(useMediaStore.getState).mockReturnValue({
      ...initialMediaState, files: mediaFiles.map(file => file.id === 'media-harbor' ? { ...file, file: undefined } : file),
    });
    await expect(prepareClipsForExport(settings(3.0, 3.5), 'precise'))
      .rejects.toThrow('Export failed: image "harbor_town.jpg" could not be prepared: its media file is offline (no file or URL).');
  });

  it('counts transition participants as renderable for 3D asset preloading', () => {
    const { harbor, dancer } = transitionClips();
    expect(collectRenderableExportClipsInRange(3.0, 3.5, [track()], [harbor, dancer]).map(clip => clip.id))
      .toEqual(['harbor', 'dancer']);
  });

  it('fails a frame whose image source is missing instead of drawing it without the image', () => {
    const { harbor } = transitionClips();
    const unprepared = { ...harbor, source: { type: 'image' as const, mediaFileId: 'media-harbor' } };
    expect(() => requireExportImageElement(unprepared, new Map(), 3))
      .toThrow('Export failed: image source "harbor_town.jpg" is not ready at 3.000s (it was not prepared for this export range).');
    expect(() => requireExportImageElement(unprepared, new Map([['harbor', {
      clipId: 'harbor', webCodecsPlayer: null, lastSampleIndex: 0, isSequential: false, exportImageFailure: 'it did not load within 10 s',
    }]]), 3)).toThrow('Export failed: image source "harbor_town.jpg" is not ready at 3.000s: it did not load within 10 s.');
    const linked = { ...unprepared, id: 'harbor:linked', exportSourceClipId: 'harbor' } as TimelineClip;
    const image = document.createElement('img');
    expect(requireExportImageElement(linked, new Map([['harbor', {
      clipId: 'harbor', webCodecsPlayer: null, lastSampleIndex: 0, isSequential: false, exportImageElement: image,
    }]]), 3)).toBe(image);
  });
});
