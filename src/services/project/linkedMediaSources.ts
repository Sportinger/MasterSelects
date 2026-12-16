import { isStandIn } from '../mediaRuntime/remoteFile';
import type { MediaFile } from '../../stores/mediaStore';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import type { MediaSourceSelection } from '../../types/mediaMetadata';
import { linkedMediaSourceRuntime } from '../mediaRuntime/linkedMediaSourceRuntime';
import { releaseClipSourceRuntime } from '../mediaRuntime/clipBindings';
import { fileSystemService } from '../fileSystemService';
import { projectDB } from '../projectDB';
import { projectFileService } from './ProjectFileService';
import { createRenderablePrimaryMediaObjectUrl } from './mediaObjectUrlManager';
import { updateTimelineClips } from '../../stores/mediaStore/slices/fileManageSlice';
import { getMediaInfo } from '../../stores/mediaStore/helpers/mediaInfoHelpers';
import { createThumbnail } from '../../stores/mediaStore/helpers/thumbnailHelpers';
import { Logger } from '../logger';
import { runEditorBatch } from './repository/transaction/editorMutationRuntime';
import { runEditorBackgroundWrite } from './repository/transaction/editorTransactionBinding';
import { msg } from '../../i18n';

const log = Logger.create('LinkedMediaSources');

/**
 * How a source switch writes the media store. A person's choice runs in one editor batch (one Undo step, also across
 * the awaits of probing the file): `inBatch`. Switching for an export and restoring the saved choice are not the
 * person's edits: background revisions, never an Undo step.
 */
type SourceWrite = (write: () => void) => void;
const inBatch: SourceWrite = write => write();
const inBackground = (label: string): SourceWrite => write => runEditorBackgroundWrite(label, write);

let linkedThumbnailQueue: Promise<void> = Promise.resolve();

export function getLinkedMediaHandleKey(mediaId: string, sourceId: string): string {
  return `${mediaId}_linked_${sourceId}`;
}

export async function attachLinkedMediaSourceFile(
  mediaId: string,
  sourceId: string,
  file: File,
  handle?: FileSystemFileHandle,
): Promise<boolean> {
  const media = useMediaStore.getState().files.find((candidate) => candidate.id === mediaId);
  if (!media?.linkedSources?.some((source) => source.id === sourceId)) return false;

  rememberOriginalRuntime(media);
  linkedMediaSourceRuntime.setLinked(mediaId, sourceId, { file, handle });
  if (handle) await storeLinkedHandle(mediaId, sourceId, handle);

  const selection = media.sourceSelection ?? { mode: 'auto' as const };
  if (selection.mode === 'original') return true;
  if (selection.mode === 'linked' && selection.sourceId !== sourceId) return true;
  await activateRuntimeFile(media, file, selection, { kind: 'linked', sourceId });
  return true;
}

/**
 * Links another file (e.g. an H.264 copy of a codec the browser cannot decode in
 * real time) to an existing media item and plays it. The original stays the media's
 * identity and can be selected again under Media Source.
 */
export function addLinkedMediaSourceFile(
  mediaId: string,
  file: File,
  handle?: FileSystemFileHandle,
  role: 'proxy' | 'alternate' = 'proxy',
): Promise<string | null> {
  return runEditorBatch(msg('Link media source'), () => addLinkedMediaSourceFileNow(mediaId, file, handle, role));
}
async function addLinkedMediaSourceFileNow(
  mediaId: string,
  file: File,
  handle: FileSystemFileHandle | undefined,
  role: 'proxy' | 'alternate',
): Promise<string | null> {
  const media = useMediaStore.getState().files.find((candidate) => candidate.id === mediaId);
  if (!media) return null;
  const existing = media.linkedSources?.find((source) => source.name === file.name);
  const sourceId = existing?.id ?? `linked-${crypto.randomUUID()}`;
  if (!existing) {
    useMediaStore.setState((state) => ({
      files: state.files.map((candidate) => candidate.id === mediaId
        ? { ...candidate, linkedSources: [...(candidate.linkedSources ?? []), { id: sourceId, name: file.name, sourcePath: file.name, role }] }
        : candidate),
    }));
    if (projectFileService.isProjectOpen()) projectFileService.markDirty();
  }
  if (!await attachLinkedMediaSourceFile(mediaId, sourceId, file, handle)) return null;
  await selectMediaSource(mediaId, { mode: 'linked', sourceId });
  return sourceId;
}

/**
 * Exports render originals: a linked proxy only speeds up playback. Media playing a
 * linked proxy switch to their original for the run and back afterwards. Runtime only:
 * the saved source choice stays unchanged.
 */
export async function withOriginalMediaSources<T>(run: () => Promise<T>): Promise<T> {
  const exportWrite = inBackground(msg('Export with original media'));
  const switched: Array<{ media: MediaFile; sourceId: string }> = [];
  for (const media of useMediaStore.getState().files) {
    const active = linkedMediaSourceRuntime.getActive(media.id);
    if (active?.kind !== 'linked' || media.sourceSelection?.mode !== 'linked') continue;
    if (media.linkedSources?.find((source) => source.id === active.sourceId)?.role !== 'proxy') continue;
    const original = await resolveOriginal(media, false);
    if (!original) {
      log.warn('Export keeps a linked proxy because its original is not available', { media: media.name });
      continue;
    }
    await activateRuntimeFile(media, original.file, media.sourceSelection, { kind: 'original' }, {}, exportWrite);
    switched.push({ media, sourceId: active.sourceId });
  }
  try {
    return await run();
  } finally {
    for (const { media, sourceId } of switched) {
      const current = useMediaStore.getState().files.find((candidate) => candidate.id === media.id) ?? media;
      const linked = await resolveLinked(current, sourceId, false);
      if (!linked) continue;
      const selection = current.sourceSelection ?? { mode: 'linked' as const, sourceId };
      await activateRuntimeFile(current, linked.file, selection, { kind: 'linked', sourceId }, {}, exportWrite);
    }
  }
}

/** A person chooses the source of a media item: one Undo step, joining a batch already open (linking, relinking). */
export function selectMediaSource(
  mediaId: string,
  selection: MediaSourceSelection,
  options: { invalidateCaches?: boolean } = {},
): Promise<boolean> {
  return runEditorBatch(msg('Choose media source'), () => selectMediaSourceWith(inBatch, mediaId, selection, options));
}
async function selectMediaSourceWith(
  write: SourceWrite,
  mediaId: string,
  selection: MediaSourceSelection,
  options: { invalidateCaches?: boolean; persistSelection?: boolean } = {},
): Promise<boolean> {
  const media = useMediaStore.getState().files.find((candidate) => candidate.id === mediaId);
  if (!media) return false;
  rememberOriginalRuntime(media);
  if (options.persistSelection !== false) {
    write(() => setSourceSelection(media.id, selection));
  }

  if (selection.mode === 'original') {
    const original = await resolveOriginal(media, true);
    if (!original) {
      write(() => setOfflineSource(media, selection));
      return true;
    }
    await activateRuntimeFile(media, original.file, selection, { kind: 'original' }, options, write);
    return true;
  }

  if (selection.mode === 'linked') {
    const linked = await resolveLinked(media, selection.sourceId, true);
    if (!linked) return false;
    await activateRuntimeFile(
      media,
      linked.file,
      selection,
      { kind: 'linked', sourceId: selection.sourceId },
      options,
      write,
    );
    return true;
  }

  const original = await resolveOriginal(media, false);
  if (original) {
    await activateRuntimeFile(media, original.file, selection, { kind: 'original' }, options, write);
    return true;
  }
  for (const source of media.linkedSources ?? []) {
    const linked = await resolveLinked(media, source.id, false);
    if (!linked) continue;
    await activateRuntimeFile(
      media,
      linked.file,
      selection,
      { kind: 'linked', sourceId: source.id },
      options,
      write,
    );
    return true;
  }
  write(() => setOfflineSource(media, selection));
  return true;
}

/**
 * Repository opens attach playback files through the hydration boundary. Calling
 * selectMediaSource here would publish clip edits and discard existing caches.
 */
export async function openSavedLinkedPlayback(media: MediaFile, current: () => boolean) {
  const selection = media.sourceSelection;
  if (selection?.mode !== 'linked' || !media.linkedSources?.some(source => source.id === selection.sourceId)) return;
  const sourceId = selection.sourceId;
  // Re-read the handle on each open. Never prompt for permission during hydration.
  const entry = await readStoredHandle(getLinkedMediaHandleKey(media.id, sourceId), false);
  if (!entry || !current()) return;
  const metadata = media.type === 'video' ? await readLinkedVideoPlaybackMetadata(entry.file) : {};
  if (!current()) return;
  const url = await createRenderablePrimaryMediaObjectUrl(media.id, entry.file);
  if (!current()) return;
  linkedMediaSourceRuntime.setLinked(media.id, sourceId, entry);
  linkedMediaSourceRuntime.setActive(media.id, { kind: 'linked', sourceId });
  return { ...media, file: entry.file, url, hasFileHandle: true, playbackMetadata: metadata };
}

export async function restoreSelectedMediaSource(mediaId: string): Promise<boolean> {
  const media = useMediaStore.getState().files.find((candidate) => candidate.id === mediaId);
  if (!media?.linkedSources?.length) return false;
  return selectMediaSourceWith(
    inBackground(msg('Restore media source')),
    mediaId,
    media.sourceSelection ?? { mode: 'auto' },
    { invalidateCaches: false, persistSelection: false },
  );
}

function rememberOriginalRuntime(media: MediaFile): void {
  const active = linkedMediaSourceRuntime.getActive(media.id);
  if (active?.kind === 'linked' || !media.file || isStandIn(media.file)) return;
  linkedMediaSourceRuntime.rememberOriginal(media.id, {
    file: media.file,
    handle: fileSystemService.getFileHandle(media.id),
  });
  linkedMediaSourceRuntime.setActive(media.id, { kind: 'original' });
}

async function resolveOriginal(media: MediaFile, requestPermission: boolean) {
  const cached = linkedMediaSourceRuntime.getOriginal(media.id);
  if (cached) return cached;
  const entry = await readStoredHandle(media.id, requestPermission);
  if (entry) linkedMediaSourceRuntime.rememberOriginal(media.id, entry);
  return entry;
}

async function resolveLinked(media: MediaFile, sourceId: string, requestPermission: boolean) {
  if (!media.linkedSources?.some((source) => source.id === sourceId)) return undefined;
  const cached = linkedMediaSourceRuntime.getLinked(media.id, sourceId);
  if (cached) return cached;
  const entry = await readStoredHandle(getLinkedMediaHandleKey(media.id, sourceId), requestPermission);
  if (entry) linkedMediaSourceRuntime.setLinked(media.id, sourceId, entry);
  return entry;
}

async function readStoredHandle(cacheKey: string, requestPermission: boolean) {
  const handle = fileSystemService.getFileHandle(cacheKey)
    ?? await projectDB.getStoredHandle(`media_${cacheKey}`) as FileSystemFileHandle | undefined;
  if (!handle || handle.kind !== 'file') return undefined;
  const permission = await handle.queryPermission({ mode: 'read' });
  if (permission !== 'granted') {
    if (!requestPermission || await handle.requestPermission({ mode: 'read' }) !== 'granted') return undefined;
  }
  const file = await handle.getFile();
  fileSystemService.storeFileHandle(cacheKey, handle);
  return { file, handle };
}

async function storeLinkedHandle(mediaId: string, sourceId: string, handle: FileSystemFileHandle): Promise<void> {
  const key = getLinkedMediaHandleKey(mediaId, sourceId);
  fileSystemService.storeFileHandle(key, handle);
  try {
    await projectDB.storeHandle(`media_${key}`, handle);
  } catch {
    // Native-helper pseudo handles cannot be cloned into IndexedDB.
  }
}

async function activateRuntimeFile(
  media: MediaFile,
  file: File,
  selection: MediaSourceSelection,
  active: { kind: 'original' } | { kind: 'linked'; sourceId: string },
  options: { invalidateCaches?: boolean } = {},
  write: SourceWrite = inBatch,
): Promise<void> {
  const playbackMetadata = media.type === 'video'
    ? await readLinkedVideoPlaybackMetadata(file)
    : {};
  const url = await createRenderablePrimaryMediaObjectUrl(media.id, file);
  write(() => useMediaStore.setState((state) => ({
    files: state.files.map((candidate) => candidate.id === media.id
      ? {
          ...candidate,
          ...playbackMetadata,
          file,
          url,
          hasFileHandle: true,
          sourceSelection: selection,
        }
      : candidate),
  })));
  linkedMediaSourceRuntime.setActive(media.id, active);
  markTimelineClipsForReload(media.id);
  await updateTimelineClips(media.id, file, {
    generateThumbnails: false,
    invalidateCaches: options.invalidateCaches,
  });
  if (media.type === 'video' && !media.thumbnailUrl) {
    queueLinkedVideoThumbnail(media, file, playbackMetadata.videoCodecId);
  }
}

async function readLinkedVideoPlaybackMetadata(file: File): Promise<Partial<MediaFile>> {
  try {
    const info = await getMediaInfo(file, 'video');
    return {
      videoCodecId: info.videoCodecId,
      codec: info.codec,
      audioCodec: info.audioCodec,
      container: info.container,
      fps: info.fps,
      codedWidth: info.codedWidth,
      codedHeight: info.codedHeight,
      rotation: info.rotation,
      pixelAspectRatio: info.pixelAspectRatio,
      videoColorSpace: info.videoColorSpace,
      hasHighDynamicRange: info.hasHighDynamicRange,
      canBeTransparent: info.canBeTransparent,
      hasAudio: info.hasAudio,
    };
  } catch {
    return {};
  }
}

function queueLinkedVideoThumbnail(
  media: MediaFile,
  file: File,
  videoCodecId: string | undefined,
): void {
  linkedThumbnailQueue = linkedThumbnailQueue.then(async () => {
    const thumbnailUrl = await createThumbnail(file, 'video', {
      videoCodecId,
      duration: media.duration,
    });
    if (!thumbnailUrl) return;
    useMediaStore.setState((state) => ({
      files: state.files.map((candidate) => candidate.id === media.id && candidate.file === file
        ? { ...candidate, thumbnailUrl }
        : candidate),
    }));
  }).catch(() => undefined);
}

function setOfflineSource(media: MediaFile, selection: MediaSourceSelection): void {
  useMediaStore.setState((state) => ({
    files: state.files.map((candidate) => candidate.id === media.id
      ? { ...candidate, file: undefined, url: '', hasFileHandle: false, sourceSelection: selection }
      : candidate),
  }));
  if (selection.mode === 'original') {
    linkedMediaSourceRuntime.setActive(media.id, { kind: 'original' });
  } else {
    linkedMediaSourceRuntime.clearActive(media.id);
  }
  markTimelineClipsForReload(media.id);
}

function setSourceSelection(mediaId: string, selection: MediaSourceSelection): void {
  let didChange = false;
  useMediaStore.setState((state) => {
    const media = state.files.find((candidate) => candidate.id === mediaId);
    if (!media || isSourceSelectionEqual(media.sourceSelection, selection)) return state;
    didChange = true;
    return {
      files: state.files.map((candidate) => candidate.id === mediaId
        ? { ...candidate, sourceSelection: selection }
        : candidate),
    };
  });
  if (didChange && projectFileService.isProjectOpen()) projectFileService.markDirty();
}

function isSourceSelectionEqual(
  current: MediaSourceSelection | undefined,
  next: MediaSourceSelection,
): boolean {
  const currentMode = current?.mode ?? 'auto';
  return currentMode === next.mode
    && (next.mode !== 'linked' || (current?.mode === 'linked' && current.sourceId === next.sourceId));
}

function markTimelineClipsForReload(mediaId: string): void {
  const timeline = useTimelineStore.getState();
  for (const clip of timeline.clips) {
    if (clip.source?.mediaFileId !== mediaId) continue;
    releaseClipSourceRuntime(clip);
    timeline.updateClip(clip.id, {
      file: undefined,
      needsReload: true,
      isLoading: false,
      source: {
        ...clip.source,
        runtimeSourceId: undefined,
        runtimeSessionKey: undefined,
      },
    });
  }
}
