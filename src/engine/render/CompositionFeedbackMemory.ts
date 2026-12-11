// Previous rendered output per composition, for Live Input "composition feedback".
// A composition that shows its own feedback reads the output it rendered one frame
// earlier. Preview and export each keep their own memory (they render at different
// sizes and clocks), and so does every nested occurrence of a composition; all follow the frame-history contract of effect feedback:
// seek, loop, export start, an edit and a backwards step clear it, the same frame
// holds it and the next frame advances it.
import { Logger } from '../../services/logger';
import { transitionFrameHistory, type FrameHistoryDiscontinuity, type FrameHistoryState } from '../../effects/frameHistoryTransition';
import type { Layer, LayerRenderData } from '../core/types';

const log = Logger.create('CompositionFeedback');

export type CompositionFeedbackScope = 'preview' | 'export';

export interface CompositionFeedbackFrameHistory {
  eventRevision: number;
  discontinuity?: FrameHistoryDiscontinuity;
  ownerRevision: number;
}

export interface CompositionFeedbackView {
  textureView: GPUTextureView;
  /** Layout size of the composition (its reference size), independent of the render resolution. */
  width: number;
  height: number;
}

interface FeedbackMemoryState {
  /** The frame the composition rendered before; may keep an older size until the next advance. */
  committedTexture: GPUTexture;
  committedView: GPUTextureView;
  /** The frame rendered in this render, at the current render size. */
  currentTexture: GPUTexture;
  layoutWidth: number;
  layoutHeight: number;
  lifecycle: FrameHistoryState | null;
  lastEventRevision?: number;
  /** The current texture holds a frame rendered since the last reset. */
  hasCurrent: boolean;
}

/** Whether a layer list draws the feedback of `compositionId` at its top level. */
export function layersUseCompositionFeedback(layers: readonly (Layer | null | undefined)[], compositionId: string): boolean {
  return layers.some((layer) => !!layer?.visible && layer.opacity !== 0
    && layer.source?.compositionFeedbackId === compositionId);
}

/** Frame index time: feedback advances once per composition frame, whatever the display or export rate. */
export function quantizeFeedbackTime(timeSeconds: number, frameRate: number): number {
  const rate = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
  if (!Number.isFinite(timeSeconds)) return 0;
  return Math.floor(timeSeconds * rate + 1e-6) / rate;
}

/** A composition-feedback layer samples the composition's previous output; without one prepared it stays empty. */
export function collectCompositionFeedbackLayer(
  layer: Layer,
  compositionId: string,
  resolve: ((compositionId: string) => CompositionFeedbackView | null) | undefined,
): LayerRenderData | null {
  const feedback = resolve?.(compositionId);
  if (!feedback) return null;
  return {
    layer,
    isVideo: false,
    isDynamic: true,
    externalTexture: null,
    textureView: feedback.textureView,
    sourceWidth: feedback.width,
    sourceHeight: feedback.height,
    previewPath: 'composition-feedback',
  };
}

const targetWarnings = new Set<string>();

/** Separate preview targets show a composition-feedback layer from its preview stream; says so once. */
export function warnTargetCompositionFeedback(compositionId: string): void {
  if (targetWarnings.has(compositionId)) return;
  targetWarnings.add(compositionId);
  log.warn('Composition feedback in this preview target shows the main preview stream, not the composition\'s own previous frame.', { compositionId });
}

export class CompositionFeedbackMemory {
  private readonly states = new Map<string, FeedbackMemoryState>();
  /** Memories prepared in this render. */
  private readonly touched = new Set<string>();
  /** The occurrence each composition renders right now (prepare, then collect, then record). */
  private readonly activeSlots = new Map<string, string>();
  /** Textures replaced during a render; commands not yet submitted may still use them. */
  private retired: GPUTexture[] = [];
  private rendering = false;
  private frameHistory?: CompositionFeedbackFrameHistory;
  private readonly warned = new Set<string>();
  private readonly device: GPUDevice;

  constructor(device: GPUDevice) {
    this.device = device;
  }

  /** Starts one top-level render: the frame-history event it carries applies to every composition it renders. */
  beginRender(frameHistory?: CompositionFeedbackFrameHistory): void {
    for (const texture of this.retired) texture.destroy();
    this.retired = [];
    this.frameHistory = frameHistory;
    this.touched.clear();
    this.activeSlots.clear();
    this.rendering = true;
  }

  /**
   * Advances, holds or clears the memory of one composition occurrence before its layers are collected.
   * Encodes the copy or clear into `commandEncoder`, which must be submitted before the frame reads it.
   * Returns null outside a main preview or export render (other preview targets do not keep feedback).
   */
  prepare(commandEncoder: GPUCommandEncoder, input: {
    scope: CompositionFeedbackScope;
    compositionId: string;
    /** Distinguishes several renders of one composition in the same frame (nested occurrences). */
    occurrence?: string;
    /** Render resolution of the composition output. */
    width: number;
    height: number;
    /** Composition size the output is laid out in; the render may be scaled down from it. */
    layoutWidth: number;
    layoutHeight: number;
    timeSeconds: number;
    frameRate: number;
  }): CompositionFeedbackView | null {
    const compositionKey = `${input.scope}|${input.compositionId}`;
    if (!this.rendering) {
      this.warnOnce(`target:${compositionKey}`, 'Composition feedback is only kept in the main preview and in export; this preview target shows the preview stream instead.', input);
      return null;
    }
    const key = `${compositionKey}|${input.occurrence ?? 'top'}`;
    this.activeSlots.set(compositionKey, key);
    let state = this.states.get(key);
    if (!state) {
      state = this.createState(input.compositionId, input.width, input.height);
      this.states.set(key, state);
      log.debug('Composition feedback memory created', { slot: key, width: input.width, height: input.height });
    }
    state.layoutWidth = input.layoutWidth;
    state.layoutHeight = input.layoutHeight;
    if (this.touched.has(key)) return this.view(state);

    if (state.currentTexture.width !== input.width || state.currentTexture.height !== input.height) {
      // New render size (preview scale, quality): keep showing the previous frame, record at the new size.
      this.retired.push(state.currentTexture);
      state.currentTexture = this.createTexture('current', input.compositionId, input.width, input.height);
      state.hasCurrent = false;
    }
    const history = this.frameHistory;
    const eventIsNew = history !== undefined && history.eventRevision !== state.lastEventRevision;
    const transition = transitionFrameHistory(state.lifecycle, {
      timelineTimeSeconds: quantizeFeedbackTime(input.timeSeconds, input.frameRate),
      ownerRevision: history?.ownerRevision ?? 0,
      resetRequested: false,
      discontinuity: eventIsNew ? history.discontinuity : undefined,
    });
    state.lifecycle = transition.state;
    if (history) state.lastEventRevision = history.eventRevision;
    if (transition.action === 'reset') {
      this.clear(commandEncoder, state);
      state.hasCurrent = false;
    } else if (transition.action === 'advance' && state.hasCurrent) {
      const current = state.currentTexture;
      if (state.committedTexture.width !== current.width || state.committedTexture.height !== current.height) {
        this.retired.push(state.committedTexture);
        state.committedTexture = this.createTexture('committed', input.compositionId, current.width, current.height);
        state.committedView = state.committedTexture.createView();
      }
      commandEncoder.copyTextureToTexture({ texture: current }, { texture: state.committedTexture },
        { width: current.width, height: current.height });
    }
    this.touched.add(key);
    return this.view(state);
  }

  /** The prepared previous frame of the composition occurrence rendering now, or null when none was prepared. */
  resolve(scope: CompositionFeedbackScope, compositionId: string): CompositionFeedbackView | null {
    const state = this.activeState(scope, compositionId);
    if (!state) {
      this.warnOnce(`resolve:${scope}|${compositionId}`,
        'Composition feedback is drawn outside its own composition render; the layer shows its preview stream, if any.', { compositionId, scope });
      return null;
    }
    return this.view(state);
  }

  /** Keeps the composition's rendered output as the frame the next frame will read. */
  record(commandEncoder: GPUCommandEncoder, scope: CompositionFeedbackScope, compositionId: string, output: GPUTexture | undefined): void {
    const state = this.activeState(scope, compositionId);
    if (!state) return;
    const current = state.currentTexture;
    if (!output || output.width !== current.width || output.height !== current.height || output.format !== 'rgba8unorm') {
      this.warnOnce(`record:${scope}|${compositionId}`, 'Composition feedback could not keep this frame; the next frame repeats the previous one.', {
        compositionId, scope, output: output ? `${output.width}x${output.height} ${output.format}` : 'none',
        memory: `${current.width}x${current.height}`,
      });
      return;
    }
    commandEncoder.copyTextureToTexture({ texture: output }, { texture: current }, { width: current.width, height: current.height });
    state.hasCurrent = true;
  }

  /** Keeps an occurrence whose frame is reused unchanged this render (it neither advances nor gets freed). */
  retain(scope: CompositionFeedbackScope, compositionId: string, occurrence: string): void {
    const key = `${scope}|${compositionId}|${occurrence}`;
    if (this.rendering && this.states.has(key)) this.touched.add(key);
  }

  /** Ends the render and frees the memory of every occurrence it did not draw with feedback. */
  endRender(): void {
    for (const [key, state] of this.states) {
      if (!this.touched.has(key)) this.destroyState(key, state);
    }
    this.touched.clear();
    this.activeSlots.clear();
    this.rendering = false;
  }

  getStateCount(): number {
    return this.states.size;
  }

  destroy(): void {
    for (const [key, state] of this.states) this.destroyState(key, state);
    for (const texture of this.retired) texture.destroy();
    this.retired = [];
    this.touched.clear();
    this.activeSlots.clear();
  }

  private activeState(scope: CompositionFeedbackScope, compositionId: string): FeedbackMemoryState | undefined {
    const key = this.activeSlots.get(`${scope}|${compositionId}`);
    return key && this.touched.has(key) ? this.states.get(key) : undefined;
  }

  private view(state: FeedbackMemoryState): CompositionFeedbackView {
    return { textureView: state.committedView, width: state.layoutWidth, height: state.layoutHeight };
  }

  private warnOnce(key: string, message: string, details: object): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    log.warn(message, details);
  }

  private createTexture(role: 'committed' | 'current', compositionId: string, width: number, height: number): GPUTexture {
    return this.device.createTexture({
      label: `composition-feedback-${role}-${compositionId}`,
      size: { width, height },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
        | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
  }

  private createState(compositionId: string, width: number, height: number): FeedbackMemoryState {
    const committedTexture = this.createTexture('committed', compositionId, width, height);
    return {
      committedTexture,
      committedView: committedTexture.createView(),
      currentTexture: this.createTexture('current', compositionId, width, height),
      layoutWidth: width,
      layoutHeight: height,
      lifecycle: null,
      hasCurrent: false,
    };
  }

  /** Only for memories without commands in this render (untouched ones); replaced textures go through `retired`. */
  private destroyState(key: string, state: FeedbackMemoryState): void {
    log.debug('Composition feedback memory released', { slot: key });
    state.committedTexture.destroy();
    state.currentTexture.destroy();
    this.states.delete(key);
  }

  private clear(commandEncoder: GPUCommandEncoder, state: FeedbackMemoryState): void {
    const pass = commandEncoder.beginRenderPass({ colorAttachments: [{
      view: state.committedView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store',
    }] });
    pass.end();
  }
}

// Survives HMR so a module reload does not orphan the GPU textures of a running memory.
const memories: WeakMap<GPUDevice, CompositionFeedbackMemory> =
  (import.meta.hot?.data?.compositionFeedbackMemories as WeakMap<GPUDevice, CompositionFeedbackMemory> | undefined)
  ?? new WeakMap();
if (import.meta.hot) {
  import.meta.hot.dispose((data) => { data.compositionFeedbackMemories = memories; });
}

/** The memory of one GPU device; preview, export and nested renders of that device share it. */
export function getCompositionFeedbackMemory(device: GPUDevice): CompositionFeedbackMemory {
  let memory = memories.get(device);
  if (!memory) {
    memory = new CompositionFeedbackMemory(device);
    memories.set(device, memory);
  }
  return memory;
}
