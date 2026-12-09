// Every switch of the preview overlay menu must really hide and show its overlay. PROBES is a full
// record over the catalog, so a new switch does not compile without a check of what it draws.
import { readFileSync } from 'node:fs';
import { createRef, type ComponentProps } from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Overlays the canvas mounts or leaves out as a whole: a marker shows that they are there.
const marker = vi.hoisted(() => (name: string) => () => <div data-testid={name} />);
vi.mock('../../src/components/preview/colorWindowOverlay/ColorWindowOverlay', () => ({ ColorWindowOverlay: marker('color-window') }));
vi.mock('../../src/components/preview/colorReference/ColorReferenceOverlay', () => ({ ColorReferenceOverlay: marker('color-reference') }));
vi.mock('../../src/components/preview/PreciseFaceOverlay', () => ({ PreciseFaceOverlay: marker('precise-face') }));
vi.mock('../../src/components/preview/FaceAnalysisOverlay', () => ({ FaceAnalysisOverlay: marker('face-analysis') }));
vi.mock('../../src/components/preview/flock/FlockGuidanceOverlay', () => ({ FlockGuidanceOverlay: marker('flock') }));
vi.mock('../../src/services/flock/flockEffect', async (original) => ({
  ...await original<typeof import('../../src/services/flock/flockEffect')>(), rendersFlock: () => true,
}));
vi.mock('../../src/components/preview/PerspectiveGuidePreviewHost', () => ({ PerspectiveGuidePreviewHost: () => null }));
vi.mock('../../src/components/preview/NativeLiveInputPreview', () => ({ NativeLiveInputPreview: () => null }));
vi.mock('../../src/components/preview/CaptionWordPreviewEditor', () => ({ CaptionWordPreviewEditor: () => null }));
vi.mock('../../src/components/preview/storyboard/StoryboardAnimaticPreviewOverlay', () => ({ StoryboardAnimaticPreviewOverlay: () => null }));

// The shared test setup replaces the media store with a stub without state; these overlays read it.
vi.mock('../../src/stores/mediaStore', async () => {
  const { create } = await import('zustand');
  return { useMediaStore: create(() => ({ activeCompositionId: null, compositions: [], files: [] })) };
});

import { PreviewCanvasMount } from '../../src/components/preview/PreviewCanvasMount';
import { SceneObjectOverlay } from '../../src/components/preview/SceneObjectOverlay';
import { useLayerDrag } from '../../src/components/preview/useLayerDrag';
import { usePreviewOverlayVisibility } from '../../src/components/preview/overlayMenu/usePreviewOverlayVisibility';
import { setPtRegionDrawing } from '../../src/components/preview/PathTraceRegionOverlay';
import { rotoPreview } from '../../src/services/roto/rotoPreview';
import { RotoSession } from '../../src/services/roto/RotoSession';
import { PREVIEW_OVERLAY_ITEMS, type PreviewOverlayFlags, type PreviewOverlayId } from '../../src/services/previewOverlayCatalog';
import { useEngineStore } from '../../src/stores/engineStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { usePreviewOverlayStore } from '../../src/stores/previewOverlayStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { useTrackingEditorStore } from '../../src/stores/trackingEditorStore';
import { DEFAULT_LIGHT_CLIP_SETTINGS } from '../../src/types/light';
import type { Layer } from '../../src/types/layers';
import type { TimelineClip } from '../../src/types/timeline';
import { createMockClip, createMockTrack, createMockTransform } from '../helpers/mockData';

type MountProps = ComponentProps<typeof PreviewCanvasMount>;
type Probe = (overlays: PreviewOverlayFlags) => boolean;

const SIZE = { width: 400, height: 400 };
const PICTURE = { x: 0, y: 0, ...SIZE };
const noop = () => undefined;

const allOn = Object.fromEntries(PREVIEW_OVERLAY_ITEMS.map((item) => [item.id, true])) as Record<PreviewOverlayId, boolean>;
const without = (id: PreviewOverlayId): PreviewOverlayFlags => ({ ...allOn, [id]: false });

/** On screen: in the document and not hidden by the overlay stylesheet. */
function shown(selector: string): boolean {
  return [...document.querySelectorAll(selector)].some((element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.opacity === '0') return false;
    }
    return true;
  });
}

function scenarioClip(source: Record<string, unknown>, overrides: Partial<TimelineClip> = {}): TimelineClip {
  return createMockClip({
    id: String(source.type), name: `Clip ${String(source.type)}`, trackId: 'video-1', startTime: 0, duration: 10, is3D: true,
    source: source as unknown as TimelineClip['source'], ...overrides,
  });
}

const mask = {
  id: 'mask', name: 'Mask', closed: true, visible: true, enabled: true, opacity: 1, feather: 0, featherQuality: 50, inverted: false,
  mode: 'add', expanded: true, position: { x: 0, y: 0 }, outlineColor: '#2997E5',
  vertices: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8]].map(([x, y], index) => ({
    id: `v${index}`, x, y, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 },
  })),
};
const track = createMockTrack({ id: 'video-1', type: 'video', visible: true });
const flatClip = scenarioClip({ type: 'video' }, {
  id: 'flat', name: 'Flat', is3D: false, masks: [mask] as unknown as TimelineClip['masks'],
  analysis: { faceAnalysis: {} } as unknown as TimelineClip['analysis'],
  planarTracks: [{ id: 'track', fps: 25, samples: [{ time: 0, duration: 10, quad: mask.vertices.concat(mask.vertices[0]) }] }] as unknown as TimelineClip['planarTracks'],
});
const composition = {
  id: 'comp', name: 'Opening', type: 'composition', width: 400, height: 400, frameRate: 25, duration: 10,
  renderSettings: { engine: 'path-traced', region: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
};

function mountCanvas(overlays: PreviewOverlayFlags, overrides: Partial<MountProps> = {}) {
  const point = { x: 100, y: 100, time: 0 };
  const props = {
    activeSplatLoadProgress: null, canvasInContainer: PICTURE, canvasRef: createRef(), canvasSize: SIZE, canvasWrapperRef: createRef(),
    clips: [flatClip], containerSize: SIZE, displayedComp: composition, displayedCompId: 'comp', effectiveResolution: SIZE,
    exportPreviewCanvasRef: createRef(), exportPreviewDisplaySize: SIZE, getCursorForHandle: () => 'default',
    isEditableSource: true, isEngineReady: true, isExporting: false, layerTransformMode: true, liveFeedbackCompositionId: null,
    maskEditMode: 'none', maskPanelActive: false, overlays, overlayRef: createRef(), previewQuality: 1, qualityDropdownRef: createRef(),
    selectedClip: flatClip, sourceMonitorActive: false, tracks: [track], viewTransform: {}, viewZoom: 1, worldGridPlane: 'xz',
    motionPathOverlayProps: {
      visible: true, samples: [point, { ...point, x: 200 }], nodes: [{ ...point, id: 'node' }], onNodePointerDown: noop,
      handles: [{ ...point, id: 'handle', nodeId: 'node', direction: 'out', nodeX: 100, nodeY: 100 }],
      onionPositions: [{ ...point, direction: 'next', frameOffset: 1 }],
    },
    motionNullViewportOverlayProps: {
      diagnostics: [],
      controller: {
        clipId: 'null', accessibility: {}, gesture: { pointer: { cursor: 'grab' } },
        handle: {
          render: true, interactive: true, hitRadiusScreenPixels: 12,
          geometry: {
            center: point, xAxis: { from: point, to: point }, yAxis: { from: point, to: point }, rotation: { from: point, to: point },
          },
        },
      },
    },
    ...overrides,
  } as unknown as MountProps;
  return render(<PreviewCanvasMount {...props} />);
}

const canvasShows = (selector: string, overrides?: Partial<MountProps>): Probe => (overlays) => {
  mountCanvas(overlays, overrides);
  return shown(selector);
};
const masksShow = (selector: string): Probe => (overlays) => {
  useTimelineStore.setState({ maskEditMode: 'editing', activeMaskId: 'mask' });
  return canvasShows(selector, { maskEditMode: 'editing', maskPanelActive: true })(overlays);
};

const cameraClip = scenarioClip({ type: 'camera', cameraSettings: { fov: 50, near: 0.1, far: 1000 } });
const sceneClips = [
  scenarioClip({ type: 'model' }), scenarioClip({ type: 'image' }), scenarioClip({ type: 'gaussian-splat' }),
  scenarioClip({ type: 'splat-effector' }), scenarioClip({ type: 'motion-null' }),
  scenarioClip({ type: 'light', lightSettings: DEFAULT_LIGHT_CLIP_SETTINGS }),
];

const sceneShows = (selector: string, options: { plane?: 'xy' | 'xz'; selected?: string } = {}): Probe => (overlays) => {
  useTimelineStore.setState({ clips: [...sceneClips, cameraClip] });
  render(
    <SceneObjectOverlay
      canvasSize={SIZE} clips={sceneClips} compositionId="comp" enabled overlays={overlays} selectClip={noop}
      editCameraClip={cameraClip}
      editCameraTransform={createMockTransform({ position: { x: 0.5, y: 0, z: 0 } })}
      previewCameraOverride={{
        position: { x: 3, y: 2, z: 4 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fov: 50, near: 0.1, far: 1000, applyDefaultDistance: false,
      }}
      sceneNavClipId={null} selectedClipId={options.selected ?? null} toolbarPortalTarget={document.body} tracks={[track]} viewport={SIZE}
      worldGridPlane={options.plane ?? 'xz'}
    />,
  );
  return shown(selector);
};

/** What the edit canvas paints: the selected layer sits at 100, the other one at 300. */
function paintLayers(overlays: PreviewOverlayFlags): string[] {
  const painted: string[] = [];
  let at = { x: 0, y: 0 }, closed = false;
  const context = new Proxy({ strokeStyle: '' } as Record<string, unknown>, {
    get: (target, key: string) => {
      if (key === 'beginPath') return () => { closed = false; };
      if (key === 'closePath') return () => { closed = true; };
      if (key === 'moveTo' || key === 'lineTo') return (x: number, y: number) => { at = { x, y }; };
      if (key === 'stroke') return () => painted.push(`${closed ? 'frame' : 'line'}:${at.x < 200 ? 'selected' : 'other'}`);
      if (key === 'fillText') return () => painted.push('name');
      if (key === 'fill') return () => painted.push('handle');
      if (key === 'fillRect') return (_x: number, _y: number, width: number) => { if (width < 20) painted.push('handle'); };
      return key in target ? target[key] : noop;
    },
    set: (target, key: string, value) => { target[key] = value; return true; },
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 400;
  canvas.getContext = (() => context) as unknown as HTMLCanvasElement['getContext'];
  const layers = ['selected', 'other'].map((id) => ({ id, name: id, visible: true, source: { type: 'solid' }, scale: { x: 1, y: 1 } })) as unknown as Layer[];
  const options = {
    editMode: true, overlayRef: { current: canvas }, canvasSize: SIZE, canvasInContainer: PICTURE, viewZoom: 1, layers, clips: [], tracks: [],
    selectedLayerId: 'selected', selectedClipId: null, overlays,
    calculateLayerBounds: (layer: Layer) => {
      const x = layer.id === 'selected' ? 100 : 300;
      const corners = { tl: { x: x - 40, y: 60 }, tr: { x: x + 40, y: 60 }, br: { x: x + 40, y: 140 }, bl: { x: x - 40, y: 140 } };
      return { x, y: 100, width: 80, height: 80, rotation: 0, corners, center: { x, y: 100 } };
    },
  } as unknown as Parameters<typeof useLayerDrag>[0];
  renderHook(() => useLayerDrag(options));
  return painted;
}
const layersShow = (mark: string): Probe => (overlays) => paintLayers(overlays).includes(mark);

function visibility(overrides: Partial<Parameters<typeof usePreviewOverlayVisibility>[0]> = {}) {
  return {
    enabled: true, rulersBlockedBy: null, showRulers: true, showsSharedPicture: false, showTransparencyGrid: true,
    toggleRulers: vi.fn(), toggleTransparency: vi.fn(),
    input: {
      editCameraModeActive: false, editMode: true, isPlaying: false, maskPanelActive: false, sceneNavEnabled: false, textClipEditMode: false,
    },
    ...overrides,
  };
}
const panelShows = (id: 'rulers' | 'transparency'): Probe => (overlays) => {
  usePreviewOverlayStore.getState().setOverlay('edit', id, overlays[id]);
  const { result } = renderHook(() => usePreviewOverlayVisibility(visibility()));
  return id === 'rulers' ? result.current.rulersVisible : result.current.transparencyVisible;
};

const PROBES: Record<PreviewOverlayId, Probe> = {
  floorGrid: sceneShows('.preview-scene-world-grid-line.minor'),
  axisX: sceneShows('.preview-scene-world-grid-line.axis-x'),
  axisY: sceneShows('.preview-scene-world-grid-line.axis-y', { plane: 'xy' }),
  axisZ: sceneShows('.preview-scene-world-grid-line.axis-z'),
  uprightAxis: sceneShows('.preview-scene-world-grid-line.axis-y'),
  worldOrigin: sceneShows('.preview-scene-world-origin'),
  gizmo: sceneShows('.preview-scene-gizmo-toolbar', { selected: 'model' }),
  orbitTarget: (overlays) => {
    useEngineStore.setState({ sceneNavOrbitTarget: { clipId: 'model', pivot: { x: 0, y: 0, z: 0 } } });
    return sceneShows('.preview-scene-object-handle.orbit-target')(overlays);
  },
  models: sceneShows('.category-model'),
  planes: sceneShows('.category-plane'),
  splats: sceneShows('.category-splat'),
  effectors: sceneShows('.category-effector'),
  nulls: sceneShows('.category-null'),
  lights: sceneShows('.category-light'),
  lightShapes: sceneShows('.preview-scene-light-shape'),
  cameras: sceneShows('.preview-camera-wireframe-line.role-body'),
  cameraFrustum: sceneShows('.preview-camera-wireframe-line.role-frustum'),
  cameraDirection: sceneShows('.preview-camera-wireframe-line.role-direction'),
  names: sceneShows('.preview-scene-name'),
  origins: sceneShows('.preview-scene-origin'),
  selectedFrame: layersShow('frame:selected'),
  otherFrames: layersShow('frame:other'),
  layerHandles: layersShow('handle'),
  layerCenter: layersShow('line:selected'),
  layerNames: layersShow('name'),
  motionPath: canvasShows('[data-motion-path-overlay]'),
  motionPathHandles: canvasShows('[data-motion-path-handle-id]'),
  motionPathGhosts: canvasShows('[data-motion-path-overlay] circle[fill="#ffad4d"]'),
  nullHandle: canvasShows('[data-motion-null-viewport-overlay]'),
  rulers: panelShows('rulers'),
  transparency: panelShows('transparency'),
  actionSafe: canvasShows('.preview-frame-action-safe'),
  titleSafe: canvasShows('.preview-frame-title-safe'),
  thirds: canvasShows('.preview-frame-thirds'),
  centerCross: canvasShows('.preview-frame-center'),
  canvasBorder: canvasShows('.preview-frame-border'),
  maskOutlines: masksShow('.mask-outline, .mask-edge'),
  maskPoints: masksShow('.mask-vertex-group, .mask-handle-group, .mask-rotation-control, .mask-transform-bounds'),
  colorWindows: canvasShows('[data-testid="color-window"]'),
  colorReference: canvasShows('[data-testid="color-reference"]'),
  tracking: (overlays) => {
    useTrackingEditorStore.getState().setEditor({ active: true, clipId: 'flat', trackId: 'track', tool: 'inspect', view: 'video' });
    return canvasShows('.tracking-preview-layer')(overlays);
  },
  roto: (overlays) => {
    const session = new RotoSession('', undefined, 0, 10);
    rotoPreview.show(rotoOwner, {
      clipId: 'flat', compositionId: 'comp', session, busy: false, label: 1, points: [], edges: { offset: 0, softness: 0 }, onPoint: noop,
    });
    const drawn = canvasShows('.roto-main-mask, .roto-main-input circle, .roto-main-hint')(overlays);
    // Clicks keep selecting while the colors are hidden.
    expect(shown('.roto-main-input')).toBe(true);
    return drawn;
  },
  sam2: canvasShows('.sam2-overlay-canvas', { sam2Active: true }),
  faces: canvasShows('[data-testid="precise-face"], [data-testid="face-analysis"]'),
  flockGuides: canvasShows('[data-testid="flock"]'),
  renderRegion: canvasShows('.pt-region-rect'),
  infoText: canvasShows('.preview-info-text'),
  hints: canvasShows('.preview-edit-hint'),
  stats: canvasShows('.preview-top-right-overlays'),
  loading: canvasShows('.preview-playback-waiter-overlay, .preview-splat-progress-overlay', {
    showPlaybackWaiter: true, activeSplatLoadProgress: { phase: 'fetching', percent: 0.5, fileName: 'a.splat' } as MountProps['activeSplatLoadProgress'],
  }),
};

const rotoOwner = {};
let stylesheet: HTMLStyleElement;

beforeEach(() => {
  stylesheet = document.head.appendChild(document.createElement('style'));
  stylesheet.textContent = readFileSync('src/components/preview/overlayMenu/PreviewFrameGuides.css', 'utf8');
  usePreviewOverlayStore.getState().resetOverlays();
  useMediaStore.setState({ activeCompositionId: 'comp', compositions: [composition] as never, files: [] });
  useTimelineStore.setState({
    clips: [flatClip], tracks: [track], clipKeyframes: new Map(), playheadPosition: 1, isPlaying: false, selectedClipIds: new Set(['flat']),
    layers: [{ id: 'layer', name: 'Flat', sourceClipId: 'flat', visible: true, source: { type: 'video', intrinsicWidth: 400, intrinsicHeight: 400 },
      position: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1 }, rotation: 0 }] as never,
  });
});
afterEach(() => {
  cleanup();
  stylesheet.remove();
  rotoPreview.clear(rotoOwner);
  useTrackingEditorStore.getState().setEditor({ active: false, tool: 'inspect' });
  useEngineStore.setState({ sceneNavOrbitTarget: null });
  setPtRegionDrawing(false);
  vi.useRealTimers();
});

describe('preview overlay switches', () => {
  it.each(PREVIEW_OVERLAY_ITEMS.map((item) => item.id))('%s draws when on and draws nothing when off', (id) => {
    expect(PROBES[id](allOn)).toBe(true);
    cleanup();
    expect(PROBES[id](without(id))).toBe(false);
  });

  it('keeps a mask, a track and an error visible while they are needed', () => {
    const off = Object.fromEntries(Object.keys(allOn).map((id) => [id, false])) as unknown as PreviewOverlayFlags;
    useTimelineStore.setState({ maskEditMode: 'drawingPen', activeMaskId: 'mask' });
    useTrackingEditorStore.getState().setEditor({ active: true, clipId: 'flat', trackId: 'track', tool: 'surface', view: 'video' });
    mountCanvas(off, {
      maskEditMode: 'drawingPen', maskPanelActive: true,
      activeSplatLoadProgress: { phase: 'error', percent: 0, fileName: 'a.splat' } as MountProps['activeSplatLoadProgress'],
    });
    expect(shown('.mask-outline')).toBe(true);
    expect(shown('.tracking-preview-layer')).toBe(true);
    expect(shown('.preview-splat-progress-overlay.error')).toBe(true);
  });
});

describe('preview without a GPU', () => {
  it('leaves the Reload button of the failure notice clickable', () => {
    // The edit-mode overlay canvas lies above the notice; while the engine failed it must not exist.
    mountCanvas(allOn, { engineInitFailed: true, engineInitError: 'The GPU was reset.' });
    expect(document.querySelector('.preview-overlay-fullscreen')).toBeNull();
    expect(document.querySelector('.preview-webgpu-failure-reload')).not.toBeNull();
  });
});

describe('two previews of the main picture', () => {
  const gizmoPreview = (enabled: boolean) => renderHook(
    (props: { enabled: boolean }) => usePreviewOverlayVisibility(visibility({ enabled: props.enabled, showsSharedPicture: true })),
    { initialProps: { enabled } },
  );
  const engineDrawsGizmo = () => useEngineStore.getState().sceneGizmoVisible;

  it('keeps the gizmo in one preview while the other hides it', () => {
    const first = gizmoPreview(true);
    const second = gizmoPreview(false);
    expect(engineDrawsGizmo()).toBe(true);
    expect([first.result.current.needsOwnPicture, second.result.current.needsOwnPicture]).toEqual([false, true]);
    first.rerender({ enabled: false });
    expect(engineDrawsGizmo()).toBe(false);
    expect(second.result.current.needsOwnPicture).toBe(false);
    first.unmount();
    second.unmount();
    expect(engineDrawsGizmo()).toBe(true);
  });
});

describe('ruler shortcut', () => {
  it('explains hidden rulers while all overlays are off and keeps the setting', () => {
    vi.useFakeTimers();
    const options = visibility({ enabled: false, showRulers: false });
    const { result } = renderHook(() => usePreviewOverlayVisibility(options));
    act(() => result.current.toggleVisibleRulers());
    expect(result.current.rulersNotice).toContain('Turn overlays on');
    expect(options.toggleRulers).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(6000); });
    expect(result.current.rulersNotice).toBeNull();
  });

  it('switches rulers and says why a 3D camera view does not show them', () => {
    const options = visibility({ rulersBlockedBy: 'camera', showRulers: false });
    const { result } = renderHook(() => usePreviewOverlayVisibility(options));
    act(() => result.current.toggleVisibleRulers());
    expect(options.toggleRulers).toHaveBeenCalledOnce();
    expect(result.current.rulersNotice).toContain('3D camera view');
  });
});
