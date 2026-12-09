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
import type { FadeKeyframePlan } from '../../src/stores/timeline/editOperations/transactionTypes';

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

/** One browser input step: the pointer event, then its compatibility mouse event, which the timeline handles. */
function input(step: 'down' | 'move' | 'up', handle: () => void): void {
  window.dispatchEvent(new PointerEvent(`pointer${step}`, { bubbles: true, pointerId: 1 } as MouseEventInit));
  const onMouse = () => handle();
  document.addEventListener(`mouse${step}`, onMouse, { once: true });
  document.dispatchEvent(new MouseEvent(`mouse${step}`, { bubbles: true }));
}

/** A fade-in drag as useClipFade sends it: begin on mousedown, an update per mousemove, commit on mouseup. */
function dragFadeIn(durations: number[]): void {
  const transactionId = 'fade:v:left:1', historyBatchId = `${transactionId}:history`;
  let ids: { zeroKeyframeId?: string; oneKeyframeId?: string } = {};
  const plan = (duration: number): FadeKeyframePlan => ({
    clipId: 'v', property: 'opacity', edge: 'left', duration, ...ids,
    createdKeyframeIds: ids.zeroKeyframeId ? [] : [`${transactionId}:zero`, `${transactionId}:one`],
    movedKeyframeIds: [ids.zeroKeyframeId, ids.oneKeyframeId].filter((id): id is string => Boolean(id)), removedKeyframeIds: [],
  });
  const refreshIds = () => {
    const keyframes = fadeKeyframes();
    ids = { zeroKeyframeId: keyframes.find(keyframe => keyframe.time === 0)?.id, oneKeyframeId: keyframes.find(keyframe => keyframe.value >= 0.99)?.id };
  };
  const base = { transactionId, historyBatchId, source: 'ui' as const, clipId: 'v', edge: 'left' as const };
  input('down', () => T().applyTimelineEditOperation({ ...base, id: `${transactionId}:begin`, type: 'fade-transaction-begin', phase: 'begin',
    originalFadeDuration: 0, clipDuration: 5, property: 'opacity' }, { source: 'ui', historyLabel: 'Begin fade transaction' }));
  durations.forEach((duration, index) => input('move', () => {
    T().applyTimelineEditOperation({ ...base, id: `${transactionId}:update:${index}`, type: 'fade-transaction-update', phase: 'update',
      requestedFadeDuration: duration, resolvedFadeDuration: duration, keyframePlan: plan(duration) },
    { source: 'ui', historyLabel: 'Update fade transaction', deferHistoryCommit: true });
    refreshIds();
  }));
  const final = durations.at(-1)!;
  input('up', () => T().applyTimelineEditOperation({ ...base, id: `${transactionId}:commit`, type: 'fade-transaction-commit', phase: 'commit',
    finalFadeDuration: final, keyframePlan: plan(final) }, { source: 'ui', historyLabel: 'Edit clip fade' }));
}

describe('a drag is one undo step', () => {
  it('fade-in in a repository session: one revision, no write outside it, one Undo removes the whole fade, Redo brings it back', async () => {
    installEditorGestureEvents();
    const project = await openRepositoryProject();
    cleanup = project.cleanup;
    const before = await project.userRevisions();
    dragFadeIn([0.08, 0.4, 0.9]);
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
    dragFadeIn([0.08, 0.4, 0.9]);
    expect(fadeDuration()).toBeCloseTo(0.9);
    useHistoryStore.getState().undo();
    expect(fadeKeyframes(), 'after one Undo').toEqual([]);
    useHistoryStore.getState().redo();
    expect(fadeDuration()).toBeCloseTo(0.9);
  });
});
