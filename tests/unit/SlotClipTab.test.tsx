import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SlotClipTab } from '../../src/components/panels/properties/SlotClipTab';
import { layerPlaybackManager } from '../../src/services/layerPlaybackManager';
import { useMediaStore } from '../../src/stores/mediaStore';
import type { Composition, SlotClipSettings } from '../../src/stores/mediaStore';
import type { ClipTransform } from '../../src/types';

vi.mock('../../src/services/layerPlaybackManager', () => ({
  layerPlaybackManager: {
    activateLayer: vi.fn(),
    pauseLayer: vi.fn(),
    stopLayer: vi.fn(),
    getLayerPlaybackInfo: vi.fn(() => null),
    getLayerTransition: vi.fn(() => null),
  },
}));

vi.mock('../../src/stores/mediaStore', () => ({
  useMediaStore: Object.assign(vi.fn(), {
    getState: vi.fn(),
  }),
}));

type MockFn = ReturnType<typeof vi.fn>;

type MockMediaState = {
  slotClipSettings: Record<string, SlotClipSettings>;
  activeLayerSlots: Record<number, string | null>;
  updateSlotClipSettings: MockFn;
  activateOnLayer: MockFn;
};

const mockedUseMediaStore = useMediaStore as unknown as MockFn & {
  getState: MockFn;
};
const mockedLayerPlaybackManager = layerPlaybackManager as unknown as {
  activateLayer: MockFn;
  pauseLayer: MockFn;
  stopLayer: MockFn;
  getLayerPlaybackInfo: MockFn;
  getLayerTransition: MockFn;
};

function createTransform(): ClipTransform {
  return {
    position: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: { x: 0, y: 0, z: 0 },
    opacity: 1,
    blendMode: 'normal',
  };
}

function createComposition(): Composition {
  return {
    id: 'comp-1',
    name: 'Slot Comp',
    type: 'composition',
    parentId: null,
    createdAt: 1,
    width: 1920,
    height: 1080,
    frameRate: 30,
    duration: 60,
    backgroundColor: '#000000',
    timelineData: {
      tracks: [
        { id: 'v1', name: 'Video 1', type: 'video', height: 80, muted: false, visible: true, solo: false },
        { id: 'a1', name: 'Audio 1', type: 'audio', height: 60, muted: false, visible: true, solo: false },
      ],
      clips: [
        {
          id: 'clip-v',
          trackId: 'v1',
          name: 'Intro Video',
          mediaFileId: 'file-v',
          startTime: 5,
          duration: 20,
          inPoint: 0,
          outPoint: 20,
          sourceType: 'video',
          transform: createTransform(),
          effects: [],
        },
        {
          id: 'clip-a',
          trackId: 'a1',
          name: 'Intro Audio',
          mediaFileId: 'file-a',
          startTime: 5,
          duration: 20,
          inPoint: 0,
          outPoint: 20,
          sourceType: 'audio',
          transform: createTransform(),
          effects: [],
        },
      ],
      playheadPosition: 17,
      duration: 60,
      zoom: 50,
      scrollX: 0,
      inPoint: null,
      outPoint: null,
      loopPlayback: false,
    },
  };
}

describe('SlotClipTab', () => {
  let mediaState: MockMediaState;

  beforeEach(() => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    mockedLayerPlaybackManager.activateLayer.mockClear();
    mockedLayerPlaybackManager.pauseLayer.mockClear();
    mockedLayerPlaybackManager.stopLayer.mockClear();
    mockedLayerPlaybackManager.getLayerPlaybackInfo.mockReturnValue(null);
    mockedLayerPlaybackManager.getLayerTransition.mockReturnValue(null);

    mediaState = {
      slotClipSettings: {
        'comp-1': {
          trimIn: 10,
          trimOut: 30,
          endBehavior: 'loop',
        },
      },
      activeLayerSlots: {},
      updateSlotClipSettings: vi.fn(),
      activateOnLayer: vi.fn(),
    };

    mockedUseMediaStore.mockImplementation((selector: (state: MockMediaState) => unknown) => selector(mediaState));
    mockedUseMediaStore.getState.mockImplementation(() => mediaState);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a track-aware slot timeline with the configured range', () => {
    const { container } = render(<SlotClipTab composition={createComposition()} slotIndex={0} />);

    expect(screen.getByText('Range')).toBeInTheDocument();
    expect(screen.getByText('Slot Comp')).toBeInTheDocument();
    expect(screen.getByText('A1')).toBeInTheDocument();
    expect(screen.getByText('Current')).toBeInTheDocument();
    expect(screen.getByText('In')).toBeInTheDocument();
    expect(screen.getByText('Out')).toBeInTheDocument();
    expect(screen.getByText('Length')).toBeInTheDocument();
    expect(container.querySelectorAll('.slot-clip-clip')).toHaveLength(2);
    expect(container.querySelector('.slot-clip-range-window')).toHaveStyle({
      left: '16.666666666666664%',
      width: '33.333333333333336%',
    });
  });

  it('shows a running crossfade into the slot over the range', () => {
    const frames: FrameRequestCallback[] = [];
    vi.mocked(window.requestAnimationFrame).mockImplementation((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    (mediaState as MockMediaState & { compositions: Array<{ id: string; name: string }> }).compositions = [
      { id: 'comp-0', name: 'Old Slot' },
    ];
    mediaState.activeLayerSlots = { 0: 'comp-1' };
    mockedLayerPlaybackManager.getLayerTransition.mockReturnValue({
      compositionId: 'comp-1',
      outgoingCompositionIds: ['comp-0'],
      progress: 0.4,
      durationMs: 1000,
      loading: false,
    });

    const { container } = render(<SlotClipTab composition={createComposition()} slotIndex={0} />);
    act(() => {
      frames.splice(0).forEach((callback) => callback(0));
    });

    expect(screen.getByText('Crossfade in')).toBeInTheDocument();
    expect(screen.getByText('from Old Slot')).toBeInTheDocument();
    expect(container.querySelector('.slot-clip-transition-fill')).toHaveStyle({ width: '40%' });
  });

  it('restarts an active slot from its range start', () => {
    mediaState.activeLayerSlots = { 0: 'comp-1' };

    render(<SlotClipTab composition={createComposition()} slotIndex={0} />);
    fireEvent.click(screen.getByText('Restart'));

    expect(mockedLayerPlaybackManager.activateLayer).toHaveBeenCalledWith(
      0,
      'comp-1',
      10,
      { slotIndex: 0 }
    );
  });

  it('activates the layer when launching an inactive slot', () => {
    render(<SlotClipTab composition={createComposition()} slotIndex={0} />);
    fireEvent.click(screen.getByText('Launch'));

    expect(mediaState.activateOnLayer).toHaveBeenCalledWith('comp-1', 0);
    expect(mockedLayerPlaybackManager.activateLayer).toHaveBeenCalledWith(
      0,
      'comp-1',
      10,
      { slotIndex: 0 }
    );
  });
});
