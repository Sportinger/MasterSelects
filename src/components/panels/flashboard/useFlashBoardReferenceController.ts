import { isSeedanceExtendedModel } from '../../../services/kieAi/seedanceModels';
import {
  useCallback,
  type DragEvent as ReactDragEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type {
  FlashBoardComposerState,
  FlashBoardHoveredComposerReference,
} from '../../../stores/flashboardStore';
import type { MediaFile } from '../../../stores/mediaStore';
import {
  getSeedanceReferenceValidationError,
  isSeedanceProviderId,
} from '../../../services/flashboard/seedanceReferenceRules';
import type { CatalogEntry } from '../../../services/flashboard/types';
import { buildFlashBoardReferenceBadges } from './FlashBoardReferenceBadgePlanner';
import type { ComposerReferenceSlot } from './FlashBoardReferenceStrip';
import {
  appendReferenceMediaFileIds,
  clampReferenceMediaFileIds,
  isReferenceableMediaType,
  reorderReferenceMediaFileIds,
} from './FlashBoardReferenceMediaPlanner';
import { buildFlashBoardReferenceRolePatch } from './FlashBoardReferenceAssignmentPlanner';
import { runFlashBoardReferenceTransition } from './FlashBoardReferenceTransition';
import { useFlashBoardReferenceCommands } from './useFlashBoardReferenceCommands';
import { useFlashBoardReferenceDrop } from './useFlashBoardReferenceDrop';
import { useFlashBoardReferenceFocus } from './useFlashBoardReferenceFocus';
import {
  buildSeedancePromptReferences,
  getSeedancePromptReferenceToken,
  getSeedancePromptReferenceTokens,
  insertSeedancePromptReferenceTokens,
  remapSeedancePromptReferenceTokens,
} from './SeedancePromptReferences';
import { t } from '../../../i18n';

type ReferenceControllerEntry = Pick<
  CatalogEntry,
  | 'maxReferenceImages'
  | 'maxReferenceMedia'
  | 'referenceInputKinds'
  | 'requiredReferenceMediaType'
  | 'supportsImageToVideo'
> | null | undefined;

const EMPTY_REFERENCE_MEDIA_FILE_IDS: string[] = [];

interface UseFlashBoardReferenceValidationControllerInput {
  composer: FlashBoardComposerState;
  mediaFiles: MediaFile[];
  providerId: string;
}

interface UseFlashBoardReferenceControllerInput {
  chatPanelOpen: boolean;
  composer: FlashBoardComposerState;
  isAudioMode: boolean;
  mediaFiles: MediaFile[];
  multiShots: boolean;
  onPromptChange: (value: string) => void;
  prompt: string;
  providerId: string;
  selectedEntry: ReferenceControllerEntry;
  setHoveredComposerReference: (reference: FlashBoardHoveredComposerReference | null) => void;
  updateComposer: (patch: Partial<FlashBoardComposerState>) => void;
}

function buildMediaFilesById(mediaFiles: MediaFile[]): ReadonlyMap<string, MediaFile> {
  return new Map(mediaFiles.map((file) => [file.id, file]));
}

function findNearestReferenceSlotKey(container: ParentNode, clientX: number, clientY: number): string | null {
  for (const element of container.querySelectorAll<HTMLElement>('[data-slot-key]')) {
    const rect = element.getBoundingClientRect();
    if (
      clientX >= rect.left
      && clientX <= rect.right
      && clientY >= rect.top
      && clientY <= rect.bottom
    ) {
      return element.dataset.slotKey ?? null;
    }
  }

  return null;
}

function buildReferenceSlots({
  hasEndFrame,
  hasStartFrame,
  multiShots,
  selectedEntry,
  supportsEndFrameReference,
  supportsTimelineReferenceRoles,
}: {
  hasEndFrame: boolean;
  hasStartFrame: boolean;
  multiShots: boolean;
  selectedEntry: ReferenceControllerEntry;
  supportsEndFrameReference: boolean;
  supportsTimelineReferenceRoles: boolean;
}): ComposerReferenceSlot[] {
  if (!selectedEntry) {
    return [];
  }

  const inputKinds = selectedEntry.referenceInputKinds ?? (
    selectedEntry.requiredReferenceMediaType === 'video'
      ? ['video-input' as const]
      : selectedEntry.supportsImageToVideo
        ? ['start-frame' as const, 'end-frame' as const]
        : []
  );
  const slots: ComposerReferenceSlot[] = [];

  const addSlot = (slot: ComposerReferenceSlot) => {
    if (!slots.some((existing) => existing.key === slot.key)) {
      slots.push(slot);
    }
  };

  if (
    inputKinds.includes('start-frame')
    && supportsTimelineReferenceRoles
    && !hasStartFrame
  ) {
    addSlot({
      key: 'start-frame',
      role: 'start',
      roleLabel: 'IN',
      title: t('Start frame input'),
      displayName: 'Start frame',
      accepts: ['image'],
    });
  }

  if (
    inputKinds.includes('end-frame')
    && supportsEndFrameReference
    && !multiShots
    && !hasEndFrame
  ) {
    addSlot({
      key: 'end-frame',
      role: 'end',
      roleLabel: 'OUT',
      title: t('End frame input'),
      displayName: 'End frame',
      accepts: ['image'],
    });
  }

  if (inputKinds.includes('image-reference')) {
    addSlot({
      key: 'image-reference',
      role: 'reference',
      roleLabel: 'REF',
      title: t('Image reference input'),
      displayName: 'Image reference',
      accepts: ['image'],
    });
  }

  if (inputKinds.includes('video-reference')) {
    addSlot({
      key: 'video-reference',
      role: 'reference',
      roleLabel: 'VID',
      title: t('Video reference input'),
      displayName: 'Video reference',
      className: 'video-reference',
      accepts: ['video'],
    });
  }

  if (inputKinds.includes('audio-reference')) {
    addSlot({
      key: 'audio-reference',
      role: 'reference',
      roleLabel: 'AUD',
      title: t('Audio reference input'),
      displayName: 'Audio reference',
      className: 'audio-reference',
      accepts: ['audio'],
    });
  }

  if (inputKinds.includes('video-input')) {
    addSlot({
      key: 'video-input',
      role: 'reference',
      roleLabel: 'VID',
      title: t('Required video input'),
      displayName: 'Video input',
      className: 'video-input',
      accepts: ['video'],
    });
  }

  return slots;
}

export function useFlashBoardReferenceValidationController({
  composer,
  mediaFiles,
  providerId,
}: UseFlashBoardReferenceValidationControllerInput) {
  const mediaFilesById = useMemo(() => buildMediaFilesById(mediaFiles), [mediaFiles]);
  const hasSeedanceAudioReferenceInput = useMemo(
    () => (composer.referenceMediaFileIds ?? []).some((mediaFileId) => (
      mediaFilesById.get(mediaFileId)?.type === 'audio'
    )),
    [composer.referenceMediaFileIds, mediaFilesById],
  );
  const hasSeedanceVisualReferenceInput = useMemo(
    () => Boolean(composer.startMediaFileId || composer.endMediaFileId)
      || (composer.referenceMediaFileIds ?? []).some((mediaFileId) => {
        const mediaType = mediaFilesById.get(mediaFileId)?.type;
        return mediaType === 'image' || mediaType === 'video';
      }),
    [
      composer.endMediaFileId,
      composer.referenceMediaFileIds,
      composer.startMediaFileId,
      mediaFilesById,
    ],
  );
  const hasImageReferenceInput = useMemo(
    () => [composer.startMediaFileId, composer.endMediaFileId, ...(composer.referenceMediaFileIds ?? [])]
      .some((mediaFileId) => mediaFilesById.get(mediaFileId ?? '')?.type === 'image'),
    [
      composer.endMediaFileId,
      composer.referenceMediaFileIds,
      composer.startMediaFileId,
      mediaFilesById,
    ],
  );
  const hasVideoReferenceInput = useMemo(
    () => (composer.referenceMediaFileIds ?? []).some((mediaFileId) => (
      mediaFilesById.get(mediaFileId)?.type === 'video'
    )),
    [composer.referenceMediaFileIds, mediaFilesById],
  );
  const referenceMediaStats = useMemo(() => (composer.referenceMediaFileIds ?? []).reduce((stats, mediaFileId) => {
    const mediaFile = mediaFilesById.get(mediaFileId);
    if (mediaFile?.type === 'image') stats.imageCount += 1;
    if (mediaFile?.type === 'video') {
      stats.videoCount += 1;
      stats.videoDuration += mediaFile.duration ?? 0;
    }
    if (mediaFile?.type === 'audio') {
      stats.audioCount += 1;
      stats.audioDuration += mediaFile.duration ?? 0;
    }
    return stats;
  }, {
    audioCount: 0,
    audioDuration: 0,
    imageCount: 0,
    videoCount: 0,
    videoDuration: 0,
  }), [composer.referenceMediaFileIds, mediaFilesById]);
  const seedanceReferenceModeActive = isSeedanceProviderId(providerId)
    && (composer.referenceMediaFileIds ?? []).length > 0;
  const seedanceReferenceValidationError = getSeedanceReferenceValidationError({
    audioReferenceCount: referenceMediaStats.audioCount,
    audioReferenceDuration: referenceMediaStats.audioDuration,
    hasExactFrames: Boolean(composer.startMediaFileId || composer.endMediaFileId),
    hasReferenceMedia: (composer.referenceMediaFileIds ?? []).length > 0,
    imageReferenceCount: referenceMediaStats.imageCount,
    providerId,
    videoReferenceCount: referenceMediaStats.videoCount,
    videoReferenceDuration: referenceMediaStats.videoDuration,
  });

  return {
    hasAudioReferenceInput: hasSeedanceAudioReferenceInput,
    hasImageReferenceInput,
    hasVisualReferenceInput: hasSeedanceVisualReferenceInput,
    hasVideoReferenceInput,
    referenceVideoDuration: referenceMediaStats.videoDuration,
    seedanceReferenceModeActive,
    seedanceReferenceValidationError,
  };
}

export function useFlashBoardReferenceController({
  chatPanelOpen,
  composer,
  isAudioMode,
  mediaFiles,
  multiShots,
  onPromptChange,
  prompt,
  providerId,
  selectedEntry,
  setHoveredComposerReference,
  updateComposer,
}: UseFlashBoardReferenceControllerInput) {
  const referenceMediaFileIds = composer.referenceMediaFileIds ?? EMPTY_REFERENCE_MEDIA_FILE_IDS;
  const [activeReferenceSlotKey, setActiveReferenceSlotKey] = useState<string | null>(null);
  const activeReferenceSlotKeyRef = useRef<string | null>(activeReferenceSlotKey);
  const currentReferenceMediaFileIdsRef = useRef(referenceMediaFileIds);
  useLayoutEffect(() => {
    currentReferenceMediaFileIdsRef.current = referenceMediaFileIds;
  }, [referenceMediaFileIds]);
  useLayoutEffect(() => {
    activeReferenceSlotKeyRef.current = activeReferenceSlotKey;
  }, [activeReferenceSlotKey]);

  const {
    handleReferenceStripPointerLeave,
    referenceStripRef,
    updateReferenceCardFocus,
  } = useFlashBoardReferenceFocus();
  const mediaFilesById = useMemo(() => buildMediaFilesById(mediaFiles), [mediaFiles]);
  const maxReferenceMedia = selectedEntry?.maxReferenceMedia ?? selectedEntry?.maxReferenceImages;
  const effectiveReferenceMediaFileIds = useMemo(
    () => clampReferenceMediaFileIds(referenceMediaFileIds, maxReferenceMedia),
    [maxReferenceMedia, referenceMediaFileIds],
  );
  const seedancePromptReferencesEnabled = isSeedanceExtendedModel(providerId);
  const seedancePromptReferences = useMemo(() => buildSeedancePromptReferences(
    effectiveReferenceMediaFileIds,
    (mediaFileId) => mediaFilesById.get(mediaFileId)?.type,
  ), [effectiveReferenceMediaFileIds, mediaFilesById]);
  const seedancePromptReferenceTokens = useMemo(
    () => getSeedancePromptReferenceTokens(seedancePromptReferences),
    [seedancePromptReferences],
  );
  const previousSeedancePromptReferencesRef = useRef(seedancePromptReferences);
  useEffect(() => {
    const previousReferences = previousSeedancePromptReferencesRef.current;
    previousSeedancePromptReferencesRef.current = seedancePromptReferences;
    if (!seedancePromptReferencesEnabled) return;

    const remappedPrompt = remapSeedancePromptReferenceTokens(
      prompt,
      previousReferences,
      seedancePromptReferences,
    );
    if (remappedPrompt !== prompt) onPromptChange(remappedPrompt);
  }, [onPromptChange, prompt, seedancePromptReferences, seedancePromptReferencesEnabled]);
  const supportsTimelineReferenceRoles = !isAudioMode && selectedEntry?.supportsImageToVideo === true;
  const supportsEndFrameReference = supportsTimelineReferenceRoles && !multiShots;

  const getCurrentReferenceMediaFileIds = useCallback(
    () => currentReferenceMediaFileIdsRef.current,
    [],
  );
  const updateReferenceMediaFileIds = useCallback((nextReferenceMediaFileIds: string[]) => {
    updateComposer({ referenceMediaFileIds: nextReferenceMediaFileIds });
  }, [updateComposer]);
  const handleReorderComposerReference = useCallback((draggedId: string, targetId: string) => {
    const currentIds = getCurrentReferenceMediaFileIds();
    const reorderedIds = reorderReferenceMediaFileIds(currentIds, draggedId, targetId);
    if (reorderedIds === currentIds) return;

    runFlashBoardReferenceTransition(() => updateReferenceMediaFileIds(reorderedIds));
  }, [getCurrentReferenceMediaFileIds, updateReferenceMediaFileIds]);
  const {
    clearReferenceDragOver,
    getReferenceMediaFileIdsFromTransfer,
    handleReferenceDragLeave,
    handleReferenceDragOver,
    handleReferenceDrop,
    hasReferenceDragType,
    isReferenceDragOver,
    markSlotDropHandled,
  } = useFlashBoardReferenceDrop({
    appendReferenceMediaFileIds,
    clampReferenceMediaFileIds,
    getCurrentReferenceMediaFileIds,
    isReferenceableMediaType,
    maxReferenceMedia,
    mediaFilesById,
    updateReferenceMediaFileIds,
  });
  const handlePromptReferenceDragOver = useCallback((event: ReactDragEvent<HTMLTextAreaElement>) => {
    if (!seedancePromptReferencesEnabled || !hasReferenceDragType(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  }, [hasReferenceDragType, seedancePromptReferencesEnabled]);
  const handlePromptReferenceDrop = useCallback((event: ReactDragEvent<HTMLTextAreaElement>) => {
    if (!seedancePromptReferencesEnabled || !hasReferenceDragType(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    clearReferenceDragOver();

    const droppedIds = getReferenceMediaFileIdsFromTransfer(event.dataTransfer);
    const nextReferenceMediaFileIds = clampReferenceMediaFileIds(
      appendReferenceMediaFileIds(getCurrentReferenceMediaFileIds(), droppedIds),
      maxReferenceMedia,
    );
    const nextReferences = buildSeedancePromptReferences(
      nextReferenceMediaFileIds,
      (mediaFileId) => mediaFilesById.get(mediaFileId)?.type,
    );
    const tokens = droppedIds.flatMap((mediaFileId) => {
      const token = getSeedancePromptReferenceToken(nextReferences, mediaFileId);
      return token ? [token] : [];
    });
    if (tokens.length === 0) return;

    const textarea = event.currentTarget;
    const insertion = insertSeedancePromptReferenceTokens(
      prompt,
      tokens,
      textarea.selectionStart ?? prompt.length,
      textarea.selectionEnd ?? prompt.length,
    );
    updateReferenceMediaFileIds(nextReferenceMediaFileIds);
    onPromptChange(insertion.prompt);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(insertion.caret, insertion.caret);
    });
  }, [
    clearReferenceDragOver,
    getCurrentReferenceMediaFileIds,
    getReferenceMediaFileIdsFromTransfer,
    hasReferenceDragType,
    maxReferenceMedia,
    mediaFilesById,
    onPromptChange,
    prompt,
    seedancePromptReferencesEnabled,
    updateReferenceMediaFileIds,
  ]);
  const handleReferenceSlotDragOver = useCallback((
    slot: ComposerReferenceSlot,
    event: ReactDragEvent<HTMLDivElement>,
  ) => {
    if (!hasReferenceDragType(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setActiveReferenceSlotKey(slot.key);
  }, [hasReferenceDragType]);
  const applyReferenceSlotDrop = useCallback((
    slot: ComposerReferenceSlot,
    dataTransfer: DataTransfer,
  ) => {
    const mediaFileId = getReferenceMediaFileIdsFromTransfer(dataTransfer)
      .find((candidateId) => {
        const mediaType = mediaFilesById.get(candidateId)?.type;
        return !slot.accepts?.length || slot.accepts.includes(mediaType as 'image' | 'video' | 'audio');
      });
    if (!mediaFileId) {
      return;
    }

    runFlashBoardReferenceTransition(() => {
      updateComposer(buildFlashBoardReferenceRolePatch({
        composer,
        effectiveReferenceMediaFileIds,
        maxReferenceMedia,
        mediaFileId,
        role: slot.role,
      }));
    });
    setHoveredComposerReference({ mediaFileId, role: slot.role });
  }, [
    composer,
    effectiveReferenceMediaFileIds,
    getReferenceMediaFileIdsFromTransfer,
    maxReferenceMedia,
    mediaFilesById,
    setHoveredComposerReference,
    updateComposer,
  ]);
  const handleReferenceSlotDrop = useCallback((
    slot: ComposerReferenceSlot,
    event: ReactDragEvent<HTMLDivElement>,
  ) => {
    if (!hasReferenceDragType(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    markSlotDropHandled(event);
    setActiveReferenceSlotKey(null);
    clearReferenceDragOver();
    applyReferenceSlotDrop(slot, event.dataTransfer);
  }, [
    applyReferenceSlotDrop,
    clearReferenceDragOver,
    hasReferenceDragType,
    markSlotDropHandled,
  ]);
  const {
    handleComposerReferenceRoleChange,
    handleRemoveComposerReference,
  } = useFlashBoardReferenceCommands({
    clampReferenceMediaFileIds,
    composerEndMediaFileId: composer.endMediaFileId,
    composerStartMediaFileId: composer.startMediaFileId,
    effectiveReferenceMediaFileIds,
    maxReferenceMedia,
    setHoveredComposerReference,
    supportsEndFrameReference,
    supportsTimelineReferenceRoles,
    updateComposer,
  });
  const composerReferenceBadges = useMemo(() => buildFlashBoardReferenceBadges({
    endMediaFileId: composer.endMediaFileId,
    isReferenceableMediaType,
    mediaFilesById,
    referenceMediaFileIds: effectiveReferenceMediaFileIds,
    startMediaFileId: composer.startMediaFileId,
  }), [
    composer.endMediaFileId,
    composer.startMediaFileId,
    effectiveReferenceMediaFileIds,
    mediaFilesById,
  ]);
  const composerReferenceSlots = useMemo(() => {
    const slots = buildReferenceSlots({
      hasEndFrame: Boolean(composer.endMediaFileId),
      hasStartFrame: Boolean(composer.startMediaFileId),
      multiShots,
      selectedEntry,
      supportsEndFrameReference,
      supportsTimelineReferenceRoles,
    });

    return chatPanelOpen
      ? slots.filter((slot) => slot.roleLabel === 'REF')
      : slots;
  }, [
    chatPanelOpen,
    composer.endMediaFileId,
    composer.startMediaFileId,
    multiShots,
    selectedEntry,
    supportsEndFrameReference,
    supportsTimelineReferenceRoles,
  ]);
  const currentReferenceSlotsRef = useRef(composerReferenceSlots);
  useLayoutEffect(() => {
    currentReferenceSlotsRef.current = composerReferenceSlots;
  }, [composerReferenceSlots]);
  const getPromptRefineMediaFile = useCallback(
    (mediaFileId: string) => mediaFilesById.get(mediaFileId),
    [mediaFilesById],
  );
  const referenceItemCount = composerReferenceBadges.length + composerReferenceSlots.length;
  const referenceSlotColumns = Math.ceil(composerReferenceSlots.length / 2);
  const handleReferenceRootDragOverCapture = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasReferenceDragType(event.dataTransfer)) {
      return;
    }

    const slotKey = findNearestReferenceSlotKey(event.currentTarget, event.clientX, event.clientY);
    setActiveReferenceSlotKey(slotKey);
    if (slotKey) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }, [hasReferenceDragType]);
  const handleReferenceRootDropCapture = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasReferenceDragType(event.dataTransfer)) {
      return;
    }

    const slotKey = findNearestReferenceSlotKey(event.currentTarget, event.clientX, event.clientY)
      ?? activeReferenceSlotKey;
    const slot = composerReferenceSlots.find((candidate) => candidate.key === slotKey);
    if (!slot) {
      return;
    }

    handleReferenceSlotDrop(slot, event);
  }, [
    activeReferenceSlotKey,
    composerReferenceSlots,
    handleReferenceSlotDrop,
    hasReferenceDragType,
  ]);
  const handleReferenceRootDragLeaveCapture = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setActiveReferenceSlotKey(null);
    }
  }, []);
  useEffect(() => {
    const handleWindowDragOver = (event: globalThis.DragEvent) => {
      const dataTransfer = event.dataTransfer;
      if (!dataTransfer || !hasReferenceDragType(dataTransfer)) {
        return;
      }

      const slotKey = findNearestReferenceSlotKey(document, event.clientX, event.clientY);
      setActiveReferenceSlotKey(slotKey);
      if (slotKey) {
        event.preventDefault();
        dataTransfer.dropEffect = 'copy';
      }
    };
    const handleWindowDrop = (event: globalThis.DragEvent) => {
      const dataTransfer = event.dataTransfer;
      if (!dataTransfer || !hasReferenceDragType(dataTransfer)) {
        return;
      }

      const slotKey = findNearestReferenceSlotKey(document, event.clientX, event.clientY)
        ?? activeReferenceSlotKeyRef.current;
      const slot = currentReferenceSlotsRef.current.find((candidate) => candidate.key === slotKey);
      if (!slot) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setActiveReferenceSlotKey(null);
      clearReferenceDragOver();
      applyReferenceSlotDrop(slot, dataTransfer);
    };

    window.addEventListener('dragover', handleWindowDragOver, true);
    window.addEventListener('drop', handleWindowDrop, true);
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver, true);
      window.removeEventListener('drop', handleWindowDrop, true);
    };
  }, [
    applyReferenceSlotDrop,
    clearReferenceDragOver,
    hasReferenceDragType,
  ]);
  const showComposerReferences = referenceItemCount > 0;
  const composerStyle = useMemo<CSSProperties | undefined>(() => (
    showComposerReferences
      ? ({ '--fb-reference-strip-width': `${Math.max(80, composerReferenceBadges.length * 80 + referenceSlotColumns * 74 + 4)}px` } as CSSProperties)
      : undefined
  ), [composerReferenceBadges.length, referenceSlotColumns, showComposerReferences]);

  return {
    activeReferenceSlotKey,
    composerReferenceBadges,
    composerReferenceSlots,
    composerStyle,
    effectiveReferenceMediaFileIds,
    getPromptRefineMediaFile,
    handleComposerReferenceRoleChange,
    handlePromptReferenceDragOver,
    handlePromptReferenceDrop,
    handleReferenceDragLeave,
    handleReferenceDragOver,
    handleReferenceDrop,
    handleReferenceRootDragLeaveCapture,
    handleReferenceRootDragOverCapture,
    handleReferenceRootDropCapture,
    handleReferenceStripPointerLeave,
    handleReferenceSlotDragOver,
    handleReferenceSlotDrop,
    handleReorderComposerReference,
    handleRemoveComposerReference,
    isReferenceDragOver,
    maxReferenceMedia,
    seedancePromptReferencesEnabled,
    seedancePromptReferenceTokens,
    referenceStripRef,
    showComposerReferences,
    supportsEndFrameReference,
    supportsTimelineReferenceRoles,
    updateReferenceCardFocus,
  };
}
