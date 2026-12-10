import type { Composition, MediaFile, MediaState } from '../../stores/mediaStore/types';
import type { TimelineStore } from '../../stores/timeline/types';
import type { CompositionTimelineData, SerializableClip, TimelineClip } from '../../types/timeline';
import { Logger } from '../logger';
import type { EntityReader } from '../../collab/operations/aggregate';
import { entityKey } from '../project/repository/domains/jsonBoundary';
import { convertProjectFolderToStore, convertProjectMediaRecord } from '../project/load/loadMediaHydration';
import {
  createGeneratedMediaItemsForLoad,
  createSignalHydrationStateForLoad,
} from '../project/load/loadSignalsHydration';
import { convertProjectCompositionToStore } from '../project/load/loadTimelineHydration';
import { installProjectDomains, workspaceForDecode } from '../project/repository/transaction/editorDomainProjection';
import { getEditorRepositoryWorkspace } from '../project/repository/transaction/editorMutationRuntime';
import { restoreEditorFlashBoardAuthoredFields } from '../project/repository/transaction/editorJournalHydration';
import { stageEditorTimeline } from '../project/repository/transaction/editorTimelineRestore';
import { getRepositoryStore, withRepositoryHydration } from '../project/repository/transaction/storeMutationBoundary';
import type { LogicalEntityChange } from '../project/repository/transaction/ProjectTransactionCoordinator';
import { releaseClipTreeRuntimeBindings } from '../mediaRuntime/clipBindings';
import {
  isExclusiveTimelineMutationLeaseActive,
  untilExclusiveTimelineMutationLeaseEnds,
} from '../../stores/timeline/exclusiveMutationLease';
import { renderHostPort } from '../render/renderHostPort';
import { layerBuilder } from '../layerBuilder';
import { renderTimelineTextCanvasRuntime } from '../timeline/timelineGeneratedCanvasRuntime';
import { authoredClipFields, changedFields, createClipShell, patchLiveClip } from './clipPatch';
import { decodeFocus, focusChanges, idOfKey, members } from './focusedProject';

const log = Logger.create('SharedProjection');
type Fields = Record<string, unknown>;
const mediaState = () => getRepositoryStore('media')!.getState() as MediaState;
const timelineState = () => getRepositoryStore('timeline')!.getState() as TimelineStore;

/** Copies only what changed, so local view state and loaded media of `current` stay. */
function patchFields<T extends object>(
  current: T,
  before: object | undefined,
  after: object,
  skip: readonly string[] = [],
): T {
  const fields = changedFields(before ?? {}, after).filter(field => !skip.includes(field));
  return fields.length
    ? { ...current, ...Object.fromEntries(fields.map(field => [field, (after as Fields)[field]])) }
    : current;
}
/** Items in shared order. An item only this device has (an open edit on it) stays where it was. */
function arrange<T extends { id: string }>(
  current: readonly T[],
  order: readonly string[],
  create: (id: string) => T | undefined,
  gone: (id: string) => boolean,
): T[] {
  const byId = new Map(current.map(item => [item.id, item])),
    shared = new Set(order);
  const result = order.flatMap(id => {
    const item = byId.get(id) ?? create(id);
    return item ? [item] : [];
  });
  current.forEach((item, index) => {
    if (!shared.has(item.id) && !gone(item.id)) result.splice(Math.min(index, result.length), 0, item);
  });
  return result;
}
const ids = (entities: EntityReader, list: string): string[] => members(entities, list).map(idOfKey);

/**
 * Shows changes of other members (and of the own undo) in the open editor. Only the touched objects change:
 * playback, selection, loaded media and everything else keep running.
 */
export function projectSharedChanges(changes: readonly LogicalEntityChange[], entities: EntityReader): void {
  const focus = focusChanges(changes, entities),
    workspace = workspaceForDecode(getEditorRepositoryWorkspace());
  const before = decodeFocus(focus, 'before', workspace),
    after = decodeFocus(focus, 'after', workspace);
  const reload: SerializableClip[] = [],
    touched = [...focus.compositions.keys()];
  const removed: TimelineClip[] = [];
  withRepositoryHydration(() => {
    const media = mediaState(),
      patch: Partial<MediaState> = {};
    if (focus.media.length || focus.mediaList)
      patch.files = nextFiles(media.files, before, after, ids(entities, entityKey('membership', 'project', 'media')));
    const was = new Map(
      convertProjectCompositionToStore(before.compositions, before.uiState?.compositionViewState).map(comp => [
        comp.id,
        comp,
      ]),
    );
    const is = new Map(
      convertProjectCompositionToStore(after.compositions, after.uiState?.compositionViewState).map(comp => [
        comp.id,
        comp,
      ]),
    );
    if (touched.length || focus.compositionList) {
      const order = ids(entities, entityKey('membership', 'project', 'compositions'));
      const known = new Set(order);
      patch.compositions = arrange(
        media.compositions,
        order,
        id => is.get(id),
        id => was.has(id) && !known.has(id),
      ).map(comp => {
        const next = is.get(comp.id);
        return next && focus.compositions.has(comp.id) && comp !== next
          ? patchComposition(comp, was.get(comp.id), next, entities)
          : comp;
      });
      if (media.openCompositionIds.some(id => !known.has(id) && was.has(id)))
        patch.openCompositionIds = media.openCompositionIds.filter(id => known.has(id) || !was.has(id));
    }
    if (focus.other) {
      const folders = convertProjectFolderToStore(after.folders ?? []),
        expanded = new Map(media.folders.map(folder => [folder.id, folder]));
      const folderIds = new Set(folders.map(folder => folder.id));
      Object.assign(
        patch,
        createGeneratedMediaItemsForLoad(after, folderIds),
        createSignalHydrationStateForLoad(after, folderIds),
        {
          folders: folders.map(folder => ({
            ...folder,
            isExpanded: expanded.get(folder.id)?.isExpanded ?? true,
            createdAt: expanded.get(folder.id)?.createdAt ?? folder.createdAt,
          })),
          slotAssignments: after.slotAssignments ?? {},
          slotClipSettings: after.slotClipSettings ?? {},
          currentProjectName: after.name || media.currentProjectName,
        },
      );
      const documents = after.documents && 'documents' in after.documents ? after.documents : undefined;
      if (after.documents && !documents)
        log.warn('Documents of an older project format update after reopening the project');
      installProjectDomains(
        after,
        documents ?? (getRepositoryStore('documents')?.getState() as Parameters<typeof installProjectDomains>[1]),
        false,
      );
      const board = getRepositoryStore('flashboard');
      if (board && after.flashboard?.workspaces?.length)
        board.setState(
          restoreEditorFlashBoardAuthoredFields(
            board.getState() as Fields,
            after.flashboard.workspaces.map(item => ({ ...item, createdAt: Date.parse(item.createdAt) })),
          ),
        );
    }
    if (Object.keys(patch).length) getRepositoryStore('media')!.setState(patch);
    const active = media.activeCompositionId,
      next = active ? is.get(active) : undefined;
    if (active && next?.timelineData && focus.compositions.has(active))
      patchTimeline(active, was.get(active)?.timelineData, next.timelineData, entities, reload, removed);
    // Rendered frames (RAM preview, bakes) of the open composition show the state before this change.
    if (
      focus.media.length ||
      touched.some(id => id === active) ||
      (touched.length && timelineState().clips.some(clip => clip.isComposition))
    )
      timelineState().invalidateCache();
  });
  removed.forEach(releaseClipTreeRuntimeBindings);
  for (const clip of reload) void reloadClip(clip);
  // Clips that show a touched composition inside the open one.
  for (const id of touched)
    if (id !== mediaState().activeCompositionId && timelineState().clips.some(clip => clip.isComposition)) {
      void timelineState()
        .refreshCompClipNestedData(id)
        .catch(error => log.warn('Nested composition did not refresh', error));
    }
  renderHostPort.requestNewFrameRender();
}

function nextFiles(
  files: readonly MediaFile[],
  before: ReturnType<typeof decodeFocus>,
  after: ReturnType<typeof decodeFocus>,
  order: readonly string[],
): MediaFile[] {
  const was = new Map(before.media.map(item => [item.id, convertProjectMediaRecord(item)])),
    is = new Map(after.media.map(item => [item.id, convertProjectMediaRecord(item)]));
  return arrange(
    files,
    order,
    id => is.get(id),
    id => was.has(id),
  ).map(file => {
    const next = is.get(file.id);
    // Paths and loaded state belong to this device.
    return next && next !== file
      ? patchFields(file, was.get(file.id), next, ['url', 'hasFileHandle', 'createdAt'])
      : file;
  });
}
function patchComposition(
  comp: Composition,
  before: Composition | undefined,
  after: Composition,
  entities: EntityReader,
): Composition {
  const next = patchFields(comp, before, after, ['timelineData']);
  if (!after.timelineData) return next;
  if (!comp.timelineData) return { ...next, timelineData: after.timelineData };
  const data = patchFields(comp.timelineData, before?.timelineData, after.timelineData, ['clips', 'tracks']);
  const merge = <T extends { id: string }>(
    current: readonly T[],
    was: readonly T[],
    is: readonly T[],
    list: 'clips' | 'tracks',
  ): T[] => {
    const old = new Map(was.map(item => [item.id, item])),
      fresh = new Map(is.map(item => [item.id, item]));
    return arrange(
      current,
      ids(entities, entityKey('membership', comp.id, list)),
      id => fresh.get(id),
      id => old.has(id),
    ).map(item => {
      const value = fresh.get(item.id);
      return value && value !== item ? patchFields(item, old.get(item.id), value) : item;
    });
  };
  return {
    ...next,
    timelineData: {
      ...data,
      clips: merge(comp.timelineData.clips, before?.timelineData?.clips ?? [], after.timelineData.clips, 'clips'),
      tracks: merge(comp.timelineData.tracks, before?.timelineData?.tracks ?? [], after.timelineData.tracks, 'tracks'),
    },
  };
}

const TIMELINE_FIELDS = [
  'trackGroups',
  'markers',
  'duration',
  'durationLocked',
  'masterAudioState',
  'sharedSceneGraphs',
  'compositionGraph',
  'tempoMap',
  'rulerLanes',
  'activeRulerLaneId',
  'videoBakeRegions',
  'inPoint',
  'outPoint',
] as const;
const EMPTY: Fields = {
  trackGroups: [],
  markers: [],
  videoBakeRegions: [],
  inPoint: null,
  outPoint: null,
  durationLocked: false,
};
function patchTimeline(
  compositionId: string,
  before: CompositionTimelineData | undefined,
  after: CompositionTimelineData,
  entities: EntityReader,
  reload: SerializableClip[],
  removed: TimelineClip[],
): void {
  const state = timelineState(),
    files = new Map(mediaState().files.map(file => [file.id, file])),
    patch: Fields = {},
    redrawn: HTMLCanvasElement[] = [];
  const changed = new Set(changedFields(before ?? {}, after));
  for (const field of TIMELINE_FIELDS)
    if (changed.has(field)) patch[field] = (after as unknown as Fields)[field] ?? EMPTY[field];
  const oldTracks = new Map((before?.tracks ?? []).map(track => [track.id, track])),
    newTracks = new Map(after.tracks.map(track => [track.id, track]));
  if (changed.has('tracks'))
    patch.tracks = arrange(
      state.tracks,
      ids(entities, entityKey('membership', compositionId, 'tracks')),
      id => newTracks.get(id),
      id => oldTracks.has(id),
    ).map(track => {
      const next = newTracks.get(track.id);
      return next && next !== track ? patchFields(track, oldTracks.get(track.id), next) : track;
    });
  const oldClips = new Map((before?.clips ?? []).map(clip => [clip.id, clip])),
    newClips = new Map(after.clips.map(clip => [clip.id, clip]));
  if (oldClips.size || newClips.size || changed.has('clips')) {
    const order = ids(entities, entityKey('membership', compositionId, 'clips')),
      keyframes = new Map(state.clipKeyframes);
    const clips = arrange(
      state.clips,
      order,
      id => {
        const saved = newClips.get(id);
        if (saved) reload.push(saved);
        return saved && createClipShell(saved, files.get(saved.mediaFileId));
      },
      id => oldClips.has(id),
    ).map(clip => {
      const saved = newClips.get(clip.id),
        old = oldClips.get(clip.id);
      if (!saved || !old || !state.clips.includes(clip)) return clip;
      const result = patchLiveClip(clip, old, saved, files.get(saved.mediaFileId));
      if (result.reload) reload.push(saved);
      return redrawText(result.clip, clip, redrawn);
    });
    for (const [id, saved] of newClips)
      if (
        changedFields({ keyframes: oldClips.get(id)?.keyframes ?? [] }, { keyframes: saved.keyframes ?? [] }).length
      ) {
        if (saved.keyframes?.length) keyframes.set(id, saved.keyframes);
        else keyframes.delete(id);
        patch.clipKeyframes = keyframes;
      }
    const left = new Set(clips.map(clip => clip.id));
    for (const clip of state.clips)
      if (!left.has(clip.id)) {
        removed.push(clip);
        if (keyframes.delete(clip.id)) patch.clipKeyframes = keyframes;
      }
    patch.clips = clips;
    if (removed.length) {
      patch.selectedClipIds = new Set([...state.selectedClipIds].filter(id => left.has(id)));
      if (state.primarySelectedClipId && !left.has(state.primarySelectedClipId)) patch.primarySelectedClipId = null;
    }
  }
  if (Object.keys(patch).length) getRepositoryStore('timeline')!.setState(patch);
  if (redrawn.length) {
    for (const canvas of redrawn) renderHostPort.updateCanvasTexture(canvas);
    renderHostPort.invalidateCompositorBindings();
    layerBuilder.invalidateCache();
  }
}

/**
 * Another person's text (typing, undo, a style): the clip's raster is drawn again, as the own edit does in
 * `updateTextProperties`. The preview, thumbnails and the render read the raster, not the text.
 */
function redrawText(next: TimelineClip, before: TimelineClip, redrawn: HTMLCanvasElement[]): TimelineClip {
  if (next.source?.type !== 'text' || !next.textProperties || next.textProperties === before.textProperties) return next;
  const composition = mediaState().compositions.find(comp => comp.id === mediaState().activeCompositionId),
    canvas = renderTimelineTextCanvasRuntime({
      textProperties: next.textProperties,
      currentCanvas: before.source?.textCanvas ?? null,
      ...(composition?.width && composition.height
        ? { dimensions: { width: Math.max(1, Math.round(composition.width)), height: Math.max(1, Math.round(composition.height)) } }
        : {}),
    });
  redrawn.push(canvas);
  return { ...next, source: { ...next.source, textCanvas: canvas } };
}

const loads = new Map<string, symbol>();
/** Loads picture or sound of a clip that arrived or changed its source, beside running playback. */
async function reloadClip(saved: SerializableClip): Promise<void> {
  const load = Symbol(saved.id);
  loads.set(saved.id, load);
  const start = timelineState(),
    session = start.timelineSessionId,
    placed = start.clips.find(clip => clip.id === saved.id);
  const composition = mediaState().compositions.find(comp => comp.id === mediaState().activeCompositionId);
  if (!placed || !composition?.timelineData) return;
  const isCurrent = () => loads.get(saved.id) === load && timelineState().timelineSessionId === session;
  try {
    const staged = await stageEditorTimeline(
      start,
      mediaState(),
      { ...composition, timelineData: { ...composition.timelineData, clips: [saved] } },
      new AbortController().signal,
      patch => {
        if (isCurrent())
          if (isExclusiveTimelineMutationLeaseActive())
            void untilExclusiveTimelineMutationLeaseEnds().then(() => {
              if (isCurrent()) void reloadClip(saved);
            });
          else
            withRepositoryHydration(() =>
              getRepositoryStore('timeline')!.setState({
                ...(patch.clips ? { clips: patch.clips } : {}),
                ...(patch.clipKeyframes ? { clipKeyframes: patch.clipKeyframes } : {}),
              }),
            );
      },
      () => ({ ...timelineState(), timelineSessionId: isCurrent() ? session + 1 : -1 }),
    );
    await untilExclusiveTimelineMutationLeaseEnds();
    const loaded = staged.state.clips?.[0],
      current = timelineState().clips.find(clip => clip.id === saved.id);
    // Deleted, switched away or given another source meanwhile.
    if (!isCurrent() || !loaded || !current || current.source !== placed.source) {
      staged.abandon();
      return;
    }
    const nested = [...(staged.state.clipKeyframes ?? [])].filter(([id]) => id !== saved.id);
    withRepositoryHydration(() =>
      getRepositoryStore('timeline')!.setState({
        clips: timelineState().clips.map(clip =>
          clip.id === saved.id ? { ...loaded, ...authoredClipFields(clip) } : clip,
        ),
        ...(nested.length ? { clipKeyframes: new Map([...timelineState().clipKeyframes, ...nested]) } : {}),
      }),
    );
    staged.activate();
    renderHostPort.requestNewFrameRender();
  } catch (error) {
    log.warn(`Media of the shared clip "${saved.name}" did not load`, error);
  } finally {
    if (!timelineState().clips.some(clip => clip.id === saved.id)) loads.delete(saved.id);
  }
}
