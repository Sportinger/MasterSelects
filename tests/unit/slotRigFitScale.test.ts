import { afterEach, describe, expect, it, vi } from 'vitest';

// The nested builder is the editor's; here only the slot layer's own placement matters.
vi.mock('../../src/services/layerBuilder/layerBuilderNestedLayerBuilder', () => ({
  buildLayerBuilderNestedLayers: vi.fn(() => [{ id: 'inner', source: { type: 'solid' } }]),
}));
vi.mock('../../src/services/layerBuilder/FrameContext', () => ({
  createFrameContextAtTime: vi.fn((ctx: unknown) => ctx),
}));

import { getPreviewRenderReferenceSize } from '../../src/engine/render/renderReferenceSize';
import {
  buildSlotRigLayer,
  resolveSlotProgramFrameSize,
  resolveSlotRigFitScale,
} from '../../src/services/layerPlayback/slotRigRender';
import type { SlotRig } from '../../src/services/layerPlayback/slotRig';
import type { FrameContext } from '../../src/services/layerBuilder/types';
import { calculateSourcePixelScale } from '../../src/utils/sourcePixelScale';

const REFERENCE_KEY = Symbol.for('masterselects.renderReferenceState');
type Size = { width: number; height: number };

function setPreviewReference(reference: Size | undefined, render: Size = reference ?? { width: 1, height: 1 }): void {
  const target = globalThis as typeof globalThis & Record<symbol, unknown>;
  if (!reference) delete target[REFERENCE_KEY];
  else target[REFERENCE_KEY] = { renderWidth: render.width, renderHeight: render.height, ...reference };
}

function context(active?: Size & { id: string }): FrameContext {
  const compositions = new Map<string, Size & { id: string }>();
  if (active) compositions.set(active.id, active);
  return { activeCompId: active?.id ?? 'default', compositionById: compositions } as unknown as FrameContext;
}

function rig(size: Size): SlotRig {
  return {
    id: 'slotrig-test',
    compositionId: 'slot',
    timelineData: undefined,
    composition: { id: 'slot', name: 'Slot', ...size, frameRate: 25, duration: 4 },
    duration: 4,
    status: 'ready',
    lastError: null,
    store: { clips: [{ id: 'slotrig-test', nestedClips: [], nestedTracks: [] }] },
    sourceIds: new Map(),
    disposeMedia: null,
  } as unknown as SlotRig;
}

/**
 * The rectangle a layer covers in the frame, as the compositor places it: layer scale
 * times the native-pixel factor (Compositor.ts, calculateSourcePixelScale), applied to
 * the source fitted into the frame.
 */
function coveredRect(source: Size, scale: number, frame: Size): Size {
  const pixelScale = calculateSourcePixelScale(source.width, source.height, frame.width, frame.height);
  const fitted = Math.min(frame.width / source.width, frame.height / source.height);
  return { width: source.width * fitted * scale * pixelScale, height: source.height * fitted * scale * pixelScale };
}

afterEach(() => setPreviewReference(undefined));

describe('slot rig layer fits the program frame', () => {
  it.each([
    ['4K slot in a 1080 program', { width: 3840, height: 2160 }, { width: 1920, height: 1080 }, 0.5],
    ['1080 slot in a 4K program', { width: 1920, height: 1080 }, { width: 3840, height: 2160 }, 2],
    ['same size', { width: 3840, height: 2160 }, { width: 3840, height: 2160 }, 1],
    ['square slot in a 16:9 program (letterboxed)', { width: 2000, height: 2000 }, { width: 1920, height: 1080 }, 0.54],
    ['odd sizes', { width: 1001, height: 777 }, { width: 1080, height: 1350 }, 1080 / 1001],
  ])('%s', (_label, slot, program, expectedScale) => {
    const scale = resolveSlotRigFitScale(slot, program);
    expect(scale).toBeCloseTo(expectedScale, 6);
    // The slot covers the frame along its limiting axis and keeps its aspect.
    const covered = coveredRect(slot, scale, program);
    const limitedByWidth = slot.width / slot.height >= program.width / program.height;
    if (limitedByWidth) expect(covered.width).toBeCloseTo(program.width, 6);
    else expect(covered.height).toBeCloseTo(program.height, 6);
    expect(covered.width / covered.height).toBeCloseTo(slot.width / slot.height, 6);
  });

  it('keeps native size when no frame or no slot size is known', () => {
    expect(resolveSlotRigFitScale({ width: 3840, height: 2160 }, null)).toBe(1);
    expect(resolveSlotRigFitScale({ width: 0, height: 2160 }, { width: 1920, height: 1080 })).toBe(1);
    expect(resolveSlotRigFitScale({ width: 3840, height: 2160 }, { width: Number.NaN, height: 1080 })).toBe(1);
  });

  it('takes the frame from the preview reference, the composition space of a quality-scaled preview', () => {
    setPreviewReference({ width: 1920, height: 1080 }, { width: 960, height: 540 });
    expect(getPreviewRenderReferenceSize()).toEqual({ width: 1920, height: 1080 });
    expect(resolveSlotProgramFrameSize(context({ id: 'other', width: 3840, height: 2160 }))).toEqual({ width: 1920, height: 1080 });
  });

  it('falls back to the active composition, then to none', () => {
    setPreviewReference(undefined);
    expect(getPreviewRenderReferenceSize()).toBeNull();
    expect(resolveSlotProgramFrameSize(context({ id: 'program', width: 1920, height: 1080 }))).toEqual({ width: 1920, height: 1080 });
    expect(resolveSlotProgramFrameSize(context())).toBeNull();
  });

  it('builds the live layer with the fit scale (4K slot in a 1080 program: half)', () => {
    setPreviewReference({ width: 1920, height: 1080 });
    const layer = buildSlotRigLayer({
      id: 'bg-layer-0-1',
      name: 'Layer A',
      frame: { rig: rig({ width: 3840, height: 2160 }), time: 0, playing: true },
      opacity: 1,
      ctx: context(),
      proxyFrames: {} as never,
    });
    expect(layer?.scale).toEqual({ x: 0.5, y: 0.5 });
    expect(layer?.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(layer?.source?.nestedComposition).toMatchObject({ width: 3840, height: 2160, liveSlot: true });
  });

  it('uses an explicit program frame over the preview reference', () => {
    setPreviewReference({ width: 1920, height: 1080 });
    const layer = buildSlotRigLayer({
      id: 'bg-layer-0-2',
      name: 'Layer A',
      frame: { rig: rig({ width: 1920, height: 1080 }), time: 0, playing: false },
      opacity: 1,
      ctx: context(),
      proxyFrames: {} as never,
      programFrame: { width: 3840, height: 2160 },
    });
    expect(layer?.scale).toEqual({ x: 2, y: 2 });
  });
});
