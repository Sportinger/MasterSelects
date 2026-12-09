import { act, cleanup, createEvent, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimelineTrack } from '../../src/components/timeline/TimelineTrack';
import type { TimelineTrackProps } from '../../src/components/timeline/types';
import { markSelectedClipRegion } from '../../src/components/timeline/utils/markSelectedClipRegion';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockClip, createMockTrack } from '../helpers/mockData';

const initial = useTimelineStore.getState();
const store = () => useTimelineStore.getState();

/** One row with a clip from 2 s to 6 s at 100 px per second; the row starts at x = 0. */
function Row({
  onClipMouseDown,
  onClipDoubleClick,
}: Pick<TimelineTrackProps, 'onClipMouseDown' | 'onClipDoubleClick'>) {
  const state = useTimelineStore();
  return (
    <TimelineTrack
      {...({
        track: state.tracks[0],
        clips: state.clips,
        isDimmed: false,
        isExpanded: false,
        baseHeight: 100,
        dynamicHeight: 100,
        selectedClipIds: state.selectedClipIds,
        selectedKeyframeIds: new Set(),
        activeTimelineToolId: state.activeTimelineToolId,
        waveformsEnabled: true,
        audioDisplayMode: state.audioDisplayMode,
        clipDrag: null,
        clipDragPreview: null,
        clipTrim: null,
        clipFade: null,
        clipContextMenu: null,
        audioRegionSelection: state.audioRegionSelection,
        audioRegionGainPreview: state.audioRegionGainPreview,
        audioSpectralRegionSelection: state.audioSpectralRegionSelection,
        videoBakeRegionSelection: state.videoBakeRegionSelection,
        clipStemSeparationJobs: {},
        externalDrag: null,
        zoom: 100,
        scrollX: 0,
        clipKeyframes: new Map(),
        expandedCurveProperties: new Map(),
        timeToPixel: (time: number) => time * 100,
        pixelToTime: (pixel: number) => pixel / 100,
        onClipMouseDown,
        onClipDoubleClick,
      } as unknown as TimelineTrackProps)}
    />
  );
}

function show(kind: 'audio' | 'video', view: Partial<ReturnType<typeof store>>, clip = {}) {
  const track = createMockTrack({ id: 't', type: kind });
  const source = { type: kind, mediaFileId: 'm', naturalDuration: 4 };
  act(() => {
    useTimelineStore.setState({
      tracks: [track],
      clips: [
        createMockClip({
          id: 'c',
          trackId: 't',
          name: kind === 'audio' ? 'voice.wav' : 'shot.mp4',
          startTime: 2,
          duration: 4,
          inPoint: 0,
          outPoint: 4,
          source: source as never,
          ...clip,
        }),
      ],
      ...view,
    });
  });
  const onClipMouseDown = vi.fn();
  const onClipDoubleClick = vi.fn();
  const { container } = render(<Row onClipMouseDown={onClipMouseDown} onClipDoubleClick={onClipDoubleClick} />);
  const row = container.querySelector<HTMLElement>('.track-clip-row')!;
  row.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 100);
  return { container, row, onClipMouseDown, onClipDoubleClick };
}

/** What a browser sends for a drag: pointer events, plus mouse events unless they were cancelled. */
function drag(target: Element, from: number[], to: number[], init: PointerEventInit = { ctrlKey: true }) {
  const at = ([clientX, clientY = 50]: number[]) => ({
    button: 0,
    pointerId: 1,
    pointerType: 'mouse',
    clientX,
    clientY,
    ...init,
  });
  const down = createEvent.pointerDown(target, at(from));
  fireEvent(target, down);
  if (!down.defaultPrevented) fireEvent.mouseDown(target, at(from));
  fireEvent.pointerMove(target, at(to));
  fireEvent.pointerUp(target, at(to));
}

const AUDIO = { trackFocusMode: 'audio', audioFocusMode: true, audioDisplayMode: 'detailed' } as const;
const SPECTRAL = { ...AUDIO, audioDisplayMode: 'spectral' } as const;
const VIDEO = { trackFocusMode: 'video', audioFocusMode: false } as const;

beforeEach(() => {
  useMediaStore.setState({ files: [] });
  useTimelineStore.setState({
    activeTimelineToolId: 'select',
    audioRegionSelection: null,
    audioSpectralRegionSelection: null,
    videoBakeRegionSelection: null,
    selectedClipIds: new Set(),
    inPoint: null,
    outPoint: null,
  });
});
afterEach(() => {
  cleanup();
  useTimelineStore.setState(initial);
});

describe('marking a region in a clip on the track row', () => {
  it.each(['mouse', 'pen', 'touch'])('marks sound with Ctrl and a %s drag, without moving the clip', pointerType => {
    const { container, row, onClipMouseDown } = show('audio', AUDIO);
    drag(row, [300], [500], { ctrlKey: true, pointerType });
    expect(store().audioRegionSelection).toMatchObject({
      clipId: 'c',
      startTime: 3,
      endTime: 5,
      sourceInPoint: 1,
      sourceOutPoint: 3,
    });
    expect(container.querySelector('.clip-audio-region-selection')).not.toBeNull();
    expect(onClipMouseDown).not.toHaveBeenCalled();
  });

  it('leaves a drag without Ctrl to the clip', () => {
    const { row, onClipMouseDown } = show('audio', AUDIO);
    drag(row, [300], [500], {});
    expect(store().audioRegionSelection).toBeNull();
    expect(onClipMouseDown).toHaveBeenCalledOnce();
  });

  it('marks nothing on a locked track or outside Audio Focus', () => {
    const { row } = show('audio', { ...AUDIO, trackFocusMode: 'balanced' });
    drag(row, [300], [500]);
    expect(store().audioRegionSelection).toBeNull();
    act(() => useTimelineStore.setState({ ...AUDIO, tracks: [{ ...store().tracks[0], locked: true }] }));
    drag(row, [300], [500]);
    expect(store().audioRegionSelection).toBeNull();
  });

  it('marks the whole sound clip with a double-click; a press beside it or Escape drops the mark', () => {
    const { row, onClipDoubleClick } = show('audio', AUDIO);
    fireEvent.doubleClick(row, { button: 0, clientX: 400, clientY: 50 });
    expect(store().audioRegionSelection).toMatchObject({ startTime: 2, endTime: 6 });
    expect(onClipDoubleClick).not.toHaveBeenCalled();
    fireEvent.pointerDown(row, { button: 0, clientX: 800, clientY: 50, pointerType: 'mouse' });
    expect(store().audioRegionSelection).toBeNull();
    fireEvent.doubleClick(row, { button: 0, clientX: 400, clientY: 50 });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(store().audioRegionSelection).toBeNull();
  });

  it('moves and resizes the marked sound by pointer and arrow keys', () => {
    const { container, row } = show('audio', AUDIO);
    drag(row, [300], [400]);
    const region = () => container.querySelector('.clip-audio-region-selection')!;
    drag(region(), [350], [450], { pointerType: 'touch' });
    expect(store().audioRegionSelection).toMatchObject({ startTime: 4, endTime: 5 });
    fireEvent.keyDown(region(), { key: 'ArrowRight' });
    expect(store().audioRegionSelection?.startTime).toBeCloseTo(4.04);
    fireEvent.keyDown(region(), { key: 'ArrowRight', shiftKey: true });
    expect(store().audioRegionSelection?.startTime).toBeCloseTo(4.04);
    expect(store().audioRegionSelection?.endTime).toBeCloseTo(5.08);
  });

  it('marks time and frequency in the spectrogram, with Shift as a brush', () => {
    const { row } = show('audio', SPECTRAL);
    drag(row, [300, 20], [500, 80]);
    expect(store().audioSpectralRegionSelection).toMatchObject({
      startTime: 3,
      endTime: 5,
      selectionMode: 'rectangle',
    });
    drag(row, [400, 50], [400, 50], { ctrlKey: true, shiftKey: true });
    expect(store().audioSpectralRegionSelection).toMatchObject({ selectionMode: 'brush' });
  });

  it('adds a bake region to a picture clip by drag and by double-click, the whole clip only once', () => {
    const { row } = show('video', VIDEO);
    drag(row, [300], [500]);
    expect(store().clips[0].videoState?.bakeRegions).toMatchObject([{ startTime: 3, endTime: 5 }]);
    expect(store().videoBakeRegionSelection).toBeNull();
    fireEvent.doubleClick(row, { button: 0, clientX: 400, clientY: 50 });
    fireEvent.doubleClick(row, { button: 0, clientX: 400, clientY: 50 });
    expect(store().clips[0].videoState?.bakeRegions).toHaveLength(2);
  });

  it('still opens a composition clip on double-click in Video Focus', () => {
    const { row, onClipDoubleClick } = show('video', VIDEO, { isComposition: true, compositionId: 'inner' });
    fireEvent.doubleClick(row, { button: 0, clientX: 400, clientY: 50 });
    expect(onClipDoubleClick).toHaveBeenCalledOnce();
    expect(store().clips[0].videoState?.bakeRegions ?? []).toHaveLength(0);
  });

  it('Escape during the drag cancels it', () => {
    const { row } = show('video', VIDEO);
    fireEvent.pointerDown(row, {
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
      ctrlKey: true,
      clientX: 300,
      clientY: 50,
    });
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 500, clientY: 50 });
    expect(store().videoBakeRegionSelection).toMatchObject({ startTime: 3, endTime: 5 });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.pointerUp(row, { pointerId: 1, clientX: 500, clientY: 50 });
    expect(store().videoBakeRegionSelection).toBeNull();
    expect(store().clips[0].videoState?.bakeRegions ?? []).toHaveLength(0);
  });

  it('shows the marks of sound edits without a marked region; a click marks the piece again', () => {
    const editStack = [
      { id: 'e', type: 'gain', enabled: true, params: { gainDb: -6 }, timeRange: { start: 1, end: 2 } },
    ];
    const { container } = show('audio', { ...AUDIO, showAudioRegionEditMarkers: true }, { audioState: { editStack } });
    fireEvent.mouseDown(container.querySelector('.clip-audio-edit-operation-overlay')!, { button: 0 });
    expect(store().audioRegionSelection).toMatchObject({ startTime: 3, endTime: 4 });
  });

  it('marks the selected clip by command, limited to In and Out', () => {
    show('audio', { ...AUDIO, selectedClipIds: new Set(['c']), inPoint: 3, outPoint: 9 });
    act(() => void markSelectedClipRegion(store()));
    expect(store().audioRegionSelection).toMatchObject({ startTime: 3, endTime: 6 });
  });
});
