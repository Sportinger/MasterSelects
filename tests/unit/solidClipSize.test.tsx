import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SerializableClip, TimelineClip } from '../../src/types/timeline';
import { createMockTrack } from '../helpers/mockData';
import { useTimelineStore } from '../../src/stores/timeline';
import { captureSnapshot, getHistoryStateView, initHistoryStoreRefs, setHistoryCallbacks,
  useHistoryStore, undo, redo } from '../../src/stores/historyStore';
import { normalizeSolidClipSize } from '../../src/services/timeline/solidClipSize';
import { createTimelineSolidCanvasRuntime } from '../../src/services/timeline/timelineGeneratedCanvasRuntime';
import { rehydrateHistoryGeneratedTimelineRuntimes } from '../../src/services/timeline/historyRuntimeRehydration';
import { createSerializableTimelineState } from '../../src/stores/timeline/serialization/serializableTimelineState';
import { createLoadStateGeneratedClip } from '../../src/stores/timeline/serialization/loadStateGeneratedClipRestore';
import { createRestoredSolidClip } from '../../src/stores/timeline/nestedRestore';
import { convertRuntimeProjectClip } from '../../src/services/project/projectCompositionSerialization';
import { classifyFields } from '../../src/services/project/repository/domains/fieldOwnership';
import { ProjectClipFields } from '../../src/services/project/repository/domains/fieldClassification2';
import { splitNestedDomain } from '../../src/services/project/repository/domains/nestedOwnership';
import { handleCreateSolidClip, handleUpdateSolidClip } from '../../src/services/aiTools/handlers/generatedClips';
import { useMediaStore } from '../../src/stores/mediaStore';
import { SolidClipBar } from '../../src/components/panels/properties/SolidClipBar';

// tests/setup.ts mocks the active composition as 1920×1080.
const PAL = { width: 768, height: 576 };
const videoTrack = createMockTrack({ id: 'v', type: 'video' });
const mediaStore = () => useMediaStore.getState() as unknown as Parameters<typeof createLoadStateGeneratedClip>[0]['mediaStore'];
const solid = (id: string) => useTimelineStore.getState().clips.find(clip => clip.id === id)!;
const canvasSize = (clip: TimelineClip) => ({ width: clip.source!.textCanvas!.width, height: clip.source!.textCanvas!.height });

describe('solid clip size', () => {
  const initialState = useTimelineStore.getState();
  beforeEach(() => {
    initHistoryStoreRefs({
      timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
      media: { getState: () => ({ files: [], compositions: [], folders: [], selectedIds: [],
        expandedFolderIds: [], textItems: [], solidItems: [], mathSceneItems: [], motionShapeItems: [],
        signalAssets: [], signalArtifacts: [], signalGraphs: [], signalOperators: [] }), setState: () => undefined },
      dock: { getState: () => ({ layout: null }) as never, setState: () => undefined },
    });
    setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
    useHistoryStore.setState({ batchId: null, batchLabel: null });
    getHistoryStateView().clearHistory();
    useTimelineStore.setState({ clips: [], tracks: [videoTrack], selectedClipIds: new Set(), layers: [], selectedLayerId: null,
      playheadPosition: 0 });
  });
  afterEach(() => {
    getHistoryStateView().clearHistory();
    useTimelineStore.setState(initialState);
  });

  it('normalizes sizes to whole pixels 1..16384 and treats anything else as composition size', () => {
    expect(normalizeSolidClipSize({ width: 767.6, height: 576.2 })).toEqual(PAL);
    expect(normalizeSolidClipSize({ width: 0, height: 99999 })).toEqual({ width: 1, height: 16384 });
    expect(normalizeSolidClipSize({ width: 768 })).toBeUndefined();
    expect(normalizeSolidClipSize({ width: Number.NaN, height: 576 })).toBeUndefined();
    expect(normalizeSolidClipSize(undefined)).toBeUndefined();
  });

  it('draws the canvas at the own size, else at the composition size', () => {
    expect(createTimelineSolidCanvasRuntime({ color: '#123456', dimensions: { width: 3840, height: 2160 }, size: PAL }))
      .toMatchObject(PAL);
    expect(createTimelineSolidCanvasRuntime({ color: '#123456', dimensions: { width: 3840, height: 2160 } }))
      .toMatchObject({ width: 3840, height: 2160 });
  });

  it('creates, resizes, recolors and resets a solid, and undo restores the size', async () => {
    captureSnapshot('initial');
    const id = useTimelineStore.getState().addSolidClip('v', 0, '#202020', 4, true, PAL)!;
    expect(solid(id).solidSize).toEqual(PAL);
    expect(canvasSize(solid(id))).toEqual(PAL);
    captureSnapshot('Add solid');

    useTimelineStore.getState().updateSolidColor(id, '#ff0000');
    expect(canvasSize(solid(id))).toEqual(PAL);

    useTimelineStore.getState().updateSolidSize(id, { width: 284, height: 213 });
    expect(solid(id).solidSize).toEqual({ width: 284, height: 213 });
    expect(canvasSize(solid(id))).toEqual({ width: 284, height: 213 });
    captureSnapshot('Solid size');

    await undo();
    expect(solid(id).solidSize).toEqual(PAL);
    expect(canvasSize(solid(id))).toEqual(PAL);
    await redo();
    expect(canvasSize(solid(id))).toEqual({ width: 284, height: 213 });

    useTimelineStore.getState().updateSolidSize(id, null);
    expect(solid(id).solidSize).toBeUndefined();
    expect(canvasSize(solid(id))).toEqual({ width: 1920, height: 1080 });
    useTimelineStore.getState().updateSolidSize(id, { width: Number.NaN, height: 5 });
    expect(solid(id).solidSize).toBeUndefined();
  });

  it('keeps a solid without size composition-sized', () => {
    const id = useTimelineStore.getState().addSolidClip('v', 0, '#202020', 4, true)!;
    expect(solid(id).solidSize).toBeUndefined();
    expect(canvasSize(solid(id))).toEqual({ width: 1920, height: 1080 });
  });

  it('round-trips the size through project save, repository ownership and load', async () => {
    const id = useTimelineStore.getState().addSolidClip('v', 0, '#202020', 4, true, PAL)!;
    const clip = solid(id);
    const projectClip = JSON.parse(JSON.stringify(convertRuntimeProjectClip(clip, [])));
    expect(projectClip.solidSize).toEqual(PAL);
    expect(classifyFields(projectClip, ProjectClipFields).content?.solidSize).toEqual(PAL);
    expect(splitNestedDomain(projectClip, 'ProjectClip').content).toMatchObject({ solidSize: PAL });

    const serialized = JSON.parse(JSON.stringify(
      createSerializableTimelineState({ ...useTimelineStore.getState(), clips: [clip] }).clips[0])) as SerializableClip;
    expect(serialized.solidSize).toEqual(PAL);
    const restored = await createLoadStateGeneratedClip({ serializedClip: serialized, mediaStore: mediaStore() });
    expect(restored?.solidSize).toEqual(PAL);
    expect(canvasSize(restored!)).toEqual(PAL);

    const nested = createRestoredSolidClip(serialized, 'nested-copy', { width: 3840, height: 2160 });
    expect(nested?.solidSize).toEqual(PAL);
    expect(canvasSize(nested!)).toEqual(PAL);

    // A solid saved before sizes existed stays composition-sized.
    const legacy = { ...serialized, solidSize: undefined } as SerializableClip;
    const legacyRestored = await createLoadStateGeneratedClip({ serializedClip: legacy, mediaStore: mediaStore() });
    expect(legacyRestored?.solidSize).toBeUndefined();
    expect(canvasSize(legacyRestored!)).toEqual({ width: 1920, height: 1080 });
    expect(canvasSize(createRestoredSolidClip(legacy, 'nested-legacy', { width: 3840, height: 2160 })!))
      .toEqual({ width: 3840, height: 2160 });
  });

  it('rebuilds a reused history canvas whose size no longer fits', () => {
    const own = createTimelineSolidCanvasRuntime({ color: '#000000', size: PAL });
    const compositionSized = createTimelineSolidCanvasRuntime({ color: '#000000', dimensions: { width: 3840, height: 2160 } });
    const base = { id: 's', trackId: 'v', name: 'S', startTime: 0, duration: 1, inPoint: 0, outPoint: 1,
      file: new File([], 's'), transform: initialState.clips[0]?.transform, effects: [], solidColor: '#000000' } as unknown as TimelineClip;
    const dims = { width: 3840, height: 2160 };
    const [toComp] = rehydrateHistoryGeneratedTimelineRuntimes([{ ...base, source: { type: 'solid', textCanvas: own } }], dims);
    expect(canvasSize(toComp)).toEqual(dims);
    const [toOwn] = rehydrateHistoryGeneratedTimelineRuntimes([{ ...base, solidSize: { width: 284, height: 213 },
      source: { type: 'solid', textCanvas: compositionSized } }], dims);
    expect(canvasSize(toOwn)).toEqual({ width: 284, height: 213 });
    const [kept] = rehydrateHistoryGeneratedTimelineRuntimes([{ ...base, source: { type: 'solid', textCanvas: compositionSized } }], dims);
    expect(kept.source?.textCanvas).toBe(compositionSized);
  });

  it('creates and updates sized solids through the AI tools', async () => {
    const created = await handleCreateSolidClip({ trackId: 'v', width: 768, height: 576, color: '#101010' });
    expect(created).toMatchObject({ success: true, data: { width: 768, height: 576, compositionSize: false } });
    const clipId = (created.data as { clipId: string }).clipId;
    expect(canvasSize(solid(clipId))).toEqual(PAL);

    expect(await handleCreateSolidClip({ trackId: 'v', width: 768 })).toMatchObject({ success: false });
    expect(await handleCreateSolidClip({ trackId: 'v', width: 768.5, height: 576 })).toMatchObject({ success: false });

    expect(await handleUpdateSolidClip({ clipId, width: 589, height: 442, color: '#00ff00' }))
      .toMatchObject({ success: true, data: { width: 589, height: 442, color: '#00ff00', compositionSize: false } });
    expect(canvasSize(solid(clipId))).toEqual({ width: 589, height: 442 });
    expect(await handleUpdateSolidClip({ clipId, compositionSize: true }))
      .toMatchObject({ success: true, data: { width: 1920, height: 1080, compositionSize: true } });
    expect(solid(clipId).solidSize).toBeUndefined();
    expect(await handleUpdateSolidClip({ clipId })).toMatchObject({ success: false });
    expect(await handleUpdateSolidClip({ clipId, compositionSize: true, width: 10, height: 10 })).toMatchObject({ success: false });
    expect(await handleUpdateSolidClip({ clipId: 'missing', width: 10, height: 10 })).toMatchObject({ success: false });
  });
});

describe('SolidClipBar', () => {
  afterEach(() => cleanup());

  it('offers composition size and presets, and edits a custom size in pixels', () => {
    const updateSolidSize = vi.fn();
    const originalUpdateSolidSize = useTimelineStore.getState().updateSolidSize;
    useTimelineStore.setState({ updateSolidSize });
    try {
      const { rerender } = render(<SolidClipBar clipId="s" color="#202020" solidSize={undefined} />);
      expect(screen.getByRole('combobox', { name: 'Solid size' }).textContent).toContain('Composition (1920×1080)');
      expect(screen.queryByLabelText('Solid width in pixels')).toBeNull();

      rerender(<SolidClipBar clipId="s" color="#202020" solidSize={{ width: 589, height: 442 }} />);
      expect(screen.getByRole('combobox', { name: 'Solid size' }).textContent).toContain('Custom');
      const width = screen.getByLabelText('Solid width in pixels') as HTMLInputElement;
      expect(width.value).toBe('589');
      fireEvent.change(width, { target: { value: '768' } });
      fireEvent.change(screen.getByLabelText('Solid height in pixels'), { target: { value: '576' } });
      fireEvent.keyDown(screen.getByLabelText('Solid height in pixels'), { key: 'Enter' });
      expect(updateSolidSize).toHaveBeenCalledWith('s', { width: 768, height: 576 });

      fireEvent.click(screen.getByRole('button', { name: 'Reset Size' }));
      expect(updateSolidSize).toHaveBeenLastCalledWith('s', null);
    } finally {
      useTimelineStore.setState({ updateSolidSize: originalUpdateSolidSize });
    }
  });
});
