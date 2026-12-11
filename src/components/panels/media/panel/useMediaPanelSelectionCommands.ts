import { useCallback, useEffect, useRef, useState, type Dispatch, type MouseEvent as ReactMouseEvent, type SetStateAction } from 'react';
import { Logger } from '../../../../services/logger';
import { mediaNeedsRelink } from '../../../../services/project/relinkMedia';
import { isLinkedMediaDeferred, requestLinkedMedia } from '../../../../services/project/linkedMediaDemand';
import { useMediaStore as liveMediaStore } from '../../../../stores/mediaStore';
import { thumbnailCacheService } from '../../../../services/thumbnailCacheService';
import type { Composition, MediaFile, ProjectItem, useMediaStore } from '../../../../stores/mediaStore';
import type { MediaPanelContextMenu } from '../context/types';
import { collectDroppedMediaFiles, importDroppedMediaFiles } from '../dropImport';
import type { MediaPanelViewMode } from './types';
import { useTimelineStore } from '../../../../stores/timeline';
import { FACTORY_IMAGE_EDIT_LAYOUT_ID, useDockStore } from '../../../../stores/dockStore';
import { useSettingsStore } from '../../../../stores/settingsStore';
import { enterImageWorkspace } from '../../../../services/imageDocument/imageDocumentService';
import { isDockResizeActive } from '../../../dock/dockResizeDomState';
import { liveInputRuntime } from '../../../../services/mediaRuntime/liveInputRuntime';
import { isSyntheticTouchContextMenuEvent } from '../../../../hooks/useTouchContextMenu';
import { useMediaUrlDownloadDialogStore } from '../../../../stores/mediaUrlDownloadDialogStore';
import { copyTextToClipboard, findPastedDownloadUrl, readSystemClipboard } from './mediaPanelClipboard';

import { useMediaPanelCreateComposition } from './useMediaPanelCreateComposition';
import { t } from '../../../../i18n';
export { getMediaCompositionSettings } from './useMediaPanelCreateComposition';

const log = Logger.create('MediaPanel');

type MediaStoreState = ReturnType<typeof useMediaStore.getState>;

interface FloatingText {
  id: number;
  text: string;
  x: number;
  y: number;
}

interface UseMediaPanelSelectionCommandsInput {
  selectedIds: string[];
  contextMenu: MediaPanelContextMenu | null;
  viewMode: MediaPanelViewMode;
  setGridFolderId: Dispatch<SetStateAction<string | null>>;
  setContextMenu: Dispatch<SetStateAction<MediaPanelContextMenu | null>>;
  closeContextMenu: () => void;
  setSelectedMediaBoardAnnotationId: (id: string | null) => void;
  setGenerativeTrayExpanded: Dispatch<SetStateAction<boolean>>;
  getActiveParentId: () => string | null;
  getAiReferenceMediaFileIds: () => string[];
  updateAiReferenceMediaFileIds: (ids: string[]) => void;
  createComposition: MediaStoreState['createComposition'];
  updateComposition: MediaStoreState['updateComposition'];
  setSelection: MediaStoreState['setSelection'];
  addToSelection: MediaStoreState['addToSelection'];
  removeFromSelection: MediaStoreState['removeFromSelection'];
  toggleFolderExpanded: MediaStoreState['toggleFolderExpanded'];
  openCompositionTab: MediaStoreState['openCompositionTab'];
  reloadFile: MediaStoreState['reloadFile'];
  setSourceMonitorFile: MediaStoreState['setSourceMonitorFile'];
  ensureFileThumbnail: MediaStoreState['ensureFileThumbnail'];
  generateAudioProxy: MediaStoreState['generateAudioProxy'];
  generateMediaWaveform: MediaStoreState['generateMediaWaveform'];
  generateMediaSpectrogram: MediaStoreState['generateMediaSpectrogram'];
  copyMediaItems: MediaStoreState['copyMediaItems'];
  duplicateMediaItems: MediaStoreState['duplicateMediaItems'];
  pasteMediaItems: MediaStoreState['pasteMediaItems'];
  hasMediaClipboard: MediaStoreState['hasMediaClipboard'];
  folders: MediaStoreState['folders'];
  createFolder: MediaStoreState['createFolder'];
  importFiles: MediaStoreState['importFiles'];
  importFilesWithHandles: MediaStoreState['importFilesWithHandles'];
  handleDelete: () => Promise<void>;
}

function appendUniqueIds(current: string[], next: string[]): string[] {
  const seen = new Set(current);
  const result = [...current];

  for (const id of next) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }

  return result;
}

function isEditableElement(element: HTMLElement | null): boolean {
  return Boolean(
    element &&
    (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable),
  );
}

function isMediaPanelPasteTarget(root: HTMLDivElement | null, pointer: { x: number; y: number }): boolean {
  if (!root) return false;
  if (root.matches(':hover')) return true;
  if (document.activeElement && root.contains(document.activeElement)) return true;

  const rect = root.getBoundingClientRect();
  return pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= rect.bottom;
}

async function regenerateTimelineSourceThumbnails(mediaFile: MediaFile): Promise<void> {
  if (mediaFile.type !== 'video') return;

  const createdUrl = mediaFile.file ? URL.createObjectURL(mediaFile.file) : null;
  const sourceUrl = createdUrl ?? mediaFile.url;
  if (!sourceUrl) return;

  const video = document.createElement('video');
  video.src = sourceUrl;
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeoutId = window.setTimeout(() => {
        cleanup();
        reject(new Error('Video metadata timeout'));
      }, 5000);

      const cleanup = () => {
        window.clearTimeout(timeoutId);
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('error', onError);
      };

      const onReady = () => {
        cleanup();
        resolve();
      };

      const onError = () => {
        cleanup();
        reject(new Error('Video metadata failed'));
      };

      video.addEventListener('loadedmetadata', onReady, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.load();
    });

    const duration = mediaFile.duration || video.duration || 0;
    if (duration > 0) {
      await thumbnailCacheService.clearSource(mediaFile.id);
      await thumbnailCacheService.generateForSource(mediaFile.id, video, duration, mediaFile.fileHash);
    }
  } finally {
    video.pause();
    video.removeAttribute('src');
    try {
      video.load();
    } catch {
      // Ignore detached video cleanup errors.
    }
    if (createdUrl) {
      URL.revokeObjectURL(createdUrl);
    }
  }
}

export function useMediaPanelSelectionCommands({
  selectedIds,
  contextMenu,
  viewMode,
  setGridFolderId,
  setContextMenu,
  closeContextMenu,
  setSelectedMediaBoardAnnotationId,
  setGenerativeTrayExpanded,
  getActiveParentId,
  getAiReferenceMediaFileIds,
  updateAiReferenceMediaFileIds,
  createComposition,
  updateComposition,
  setSelection,
  addToSelection,
  removeFromSelection,
  toggleFolderExpanded,
  openCompositionTab,
  reloadFile,
  setSourceMonitorFile,
  ensureFileThumbnail,
  generateAudioProxy,
  generateMediaWaveform,
  generateMediaSpectrogram,
  copyMediaItems,
  duplicateMediaItems,
  pasteMediaItems,
  hasMediaClipboard,
  folders,
  createFolder,
  importFiles,
  importFilesWithHandles,
  handleDelete,
}: UseMediaPanelSelectionCommandsInput): {
  mediaPanelRootRef: { current: HTMLDivElement | null };
  floatingTexts: FloatingText[];
  handleMediaPanelMouseMove: (e: ReactMouseEvent) => void;
  handleItemClick: (id: string, e: ReactMouseEvent) => void;
  handleItemDoubleClick: (item: ProjectItem) => Promise<void>;
  handleContextMenu: (
    e: ReactMouseEvent,
    itemId?: string,
    parentId?: string | null,
    boardPosition?: { x: number; y: number },
  ) => void;
  handleToggleAiPromptReferences: (mediaFileIds: string[]) => void;
  handleCopyPrompt: (prompt: string) => void;
  handleCreateCompositionFromItem: (item: MediaFile | Composition) => Promise<void>;
  handleRegenerateMediaThumbnails: (mediaFile: MediaFile) => void;
  handleRegenerateMediaAudioProxy: (mediaFile: MediaFile, force: boolean) => void;
  handleRegenerateMediaWaveform: (mediaFile: MediaFile) => void;
  handleRegenerateMediaSpectrogram: (mediaFile: MediaFile) => void;
  handleTranscribeMedia: (mediaFile: MediaFile) => void;
  handleAnalyzeMedia: (mediaFile: MediaFile) => void;
  handleCopySelected: () => void;
  handleDuplicateSelected: () => void;
  handlePasteItems: () => void;
} {
  const mediaPanelRootRef = useRef<HTMLDivElement>(null);
  const lastPointerRef = useRef<{ x: number; y: number }>({
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0,
  });
  const floatingTextIdRef = useRef(0);
  const [floatingTexts, setFloatingTexts] = useState<FloatingText[]>([]);
  const timelineClipboardRouting = useTimelineStore((state) => {
    const hasSelection = state.selectedClipIds.size > 0 || state.selectedKeyframeIds.size > 0;
    const ownsPaste =
      hasSelection ||
      Boolean(state.clipboardData?.length) ||
      Boolean(state.clipboardKeyframes?.length) ||
      (state.maskPanelActive && state.clipboardMask !== null);
    return (hasSelection ? 1 : 0) | (ownsPaste ? 2 : 0);
  });
  const hasTimelineSelection = (timelineClipboardRouting & 1) !== 0;
  const timelineOwnsPaste = (timelineClipboardRouting & 2) !== 0;
  const invalidateTimelineCache = useTimelineStore((state) => state.invalidateCache);
  const activatePanelType = useDockStore((state) => state.activatePanelType);

  const showFloatingText = useCallback((text: string) => {
    const { x, y } = lastPointerRef.current;
    const id = ++floatingTextIdRef.current;
    setFloatingTexts((prev) => [...prev, { id, text, x, y }]);
    window.setTimeout(() => {
      setFloatingTexts((prev) => prev.filter((entry) => entry.id !== id));
    }, 900);
  }, []);

  const handleMediaPanelMouseMove = useCallback((e: ReactMouseEvent) => {
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleItemClick = useCallback((id: string, e: ReactMouseEvent) => {
    setSelectedMediaBoardAnnotationId(null);
    if (e.ctrlKey || e.metaKey) {
      if (selectedIds.includes(id)) {
        removeFromSelection(id);
      } else {
        addToSelection(id);
      }
    } else if (e.shiftKey) {
      addToSelection(id);
    } else {
      setSelection([id]);
    }
  }, [addToSelection, removeFromSelection, selectedIds, setSelectedMediaBoardAnnotationId, setSelection]);

  const handleItemDoubleClick = useCallback(async (item: ProjectItem) => {
    if (isLinkedMediaDeferred(item.id)) {
      if (!await requestLinkedMedia(item.id)) return;
      item = liveMediaStore.getState().files.find(file => file.id === item.id) ?? item;
    }
    if ('isExpanded' in item) {
      if (viewMode === 'icons') {
        setGridFolderId(item.id);
      } else {
        toggleFolderExpanded(item.id);
      }
    } else if (item.type === 'composition') {
      // Image documents edit in the Image workspace, which has no timeline.
      const inImageWorkspace = useDockStore.getState().activeSavedLayoutId === FACTORY_IMAGE_EDIT_LAYOUT_ID;
      if (!item.still && !inImageWorkspace) activatePanelType('timeline');
      await openCompositionTab(item.id, { skipAnimation: true });
      if (item.still) enterImageWorkspace();
    } else if ('liveInput' in item && item.liveInput) {
      try {
        await liveInputRuntime.connect(item.id, item.liveInput);
        invalidateTimelineCache();
      } catch (error) {
        log.warn('Could not connect live input', { id: item.id, error });
      }
    } else if ((item.type === 'video' || item.type === 'image' || item.type === 'audio') && 'file' in item && (item as MediaFile).file) {
      setSourceMonitorFile(item.id);
    } else if ('file' in item && mediaNeedsRelink(item as MediaFile)) {
      const success = await reloadFile(item.id);
      if (success) {
        log.info('File reloaded successfully');
      }
    }
  }, [activatePanelType, invalidateTimelineCache, openCompositionTab, reloadFile, setGridFolderId, setSourceMonitorFile, toggleFolderExpanded, viewMode]);

  const handleContextMenu = useCallback((
    e: ReactMouseEvent,
    itemId?: string,
    parentId?: string | null,
    boardPosition?: { x: number; y: number },
  ) => {
    e.preventDefault();
    if (isDockResizeActive()) return;
    if (itemId && !selectedIds.includes(itemId)) {
      if (e.ctrlKey || e.metaKey) {
        addToSelection(itemId);
      } else {
        setSelection([itemId]);
      }
    }
    if (itemId) {
      setSelectedMediaBoardAnnotationId(null);
    }
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      ...(isSyntheticTouchContextMenuEvent(e.nativeEvent) ? { preferAbove: true } : {}),
      itemId,
      parentId,
      boardPosition,
    });
  }, [addToSelection, selectedIds, setContextMenu, setSelectedMediaBoardAnnotationId, setSelection]);

  const handleToggleAiPromptReferences = useCallback((mediaFileIds: string[]) => {
    if (mediaFileIds.length === 0) {
      closeContextMenu();
      return;
    }

    const currentReferences = getAiReferenceMediaFileIds();
    const allSelectedReferences = mediaFileIds.every((id) => currentReferences.includes(id));
    const nextReferences = allSelectedReferences
      ? currentReferences.filter((id) => !mediaFileIds.includes(id))
      : appendUniqueIds(currentReferences, mediaFileIds);

    updateAiReferenceMediaFileIds(nextReferences);
    setGenerativeTrayExpanded(true);
    closeContextMenu();
  }, [closeContextMenu, getAiReferenceMediaFileIds, setGenerativeTrayExpanded, updateAiReferenceMediaFileIds]);

  const handleCopyPrompt = useCallback((prompt: string) => {
    void copyTextToClipboard(prompt).then(() => {
      showFloatingText(t('Copied'));
    }).catch((error) => {
      log.warn('Failed to copy generation prompt', { error });
      showFloatingText(t('Clipboard blocked'));
    }).finally(() => {
      closeContextMenu();
    });
  }, [closeContextMenu, showFloatingText]);

  const handleCreateCompositionFromItem = useMediaPanelCreateComposition({
    contextMenu, createComposition, updateComposition, openCompositionTab,
    getActiveParentId, showFloatingText, closeContextMenu,
  });

  const handleRegenerateMediaThumbnails = useCallback((mediaFile: MediaFile) => {
    void (async () => {
      await ensureFileThumbnail(mediaFile.id, { force: true });
      await regenerateTimelineSourceThumbnails(mediaFile);
    })().catch((error) => {
      log.warn('Failed to regenerate media thumbnails', {
        id: mediaFile.id,
        name: mediaFile.name,
        error,
      });
    });
    closeContextMenu();
  }, [closeContextMenu, ensureFileThumbnail]);

  const handleRegenerateMediaAudioProxy = useCallback((mediaFile: MediaFile, force: boolean) => {
    void generateAudioProxy(mediaFile.id, { force });
    closeContextMenu();
  }, [closeContextMenu, generateAudioProxy]);

  const handleRegenerateMediaWaveform = useCallback((mediaFile: MediaFile) => {
    void generateMediaWaveform(mediaFile.id, { force: true });
    closeContextMenu();
  }, [closeContextMenu, generateMediaWaveform]);

  const handleRegenerateMediaSpectrogram = useCallback((mediaFile: MediaFile) => {
    void generateMediaSpectrogram(mediaFile.id, { force: true });
    closeContextMenu();
  }, [closeContextMenu, generateMediaSpectrogram]);

  const handleTranscribeMedia = useCallback((mediaFile: MediaFile) => {
    void import('../../../../services/clipTranscriber')
      // The provider chosen in Settings > Transcription, as in the timeline clip menu.
      .then(({ transcribeMediaFile }) => transcribeMediaFile(
        mediaFile.id,
        'auto',
        { provider: useSettingsStore.getState().transcriptionProvider },
      ))
      .catch(error => log.warn('Failed to transcribe media source', {
        id: mediaFile.id,
        name: mediaFile.name,
        error,
      }));
    closeContextMenu();
  }, [closeContextMenu]);

  const handleAnalyzeMedia = useCallback((mediaFile: MediaFile) => {
    void import('../../../../services/clipAnalyzer')
      .then(({ analyzeMediaFile }) => analyzeMediaFile(mediaFile.id))
      .catch(error => log.warn('Failed to analyze media source', {
        id: mediaFile.id,
        name: mediaFile.name,
        error,
      }));
    closeContextMenu();
  }, [closeContextMenu]);

  const copyMediaSelection = useCallback((ids: string[]) => {
    copyMediaItems(ids);
    // Overwrite a stale link on the system clipboard so the next paste pastes these items.
    const names = ids.map((id) => liveMediaStore.getState().getItemById(id)?.name).filter(Boolean);
    navigator.clipboard?.writeText(names.join('\n')).catch(() => undefined);
  }, [copyMediaItems]);

  const openPastedDownloadUrl = useCallback((text: string) => {
    const url = findPastedDownloadUrl(text);
    if (!url) return false;
    closeContextMenu();
    useMediaUrlDownloadDialogStore.getState().open(url);
    return true;
  }, [closeContextMenu]);

  const handleCopySelected = useCallback(() => {
    if (selectedIds.length > 0) {
      copyMediaSelection([...selectedIds]);
      showFloatingText(t('Copied'));
    }
    closeContextMenu();
  }, [closeContextMenu, copyMediaSelection, selectedIds, showFloatingText]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length > 0) {
      duplicateMediaItems([...selectedIds]);
      showFloatingText(t('Duplicated'));
    }
    closeContextMenu();
  }, [closeContextMenu, duplicateMediaItems, selectedIds, showFloatingText]);

  const handlePasteItems = useCallback(() => {
    const pasted = pasteMediaItems(getActiveParentId());
    if (pasted.length > 0) showFloatingText(t('Pasted'));
    closeContextMenu();
  }, [closeContextMenu, getActiveParentId, pasteMediaItems, showFloatingText]);

  const importClipboardFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return false;

    await importDroppedMediaFiles(
      files.map((file) => ({ file, folderSegments: [] })),
      getActiveParentId(),
      {
        createFolder,
        existingFolders: folders,
        importFiles,
        importFilesWithHandles,
      },
    );
    showFloatingText(t('Imported'));
    closeContextMenu();
    return true;
  }, [
    closeContextMenu,
    createFolder,
    folders,
    getActiveParentId,
    importFiles,
    importFilesWithHandles,
    showFloatingText,
  ]);

  const pasteMediaPanelItems = useCallback(() => {
    const pasted = pasteMediaItems(getActiveParentId());
    if (pasted.length > 0) showFloatingText(t('Pasted'));
    closeContextMenu();
  }, [closeContextMenu, getActiveParentId, pasteMediaItems, showFloatingText]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || useMediaUrlDownloadDialogStore.getState().url) return;
      const root = mediaPanelRootRef.current;
      if (!isMediaPanelPasteTarget(root, lastPointerRef.current)) return;
      const active = document.activeElement as HTMLElement | null;
      if (isEditableElement(active)) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (hasTimelineSelection) return;
        if (selectedIds.length === 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        void handleDelete();
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === 'c') {
        if (hasTimelineSelection) return;
        if (selectedIds.length === 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        copyMediaSelection([...selectedIds]);
        showFloatingText(t('Copied'));
      } else if (key === 'v') {
        if (timelineOwnsPaste) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        void (async () => {
          const clipboard = await readSystemClipboard();
          if (await importClipboardFiles(clipboard.imageFiles)) return;
          if (openPastedDownloadUrl(clipboard.text)) return;
          if (hasMediaClipboard()) pasteMediaPanelItems();
          else showFloatingText(t('No clipboard image'));
        })().catch((error) => {
          log.warn('Failed to read image clipboard for media panel paste', { error });
          showFloatingText(t('Clipboard blocked'));
          if (hasMediaClipboard()) pasteMediaPanelItems();
        });
      } else if (key === 'd') {
        if (hasTimelineSelection) return;
        if (selectedIds.length === 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        duplicateMediaItems([...selectedIds]);
        showFloatingText(t('Duplicated'));
      }
    };
    document.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => document.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [
    copyMediaSelection,
    duplicateMediaItems,
    handleDelete,
    hasMediaClipboard,
    hasTimelineSelection,
    importClipboardFiles,
    openPastedDownloadUrl,
    pasteMediaPanelItems,
    selectedIds,
    showFloatingText,
    timelineOwnsPaste,
  ]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (useMediaUrlDownloadDialogStore.getState().url) return;
      const root = mediaPanelRootRef.current;
      if (!isMediaPanelPasteTarget(root, lastPointerRef.current)) return;
      const active = document.activeElement as HTMLElement | null;
      if (isEditableElement(active)) return;
      if (timelineOwnsPaste) return;

      const clipboardData = event.clipboardData;
      const hasClipboardFiles = Boolean(
        clipboardData &&
        (clipboardData.files.length > 0 || Array.from(clipboardData.items).some((item) => item.kind === 'file')),
      );

      event.preventDefault();
      event.stopImmediatePropagation();

      void (async () => {
        if (clipboardData && hasClipboardFiles) {
          const pastedFiles = await collectDroppedMediaFiles(clipboardData);
          if (pastedFiles.length > 0 && await importClipboardFiles(pastedFiles.map((record) => record.file))) return;
        }

        if (openPastedDownloadUrl(clipboardData?.getData('text/plain') ?? '')) return;
        if (await importClipboardFiles((await readSystemClipboard()).imageFiles)) return;

        pasteMediaPanelItems();
      })().catch((error) => {
        log.warn('Failed to paste media panel clipboard content', { error });
        showFloatingText(t('Clipboard blocked'));
      });
    };

    document.addEventListener('paste', handlePaste, { capture: true });
    return () => document.removeEventListener('paste', handlePaste, { capture: true });
  }, [
    importClipboardFiles,
    openPastedDownloadUrl,
    pasteMediaPanelItems,
    showFloatingText,
    timelineOwnsPaste,
  ]);

  return {
    mediaPanelRootRef,
    floatingTexts,
    handleMediaPanelMouseMove,
    handleItemClick,
    handleItemDoubleClick,
    handleContextMenu,
    handleToggleAiPromptReferences,
    handleCopyPrompt,
    handleCreateCompositionFromItem,
    handleRegenerateMediaThumbnails,
    handleRegenerateMediaAudioProxy,
    handleRegenerateMediaWaveform,
    handleRegenerateMediaSpectrogram,
    handleTranscribeMedia,
    handleAnalyzeMedia,
    handleCopySelected,
    handleDuplicateSelected,
    handlePasteItems,
  };
}
