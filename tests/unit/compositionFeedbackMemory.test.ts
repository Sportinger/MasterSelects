import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TimelineClip } from '../../src/stores/timeline/types';
import type { Layer } from '../../src/types/layers';
import type { MediaFile } from '../../src/stores/mediaStore/types';

// L15: composition feedback drew the editor preview canvas (captureStream). During export that canvas
// is not drawn, so the export read a stale preview frame. The feedback now reads the renderer's own
// previous output of the composition, in preview and export alike.

const liveInputMocks = vi.hoisted(() => ({
  getVideoElement: vi.fn(() => null),
  getPresentationCanvas: vi.fn(() => null),
  getPresentationVideoElement: vi.fn(() => null),
  getVideoPresentation: vi.fn(() => null),
}));

vi.mock('../../src/services/mediaRuntime/liveInputRuntime', () => ({
  liveInputRuntime: liveInputMocks,
}));

import {
  CompositionFeedbackMemory,
  collectCompositionFeedbackLayer,
  layersUseCompositionFeedback,
  quantizeFeedbackTime,
} from '../../src/engine/render/CompositionFeedbackMemory';
import { buildNestedVideoLayer, buildVideoLayer } from '../../src/engine/export/layerBuilder/videoLayers';
import { resolveExportCompositionFeedback } from '../../src/engine/export/liveInputExport';
import { withCompositionFeedbackSource } from '../../src/services/layerBuilder/layerBuilderCompositionFeedbackSource';
import { TargetPreviewLayerCollector } from '../../src/engine/render/dispatcher/targetPreviewLayerCollector';
import type { RenderDeps } from '../../src/engine/render/RenderDispatcher';
import { hasLayerBuilderRenderableVideoSource } from '../../src/services/layerBuilder/layerBuilderVideoSources';
import { adoptActiveTimelineClipSource } from '../../src/services/compositionRender/clipSourceAdoption';
import { getBaseLayerSource } from '../../src/services/compositionRender/sourceSetup';
import type { CompositionSources } from '../../src/services/compositionRender/sourceTypes';
import type { FrameContext } from '../../src/services/layerBuilder/types';

vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 16, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 });

interface FakeTexture { label: string; width: number; height: number; format: string; destroyed: boolean; destroy(): void; createView(): object }

function fakeDevice() {
  const textures: FakeTexture[] = [];
  const device = {
    createTexture: vi.fn((descriptor: { label: string; size: { width: number; height: number }; format: string }) => {
      const texture: FakeTexture = {
        label: descriptor.label, width: descriptor.size.width, height: descriptor.size.height, format: descriptor.format,
        destroyed: false, destroy() { this.destroyed = true; }, createView() { return { texture: this }; },
      };
      textures.push(texture);
      return texture;
    }),
  };
  return { device: device as unknown as GPUDevice, textures };
}

/** Records what an encoder did: copies as `from->to` texture labels, clears as `clear:<label>`. */
function fakeEncoder() {
  const ops: string[] = [];
  const encoder = {
    copyTextureToTexture: vi.fn((src: { texture: FakeTexture }, dst: { texture: FakeTexture }) => {
      ops.push(`${src.texture.label.split('-')[2]}->${dst.texture.label.split('-')[2]}`);
    }),
    beginRenderPass: vi.fn((descriptor: { colorAttachments: { view: { texture: FakeTexture } }[] }) => {
      ops.push(`clear:${descriptor.colorAttachments[0].view.texture.label.split('-')[2]}`);
      return { end: vi.fn() };
    }),
  };
  return { encoder: encoder as unknown as GPUCommandEncoder, ops };
}

const output = (width = 960, height = 540) => ({ label: 'composite-final-output', width, height, format: 'rgba8unorm' }) as unknown as GPUTexture;

function renderFrame(memory: CompositionFeedbackMemory, time: number, history: { eventRevision: number; discontinuity?: 'seek' | 'loop' | 'export-start'; ownerRevision: number },
  options: { scope?: 'preview' | 'export'; width?: number; height?: number; record?: boolean } = {}) {
  const { encoder, ops } = fakeEncoder();
  memory.beginRender(history);
  const view = memory.prepare(encoder, {
    scope: options.scope ?? 'export', compositionId: 'comp-a', width: options.width ?? 960, height: options.height ?? 540,
    layoutWidth: 1920, layoutHeight: 1080, timeSeconds: time, frameRate: 30,
  });
  if (options.record !== false) memory.record(encoder, options.scope ?? 'export', 'comp-a', output(options.width, options.height));
  memory.endRender();
  return { ops, view };
}

describe('CompositionFeedbackMemory (L15)', () => {
  it('starts an export empty, then each frame reads the frame rendered before it', () => {
    const { device } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    const first = renderFrame(memory, 0, { eventRevision: 1, discontinuity: 'export-start', ownerRevision: 7 });
    expect(first.ops).toEqual(['clear:committed', 'output->current']);
    const second = renderFrame(memory, 1 / 30, { eventRevision: 2, ownerRevision: 7 });
    expect(second.ops).toEqual(['current->committed', 'output->current']);
  });

  it('holds the previous frame when the same frame renders again, also between display frames', () => {
    const { device } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    renderFrame(memory, 0, { eventRevision: 1, ownerRevision: 1 });
    // A 60 Hz preview renders twice per 30 fps composition frame: only the new frame advances.
    expect(renderFrame(memory, 1 / 60, { eventRevision: 1, ownerRevision: 1 }).ops).toEqual(['output->current']);
    expect(renderFrame(memory, 2 / 60, { eventRevision: 1, ownerRevision: 1 }).ops).toEqual(['current->committed', 'output->current']);
    expect(quantizeFeedbackTime(2 / 60, 30)).toBeCloseTo(1 / 30);
  });

  it('clears on seek, on a backwards step and when the timeline is edited', () => {
    const { device } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    renderFrame(memory, 1, { eventRevision: 1, ownerRevision: 1 });
    expect(renderFrame(memory, 2, { eventRevision: 2, discontinuity: 'seek', ownerRevision: 1 }).ops[0]).toBe('clear:committed');
    expect(renderFrame(memory, 2 + 1 / 30, { eventRevision: 2, ownerRevision: 1 }).ops[0]).toBe('current->committed');
    // Backwards without a seek event, then an edit (owner revision) at the same event.
    expect(renderFrame(memory, 1.5, { eventRevision: 2, ownerRevision: 1 }).ops[0]).toBe('clear:committed');
    expect(renderFrame(memory, 1.6, { eventRevision: 2, ownerRevision: 2 }).ops[0]).toBe('clear:committed');
  });

  it('keeps preview and export apart and frees a memory once no feedback layer uses it', () => {
    const { device, textures } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    renderFrame(memory, 0, { eventRevision: 1, ownerRevision: 1 }, { scope: 'preview', width: 1920, height: 1080 });
    renderFrame(memory, 0, { eventRevision: 1, discontinuity: 'export-start', ownerRevision: 1 }, { scope: 'export' });
    // The preview memory was not used by the export frame and is released; only the export memory remains.
    expect(memory.getStateCount()).toBe(1);
    expect(textures.filter(texture => texture.destroyed)).toHaveLength(2);
    memory.beginRender({ eventRevision: 3, ownerRevision: 1 });
    memory.endRender();
    expect(memory.getStateCount()).toBe(0);
    expect(textures.every(texture => texture.destroyed)).toBe(true);
  });

  it('keeps the trail across a new render size and lays the layer out at the composition size', () => {
    const { device, textures } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    renderFrame(memory, 0, { eventRevision: 1, ownerRevision: 1 }, { width: 1920, height: 1080 });
    renderFrame(memory, 1 / 30, { eventRevision: 1, ownerRevision: 1 }, { width: 1920, height: 1080 });
    // The preview scale drops: the last frame stays visible, recording continues at the new size.
    const resized = renderFrame(memory, 2 / 30, { eventRevision: 1, ownerRevision: 1 }, { width: 960, height: 540 });
    expect(resized.ops).toEqual(['output->current']);
    expect(resized.view).toMatchObject({ width: 1920, height: 1080 });
    // The replaced current texture is destroyed only at the next render start, after its frame was submitted.
    const replacedCurrent = textures.find(texture => texture.label.includes('current') && texture.width === 1920)!;
    expect(replacedCurrent.destroyed).toBe(false);
    const next = renderFrame(memory, 3 / 30, { eventRevision: 1, ownerRevision: 1 }, { width: 960, height: 540 });
    expect(replacedCurrent.destroyed).toBe(true);
    expect(next.ops).toEqual(['current->committed', 'output->current']);
    const replacedCommitted = textures.find(texture => texture.label.includes('committed') && texture.width === 1920)!;
    expect(replacedCommitted.destroyed).toBe(false);
    memory.beginRender({ eventRevision: 1, ownerRevision: 1 });
    expect(replacedCommitted.destroyed).toBe(true);
  });

  it('keeps one memory per nested occurrence, so two copies of a composition do not mix', () => {
    const { device } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    const occurrence = (name: string, width: number) => {
      const { encoder, ops } = fakeEncoder();
      const view = memory.prepare(encoder, { scope: 'preview', compositionId: 'comp-a', occurrence: name, width, height: width / 2,
        layoutWidth: 1920, layoutHeight: 1080, timeSeconds: 0, frameRate: 30 });
      expect(memory.resolve('preview', 'comp-a')).toEqual(view);
      memory.record(encoder, 'preview', 'comp-a', output(width, width / 2));
      return ops;
    };
    memory.beginRender({ eventRevision: 1, ownerRevision: 1 });
    expect(occurrence('direct', 960)).toEqual(['clear:committed', 'output->current']);
    expect(occurrence('inside-z', 480)).toEqual(['clear:committed', 'output->current']);
    memory.endRender();
    expect(memory.getStateCount()).toBe(2);
  });

  it('keeps a reused occurrence, and draws nothing outside a main preview or export render', () => {
    const { device } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    const { encoder } = fakeEncoder();
    memory.beginRender({ eventRevision: 1, ownerRevision: 1 });
    memory.prepare(encoder, { scope: 'preview', compositionId: 'comp-a', occurrence: 'plane', width: 960, height: 540,
      layoutWidth: 1920, layoutHeight: 1080, timeSeconds: 0, frameRate: 30 });
    memory.endRender();
    memory.beginRender({ eventRevision: 1, ownerRevision: 1 });
    memory.retain('preview', 'comp-a', 'plane');
    memory.endRender();
    expect(memory.getStateCount()).toBe(1);
    // A separate preview target renders between main renders: it gets no memory and creates none.
    expect(memory.prepare(encoder, { scope: 'preview', compositionId: 'comp-a', occurrence: 'target', width: 960, height: 540,
      layoutWidth: 1920, layoutHeight: 1080, timeSeconds: 0, frameRate: 30 })).toBeNull();
    expect(memory.resolve('preview', 'comp-a')).toBeNull();
    expect(memory.getStateCount()).toBe(1);
  });

  it('does not keep an output of another size, and resolves nothing outside the composition render', () => {
    const { device } = fakeDevice();
    const memory = new CompositionFeedbackMemory(device);
    const { encoder, ops } = fakeEncoder();
    memory.beginRender({ eventRevision: 1, ownerRevision: 1 });
    memory.prepare(encoder, { scope: 'export', compositionId: 'comp-a', width: 960, height: 540, layoutWidth: 1920, layoutHeight: 1080, timeSeconds: 0, frameRate: 30 });
    memory.record(encoder, 'export', 'comp-a', output(640, 360));
    expect(ops).toEqual(['clear:committed']);
    expect(memory.resolve('export', 'comp-b')).toBeNull();
    expect(memory.resolve('preview', 'comp-a')).toBeNull();
    expect(memory.resolve('export', 'comp-a')).toMatchObject({ width: 1920, height: 1080 });
  });

  it('collects a feedback layer from the resolver and finds feedback layers of a composition', () => {
    const layer = { id: 'l', visible: true, opacity: 1, source: { type: 'video', compositionFeedbackId: 'comp-a' } } as Layer;
    const textureView = {} as GPUTextureView;
    expect(collectCompositionFeedbackLayer(layer, 'comp-a', () => ({ textureView, width: 1920, height: 1080 })))
      .toMatchObject({ textureView, sourceWidth: 1920, sourceHeight: 1080, previewPath: 'composition-feedback' });
    expect(collectCompositionFeedbackLayer(layer, 'comp-a', () => null)).toBeNull();
    expect(layersUseCompositionFeedback([layer], 'comp-a')).toBe(true);
    expect(layersUseCompositionFeedback([{ ...layer, opacity: 0 }], 'comp-a')).toBe(false);
    expect(layersUseCompositionFeedback([layer], 'comp-b')).toBe(false);
  });
});

const feedbackFile = { id: 'live-fb', name: 'Main Comp Feedback', liveInput: { kind: 'composition-feedback', compositionId: 'comp-a' } } as MediaFile;
const composition = { id: 'comp-a', width: 1920, height: 1080 };

function feedbackClip(): TimelineClip {
  return {
    id: 'clip-fb', trackId: 'video-1', name: 'Main Comp Feedback', file: new File([], 'live-input.dat'),
    mediaFileId: 'live-fb', startTime: 0, duration: 6, inPoint: 0, outPoint: 6,
    source: { type: 'video', liveInputId: 'live-fb', mediaFileId: 'live-fb' },
    transform: { position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0, z: 0 }, opacity: 1, blendMode: 'normal' },
    effects: [],
  } as TimelineClip;
}

const baseLayer = {
  id: 'export-layer-1', name: 'Main Comp Feedback', sourceClipId: 'clip-fb', visible: true, opacity: 1, blendMode: 'normal',
  effects: [], position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0, z: 0 },
} satisfies Omit<Layer, 'source'>;

describe('composition feedback sources (L15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports the previous exported frame without the preview stream', () => {
    const feedback = resolveExportCompositionFeedback(feedbackClip(), [feedbackFile], [composition]);
    expect(feedback).toEqual({ compositionId: 'comp-a', width: 1920, height: 1080 });
    const expected = { type: 'video', compositionFeedbackId: 'comp-a', intrinsicWidth: 1920, intrinsicHeight: 1080 };
    expect(buildVideoLayer(feedbackClip(), baseLayer, 1, new Map(), null, false, undefined, feedback)?.source).toEqual(expected);
    expect(buildNestedVideoLayer(feedbackClip(), baseLayer, null, 1, new Map(), null, false, undefined, feedback)?.source).toEqual(expected);
    expect(liveInputMocks.getVideoElement).not.toHaveBeenCalled();
    // Other live inputs keep their stream path.
    expect(resolveExportCompositionFeedback(feedbackClip(), [{ ...feedbackFile, liveInput: { kind: 'display' } } as MediaFile], [composition])).toBeNull();
  });

  it('previews the previous rendered frame of the composition, sized like the composition, keeping the stream as fallback', () => {
    const ctx = { compositionById: new Map([['comp-a', composition]]) } as unknown as FrameContext;
    const video = {} as HTMLVideoElement;
    const stream = { source: { type: 'video' as const, videoElement: video, isLiveInput: true }, intrinsicSize: { width: 640, height: 360 } };
    expect(withCompositionFeedbackSource(ctx, feedbackFile, stream)).toEqual({
      source: { type: 'video', videoElement: video, isLiveInput: true, compositionFeedbackId: 'comp-a' },
      intrinsicSize: { width: 1920, height: 1080 },
    });
    // Without a running stream the main preview still draws the feedback.
    expect(withCompositionFeedbackSource(ctx, feedbackFile, null)?.source).toEqual({ type: 'video', compositionFeedbackId: 'comp-a' });
    expect(hasLayerBuilderRenderableVideoSource(feedbackClip().source, feedbackClip(), feedbackFile)).toBe(true);
    // Other live inputs are untouched.
    expect(withCompositionFeedbackSource(ctx, { liveInput: { kind: 'display' } } as MediaFile, stream)).toBe(stream);
  });

  it('renders a nested feedback composition through the feedback source, with the stream kept as fallback', () => {
    const sources = { compositionId: 'comp-a', clipSources: new Map() } as unknown as CompositionSources;
    expect(adoptActiveTimelineClipSource(sources, feedbackClip(), 'video', 'live-fb', feedbackFile, [], () => true)).toBe(true);
    expect(getBaseLayerSource(sources.clipSources.get('clip-fb')!)).toMatchObject({ type: 'video', compositionFeedbackId: 'comp-a' });
    const video = {} as HTMLVideoElement;
    liveInputMocks.getVideoElement.mockReturnValue(video as never);
    const withStream = { compositionId: 'comp-a', clipSources: new Map() } as unknown as CompositionSources;
    adoptActiveTimelineClipSource(withStream, feedbackClip(), 'video', 'live-fb', feedbackFile, [], () => true);
    expect(getBaseLayerSource(withStream.clipSources.get('clip-fb')!)).toMatchObject({
      type: 'video', compositionFeedbackId: 'comp-a', videoElement: video, isLiveInput: true,
    });
  });

  it('shows the preview stream in a separate preview target, as before the fix', () => {
    const canvasTexture = { textureView: { label: 'stream' }, sourceWidth: 960, sourceHeight: 540 };
    const createCanvasSourceTexture = vi.fn(() => canvasTexture);
    const collector = new TargetPreviewLayerCollector({ textureManager: { createCanvasSourceTexture } } as unknown as RenderDeps);
    const canvas = { dataset: {} } as HTMLCanvasElement;
    const layer = { id: 'fb', visible: true, opacity: 1, source: {
      type: 'video', compositionFeedbackId: 'comp-a', isLiveInput: true, canvasElement: canvas,
    } } as Layer;
    expect(collector.collect([layer])).toEqual([expect.objectContaining({ textureView: canvasTexture.textureView, previewPath: 'live-canvas' })]);
    expect(createCanvasSourceTexture).toHaveBeenCalledWith(canvas);
  });
});
