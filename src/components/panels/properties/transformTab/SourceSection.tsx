import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';

import { isLiveInputUsedOutsideComposition } from '../../../../services/liveInputTimeline';
import { connectAndPersistLiveInput } from '../../../../services/mediaRuntime/liveInputConnection';
import { liveInputRuntime } from '../../../../services/mediaRuntime/liveInputRuntime';
import { useMediaStore } from '../../../../stores/mediaStore';
import { useTimelineStore } from '../../../../stores/timeline';
import type { LiveInputSource } from '../../../../types/liveInput';
import { LiveInputDialog } from '../../media/LiveInputDialog';
import { LayerModeControls } from './LayerModeControls';
import './SourceSection.css';
import { t } from '../../../../i18n';

const MEDIA_FILE_MIME = 'application/x-media-file-id';
const COMPOSITION_MIME = 'application/x-composition-id';

interface SourceSectionProps {
  clipId: string;
  freeRun: boolean;
  isEffectively3D: boolean;
  isLocked3D: boolean;
  mediaFileId?: string;
  supportsFreeRun: boolean;
  onFreeRunToggle: () => void;
  onToggle3D: () => void;
}

function isSupportedSourceDrag(event: DragEvent<HTMLElement>): boolean {
  const types = Array.from(event.dataTransfer.types);
  return types.includes(MEDIA_FILE_MIME) || types.includes(COMPOSITION_MIME);
}

function liveSourceName(
  source: LiveInputSource,
  fallbackName: string,
  compositions: ReadonlyArray<{ id: string; name: string }>,
): string {
  if (source.kind === 'display') return source.displayLabel || fallbackName || t('Live Display');
  if (source.kind === 'video-device') return source.deviceLabel || fallbackName || t('Live Camera');
  const composition = compositions.find((candidate) => candidate.id === source.compositionId);
  return t('{name} Feedback', { name: composition?.name ?? t('Composition') });
}

export const SourceSection = memo(function SourceSection({
  clipId,
  freeRun,
  isEffectively3D,
  isLocked3D,
  mediaFileId,
  supportsFreeRun,
  onFreeRunToggle,
  onToggle3D,
}: SourceSectionProps) {
  // Only the fields shown here, not the clip or clips array: a transform drag replaces both on every
  // sample and must not re-render this memoised section.
  const compositionId = useTimelineStore((state) => state.clips.find((candidate) => candidate.id === clipId)?.compositionId);
  // The source object keeps its identity across transform edits (they copy the clip, not its source).
  const clipSource = useTimelineStore((state) => state.clips.find((candidate) => candidate.id === clipId)?.source);
  const liveInputId = clipSource?.liveInputId;
  const replaceClipSource = useTimelineStore((state) => state.replaceClipSource);
  const replaceClipSourceWithComposition = useTimelineStore((state) => state.replaceClipSourceWithComposition);
  const mediaFile = useMediaStore((state) => (
    mediaFileId ? state.files.find((candidate) => candidate.id === mediaFileId) : undefined
  ));
  const composition = useMediaStore((state) => (
    compositionId
      ? state.compositions.find((candidate) => candidate.id === compositionId)
      : undefined
  ));
  const compositions = useMediaStore((state) => state.compositions);
  const activeCompositionId = useMediaStore((state) => state.activeCompositionId);
  const updateLiveInputSource = useMediaStore((state) => state.updateLiveInputSource);
  useSyncExternalStore(
    (listener) => liveInputRuntime.subscribe(listener),
    () => liveInputRuntime.getRevision(),
    () => 0,
  );
  const liveInputSource = mediaFile?.liveInput;
  const isLiveInput = Boolean(liveInputId && liveInputSource);
  const isLiveInputConnected = Boolean(liveInputId && liveInputRuntime.getVideoElement(liveInputId));
  const activeComposition = compositions.find((candidate) => candidate.id === activeCompositionId) ?? null;
  const [dragActive, setDragActive] = useState(false);
  const [dropHintActive, setDropHintActive] = useState(false);
  const [liveSourceDialogOpen, setLiveSourceDialogOpen] = useState(false);
  const [liveSourcePending, setLiveSourcePending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const dropHintTimeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(dropHintTimeoutRef.current);
  }, []);

  const showDropHint = useCallback(() => {
    setDropHintActive(true);
    window.clearTimeout(dropHintTimeoutRef.current);
    dropHintTimeoutRef.current = window.setTimeout(() => {
      setDropHintActive(false);
    }, 1600);
  }, []);

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (isLiveInput) return;
    if (!isSupportedSourceDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setDragActive(true);
  }, [isLiveInput]);

  const handleDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setDragActive(false);
  }, []);

  const handleDrop = useCallback(async (event: DragEvent<HTMLDivElement>) => {
    if (isLiveInput) return;
    if (!isSupportedSourceDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);

    const replacementCompositionId = event.dataTransfer.getData(COMPOSITION_MIME);
    if (replacementCompositionId) {
      const replaced = await replaceClipSourceWithComposition(clipId, replacementCompositionId);
      setMessage(replaced
        ? t('Source replaced with subcomp')
        : t('Cannot use this composition here (missing, locked, or cyclic)'));
      return;
    }

    const replacementMediaFileId = event.dataTransfer.getData(MEDIA_FILE_MIME);
    const replaced = replacementMediaFileId
      ? replaceClipSource(clipId, replacementMediaFileId)
      : false;
    setMessage(replaced ? t('Source replaced') : t('Drop a ready video or composition here'));
  }, [clipId, isLiveInput, replaceClipSource, replaceClipSourceWithComposition]);

  const reconnectLiveSource = useCallback(async () => {
    if (!liveInputId || !liveInputSource || liveSourcePending) return;
    setLiveSourcePending(true);
    setMessage(null);
    try {
      await connectAndPersistLiveInput(liveInputId, liveInputSource, updateLiveInputSource);
    } catch (reason) {
      setMessage(reason instanceof Error ? t(reason.message) : t('The live source could not be reconnected.'));
    } finally {
      setLiveSourcePending(false);
    }
  }, [liveInputId, liveInputSource, liveSourcePending, updateLiveInputSource]);

  const applyLiveSource = useCallback(async (source: LiveInputSource) => {
    if (!liveInputId) return;
    if (
      source.kind === 'composition-feedback' &&
      // This clip is the active timeline's use of the live input; the check only asks whether one exists.
      isLiveInputUsedOutsideComposition(liveInputId, source.compositionId, activeCompositionId, clipSource ? [{ source: clipSource }] : [], compositions)
    ) {
      throw new Error(t('This Live Input is also used in another composition. Duplicate the Media Panel item before binding it to composition feedback.'));
    }
    await connectAndPersistLiveInput(liveInputId, source, updateLiveInputSource);
    setLiveSourceDialogOpen(false);
    setMessage(null);
  }, [activeCompositionId, clipSource, compositions, liveInputId, updateLiveInputSource]);

  const sourceName = liveInputSource
    ? liveSourceName(liveInputSource, mediaFile?.name ?? '', compositions)
    : composition?.name ?? mediaFile?.name ?? t('Video source');
  const sourceTitle = message ?? t('{name} · Drop another video or composition here', { name: sourceName });

  return (
    <section className="properties-section transform-source-section" aria-label={t('Source')}>
      <div
        className={`transform-source-dropzone${isLiveInput ? ' is-live-input' : ''}${dragActive ? ' is-drag-active' : ''}${dropHintActive ? ' is-drop-hint-active' : ''}`}
        data-guided-target="properties-transform-source"
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        role="group"
        aria-label={isLiveInput ? t('Live source: {name}', { name: sourceName }) : t('Video source: {name}', { name: sourceName })}
        title={isLiveInput ? undefined : sourceTitle}
      >
        <span className="transform-source-label">{t('Source')}</span>
        <span className="transform-source-value">
          <button
            type="button"
            className={`transform-source-name${isLiveInput && !isLiveInputConnected ? ' needs-reconnect' : ''}`}
            disabled={liveSourcePending}
            onClick={isLiveInput
              ? () => {
                  if (isLiveInputConnected) setLiveSourceDialogOpen(true);
                  else void reconnectLiveSource();
                }
              : showDropHint}
            onPointerDown={(event) => {
              if (!isLiveInput && event.pointerType === 'touch') showDropHint();
            }}
            aria-label={isLiveInput
              ? isLiveInputConnected
                ? t('Choose live source for {name}', { name: sourceName })
                : t('Reconnect live source {name}', { name: sourceName })
              : t('Show replacement drop zone for {name}', { name: sourceName })}
            title={isLiveInput
              ? isLiveInputConnected
                ? t('Choose another live source')
                : t('Reconnect the saved live source')
              : t('Show where to drop a replacement video or composition')}
          >
            {isLiveInput && !isLiveInputConnected
              ? liveSourcePending ? t('CONNECTING…') : t('RECONNECT')
              : sourceName}
          </button>
          {!isLiveInput && <span className="transform-source-drop-label" aria-hidden="true">{t('DROP')}</span>}
        </span>
        <LayerModeControls
          freeRun={freeRun}
          isEffectively3D={isEffectively3D}
          isLocked3D={isLocked3D}
          showDimensionToggle={false}
          supportsFreeRun={supportsFreeRun}
          onFreeRunToggle={onFreeRunToggle}
          onToggle3D={onToggle3D}
        />
      </div>
      {message && (
        <span className={`transform-source-message${isLiveInput ? ' is-live-input' : ''}`} role="status">
          {message}
        </span>
      )}
      {liveSourceDialogOpen && liveInputSource && (
        <LiveInputDialog
          activeComposition={activeComposition}
          initialSource={liveInputSource}
          submitLabel={t('Connect')}
          title={t('Select Live Source')}
          onCreate={applyLiveSource}
          onCancel={() => setLiveSourceDialogOpen(false)}
        />
      )}
    </section>
  );
});
