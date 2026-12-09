import { afterEach, describe, expect, it, vi } from 'vitest';

// A pointer drag is one undo step: after one Ctrl+Z nothing of it may stay (a fade-in left 0.08 s, live
// 2026-12-09). The drags run in the browser's event order: pointerdown, mousedown, then pointermove and
// mousemove per step, pointerup and mouseup at the end; the timeline hooks act in the mouse events.
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');
vi.mock('../../src/stores/mediaStore/init', () => ({ triggerTimelineSave: vi.fn(), establishTimelineCompositionSaveBaseline: vi.fn() }));
vi.mock('../../src/services/project/repository/artifacts/queueSourceIdentity', () => ({ queueSourceIdentity: vi.fn(() => new Promise(() => {})) }));

import { useTimelineStore } from '../../src/stores/timeline';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useHistoryStore, initHistoryStoreRefs, setHistoryCallbacks } from '../../src/stores/historyStore';
import { navigateEditorHistory } from '../../src/services/project/repository/transaction/editorHistory';
import { installEditorGestureEvents } from '../../src/services/project/repository/transaction/editorGestureOwnership';
import { getUnscopedEditorWrites, resetUnscopedEditorWrites } from '../../src/services/project/repository/transaction/editorUnscopedWrites';
import { openRepositoryProject, seedStores } from '../helpers/repositoryUndoProject';
import { renderHook } from '@testing-library/react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { useClipFade } from '../../src/components/timeline/hooks/useClipFade';

if (typeof globalThis.PointerEvent === 'undefined') {
  // jsdom has no PointerEvent; the gesture owner tells pointer and mouse events apart by class.
  globalThis.PointerEvent = class extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; }
  } as unknown as typeof PointerEvent;
}

const initialTimeline = useTimelineStore.getState(), initialMedia = useMediaStore.getState();
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; resetUnscopedEditorWrites(); useTimelineStore.setState(initialTimeline); useMediaStore.setState(initialMedia); useHistoryStore.getState().clearHistory(); });

const T = () => useTimelineStore.getState();
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const fadeKeyframes = () => (T().clipKeyframes.get('v') ?? []).filter(keyframe => keyframe.property === 'opacity');
const fadeDuration = () => Math.max(0, ...fadeKeyframes().filter(keyframe => keyframe.value >= 0.99).map(keyframe => keyframe.time));

/** Drives the real useClipFade: 1 px is 0.01 s. A mouse drag runs in the browser's event order (pointer event,
 *  then its compatibility mouse event, which the hook handles); a finger drag sends pointer events only. */
function dragFade(edge: 'left' | 'right', offsets: number[], input: 'mouse' | 'touch' = 'mouse'): void {
  const clipMap = new Map(T().clips.map(clip => [clip.id, clip]));
  const { result, unmount } = renderHook(() => useClipFade({
    clipMap, tracks: T().tracks, isExporting: false,
    applyTimelineEditOperation: (operation, options) => T().applyTimelineEditOperation(operation, options),
    getClipKeyframes: clipId => T().clipKeyframes.get(clipId) ?? [],
    addClipEffect: (clipId, type) => T().addClipEffect(clipId, type),
    pixelToTime: px => px / 100,
  }));
  const startX = 500, pointerId = input === 'touch' ? 5 : 1;
  const pointer = (type: string, x: number) => new PointerEvent(type, { bubbles: true, clientX: x, pointerId } as MouseEventInit);
  const step = (type: 'down' | 'move' | 'up', x: number, act: () => void) => {
    window.dispatchEvent(pointer(`pointer${type}`, x));
    if (input === 'touch') { act(); return; }
    document.addEventListener(`mouse${type}`, act, { once: true });
    document.dispatchEvent(new MouseEvent(`mouse${type}`, { bubbles: true, clientX: x }));
  };
  const native = input === 'touch' ? { pointerType: 'touch', pointerId } : {};
  step('down', startX, () => result.current.handleFadeStart({ clientX: startX, button: 0, nativeEvent: native,
    stopPropagation: () => undefined, preventDefault: () => undefined } as unknown as ReactMouseEvent, 'v', edge));
  const sign = edge === 'left' ? 1 : -1;
  for (const offset of offsets) {
    const x = startX + sign * offset;
    if (input === 'touch') document.dispatchEvent(pointer('pointermove', x));
    else step('move', x, () => undefined);
  }
  const last = startX + sign * offsets.at(-1)!;
  if (input === 'touch') document.dispatchEvent(pointer('pointerup', last));
  else step('up', last, () => undefined);
  unmount();
}

const fadeOutDuration = () => {
  const keyframes = fadeKeyframes().toSorted((a, b) => a.time - b.time);
  const one = keyframes.filter(keyframe => keyframe.value >= 0.99).at(-1);
  return one ? 5 - one.time : 0;
};

describe('a drag is one undo step', () => {
  it('fade-in in a repository session: one revision, no write outside it, one Undo removes the whole fade, Redo brings it back', async () => {
    installEditorGestureEvents();
    const project = await openRepositoryProject();
    cleanup = project.cleanup;
    const before = await project.userRevisions();
    dragFade('left', [8, 40, 90]);
    await tick(); await tick();
    expect(fadeDuration()).toBeCloseTo(0.9);
    expect(getUnscopedEditorWrites()).toEqual([]);
    expect(await project.userRevisions(), (await project.userRevisionLabels()).join(' | ')).toBe(before + 1);
    await navigateEditorHistory('undo');
    expect(fadeKeyframes(), 'after one Undo').toEqual([]);
    await navigateEditorHistory('redo');
    expect(fadeDuration()).toBeCloseTo(0.9);
  });

  it('fade-in without a repository: one history step, one Undo removes the whole fade', () => {
    seedStores();
    setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
    initHistoryStoreRefs({ timeline: useTimelineStore, media: useMediaStore, dock: { getState: () => ({ layout: null }), setState: () => undefined } } as never);
    useHistoryStore.getState().captureSnapshot('initial');
    dragFade('left', [8, 40, 90]);
    expect(fadeDuration()).toBeCloseTo(0.9);
    useHistoryStore.getState().undo();
    expect(fadeKeyframes(), 'after one Undo').toEqual([]);
    useHistoryStore.getState().redo();
    expect(fadeDuration()).toBeCloseTo(0.9);
  });

  it.each([
    ['fade-out with the mouse', 'right', 'mouse'],
    ['fade-in with a finger', 'left', 'touch'],
  ] as const)('%s in a repository session is one revision that one Undo removes', async (_name, edge, input) => {
    installEditorGestureEvents();
    const project = await openRepositoryProject();
    cleanup = project.cleanup;
    const before = await project.userRevisions();
    dragFade(edge, [8, 40, 90], input);
    await tick(); await tick();
    const duration = edge === 'left' ? fadeDuration : fadeOutDuration;
    expect(duration()).toBeCloseTo(0.9);
    expect(getUnscopedEditorWrites()).toEqual([]);
    expect(await project.userRevisions(), (await project.userRevisionLabels()).join(' | ')).toBe(before + 1);
    await navigateEditorHistory('undo');
    expect(fadeKeyframes(), 'after one Undo').toEqual([]);
    await navigateEditorHistory('redo');
    expect(duration()).toBeCloseTo(0.9);
  });

  it('a curve keyframe drag (begin, 3 updates, commit) is one revision that one Undo reverts', async () => {
    installEditorGestureEvents();
    const project = await openRepositoryProject();
    cleanup = project.cleanup;
    T().addKeyframe('v', 'opacity', 0.5, 1);
    await tick();
    const keyframe = fadeKeyframes()[0];
    const before = await project.userRevisions();
    const mouse = (type: 'down' | 'move' | 'up', act: () => void) => {
      window.dispatchEvent(new PointerEvent(`pointer${type}`, { bubbles: true, pointerId: 1 } as MouseEventInit));
      document.addEventListener(`mouse${type}`, act, { once: true });
      document.dispatchEvent(new MouseEvent(`mouse${type}`, { bubbles: true }));
    };
    const base = { transactionId: 'curve:1', historyBatchId: 'curve:1:history', source: 'ui' as const, clipId: 'v', property: 'opacity' as const, keyframeIds: [keyframe.id] };
    const operations = (time: number, value: number) => [
      { type: 'keyframe-move' as const, keyframeId: keyframe.id, clipId: 'v', property: 'opacity' as const, originalTime: 1, requestedTime: time, resolvedTime: time },
      { type: 'keyframe-update-value' as const, keyframeId: keyframe.id, clipId: 'v', property: 'opacity' as const, value: { value } },
    ];
    mouse('down', () => T().applyTimelineEditOperation({ ...base, id: 'curve:1:begin', type: 'keyframe-transaction-begin', phase: 'begin', intent: 'curve-editor' },
      { source: 'ui', historyLabel: 'Begin curve keyframe edit' }));
    [[1.2, 0.6], [1.4, 0.7], [1.6, 0.8]].forEach(([time, value], index) => mouse('move', () => T().applyTimelineEditOperation({ ...base,
      id: `curve:1:update:${index}`, type: 'keyframe-transaction-update', phase: 'update', operations: operations(time, value) },
    { source: 'ui', historyLabel: 'Edit curve keyframe', deferHistoryCommit: true })));
    mouse('up', () => T().applyTimelineEditOperation({ ...base, id: 'curve:1:commit', type: 'keyframe-transaction-commit', phase: 'commit',
      operations: operations(1.6, 0.8) }, { source: 'ui', historyLabel: 'Edit curve keyframe' }));
    await tick(); await tick();
    expect(fadeKeyframes()[0]).toMatchObject({ time: 1.6, value: 0.8 });
    expect(getUnscopedEditorWrites()).toEqual([]);
    expect(await project.userRevisions(), (await project.userRevisionLabels()).join(' | ')).toBe(before + 1);
    await navigateEditorHistory('undo');
    expect(fadeKeyframes()[0]).toMatchObject({ time: 1, value: 0.5 });
  });
});

