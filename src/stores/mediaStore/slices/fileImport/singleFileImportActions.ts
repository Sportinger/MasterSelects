import { bindEditorAsyncStore, captureEditorAsyncMutation, discardUnpublishedMedia } from '../../../../services/project/repository/transaction/editorAsyncMutation';
import { withProjectArtifactWriteBatch } from '../../../../services/project/projectArtifactWriteBatch';
import type { MediaFile, MediaSliceCreator, MediaState } from '../../types';
import { generateId, processImport, releaseUnusedProjectCopy, type ProjectCopySource } from '../../helpers/importPipeline';
import { applyLateThumbnail, showImportWaiting } from './importWaiting';
import type { FileImportActions, ImportFileOptions } from '../fileImportSlice';
import type { FileManageActions } from '../fileManageSlice';
import { commitSignalAsset } from './signalAssetCommit';
import { resolveImportEntry, runSignalImport } from './importPlanning';
import {
  createPlaceholder,
  finalizeImportedMediaFile,
  startMediaFileAudioProxyGeneration,
  startVideoProxyGenerationIfNeeded,
} from './placeholderLifecycle';
import { fileImportLog as log, reportImportFailure } from './log';
import { switchToProjectCopyWhenDurable } from './backgroundProjectCopy';
import { msg } from '../../../../i18n';

function importMetadata(options?: ImportFileOptions) {
  return {
    ...(options?.stemInfo ? { stemInfo: structuredClone(options.stemInfo) } : {}),
    ...(options?.externalOrigin ? { externalOrigin: structuredClone(options.externalOrigin) } : {}),
  };
}

export const createSingleFileImportActions: MediaSliceCreator<Pick<FileImportActions, 'importFile'>> = (
  baseSet,
  baseGet,
) => ({
  importFile: async (file: File, parentId?: string | null, options?: ImportFileOptions) => {
    const binding = captureEditorAsyncMutation(msg('Import media'), undefined, { source: options?.undoStep });
    const { set, get } = bindEditorAsyncStore(baseSet, baseGet, binding);
    return withProjectArtifactWriteBatch(async () => {
    const existing = get().files.find((f) =>
      f.name === file.name && f.fileSize === file.size && !f.isImporting
    );
    if (existing) {
      const sourceIsMissing = !existing.file || existing.file.size <= 0;
      if (sourceIsMissing) {
        log.info(`Repairing missing source from re-import: ${file.name} (${file.size} bytes)`);
        set((state) => ({
          files: state.files.map((candidate) => (
            candidate.id === existing.id
              ? { ...candidate, isImporting: true }
              : candidate
          )),
        }));

        try {
          const result = await processImport({
            file,
            id: existing.id,
            parentId: existing.parentId,
            forceCopyToProject: true,
            typeOverride: existing.type,
            onWaiting: (phases) => showImportWaiting(baseSet, existing.id, file, phases),
          });
          if (!binding.isCurrent() || baseGet().files.find(candidate => candidate.id === existing.id)?.file !== existing.file) {
            discardUnpublishedMedia(result.mediaFile, existing);
            throw new DOMException('Media repair target changed', 'AbortError');
          }
          const repairedMediaFile = {
            ...existing,
            ...result.mediaFile,
            // Same source (name and size match): a repair must not reset its transcript, analysis or scenes.
            ...preservedSourceArtifacts(existing),
            ...importMetadata(options),
          };
          finalizeImportedMediaFile(set, get, existing.id, repairedMediaFile);
          if (result.lateThumbnailUrl) applyLateThumbnail(baseSet, baseGet, existing.id, result.lateThumbnailUrl);

          // The complete media store also owns reloadFile, which rebinds any
          // already-restored timeline clips to the repaired project source.
          const reloadFile = (get() as MediaState & Partial<FileManageActions>).reloadFile;
          if (typeof reloadFile === 'function') {
            await reloadFile(existing.id);
          }

          return get().files.find((candidate) => candidate.id === existing.id) ?? repairedMediaFile;
        } catch (error) {
          set((state) => ({
            files: state.files.map((candidate) => (
              candidate.id === existing.id && candidate.file === existing.file
                ? { ...candidate, isImporting: false }
                : candidate
            )),
          }));
          throw error;
        }
      }

      log.info(`Skipping duplicate: ${file.name} (${file.size} bytes) - already exists as ${existing.id}`);
      if (options?.stemInfo || options?.externalOrigin) {
        const updatedExisting = { ...existing, ...importMetadata(options) };
        set((state) => ({
          files: state.files.map((candidate) => candidate.id === existing.id ? updatedExisting : candidate),
        }));
        startMediaFileAudioProxyGeneration(set, get, existing.id);
        startVideoProxyGenerationIfNeeded(get, existing.id);
        return updatedExisting;
      }
      startMediaFileAudioProxyGeneration(set, get, existing.id);
      startVideoProxyGenerationIfNeeded(get, existing.id);
      return existing;
    }

    const id = generateId();
    const resolved = await resolveImportEntry(file, { id });
    binding.assertCurrent();

    if (resolved.route === 'signal') {
      const existingSignal = get().signalAssets.find((item) =>
        item.name === file.name && item.fileSize === file.size
      );
      if (existingSignal) {
        log.info(`Skipping duplicate SignalAsset: ${file.name} (${file.size} bytes) - already exists as ${existingSignal.id}`);
        return existingSignal;
      }

      log.info(`Starting Signal import: ${file.name} provider: ${resolved.plan.provider.id} size: ${file.size}`);
      const signalAsset = await runSignalImport(resolved, parentId);
      binding.assertCurrent();
      binding.run(() => commitSignalAsset(set, signalAsset));
      log.info('Signal import complete:', signalAsset.name);
      return signalAsset;
    }

    const type = resolved.type;
    log.info(`Starting: ${file.name} type: ${type} size: ${file.size}`);

    const placeholder = createPlaceholder(file, id, type, parentId);
    set((state) => ({
      files: [...state.files, placeholder],
    }));

    // A background copy no media took over yet: settled as unused if the import ends without the media.
    let unclaimedCopy: Promise<ProjectCopySource | null> | undefined;
    try {
      const result = await processImport({
        file,
        id,
        parentId,
        forceCopyToProject: options?.forceCopyToProject === true,
        projectFileName: options?.projectFileName,
        typeOverride: type,
        copyInBackground: options?.copyInBackground === true,
        onWaiting: (phases) => showImportWaiting(baseSet, id, file, phases),
      });
      unclaimedCopy = result.projectCopy;
      if (!binding.isCurrent() || baseGet().files.find(candidate => candidate.id === id)?.file !== file) {
        discardUnpublishedMedia(result.mediaFile);
        throw new DOMException('Media import target changed', 'AbortError');
      }
      const mediaFile = { ...result.mediaFile, ...importMetadata(options), ...(result.projectCopy ? { projectCopy: 'copying' as const } : {}) };
      finalizeImportedMediaFile(set, get, id, mediaFile);
      if (result.lateThumbnailUrl) applyLateThumbnail(baseSet, baseGet, id, result.lateThumbnailUrl);
      if (result.projectCopy) {
        unclaimedCopy = undefined;
        void switchToProjectCopyWhenDurable(baseSet, baseGet, id, file, result.projectCopy);
      }
      log.info('Complete:', mediaFile.name);
      return mediaFile;
    } catch (err) {
      reportImportFailure(file.name, err);
      // Never orphaned and never reported as "Copied" for media that are not there.
      if (unclaimedCopy) releaseUnusedProjectCopy(unclaimedCopy, err instanceof DOMException && err.name === 'AbortError'
        ? 'the media were replaced or removed while importing' : 'the import failed');
      set((state) => ({
        files: state.files.filter((f) => f.id !== id || f.file !== file),
      }));
      throw err;
    }
    });
  },
});

const SOURCE_ARTIFACT_FIELDS = ['transcriptStatus', 'transcript', 'transcriptArtifact', 'transcribedRanges', 'transcriptCoverage',
  'analysis', 'analysisStatus', 'analysisProgress', 'analysisCoverage', 'faceAnalysisStatus', 'faceAnalysisProgress',
  'sceneDescriptions', 'sceneDescriptionStatus', 'sceneDescriptionProgress'] as const;

/** Artifacts of an existing source that a repair re-import keeps (it is the same file). */
export function preservedSourceArtifacts(existing: MediaFile): Partial<MediaFile> {
  const kept: Partial<Record<(typeof SOURCE_ARTIFACT_FIELDS)[number], unknown>> = {};
  for (const field of SOURCE_ARTIFACT_FIELDS) {
    const value = existing[field];
    if (value !== undefined && value !== 'none') kept[field] = value;
  }
  return kept as Partial<MediaFile>;
}
