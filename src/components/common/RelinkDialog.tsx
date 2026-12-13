// RelinkDialog - Dialog to relink missing media files
// Shows list of missing files, allows searching folders, updates status

import { useState, useCallback, useEffect, useRef, type ChangeEvent } from 'react';
import './WelcomeOverlay.css';
import './RelinkDialog.css';
import { Logger } from '../../services/logger';

const log = Logger.create('RelinkDialog');
import { useMediaStore, type MediaFile } from '../../stores/mediaStore';
import { projectFileService } from '../../services/project/ProjectFileService';
import { runEditorBatch } from '../../services/project/repository/transaction/editorMutationRuntime';
import {
  applyRelinkMatch,
  createRelinkCandidateMapFromFiles,
  createRelinkCandidateMapFromHandles,
  findRelinkMatch,
  mediaNeedsRelink,
  setRelinkHandleSource,
  type RelinkCandidate,
  type RelinkCandidateMap,
  type RelinkMatch,
} from '../../services/project/relinkMedia';
import {
  checkSourceRootFolder,
  getProjectMediaSourceRootStates,
  registerProjectMediaSourceRoot,
  registerProjectMediaSourceRootDescriptor,
  requestProjectMediaSourceRootAccess,
  type ProjectMediaSourceRootState,
} from '../../services/project/mediaSourceRoots';
import { mediaPickerStart, rememberPickerIdUsed, savedFolderHint } from '../../services/project/pickerMemory';
import { getProjectMediaPickerContext } from '../../services/project/projectMediaPicker';
import { t } from '../../i18n';

interface RelinkDialogProps {
  onClose: () => void;
}

interface FileStatus {
  id: string;
  name: string;
  filePath?: string;
  status: 'missing' | 'found' | 'searching';
  match?: RelinkMatch;
}

type FileSystemEntryHandle = FileSystemFileHandle | FileSystemDirectoryHandle;
type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values: () => AsyncIterableIterator<FileSystemEntryHandle>;
};

type RelinkPickerWindow = Window & typeof globalThis & {
  showDirectoryPicker: (options?: object) => Promise<FileSystemDirectoryHandle>;
  showOpenFilePicker: (options?: object) => Promise<FileSystemFileHandle[]>;
};

const IMAGE_FILE_PATTERN = /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i;
const VIDEO_FILE_PATTERN = /\.(?:3gp|avi|m4v|mkv|mov|mp4|mpe?g|webm|wmv)$/i;

function getNativeMediaAccept(statuses: FileStatus[]): string {
  const accepts = new Set<string>();
  for (const status of statuses) {
    const name = status.filePath ?? status.name;
    if (IMAGE_FILE_PATTERN.test(name)) accepts.add('image/*');
    if (VIDEO_FILE_PATTERN.test(name)) accepts.add('video/*');
  }
  return [...accepts].join(',');
}

const FOLDER_NOT_ALLOWED_MESSAGE = t('The browser does not allow whole folders like Downloads, Documents or Desktop. Choose the files themselves or a subfolder.');

function isAbortError(error: unknown): boolean {
  // A DOMException is not an Error instance in every environment.
  return (error as { name?: unknown } | null)?.name === 'AbortError';
}

function getMissingFiles(files: MediaFile[]): MediaFile[] {
  return files.filter(mediaNeedsRelink);
}

async function collectSourceRootFiles(
  dirHandle: FileSystemDirectoryHandle,
  sourceRootId: string,
): Promise<Map<string, FileSystemFileHandle>> {
  const foundFiles = new Map<string, FileSystemFileHandle>();

  const scanDirectory = async (dir: FileSystemDirectoryHandle, parentPath = ''): Promise<void> => {
    try {
      for await (const entry of (dir as IterableDirectoryHandle).values()) {
        const relativePath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
        if (entry.kind === 'file') {
          setRelinkHandleSource(entry, sourceRootId, relativePath);
          foundFiles.set(relativePath.toLowerCase(), entry);
        } else if (entry.kind === 'directory') {
          await scanDirectory(entry, relativePath);
        }
      }
    } catch (error) {
      log.warn('Error scanning source directory', { sourceRootId, error });
    }
  };

  await scanDirectory(dirHandle);
  return foundFiles;
}

function matchStatuses(
  statuses: FileStatus[],
  mediaFiles: MediaFile[],
  candidates: RelinkCandidateMap,
  direct?: { statusId: string; candidate: RelinkCandidate },
): FileStatus[] {
  const mediaById = new Map(mediaFiles.map(file => [file.id, file]));

  return statuses.map((status) => {
    if (status.status === 'found' && status.match) {
      return status;
    }

    const mediaFile = mediaById.get(status.id);
    if (!mediaFile) {
      return status;
    }

    const match = findRelinkMatch(mediaFile, candidates, {
      directCandidate: direct?.statusId === status.id ? direct.candidate : undefined,
    });

    return match
      ? { ...status, status: 'found' as const, match }
      : status;
  });
}

export function RelinkDialog({ onClose }: RelinkDialogProps) {
  const { files } = useMediaStore();
  const [fileStatuses, setFileStatuses] = useState<FileStatus[]>([]);
  const [applying, setApplying] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchedFolders, setSearchedFolders] = useState<string[]>([]);
  const [folderSelectionError, setFolderSelectionError] = useState<string>('');
  const [sourceRoots, setSourceRoots] = useState<ProjectMediaSourceRootState[]>([]);
  // The last file picked on its own: its folder can be searched for the rest, on request only.
  const [pickedFileHandle, setPickedFileHandle] = useState<FileSystemFileHandle | null>(null);
  const fileStatusesRef = useRef<FileStatus[]>([]);
  const nativeFileInputRef = useRef<HTMLInputElement>(null);
  const nativeFolderInputRef = useRef<HTMLInputElement>(null);
  const nativePhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingNativeStatusIdRef = useRef<string | null>(null);
  const pendingNativeSourceRootIdRef = useRef<string | null>(null);

  useEffect(() => {
    fileStatusesRef.current = fileStatuses;
  }, [fileStatuses]);

  useEffect(() => {
    // Safari exposes folder upload through the long-established
    // webkitdirectory input attribute instead of showDirectoryPicker().
    nativeFolderInputRef.current?.setAttribute('webkitdirectory', '');
  }, []);

  // Each applied match updates the store. Keep the current selection intact instead of
  // restarting the recursive search for every single file in the batch.
  useEffect(() => {
    if (applying) return;
    let cancelled = false;

    const initializeStatuses = async () => {
      const missingFiles = getMissingFiles(files);
      const initialStatuses: FileStatus[] = missingFiles.map(f => ({
        id: f.id,
        name: f.name,
        filePath: f.filePath,
        status: 'missing' as const,
      }));
      if (cancelled) return;
      setFileStatuses(initialStatuses);

      // Auto-scan the project folder for missing files if project is open.
      // Raw is matched first so canonical project media wins over duplicate names.
      if (projectFileService.isProjectOpen() && missingFiles.length > 0) {
        log.debug('Auto-scanning project folder...');
        const rawFiles = await projectFileService.scanRawFolder();
        if (cancelled) return;
        let updatedStatuses = initialStatuses;
        const searched: string[] = [];

        if (rawFiles.size > 0) {
          log.debug(`Found ${rawFiles.size} files in Raw folder`);
          const candidates = await createRelinkCandidateMapFromHandles(rawFiles.values());
          if (candidates.size > 0) {
            updatedStatuses = matchStatuses(updatedStatuses, missingFiles, candidates);
            searched.push(t('Raw (project folder)'));
          }
        }

        if (updatedStatuses.some(status => status.status === 'missing')) {
          const projectFiles = await projectFileService.scanProjectFolder();
          if (projectFiles.size > 0) {
            log.debug(`Found ${projectFiles.size} files in project folder`);
            const candidates = await createRelinkCandidateMapFromHandles(projectFiles.values());
            if (candidates.size > 0) {
              updatedStatuses = matchStatuses(updatedStatuses, missingFiles, candidates);
              searched.push(t('Project folder'));
            }
          }
        }

        const roots = await getProjectMediaSourceRootStates();
        if (cancelled) return;
        setSourceRoots(roots);
        for (const root of roots) {
          if (cancelled) return;
          if (root.permission !== 'granted' || !root.handle) continue;
          const sourceFiles = await collectSourceRootFiles(root.handle, root.id);
          const candidates = await createRelinkCandidateMapFromHandles(sourceFiles.values());
          if (candidates.size === 0) continue;
          updatedStatuses = matchStatuses(updatedStatuses, missingFiles, candidates);
          searched.push(root.name);
        }

        if (cancelled) return;
        setFileStatuses(updatedStatuses);
        if (searched.length > 0) {
          setSearchedFolders(searched);
        }
      }
    };

    initializeStatuses();
    return () => {
      cancelled = true;
    };
  }, [files, applying]);

  // Scan a folder for missing files
  const scanFolder = useCallback(async (
    dirHandle: FileSystemDirectoryHandle,
    preferredRootId?: string,
  ) => {
    setIsSearching(true);
    try {
      const root = await registerProjectMediaSourceRoot(dirHandle, preferredRootId, files);
      const foundFiles = await collectSourceRootFiles(dirHandle, root.id);
      log.debug(`Found ${foundFiles.size} files in ${dirHandle.name}`);

      const candidates = await createRelinkCandidateMapFromHandles(foundFiles.values());
      setFileStatuses(prev => matchStatuses(prev, files, candidates));
      setSearchedFolders(prev => [...new Set([...prev, dirHandle.name])]);
      setSourceRoots(await getProjectMediaSourceRootStates());
    } finally {
      setIsSearching(false);
    }
  }, [files]);

  // Chrome reports a blocked folder (Downloads, Documents, Desktop, home) exactly like Cancel,
  // so every folder dialog that ends without a folder explains the rule.
  const pickFolder = useCallback(async (options: object): Promise<FileSystemDirectoryHandle | null> => {
    setFolderSelectionError('');
    try {
      return await (window as RelinkPickerWindow).showDirectoryPicker({ mode: 'read', ...options });
    } catch (error) {
      if (isAbortError(error)) {
        log.info('Folder dialog ended without a folder');
        setFolderSelectionError(FOLDER_NOT_ALLOWED_MESSAGE);
      } else {
        log.error('Folder dialog failed', error);
        setFolderSelectionError(t('The folder could not be opened: {reason}', { reason: error instanceof Error ? error.message : String(error) }));
      }
      return null;
    }
  }, []);

  const handleReconnectSourceRoot = useCallback(async (root: ProjectMediaSourceRootState) => {
    let handle = await requestProjectMediaSourceRootAccess(root);
    // A remembered folder that no longer holds its saved media (moved drive, wrong earlier choice) needs a new choice.
    if (handle && !(await checkSourceRootFolder(handle, root.id, files)).holds) handle = null;
    if (!handle) {
      if (typeof (window as RelinkPickerWindow).showDirectoryPicker !== 'function') {
        const input = nativeFolderInputRef.current;
        if (!input) return;
        pendingNativeSourceRootIdRef.current = root.id;
        setFolderSelectionError('');
        input.value = '';
        input.click();
        return;
      }
      // The project's own media id (shared with the reconnect dialog), never another project's last folder.
      const picker = getProjectMediaPickerContext();
      handle = await pickFolder(mediaPickerStart({ id: picker.id, remembered: root.handle, projectFolder: picker.projectFolder }));
      if (!handle) return;
      rememberPickerIdUsed(picker.id);
    }
    const check = await checkSourceRootFolder(handle, root.id, files);
    setFolderSelectionError(check.holds ? '' : t(
      '“{folder}” does not contain the saved media of “{root}” (for example “{example}”). Choose the folder that contains “{top}”. Matching files in “{folder}” were still searched.',
      { folder: handle.name, root: root.name, example: check.expectedPath ?? '', top: check.expectedPath?.split('/')[0] ?? '' },
    ));
    await scanFolder(handle, root.id);
  }, [files, pickFolder, scanFolder]);

  // Handle browse button
  const handleBrowse = useCallback(async () => {
    if (projectFileService.activeBackend === 'native') {
      setIsSearching(true);
      try {
        const result = await projectFileService.pickAndScanFolder(t('Search folder for missing media'));
        if (!result) {
          return;
        }

        const candidates = await createRelinkCandidateMapFromHandles(result.files.values());
        setFileStatuses(prev => matchStatuses(prev, files, candidates));
        setSearchedFolders(prev => [...prev, result.name]);
      } catch (e) {
        log.error('Native browse error', e);
      } finally {
        setIsSearching(false);
      }
      return;
    }

    try {
      if (typeof (window as RelinkPickerWindow).showDirectoryPicker !== 'function') {
        const input = nativeFolderInputRef.current;
        if (!input) return;
        pendingNativeSourceRootIdRef.current = null;
        setFolderSelectionError('');
        input.value = '';
        input.click();
        return;
      }

      const remembered = sourceRoots.find(root => root.handle)?.handle;
      const picker = getProjectMediaPickerContext();
      const dirHandle = await pickFolder(mediaPickerStart({ id: picker.id, remembered, projectFolder: picker.projectFolder }));

      if (dirHandle) {
        rememberPickerIdUsed(picker.id);
        await scanFolder(dirHandle);
      }
    } catch (e) {
      log.error('Browse error', e);
    }
  }, [files, pickFolder, scanFolder, sourceRoots]);

  const handleSearchPickedFileFolder = useCallback(async () => {
    if (!pickedFileHandle) return;
    const picker = getProjectMediaPickerContext();
    const dirHandle = await pickFolder({ id: picker.id, startIn: pickedFileHandle });
    if (!dirHandle) return;
    rememberPickerIdUsed(picker.id);
    await scanFolder(dirHandle);
  }, [pickFolder, pickedFileHandle, scanFolder]);

  // Match files picked on their own. A single file belongs to the row it was picked for.
  const matchPickedFiles = useCallback((candidates: RelinkCandidateMap, pickedNames: string[], statusId: string | null) => {
    const candidate = statusId && pickedNames.length === 1 ? [...candidates.values()][0]?.[0] : undefined;
    const previous = fileStatusesRef.current;
    const updated = matchStatuses(previous, files, candidates, statusId && candidate ? { statusId, candidate } : undefined);
    const countFound = (statuses: FileStatus[]) => statuses.filter(status => status.status === 'found').length;
    const matched = countFound(updated) > countFound(previous);
    setFolderSelectionError(matched ? '' : pickedNames.length === 1
      ? t('“{name}” does not match the missing media.', { name: pickedNames[0] })
      : t('None of the {count} chosen files match the missing media.', { count: pickedNames.length }));
    fileStatusesRef.current = updated;
    setFileStatuses(updated);
  }, [files]);

  // Handle picking individual file - allows multiple selection to relink several at once
  const handlePickFile = useCallback(async (fileStatus: FileStatus) => {
    // Check how many files are still missing
    const missingFiles = fileStatuses.filter(s => s.status === 'missing');
    const allowMultiple = missingFiles.length > 1;

    if (typeof (window as RelinkPickerWindow).showOpenFilePicker !== 'function') {
      const input = nativeFileInputRef.current;
      if (!input) return;
      pendingNativeStatusIdRef.current = fileStatus.id;
      input.multiple = allowMultiple;
      input.accept = getNativeMediaAccept(allowMultiple ? missingFiles : [fileStatus]);
      input.value = '';
      input.click();
      return;
    }

    const picker = getProjectMediaPickerContext();
    try {
      const handles = await (window as RelinkPickerWindow).showOpenFilePicker({
        multiple: allowMultiple, // Allow multiple selection if there are multiple missing files
        excludeAcceptAllOption: false,
        ...mediaPickerStart({ id: picker.id, remembered: sourceRoots.find(root => root.handle)?.handle, projectFolder: picker.projectFolder }),
      });

      if (handles && handles.length > 0) {
        rememberPickerIdUsed(picker.id);
        const candidates = await createRelinkCandidateMapFromHandles(handles);
        matchPickedFiles(candidates, handles.map(handle => handle.name), fileStatus.id);
        setPickedFileHandle(handles[0] ?? null);
        log.debug(`User selected ${handles.length} file(s)`);
      }
    } catch (e) {
      if (!isAbortError(e)) {
        log.error('Pick file error', e);
        setFolderSelectionError(t('The file could not be opened: {reason}', { reason: e instanceof Error ? e.message : String(e) }));
      }
    }
  }, [fileStatuses, matchPickedFiles, sourceRoots]);

  const handleNativeFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.currentTarget.files ?? []);
    const statusId = pendingNativeStatusIdRef.current;
    pendingNativeStatusIdRef.current = null;
    event.currentTarget.value = '';
    if (selectedFiles.length === 0) return;

    matchPickedFiles(createRelinkCandidateMapFromFiles(selectedFiles), selectedFiles.map(file => file.name), statusId);
    log.debug(`User selected ${selectedFiles.length} file(s) through native input`);
  }, [matchPickedFiles]);

  const handlePickPhotos = useCallback(() => {
    const input = nativePhotoInputRef.current;
    if (!input) return;
    const missingFiles = fileStatuses.filter((status) => status.status === 'missing');
    pendingNativeStatusIdRef.current = missingFiles.length === 1 ? missingFiles[0]!.id : null;
    input.value = '';
    input.click();
  }, [fileStatuses]);

  const handleNativeFolderChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.currentTarget.files ?? []);
    const preferredRootId = pendingNativeSourceRootIdRef.current ?? undefined;
    pendingNativeSourceRootIdRef.current = null;
    event.currentTarget.value = '';
    if (selectedFiles.length === 0) return;

    const relativePath = selectedFiles[0]?.webkitRelativePath;
    const folderName = relativePath?.split('/').filter(Boolean)[0];
    if (!folderName) {
      log.warn('Folder selection did not expose relative paths');
      setFolderSelectionError(t('This selection did not include folder paths. On iPhone or iPad, use iOS/iPadOS 18.4 or newer and select the folder in Files.'));
      return;
    }

    setFolderSelectionError('');
    const root = registerProjectMediaSourceRootDescriptor(folderName, preferredRootId);
    const candidates = createRelinkCandidateMapFromFiles(selectedFiles, root);
    setFileStatuses((previous) => matchStatuses(previous, files, candidates));

    setSearchedFolders((previous) => [...previous, folderName]);
    void getProjectMediaSourceRootStates().then(setSourceRoots);
    log.debug(`Scanned ${selectedFiles.length} file(s) through Safari folder input`);
  }, [files]);

  // Apply all found files
  const applyMatches = useCallback(async () => {
    const rejected = new Set<string>();
    const appliedIds = new Set<string>();
    const errors: string[] = [];
    const found = fileStatuses.filter(status => status.status === 'found' && status.match);
    // All relinks form one undoable revision and one save instead of one commit per file.
    await runEditorBatch(`Relink ${found.length} media`, async () => {
      for (const status of found) {
        try {
          const applied = await applyRelinkMatch(status.id, status.match!);
          if (!applied) throw new Error(t('Could not reconnect “{name}”. Choose its original media file.', { name: status.name }));
          appliedIds.add(status.id);
          log.info(`Applied: ${status.name}`);
        } catch (error) {
          rejected.add(status.id);
          errors.push(error instanceof Error ? error.message : t('Could not reconnect “{name}”.', { name: status.name }));
        }
      }
    });

    if (rejected.size > 0) {
      setFileStatuses(previous => previous.filter(status => !appliedIds.has(status.id)).map(status => rejected.has(status.id)
        ? { ...status, status: 'missing', match: undefined }
        : status));
      setFolderSelectionError(errors.join(' '));
      return;
    }
    onClose();
  }, [fileStatuses, onClose]);

  const handleApply = async () => {
    if (applying) return;
    setApplying(true);
    try {
      await applyMatches();
    } finally {
      setApplying(false);
    }
  };

  const missingCount = fileStatuses.filter(s => s.status === 'missing').length;
  // One saved path per known folder tells the user which folder to choose.
  const savedRootPaths = new Map<string, string>();
  for (const file of files) {
    if (file.sourceRootId && file.sourceRelativePath && !savedRootPaths.has(file.sourceRootId)) savedRootPaths.set(file.sourceRootId, file.sourceRelativePath);
  }
  const foundCount = fileStatuses.filter(s => s.status === 'found').length;
  // Which folder to pick, from the saved locations of missing media whose folder needs choosing again.
  const missingIds = new Set(fileStatuses.filter(s => s.status === 'missing').map(s => s.id));
  const folderHint = savedFolderHint(files.filter(file => missingIds.has(file.id)), sourceRoots.filter(root => root.permission !== 'granted'));
  const usesSafariFileFallback = typeof (window as RelinkPickerWindow).showOpenFilePicker !== 'function';
  const usesSafariFolderFallback = projectFileService.activeBackend !== 'native'
    && typeof (window as RelinkPickerWindow).showDirectoryPicker !== 'function';

  return (
    <div className="welcome-overlay-backdrop" onClick={(e) => !applying && e.target === e.currentTarget && onClose()}>
      <input
        ref={nativeFileInputRef}
        type="file"
        multiple
        style={{ position: 'fixed', width: 1, height: 1, opacity: 0, pointerEvents: 'none', left: -10000, top: 0 }}
        onChange={handleNativeFileChange}
      />
      <input
        ref={nativeFolderInputRef}
        type="file"
        multiple
        style={{ position: 'fixed', width: 1, height: 1, opacity: 0, pointerEvents: 'none', left: -10000, top: 0 }}
        onChange={handleNativeFolderChange}
      />
      <input
        ref={nativePhotoInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        style={{ position: 'fixed', width: 1, height: 1, opacity: 0, pointerEvents: 'none', left: -10000, top: 0 }}
        onChange={handleNativeFileChange}
      />
      <div className="welcome-overlay relink-dialog" inert={applying} aria-busy={applying}>
        <h2 className="relink-title">{t('Relink Media')}</h2>
        <p className="relink-subtitle">
          {t('{missing} missing · {found} found', { missing: missingCount, found: foundCount })}
        </p>

        {/* File list */}
        <div className="relink-file-list">
          {fileStatuses.map(status => (
            <div
              key={status.id}
              className={`relink-file-item ${status.status}`}
              onClick={() => status.status === 'missing' && handlePickFile(status)}
            >
              <span className={`relink-status-icon ${status.status}`}>
                {status.status === 'missing' ? '!' : status.status === 'found' ? '✓' : '...'}
              </span>
              <div className="relink-file-info">
                <span className="relink-file-name">{status.name}</span>
                {status.filePath && status.filePath !== status.name && (
                  <span className="relink-file-path">{status.filePath}</span>
                )}
              </div>
              {status.status === 'missing' && (
                <button
                  className="relink-btn relink-btn-secondary relink-locate-btn"
                  aria-label={t('Locate file {name}', { name: status.name })}
                  onClick={(event) => {
                    event.stopPropagation();
                    void handlePickFile(status);
                  }}
                  onPointerUp={(event) => event.currentTarget.blur()}
                  title={missingCount > 1 ? t('Choose this file. You can select several missing files at once.') : undefined}
                  type="button"
                >
                  {t('Locate file')}
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Searched folders */}
        {searchedFolders.length > 0 && (
          <div className="relink-searched">
            {t('Searched: {folders}', { folders: searchedFolders.join(', ') })}
          </div>
        )}
        {folderSelectionError && (
          <div className="relink-folder-error" role="alert">{folderSelectionError}</div>
        )}
        {pickedFileHandle && missingCount > 0 && (
          <div className="relink-picked-folder">
            <span>{t('{count} still missing.', { count: missingCount })}</span>
            <button
              className="relink-btn relink-btn-secondary relink-locate-btn"
              onClick={() => void handleSearchPickedFileFolder()}
              onPointerUp={(event) => event.currentTarget.blur()}
              disabled={isSearching}
              type="button"
            >
              {t('Search the folder of “{name}”...', { name: pickedFileHandle.name })}
            </button>
          </div>
        )}
        {folderHint && missingCount > 0 && (
          <div className="relink-folder-hint">{t('Pick the folder that contains “{path}” (was: “{folder}”).', { path: folderHint.path, folder: folderHint.folderName })}</div>
        )}

        {sourceRoots.length > 0 && missingCount > 0 && (
          <div className="relink-known-sources">
            <span className="relink-known-sources-label">{t('Project source folders')}</span>
            <div className="relink-known-source-list">
              {sourceRoots.map((root) => (
                <button
                  key={root.id}
                  className="relink-btn relink-btn-secondary relink-source-root-btn"
                  onClick={() => void handleReconnectSourceRoot(root)}
                  onPointerUp={(event) => event.currentTarget.blur()}
                  disabled={isSearching}
                  type="button"
                >
                  <span>{t('Reconnect {name}', { name: root.name })}</span>
                  {savedRootPaths.get(root.id) && (
                    <span className="relink-source-root-hint">{t('contains {path}', { path: savedRootPaths.get(root.id) ?? '' })}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="relink-actions">
          <div className="relink-source-actions">
            {usesSafariFileFallback && (
              <button
                className="relink-btn relink-btn-secondary"
                onClick={handlePickPhotos}
                disabled={missingCount === 0}
              >
                {t('Photos / Videos...')}
              </button>
            )}
            <button
              className="relink-btn relink-btn-secondary"
              onClick={handleBrowse}
              disabled={isSearching}
              title={usesSafariFolderFallback
                ? t('This opens the iPad Files app. The Photos library is available through Photos / Videos.')
                : undefined}
            >
              {isSearching ? t('Searching...') : usesSafariFolderFallback ? t('Files / Folder...') : t('Search Folder...')}
            </button>
          </div>
          <div className="relink-actions-right">
            <button className="relink-btn" onClick={onClose}>
              {t('Cancel')}
            </button>
            <button
              className="relink-btn relink-btn-primary"
              onClick={handleApply}
              disabled={applying || foundCount === 0}
            >
              {applying ? t('Reconnecting media…') : t('Apply ({count})', { count: foundCount })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
