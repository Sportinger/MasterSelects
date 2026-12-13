import { scopeSample } from '../../stores/mediaStore/helpers/mediaFingerprint';
import { bakeDepthVideo, type DepthBakeOptions } from './bakeDepthVideo';
import { DEPTH_MODEL } from './depthModel';
import { readMediaSourceFingerprint } from '../project/mediaSourceValidation';
import { useMediaStore } from '../../stores/mediaStore';
import type { MediaFile } from '../../stores/mediaStore/types';
import type { DepthMapMetadata } from '../../types/depthMap';
import { runEditorAsyncAction, type EditorActionPhase } from '../project/repository/transaction/editorTransactionBinding';
import { t, msg } from '../../i18n';

/**
 * Bake once and retain provenance on the ordinary imported media asset. One Undo step: the import and the provenance
 * are the write phases of one action.
 */
export function bakeDepthMedia(source: MediaFile, name: string, options: DepthBakeOptions,
  isCurrent: () => boolean): Promise<MediaFile> {
  return runEditorAsyncAction(msg('Bake depth'), 'media', phase => bakeDepthMediaIn(phase, source, name, options, isCurrent));
}
async function bakeDepthMediaIn(phase: EditorActionPhase, source: MediaFile, name: string, options: DepthBakeOptions,
  isCurrent: () => boolean): Promise<MediaFile> {
  const file = source.file ?? (options.file instanceof File ? options.file : undefined);
  const fingerprint = source.fileHash || (file ? scopeSample(await readMediaSourceFingerprint(file)) : undefined);
  if (!fingerprint) throw new Error(t('Depth source fingerprint is unavailable. Relink the source file before baking.'));
  const valid = () => {
    options.signal.throwIfAborted();
    const current = useMediaStore.getState().files.find(item => item.id === source.id);
    if (!isCurrent() || !current || current.file !== source.file || current.url !== source.url) {
      throw new Error(t('The source or composition changed. Bake again.'));
    }
  };
  valid();
  const blob = await bakeDepthVideo(options);
  valid();
  const depthMap: DepthMapMetadata = { version: 1, sourceMediaId: source.id, sourceFingerprint: fingerprint,
    sourceStart: options.from, sourceEnd: options.to, fps: options.fps, nearIsWhite: !options.invert,
    model: DEPTH_MODEL.id, modelRevision: DEPTH_MODEL.revision, edge: options.edge, rangeSmoothing: options.smoothing };
  options.progress(1, t('Adding depth video to Media'));
  const imported = await phase(() => useMediaStore.getState().importFile(new File([blob], name, { type: 'video/mp4' }),
    undefined, { forceCopyToProject: true }));
  if (!('type' in imported) || imported.type !== 'video') throw new Error(t('Depth bake was not imported as video.'));
  // Provenance is attached even if the user changed selection during import.
  // Applying the result to an effect still requires a fresh context check.
  phase(() => useMediaStore.setState(state => ({
    files: state.files.map(item => item.id === imported.id ? { ...item, depthMap }
      : item.id === source.id && item.file === source.file && item.url === source.url ? { ...item, fileHash: fingerprint } : item),
  })));
  valid();
  return { ...imported, depthMap };
}
