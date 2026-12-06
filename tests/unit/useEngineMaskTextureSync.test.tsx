import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mediaState: { files: [], compositions: [], activeCompositionId: null },
  timelineState: {
    clips: [],
    tracks: [{ id: 'track', type: 'video', visible: true }],
    playheadPosition: 0,
    maskDragging: false,
    clipDragPreview: null,
    getInterpolatedMasks: vi.fn(),
  },
  getOutputDimensions: vi.fn(() => ({ width: 100, height: 100 })),
  updateMaskTexture: vi.fn(),
  removeMaskTexture: vi.fn(),
  requestRender: vi.fn(),
  generateMaskTexture: vi.fn(() => ({})),
  findActiveTransitionPlanForTrack: vi.fn(),
}));

vi.mock('../../src/services/render/renderHostPort', () => ({
  renderHostPort: {
    getOutputDimensions: mocks.getOutputDimensions,
    updateMaskTexture: mocks.updateMaskTexture,
    removeMaskTexture: mocks.removeMaskTexture,
    requestRender: mocks.requestRender,
  },
}));
vi.mock('../../src/stores/mediaStore', () => ({
  useMediaStore: Object.assign(
    (selector: (state: typeof mocks.mediaState) => unknown) => selector(mocks.mediaState),
    { subscribe: vi.fn(() => () => {}) },
  ),
}));
vi.mock('../../src/stores/timeline', () => ({
  useTimelineStore: {
    getState: () => mocks.timelineState,
    subscribe: vi.fn(() => () => {}),
  },
}));
vi.mock('../../src/stores/sam2Store', () => ({
  useSAM2Store: { getState: () => ({ isActive: false }), subscribe: vi.fn(() => () => {}) },
  maskToImageData: vi.fn(),
}));
vi.mock('../../src/stores/timeline/clipDragPreview', () => ({ applyClipDragPreview: (clips: unknown[]) => clips }));
vi.mock('../../src/stores/timeline/editOperations/transitionPlanner', () => ({
  DEFAULT_TRANSITION_PLACEMENT: 'center',
  findActiveTransitionPlanForTrack: mocks.findActiveTransitionPlanForTrack,
}));
vi.mock('../../src/utils/maskRenderer', () => ({ generateMaskTexture: mocks.generateMaskTexture }));

import { MASK_TEXTURE_SWITCH_REFINE_MS, useEngineMaskTextureSync } from '../../src/hooks/engine/useEngineMaskTextureSync';
import { useMediaStore } from '../../src/stores/mediaStore';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.getOutputDimensions.mockImplementation(() => ({ width: 100, height: 100 }));
  vi.clearAllMocks();
  mocks.mediaState.compositions = [];
  mocks.timelineState.clips = [];
  mocks.timelineState.getInterpolatedMasks.mockReset();
  mocks.findActiveTransitionPlanForTrack.mockReset();
});

describe('useEngineMaskTextureSync', () => {
  it('leaves nested masks to the nested renderer and releases inactive root masks', () => {
    const mask = { id: 'mask', vertices: [], position: { x: 0, y: 0 }, mode: 'add', enabled: true };
    mocks.timelineState.clips = [{ id: 'root', startTime: 0, duration: 1,
      nestedClips: [{ id: 'nested', startTime: 0, duration: 1, masks: [mask] }] }] as never;
    mocks.timelineState.getInterpolatedMasks.mockReturnValue([mask]);
    const { result } = renderHook(() => useEngineMaskTextureSync(true));
    expect(mocks.updateMaskTexture).toHaveBeenCalledTimes(1);
    expect(mocks.updateMaskTexture).toHaveBeenCalledWith('root', expect.anything());
    expect(mocks.timelineState.getInterpolatedMasks).not.toHaveBeenCalledWith('nested', expect.anything());
    act(() => result.current(false, 2));
    expect(mocks.removeMaskTexture).toHaveBeenCalledWith('root');
  });
  it('removes a stale transition mask when its v2 map becomes invalid', () => {
    const mask = {
      id: 'source-mask', name: 'Source mask', closed: true, opacity: 1, feather: 0, inverted: false,
      mode: 'add', expanded: false, position: { x: 0, y: 0 }, enabled: true, visible: true,
      vertices: [{ id: 'vertex', x: 0, y: 0, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 }, handleMode: 'mirrored' }],
    };
    const transitionClip = {
      id: 'transition-child', startTime: 0, duration: 1, masks: [mask], keyframes: [],
      transform: {
        opacity: 1, blendMode: 'normal', position: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 },
      },
      effects: [],
      transitionSourceMap: {
        version: 2,
        mediaDuration: 1,
        parent: {
          duration: 1, inPoint: 0, outPoint: 1, defaultSpeed: 1,
          animation: {
            baseTransform: {
              opacity: 1, blendMode: 'normal', position: { x: 0, y: 0, z: 0 },
              scale: { x: 1, y: 1 }, rotation: { x: 0, y: 0, z: 0 },
            },
            keyframes: [], sourceEffectIds: [], sourceMaskIds: ['source-mask'],
          },
        },
        segments: [{ kind: 'parent-linear', compStart: 0, compEnd: 1, parentStart: 0, parentEnd: 1 }],
      },
    };
    mocks.mediaState.compositions = [{
      id: 'transition-comp', duration: 1,
      timelineData: { clips: [transitionClip], inPoint: 0, outPoint: 1 },
    }];
    mocks.findActiveTransitionPlanForTrack.mockReturnValue({
      plan: { bodyStart: 0, bodyEnd: 1 },
      outgoingClip: { transitionOut: { compositionId: 'transition-comp' } },
    });

    const { result } = renderHook(() => useEngineMaskTextureSync(true));
    expect(mocks.updateMaskTexture).toHaveBeenCalledWith('transition-child', expect.anything());

    transitionClip.transitionSourceMap = { version: 2, segments: [] } as never;
    act(() => result.current(true));

    expect(mocks.removeMaskTexture).toHaveBeenCalledWith('transition-child');
  });

  it('renders masks at playback size right after a composition switch, full size after the refine time', async () => {
    vi.useFakeTimers();
    mocks.getOutputDimensions.mockImplementation(() => ({ width: 3840, height: 2160 }));
    const mask = { id: 'mask', vertices: [], position: { x: 0, y: 0 }, mode: 'add', enabled: true };
    mocks.timelineState.clips = [{ id: 'root', startTime: 0, duration: 1 }] as never;
    mocks.timelineState.getInterpolatedMasks.mockReturnValue([mask]);
    renderHook(() => useEngineMaskTextureSync(true));
    expect(mocks.generateMaskTexture).toHaveBeenLastCalledWith([mask], 3840, 2160, expect.anything());

    const subscribe = vi.mocked(useMediaStore.subscribe as unknown as (...args: unknown[]) => () => void);
    const [, onActiveComposition] = subscribe.mock.calls.find(([selector]) =>
      (selector as (state: { activeCompositionId: string }) => unknown)({ activeCompositionId: 'probe' }) === 'probe') as [unknown, () => void];
    mocks.generateMaskTexture.mockClear();
    act(() => onActiveComposition());
    await act(async () => { await Promise.resolve(); });
    expect(mocks.generateMaskTexture).toHaveBeenCalledTimes(1);
    expect(mocks.generateMaskTexture).toHaveBeenLastCalledWith([mask], 960, 540, expect.anything());

    act(() => { vi.advanceTimersByTime(MASK_TEXTURE_SWITCH_REFINE_MS + 50); });
    expect(mocks.generateMaskTexture).toHaveBeenCalledTimes(2);
    expect(mocks.generateMaskTexture).toHaveBeenLastCalledWith([mask], 3840, 2160, expect.anything());
  });
});
