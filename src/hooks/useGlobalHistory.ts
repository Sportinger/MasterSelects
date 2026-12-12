import { getEditorHistoryAvailability, subscribeEditorHistoryAvailability } from '../services/project/repository/transaction/editorHistory';
import { getEditorRepositorySession } from '../services/project/repository/transaction/editorMutationRuntime';
import { createCompositionHistorySignature } from './historyContentSignatures';
import { mediaFilesHistoryMatch, timelineClipsHistoryMatch, timelineMasksHistoryMatch } from './historyContentComparison';
import { tracksMatchIgnoringView } from '../services/project/repository/domains/trackViewFields';
export { createCompositionHistorySignature, createTimelineClipsHistorySignature, createMediaFilesHistorySignature } from './historyContentSignatures';
// Global history hook - initializes undo/redo system and keyboard shortcuts

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTimelineStore } from '../stores/timeline';
import { useMediaStore } from '../stores/mediaStore';
import { useDockStore } from '../stores/dockStore';
import { useFlashBoardStore } from '../stores/flashboardStore';
import { useExportStore, type ExportStoreData } from '../stores/exportStore';
import {
  getStoryboardProjectSnapshot,
  hydrateStoryboardProjectState,
  reconcileStoryboardTimelineClips,
  useStoryboardStore,
} from '../stores/storyboardStore';
import type {
  FlashBoardActiveGenerationRecord,
  FlashBoardJobState,
  FlashBoardPromptHistoryEntry,
} from '../stores/flashboardStore';
import { getShortcutRegistry } from '../services/shortcutRegistry';
import { claimShortcut } from '../services/shortcutFocusPolicy';
import { layerBuilder } from '../services/layerBuilder';
import { renderHostPort } from '../services/render/renderHostPort';
import {
  useHistoryStore,
  initHistoryStoreRefs,
  setHistoryCallbacks,
  captureSnapshot,
  undo,
  redo,
  isHistoryDisabledForDebug,
} from '../stores/historyStore';
import { Logger } from '../services/logger';
import { useHistoryDoubleTap, type TouchHistoryOperation } from './useHistoryDoubleTap';
import { isProjectStoreSyncInProgress } from '../services/project/projectStoreSyncGuard';
import { useTrackingStore } from '../stores/trackingStore';
import { msg } from '../i18n';

const log = Logger.create('History');
const DEFAULT_HISTORY_CAPTURE_DELAY_MS = 150;
const MASK_HISTORY_CAPTURE_IDLE_MS = 1000;

function isHistoryCaptureSuppressed(): boolean {
  const historyState = useHistoryStore.getState();
  return (
    !!getEditorRepositorySession() ||
    isHistoryDisabledForDebug() ||
    isProjectStoreSyncInProgress() ||
    historyState.isApplying ||
    historyState.batchId !== null
  );
}

export interface HistoryFeedbackNotice {
  id: number;
  operation: 'undo' | 'redo';
  label: string;
}

// Shallow equality for subscription selectors — prevents callback from firing
// on unrelated store changes (e.g. playheadPosition updates at 60fps)
function shallowEqual<T extends Record<string, unknown>>(a: T, b: T): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (!Object.is(a[key], b[key])) return false;
  }
  return true;
}

function normalizeFlashBoardJobForHistory(job?: FlashBoardJobState) {
  if (!job || job.status === 'queued' || job.status === 'processing') {
    return null;
  }

  return {
    status: job.status,
    error: job.status === 'failed' ? job.error ?? null : null,
  };
}

function normalizeFlashBoardRecordsForHistory(records: FlashBoardActiveGenerationRecord[]) {
  return records.map((record) => ({
    id: record.id,
    kind: record.kind,
    request: record.request ?? null,
    result: record.result ?? null,
    job: normalizeFlashBoardJobForHistory(record.job),
  }));
}

function normalizeFlashBoardPromptHistoryForHistory(promptHistory: FlashBoardPromptHistoryEntry[]) {
  return promptHistory.map((entry) => ({
    kind: entry.kind,
    prompt: entry.prompt,
    createdAt: entry.createdAt,
  }));
}

/** Batch export queues without the selected job: choosing a job is view state, no undo step. */
function batchMatchesIgnoringSelection(next: ExportStoreData['batch'], previous: ExportStoreData['batch']): boolean {
  return JSON.stringify({ ...next, selectedJobId: null }) === JSON.stringify({ ...previous, selectedJobId: null });
}

export function useGlobalHistory() {
  const [repositoryAvailability, setRepositoryAvailability] = useState(getEditorHistoryAvailability);
  useEffect(() => subscribeEditorHistoryAvailability(() => setRepositoryAvailability(getEditorHistoryAvailability())), []);
  const initialized = useRef(false);
  const lastCaptureTime = useRef(0);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLabel = useRef('');
  const suppressUntil = useRef(0);
  const feedbackId = useRef(0);
  const [historyNotice, setHistoryNotice] = useState<HistoryFeedbackNotice | null>(null);

  const showHistoryNotice = useCallback((notice: Omit<HistoryFeedbackNotice, 'id'>) => {
    feedbackId.current += 1;
    setHistoryNotice({ ...notice, id: feedbackId.current });
  }, []);

  const clearHistoryNotice = useCallback((id?: number) => {
    setHistoryNotice((current) => {
      if (id !== undefined && current?.id !== id) return current;
      return null;
    });
  }, []);

  const applyHistoryOperation = useCallback((operation: TouchHistoryOperation) => {
    void Promise.resolve(operation === 'undo' ? undo() : redo()).then(result => {
      if (result && result.operation !== 'restore-branch') showHistoryNotice({ operation: result.operation, label: result.label });
    });
  }, [showHistoryNotice]);

  useHistoryDoubleTap(applyHistoryOperation);

  // Initialize store references
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    // Initialize history store with store references
    initHistoryStoreRefs({
      timeline: {
        getState: useTimelineStore.getState,
        setState: useTimelineStore.setState,
      },
      media: {
        getState: useMediaStore.getState,
        setState: useMediaStore.setState,
      },
      dock: {
        getState: useDockStore.getState,
        setState: useDockStore.setState,
      },
      flashboard: {
        getState: useFlashBoardStore.getState,
        setState: (patch) => {
          useFlashBoardStore.setState((state) => ({
            ...patch,
            aiWorkspaces: patch.composer
              ? state.aiWorkspaces.map((workspace) => (
                  workspace.id === state.activeAIWorkspaceId
                    ? { ...workspace, composer: patch.composer!, updatedAt: Date.now() }
                    : workspace
                ))
              : state.aiWorkspaces,
          }));
        },
      },
      storyboard: {
        getState: getStoryboardProjectSnapshot,
        setState: hydrateStoryboardProjectState,
      },
      tracking: {
        getState: useTrackingStore.getState,
        setState: useTrackingStore.setState,
      },
      export: {
        getState: useExportStore.getState,
        setState: useExportStore.setState,
      },
    });

    // Register callbacks so undo/redo can flush pending captures
    setHistoryCallbacks({
      flushPendingCapture: () => {
        if (isHistoryDisabledForDebug()) return;
        if (pendingTimer.current) {
          clearTimeout(pendingTimer.current);
          const label = pendingLabel.current;
          pendingTimer.current = null;
          pendingLabel.current = '';
          // If an explicit slice capture just ran (suppress window active), this
          // pending fallback is a DUPLICATE of the same edit — drop it. Otherwise
          // undo()'s pre-flush would materialize it and the user would need a
          // second Ctrl+Z to skip past the no-op snapshot (e.g. piano-roll edits,
          // which capture explicitly). Mirrors the debounce's own suppress guard.
          if (Date.now() < suppressUntil.current) return;
          // Execute the capture immediately so the state isn't lost. This is the
          // auto/fallback capture being flushed — don't suppress the next one.
          lastCaptureTime.current = Date.now();
          captureSnapshot(label || 'pending', { isAutoCapture: true });
        }
      },
      suppressCaptures: () => {
        if (pendingTimer.current) {
          clearTimeout(pendingTimer.current);
          pendingTimer.current = null;
          pendingLabel.current = '';
        }
        suppressUntil.current = Date.now() + 250;
      },
      // After an undo/redo restores state, rebuild layers from the restored clips
      // and render so the preview reflects them (e.g. restored deleted clips).
      afterApply: () => {
        try {
          layerBuilder.invalidateCache();
          const layers = layerBuilder.buildLayersFromStore();
          renderHostPort.render(layers);
        } catch {
          renderHostPort.requestNewFrameRender();
        }
      },
    });

    if (isHistoryDisabledForDebug()) {
      useHistoryStore.getState().clearHistory();
      log.warn('Undo/redo system disabled by debug flag');
      return;
    }

    // Capture initial state
    captureSnapshot('initial');

    log.info('Undo/redo system initialized');
  }, []);

  // Subscribe to store changes and capture snapshots
  useEffect(() => {
    // Debounced capture — stores timer ID and label so undo/redo can flush it
    const debouncedCapture = (label: string, delayMs = DEFAULT_HISTORY_CAPTURE_DELAY_MS) => {
      if (isHistoryDisabledForDebug()) return;
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      pendingLabel.current = label;
      pendingTimer.current = setTimeout(() => {
        pendingTimer.current = null;
        pendingLabel.current = '';

        if (isHistoryCaptureSuppressed()) return;

        // Suppress captures shortly after undo/redo to prevent cascade re-captures
        if (Date.now() < suppressUntil.current) return;

        const now = Date.now();
        // Minimum 100ms between captures
        if (now - lastCaptureTime.current < 100) return;
        lastCaptureTime.current = now;
        // Fallback path: don't self-suppress (that would block the NEXT distinct
        // auto-captured edit). Only explicit slice captures suppress this path.
        captureSnapshot(label, { isAutoCapture: true });
      }, delayMs);
    };

    if (isHistoryDisabledForDebug()) {
      return;
    }

    // Subscribe to timeline changes (clips, tracks, keyframes, markers)
    // Using shallowEqual so callback only fires when these specific properties change,
    // not on every store update (playheadPosition, isPlaying, etc.)
    const unsubTimeline = useTimelineStore.subscribe(
      (state) => ({
        clips: state.clips,
        tracks: state.tracks,
        trackGroups: state.trackGroups,
        clipKeyframes: state.clipKeyframes,
        markers: state.markers,
        sharedSceneGraphs: state.sharedSceneGraphs,
        compositionGraph: state.compositionGraph,
        masterAudioState: (state as { masterAudioState?: unknown }).masterAudioState,
      }),
      (curr, prev) => {
        if (curr.clips !== prev.clips) {
          reconcileStoryboardTimelineClips(curr.clips);
        }
        if (isHistoryCaptureSuppressed()) return;

        // Skip captures during mask dragging — vertex updates fire at 60fps
        // and would cause expensive deep-clone snapshots every 150ms
        if (useTimelineStore.getState().maskDragging) return;

        if (curr.clips !== prev.clips) {
          if (!timelineClipsHistoryMatch(curr.clips, prev.clips)) {
            if (curr.clips.length !== prev.clips.length) {
              debouncedCapture(curr.clips.length > prev.clips.length ? msg('Add clip') : msg('Remove clip'));
            } else if (!timelineMasksHistoryMatch(curr.clips, prev.clips)) {
              debouncedCapture(msg('Modify mask'), MASK_HISTORY_CAPTURE_IDLE_MS);
            } else {
              debouncedCapture(msg('Modify clip'));
            }
            return;
          }
        }

        // A track height (view state, TRACK_VIEW_FIELDS) is no undo step on its own.
        if (!tracksMatchIgnoringView(curr.tracks, prev.tracks)) {
          debouncedCapture(msg('Modify track'));
        } else if (curr.trackGroups !== prev.trackGroups) {
          debouncedCapture(msg('Modify track groups'));
        } else if (curr.clipKeyframes !== prev.clipKeyframes) {
          debouncedCapture(msg('Modify keyframes'));
        } else if (curr.markers !== prev.markers) {
          debouncedCapture(msg('Modify markers'));
        } else if (curr.sharedSceneGraphs !== prev.sharedSceneGraphs) {
          debouncedCapture(msg('Edit shared node graph'));
        } else if (curr.compositionGraph !== prev.compositionGraph) {
          debouncedCapture(msg('Edit composition graph'));
        } else if (curr.masterAudioState !== prev.masterAudioState) {
          debouncedCapture(msg('Modify master audio'));
        }
      },
      { equalityFn: shallowEqual, fireImmediately: false }
    );

    // Subscribe to media changes
    const unsubMedia = useMediaStore.subscribe(
      (state) => ({
        files: state.files,
        compositions: state.compositions,
        activeCompositionId: state.activeCompositionId,
        folders: state.folders,
        textItems: state.textItems,
        solidItems: state.solidItems,
        mathSceneItems: state.mathSceneItems,
        motionShapeItems: state.motionShapeItems,
      }),
      (curr, prev) => {
        if (isHistoryCaptureSuppressed()) return;

        if (
          curr.files !== prev.files &&
          !mediaFilesHistoryMatch(curr.files, prev.files)
        ) {
          const label = curr.files.length > prev.files.length
            ? msg('Import file')
            : curr.files.length < prev.files.length
              ? msg('Remove file')
              : msg('Modify file');
          debouncedCapture(label);
        } else if (
          curr.compositions !== prev.compositions &&
          createCompositionHistorySignature(
            curr.compositions,
            curr.activeCompositionId
          ) !== createCompositionHistorySignature(prev.compositions, prev.activeCompositionId) &&
          createCompositionHistorySignature(
            curr.compositions,
            prev.activeCompositionId
          ) !== createCompositionHistorySignature(prev.compositions, prev.activeCompositionId)
        ) {
          debouncedCapture(msg('Modify composition'));
        } else if (curr.folders !== prev.folders) {
          debouncedCapture(msg('Modify folder'));
        } else if (curr.textItems !== prev.textItems) {
          debouncedCapture(msg('Modify text items'));
        } else if (curr.solidItems !== prev.solidItems) {
          debouncedCapture(msg('Modify solid items'));
        } else if (curr.mathSceneItems !== prev.mathSceneItems) {
          debouncedCapture(msg('Modify math scene items'));
        } else if (curr.motionShapeItems !== prev.motionShapeItems) {
          debouncedCapture(msg('Modify motion shape items'));
        }
      },
      { equalityFn: shallowEqual, fireImmediately: false }
    );

    const unsubTracking = useTrackingStore.subscribe(
      (state) => state.assets,
      (assets, previousAssets) => {
        if (isHistoryCaptureSuppressed() || assets === previousAssets) return;
        debouncedCapture(msg('Modify tracking asset'));
      },
      { fireImmediately: false },
    );

    // The dock layout is view state (historyViewState.ts): changing it is no undo step.

    const unsubFlashBoard = useFlashBoardStore.subscribe(
      (state) => ({
        activeGenerationRecords: state.activeGenerationRecords,
        promptHistory: state.promptHistory,
      }),
      (curr, prev) => {
        if (isHistoryCaptureSuppressed()) return;

        // The prompt draft (composer) is view state: typing is no undo step.
        if (
          curr.activeGenerationRecords !== prev.activeGenerationRecords &&
          JSON.stringify(normalizeFlashBoardRecordsForHistory(curr.activeGenerationRecords)) !==
            JSON.stringify(normalizeFlashBoardRecordsForHistory(prev.activeGenerationRecords))
        ) {
          debouncedCapture(msg('Modify generation records'));
        } else if (
          curr.promptHistory !== prev.promptHistory &&
          JSON.stringify(normalizeFlashBoardPromptHistoryForHistory(curr.promptHistory)) !==
            JSON.stringify(normalizeFlashBoardPromptHistoryForHistory(prev.promptHistory))
        ) {
          debouncedCapture(msg('Modify prompt history'));
        }
      },
      { equalityFn: shallowEqual, fireImmediately: false }
    );

    const unsubStoryboard = useStoryboardStore.subscribe((state, previous) => {
      if (isHistoryCaptureSuppressed()) return;
      if (
        state.plans !== previous.plans
        || state.scenes !== previous.scenes
        || state.generationBriefs !== previous.generationBriefs
        || state.candidates !== previous.candidates
        || state.evidenceRefs !== previous.evidenceRefs
        || state.coverageBySceneId !== previous.coverageBySceneId
        || state.variantSets !== previous.variantSets
        || state.variantOptions !== previous.variantOptions
        || state.decisions !== previous.decisions
        || state.templates !== previous.templates
      ) {
        debouncedCapture(msg('Modify storyboard'));
      }
    });

    const unsubExport = useExportStore.subscribe(
      (state) => ({
        settings: state.settings,
        presets: state.presets,
        batch: state.batch,
      }),
      (curr, prev) => {
        if (isHistoryCaptureSuppressed()) return;

        if (curr.presets !== prev.presets) {
          debouncedCapture(msg('Modify export presets'));
        } else if (curr.settings !== prev.settings) {
          debouncedCapture(msg('Modify export settings'));
        } else if (curr.batch !== prev.batch && !batchMatchesIgnoringSelection(curr.batch, prev.batch)) {
          // Choosing the preset or a batch job is view state; only content of the queue is a step.
          debouncedCapture(msg('Modify batch export queue'));
        }
      },
      { equalityFn: shallowEqual, fireImmediately: false }
    );

    return () => {
      if (pendingTimer.current) {
        clearTimeout(pendingTimer.current);
        pendingTimer.current = null;
      }
      unsubTimeline();
      unsubMedia();
      unsubTracking();
      unsubFlashBoard();
      unsubStoryboard();
      unsubExport();
    };
  }, []);

  // Global keyboard shortcuts for undo/redo
  useEffect(() => {
    const registry = getShortcutRegistry();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (registry.matches('history.undo', e)) {
        if (!claimShortcut(e, 'history.undo')) return;
        applyHistoryOperation('undo');
        return;
      }

      if (registry.matches('history.redo', e)) {
        if (!claimShortcut(e, 'history.redo')) return;
        applyHistoryOperation('redo');
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [applyHistoryOperation]);

  return {
    undo,
    redo,
    applyHistoryOperation,
    historyNotice,
    clearHistoryNotice,
    canUndo: useHistoryStore((state) => !isHistoryDisabledForDebug() && (getEditorRepositorySession() ? repositoryAvailability.canUndo : Boolean(
      state.activeNodeId && state.nodes[state.activeNodeId]?.parentId
    ))),
    canRedo: useHistoryStore((state) => !isHistoryDisabledForDebug() && (getEditorRepositorySession() ? repositoryAvailability.canRedo : Boolean(
      state.activeNodeId && Object.values(state.nodes).some((node) => node.parentId === state.activeNodeId)
    ))),
  };
}
