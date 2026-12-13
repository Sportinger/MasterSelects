import { findImportedSource } from './importIdentity';
import { bindEditorAsyncStore, captureEditorAsyncMutation, discardUnpublishedMedia } from '../../../../services/project/repository/transaction/editorAsyncMutation';
import type { MediaFile, MediaSliceCreator } from '../../types';
import { generateId, processImport } from '../../helpers/importPipeline';
import type { FileImportActions } from '../fileImportSlice';
import {
  finalizeImportedMediaFile,
  updatePlaceholderImportProgress,
} from './placeholderLifecycle';
import { fileImportLog as log } from './log';
import { msg } from '../../../../i18n';

export const createGaussianImportActions: MediaSliceCreator<Pick<
  FileImportActions,
  'importGaussianAvatar' | 'importGaussianSplat'
>> = (baseSet, baseGet) => ({
  importGaussianAvatar: async (file: File, parentId?: string | null) => {
    void parentId;
    log.warn(`Blocked legacy gaussian-avatar import of file "${file.name}"`);
    throw new Error('Legacy gaussian-avatar import is disabled. Import a gaussian-splat scene file instead.');

  },

  importGaussianSplat: async (file: File, parentId?: string | null) => {
    const binding = captureEditorAsyncMutation(msg('Import splat'));
    const { set, get } = bindEditorAsyncStore(baseSet, baseGet, binding);
    const existing = await findImportedSource(() => get().files, file);
    binding.assertCurrent();
    if (existing) {
      log.info(`Skipping duplicate gaussian splat: ${file.name} (${file.size} bytes) - already exists as ${existing.id}`);
      return existing;
    }

    const id = generateId();
    log.info(`Starting gaussian splat import: ${file.name} type: ${file.type} size: ${file.size}`);

    const placeholder: MediaFile = {
      id,
      name: file.name,
      type: 'gaussian-splat',
      parentId: parentId ?? null,
      createdAt: Date.now(),
      file,
      url: '',
      fileSize: file.size,
      importProgress: 0,
      isImporting: true,
    };
    set((state) => ({
      files: [...state.files, placeholder],
    }));

    try {
      const result = await processImport({
        file,
        id,
        parentId,
        typeOverride: 'gaussian-splat',
        onProgress: (progress) => {
          set((state) => updatePlaceholderImportProgress(state, id, progress));
        },
      });
      if (!binding.isCurrent() || baseGet().files.find(candidate => candidate.id === id)?.file !== file) { discardUnpublishedMedia(result.mediaFile); throw new DOMException('Splat import target changed', 'AbortError'); }
      finalizeImportedMediaFile(set, get, id, result.mediaFile);
      log.info('Gaussian splat import complete:', result.mediaFile.name);
      return result.mediaFile;
    } catch (err) {
      log.error(`Gaussian splat import failed for file "${file.name}"`, err);
      set((state) => ({
        files: state.files.filter((f) => f.id !== id || f.file !== file),
      }));
      throw err;
    }
  },
});
