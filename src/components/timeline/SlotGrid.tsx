// SlotGrid - Resolume-style grid with row labels (layers) on left, column numbers on top
// Multi-layer playback: each row (A-D) can have an active composition playing simultaneously
// Default click behavior is editor-first; the live-trigger flag swaps primary click to live launch.
// Drag = reorder/move to any slot. Column header click activates all compositions in that column.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { useDockStore } from '../../stores/dockStore';
import { useMIDIStore } from '../../stores/midiStore';
import { playheadState } from '../../services/layerBuilder';
import { layerPlaybackManager } from '../../services/layerPlaybackManager';
import { slotDeckManager } from '../../services/slotDeckManager';
import { getSlotGridLabel } from '../../services/midi/midiMappingSummary';
import { useSlotDeckViewStore } from '../../stores/slotDeckViewStore';
import { getSlotIndex, getSlotLayerIndex, SLOT_GRID_COLS, SLOT_GRID_ROWS, SLOTS_PER_DECK } from '../../stores/mediaStore/slotGridGeometry';
import { flags } from '../../engine/featureFlags';
import { MiniTimeline } from './MiniTimeline';
import { SlotGridDeckBadge } from './components/SlotGridDeckBadge';
import { SlotGridTimeOverlay } from './components/SlotGridTimeOverlay';
import { SlotGridLayerFader } from './components/SlotGridLayerFader';
import type { Composition } from '../../stores/mediaStore';
import type { SlotDeckState } from '../../stores/mediaStore/types';
import './SlotGrid.css';
import { t } from '../../i18n';

interface SlotGridProps {
  opacity: number;
  onShowTimeline?: () => void;
  /**
   * Standalone panel hosting (dockable Slot Grid panel): slot-mode playback
   * semantics apply regardless of the timeline's morph progress.
   */
  standalone?: boolean;
}

const SLOT_SIZE = 100; // fixed slot size in px
const GRID_COLS = SLOT_GRID_COLS;
const GRID_ROWS = SLOT_GRID_ROWS;
const TOTAL_SLOTS = SLOTS_PER_DECK;
const LABEL_WIDTH = 40;
const EMPTY_SLOT_DECK_STATES: Record<number, SlotDeckState> = {};

// The timeline overlay and the dockable Slot Grid panel can be mounted at the
// same time, but layer-playback sync must run exactly once. The first mounted
// instance owns the sync; on transfer the next owner seeds from the last
// synced state so already-playing layers are not restarted.
const slotGridSyncInstances: symbol[] = [];
const slotGridSyncListeners = new Set<() => void>();
let lastKnownDesiredLayerSlots: Record<number, string> | null = null;

function useIsSlotGridSyncOwner(): boolean {
  const idRef = useRef<symbol | null>(null);
  idRef.current ??= Symbol('slot-grid-sync');
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    const id = idRef.current!;
    const update = () => setIsOwner(slotGridSyncInstances[0] === id);
    slotGridSyncListeners.add(update);
    slotGridSyncInstances.push(id);
    slotGridSyncListeners.forEach(listener => listener());
    return () => {
      slotGridSyncListeners.delete(update);
      const index = slotGridSyncInstances.indexOf(id);
      if (index >= 0) slotGridSyncInstances.splice(index, 1);
      slotGridSyncListeners.forEach(listener => listener());
    };
  }, []);
  return isOwner;
}

export function SlotGrid({ opacity, onShowTimeline, standalone = false }: SlotGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isSyncOwner = useIsSlotGridSyncOwner();

  const slotGridProgress = useTimelineStore(state => state.slotGridProgress);
  // Deck (page) shown: its slots are deckBase .. deckBase + 47; rows stay layers A-D.
  const activeDeck = useSlotDeckViewStore(state => state.activeDeck);
  const deckBase = activeDeck * TOTAL_SLOTS;
  const activeCompositionId = useMediaStore(state => state.activeCompositionId);
  const slotAssignments = useMediaStore(state => state.slotAssignments);
  const selectedSlotCompositionId = useMediaStore(state => state.selectedSlotCompositionId);
  const activeLayerSlots = useMediaStore(state => state.activeLayerSlots);
  const slotDeckStates = useMediaStore(state => state.slotDeckStates);
  const openCompositionTab = useMediaStore(state => state.openCompositionTab);
  const deactivateLayer = useMediaStore(state => state.deactivateLayer);
  const activateColumn = useMediaStore(state => state.activateColumn);
  const triggerLiveSlot = useMediaStore(state => state.triggerLiveSlot) as (compositionId: string, layerIndex: number) => void;
  const triggerLiveColumn = useMediaStore(state => state.triggerLiveColumn);
  const moveSlot = useMediaStore(state => state.moveSlot);
  const unassignSlot = useMediaStore(state => state.unassignSlot);
  const selectSlotComposition = useMediaStore(
    state => state.selectSlotComposition as ((compositionId: string | null) => void) | undefined
  );
  const ensureSlotClipSettings = useMediaStore(
    state => state.ensureSlotClipSettings as ((compositionId: string, duration: number) => void) | undefined
  );
  const assignMediaFileToSlot = useMediaStore(state => state.assignMediaFileToSlot);
  const getSlotMap = useMediaStore(state => state.getSlotMap);
  const compositions = useMediaStore(state => state.compositions);
  const files = useMediaStore(state => state.files);

  // Build mediaFileId → thumbnailUrl lookup
  const thumbnailMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of files) {
      if (f.thumbnailUrl) map.set(f.id, f.thumbnailUrl);
    }
    return map;
  }, [files]);

  // Build a set of active composition IDs from activeLayerSlots
  const activeLayerCompIds = useMemo(() => {
    const ids = new Set<string>();
    for (const compId of Object.values(activeLayerSlots)) {
      if (compId) ids.add(compId);
    }
    return ids;
  }, [activeLayerSlots]);
  const resolvedSlotDeckStates = slotDeckStates ?? EMPTY_SLOT_DECK_STATES;
  const prevAssignedSlotsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (!flags.useWarmSlotDecks) {
      prevAssignedSlotsRef.current = new Set();
      return;
    }

    const assignedSlots = new Set<number>();
    for (const [compId, slotIndex] of Object.entries(slotAssignments)) {
      assignedSlots.add(slotIndex);
      slotDeckManager.prepareSlot(slotIndex, compId);
    }

    for (const slotIndex of prevAssignedSlotsRef.current) {
      if (!assignedSlots.has(slotIndex)) {
        slotDeckManager.disposeSlot(slotIndex);
      }
    }

    prevAssignedSlotsRef.current = assignedSlots;
  }, [slotAssignments]);

  // Drag state
  const [dragCompId, setDragCompId] = useState<string | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isExternalDrag, setIsExternalDrag] = useState(false);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    compId: string;
    compName: string;
    slotIndex: number;
  } | null>(null);

  // Track previous "desired background layers" to diff — only process layers that actually changed
  // A layer is "desired background" when it has a comp assigned AND that comp is NOT the editor comp
  const prevDesiredRef = useRef<Record<number, string>>({});

  // Sync LayerPlaybackManager when activeLayerSlots OR activeCompositionId changes
  // This handles: slot assignment changes, AND editor comp switches (which change which layers
  // are "background" vs "editor-managed" even if activeLayerSlots didn't change)
  useEffect(() => {
    if (!isSyncOwner) return;
    const { compositions } = useMediaStore.getState();
    const slotModeActive = standalone || slotGridProgress > 0.5;

    // A fresh owner taking over from a previous instance seeds from the last
    // synced state instead of replaying every activation from scratch.
    if (lastKnownDesiredLayerSlots && Object.keys(prevDesiredRef.current).length === 0) {
      prevDesiredRef.current = lastKnownDesiredLayerSlots;
    }

    const desired: Record<number, string> = {};
    for (const [key, compId] of Object.entries(activeLayerSlots)) {
      if (compId && (slotModeActive || compId !== activeCompositionId)) {
        desired[Number(key)] = compId;
      }
    }

    const prev = prevDesiredRef.current;

    // Collect all layer indices from both prev and current desired sets
    const allLayerIndices = new Set([
      ...Object.keys(prev).map(Number),
      ...Object.keys(desired).map(Number),
    ]);

    // Live slot switches crossfade (layerPlaybackManager); switching between the slot
    // view and the timeline hands a layer to the editor and back without a fade.
    const transition = flags.useLiveSlotTrigger && slotModeActive;
    for (const layerIndex of allLayerIndices) {
      const prevCompId = prev[layerIndex] ?? null;
      const newCompId = desired[layerIndex] ?? null;
      if (prevCompId === newCompId) continue; // unchanged — skip

      if (newCompId) {
        // A click may already have started this slot (live trigger): ensure, don't restart.
        const comp = compositions.find(c => c.id === newCompId);
        const slotIndex = slotAssignments[newCompId] ?? null;
        const initialElapsed = slotIndex === null ? (comp?.timelineData?.playheadPosition ?? 0) : undefined;
        layerPlaybackManager.ensureLayer(layerIndex, newCompId, initialElapsed, { slotIndex, transition });
      } else if (prevCompId) {
        layerPlaybackManager.releaseLayer(layerIndex, { transition });
      }
    }

    prevDesiredRef.current = desired;
    lastKnownDesiredLayerSlots = desired;
  }, [activeLayerSlots, activeCompositionId, slotAssignments, slotGridProgress, isSyncOwner, standalone]);

  // Dismiss context menu on click-outside
  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(null);
    document.addEventListener('mousedown', dismiss);
    return () => document.removeEventListener('mousedown', dismiss);
  }, [contextMenu]);

  // Handle Ctrl+Shift+Scroll on the SlotGrid itself
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        if (e.deltaY < 0) {
          // Zoom in → back to timeline, only if hovering a filled slot
          const target = e.target as HTMLElement;
          const slotEl = target.closest('.slot-grid-item:not(.empty)');
          if (!slotEl) return; // Not over a filled slot — block transition
          const compId = slotEl.getAttribute('data-comp-id');
          if (compId) {
            useMediaStore.getState().openCompositionTab(compId, { skipAnimation: true });
          }
          onShowTimeline?.();
        }
      } else {
        // Stop propagation so timeline's wheel handler doesn't preventDefault
        // This lets the container scroll natively
        e.stopPropagation();
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [onShowTimeline]);

  const openSlotInEditor = useCallback((compId: string) => {
    const mediaState = useMediaStore.getState();
    const comp = mediaState.compositions.find(c => c.id === compId);
    const duration = Math.max(comp?.duration || comp?.timelineData?.duration || 0, 0.05);
    ensureSlotClipSettings?.(compId, duration);

    const playFromTime = useMediaStore.getState().slotClipSettings?.[compId]?.trimIn ?? 0;
    openCompositionTab(compId, {
      skipAnimation: true,
      playFromStart: true,
      playFromTime,
    });
  }, [ensureSlotClipSettings, openCompositionTab]);

  const showSlotClipProperties = useCallback((compId: string, duration: number) => {
    ensureSlotClipSettings?.(compId, duration);
    selectSlotComposition?.(compId);
    try {
      useDockStore.getState().activatePanelType('clip-properties');
    } catch {
      // Keep slot triggering functional even if dock persistence is unavailable.
    }
    window.dispatchEvent(new CustomEvent('openPropertiesTab', { detail: { tab: 'slot-clip' } }));
  }, [ensureSlotClipSettings, selectSlotComposition]);

  // Click = select slot, open Slot Clip tab, and keep layer activation local to slot view.
  const handleSlotClick = useCallback((comp: Composition, slotIndex: number) => {
    const layerIndex = getSlotLayerIndex(slotIndex);
    const wasLayerActiveForComp = useMediaStore.getState().activeLayerSlots[layerIndex] === comp.id;

    if (flags.useLiveSlotTrigger) {
      // The layer switches first (a prepared slot shows on the next frame); the store and
      // the Slot Clip tab follow. A click on the playing slot restarts it without a reload.
      if (wasLayerActiveForComp && layerPlaybackManager.getLayerState(layerIndex)?.compositionId === comp.id) {
        layerPlaybackManager.restartLayer(layerIndex);
      } else {
        layerPlaybackManager.activateLayer(layerIndex, comp.id, undefined, { slotIndex, transition: true });
      }
      triggerLiveSlot(comp.id, layerIndex);
      window.setTimeout(() => showSlotClipProperties(comp.id, comp.duration), 0);
      return;
    }

    showSlotClipProperties(comp.id, comp.duration);

    openSlotInEditor(comp.id);
    useMediaStore.getState().activateOnLayer(comp.id, layerIndex);
    if (wasLayerActiveForComp) {
      layerPlaybackManager.activateLayer(layerIndex, comp.id, undefined, { slotIndex });
    }
  }, [openSlotInEditor, showSlotClipProperties, triggerLiveSlot]);

  const handleSlotDoubleClick = useCallback((comp: Composition) => {
    openSlotInEditor(comp.id);
  }, [openSlotInEditor]);

  // Click empty slot = fully deactivate that layer
  const handleEmptySlotClick = useCallback((slotIndex: number) => {
    const layerIndex = getSlotLayerIndex(slotIndex);
    const { activeLayerSlots, activeCompositionId } = useMediaStore.getState();
    const compOnLayer = activeLayerSlots[layerIndex];

    selectSlotComposition?.(null);
    if (flags.useLiveSlotTrigger) {
      // Live slots never took over the editor: the layer fades out, the editor stays as it is.
      layerPlaybackManager.releaseLayer(layerIndex, { transition: true });
      deactivateLayer(layerIndex);
      return;
    }
    deactivateLayer(layerIndex);

    // Check which layers are still active after removing this one
    const remaining = { ...activeLayerSlots };
    delete remaining[layerIndex];
    const stillActive = Object.entries(remaining)
      .filter(([, id]) => id != null)
      .sort(([a], [b]) => Number(a) - Number(b)); // prefer top layer (A first)

    if (compOnLayer && compOnLayer === activeCompositionId) {
      // Deactivated comp was the editor-active one
      if (stillActive.length > 0) {
        // Don't promote another slot to editor (green→blue) — remaining slots stay green.
        // Save current editor's timeline state, then clear activeCompositionId.
        // Avoids openCompositionTab/setActiveComposition which call pause() globally.
        const ts = useTimelineStore.getState();
        ts.setPlayheadPosition(
          playheadState.isUsingInternalPosition
            ? playheadState.position
            : ts.playheadPosition
        );
        const timelineData = ts.getSerializableState();

        // Stop editor playback and pause all video/audio elements in timeline clips
        // so the deactivated comp doesn't keep playing in the preview
        useTimelineStore.setState({
          isPlaying: false,
          selectedClipIds: new Set(),
          primarySelectedClipId: null,
          propertiesSelection: null,
          selectedKeyframeIds: new Set(),
        });
        for (const clip of ts.clips) {
          if (clip.source?.videoElement && !clip.source.videoElement.paused) {
            clip.source.videoElement.pause();
          }
          if (clip.source?.audioElement && !clip.source.audioElement.paused) {
            clip.source.audioElement.pause();
          }
        }

        const { compositions: freshComps } = useMediaStore.getState();
        useMediaStore.setState({
          activeCompositionId: null,
          compositions: freshComps.map(c =>
            c.id === compOnLayer
              ? { ...c, duration: timelineData.duration, timelineData }
              : c
          ),
        });
      } else {
        // No layers left — stop everything
        useTimelineStore.getState().stop();
        useMediaStore.getState().setActiveComposition(null);
      }
    }
    // If deactivated comp was NOT the editor-active one, other layers keep playing
  }, [deactivateLayer, selectSlotComposition]);

  // Click column header = activate all compositions in that column
  const handleColumnClick = useCallback((colIndex: number) => {
    const slotMap = getSlotMap(deckBase + TOTAL_SLOTS);
    if (flags.useLiveSlotTrigger) {
      // Every row switches with its slot's crossfade; rows empty in this column fade out.
      for (let row = 0; row < GRID_ROWS; row++) {
        const slotIndex = getSlotIndex(activeDeck, row, colIndex);
        const comp = slotMap[slotIndex];
        if (comp) {
          layerPlaybackManager.ensureLayer(row, comp.id, undefined, { slotIndex, transition: true });
        } else {
          layerPlaybackManager.releaseLayer(row, { transition: true });
        }
      }
      triggerLiveColumn(colIndex, activeDeck);
      return;
    }

    activateColumn(colIndex, activeDeck);
    // Open topmost (row A first) filled slot in that column in editor
    for (let row = 0; row < GRID_ROWS; row++) {
      const comp = slotMap[getSlotIndex(activeDeck, row, colIndex)];
      if (comp) {
        openSlotInEditor(comp.id);
        break;
      }
    }
  }, [activateColumn, activeDeck, deckBase, getSlotMap, openSlotInEditor, triggerLiveColumn]);

  // Right-click context menu on filled slots
  const handleContextMenu = useCallback((e: React.MouseEvent, comp: Composition, slotIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      compId: comp.id,
      compName: comp.name,
      slotIndex,
    });
  }, []);

  const handleRemoveFromSlot = useCallback(() => {
    if (contextMenu) {
      unassignSlot(contextMenu.compId);
      setContextMenu(null);
    }
  }, [contextMenu, unassignSlot]);

  const handleOpenInEditor = useCallback(() => {
    if (contextMenu) {
      openSlotInEditor(contextMenu.compId);
      setContextMenu(null);
    }
  }, [contextMenu, openSlotInEditor]);

  const handleMapMIDISlot = useCallback(() => {
    if (!contextMenu) {
      return;
    }

    const slotLabel = getSlotGridLabel(contextMenu.slotIndex);
    try {
      useDockStore.getState().activatePanelType('midi-mapping');
    } catch {
      // Learning can still be armed even if the dock layout cannot be updated.
    }

    useMIDIStore.getState().startLearning({
      kind: 'slot',
      slotIndex: contextMenu.slotIndex,
      slotLabel,
      compositionId: contextMenu.compId,
      compositionName: contextMenu.compName,
    });
    setContextMenu(null);
  }, [contextMenu]);

  // Drag handlers — track comp ID, not slot index
  const handleDragStart = useCallback((e: React.DragEvent, comp: Composition) => {
    setDragCompId(comp.id);
    setIsExternalDrag(false);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', comp.id);
  }, []);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, slotIndex: number) => {
    e.preventDefault();
    const types = e.dataTransfer.types;
    const isExternal = types.includes('application/x-media-file-id') || types.includes('application/x-composition-id');
    if (isExternal) {
      e.dataTransfer.dropEffect = 'copy';
      setIsExternalDrag(true);
    } else {
      e.dataTransfer.dropEffect = 'move';
    }
    setDragOverIndex(slotIndex);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOverIndex(null);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, toSlotIndex: number) => {
    e.preventDefault();
    setDragCompId(null);
    setDragOverIndex(null);
    setIsExternalDrag(false);

    // Check for external drops from MediaPanel
    const mediaFileId = e.dataTransfer.getData('application/x-media-file-id');
    if (mediaFileId) {
      assignMediaFileToSlot(mediaFileId, toSlotIndex);
      return;
    }

    const compositionId = e.dataTransfer.getData('application/x-composition-id');
    if (compositionId) {
      moveSlot(compositionId, toSlotIndex);
      return;
    }

    // Internal slot drag (text/plain = comp ID)
    const compId = e.dataTransfer.getData('text/plain') || dragCompId;
    if (compId) {
      moveSlot(compId, toSlotIndex);
    }
  }, [dragCompId, moveSlot, assignMediaFileToSlot]);

  const handleDragEnd = useCallback(() => {
    setDragCompId(null);
    setDragOverIndex(null);
    setIsExternalDrag(false);
  }, []);

  // Build slot map from assignments (reacts to slotAssignments + compositions changes)
  const slotMap = useMemo(() => {
    return getSlotMap(deckBase + TOTAL_SLOTS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getSlotMap, slotAssignments, compositions, deckBase]);

  return (
    <div
      ref={containerRef}
      className="slot-grid-container"
      style={{ opacity }}
    >
      <div
        className="slot-grid-resolume"
        style={{
          gridTemplateColumns: `${LABEL_WIDTH}px repeat(${GRID_COLS}, ${SLOT_SIZE}px)`,
          gridTemplateRows: `24px repeat(${GRID_ROWS}, ${SLOT_SIZE}px)`,
        }}
      >
        {/* Corner: master opacity of all live layers */}
        <div className="slot-grid-corner">
          <SlotGridLayerFader layer="master" />
        </div>

        {/* Column headers — clickable to activate column */}
        {Array.from({ length: GRID_COLS }, (_, i) => (
          <div
            key={`col-${i}`}
            className="slot-grid-col-header slot-grid-col-header-clickable"
            onClick={() => handleColumnClick(i)}
            title={t('Activate column {column}', { column: i + 1 })}
          >
            {i + 1}
          </div>
        ))}

        {/* Rows: label + slots */}
        {Array.from({ length: GRID_ROWS }, (_, rowIndex) => (
          <Fragment key={`row-${rowIndex}`}>
            <SlotGridLayerFader layer={rowIndex} />
            {Array.from({ length: GRID_COLS }, (_, colIndex) => {
              const slotIndex = deckBase + rowIndex * GRID_COLS + colIndex;
              const comp = slotMap[slotIndex];
              const isDragOver = slotIndex === dragOverIndex && (dragCompId !== null || isExternalDrag);
              const deckState = flags.useWarmSlotDecks ? resolvedSlotDeckStates[slotIndex] : undefined;
              const slotDeckTitle = deckState
                ? `${deckState.status}${deckState.decoderMode !== 'unknown' ? ` / ${deckState.decoderMode}` : ''}`
                : null;

              if (comp) {
                const isEditorActive = comp.id === activeCompositionId;
                const isLayerActive = activeLayerCompIds.has(comp.id);
                const isSelected = comp.id === selectedSlotCompositionId;
                const isSelf = comp.id === dragCompId;
                // Find thumbnail from first video clip's media file
                const firstVideoClip = comp.timelineData?.clips?.find(
                  (c: { sourceType: string; mediaFileId?: string }) => c.sourceType === 'video' && c.mediaFileId
                );
                const thumbUrl = firstVideoClip?.mediaFileId ? thumbnailMap.get(firstVideoClip.mediaFileId) : undefined;
                return (
                  <div
                    key={slotIndex}
                    className={
                      `slot-grid-item` +
                      `${isEditorActive ? ' active' : ''}` +
                      `${isLayerActive && !isEditorActive ? ' layer-active' : ''}` +
                      `${isSelected ? ' selected' : ''}` +
                      `${isDragOver && !isSelf ? ' drag-over' : ''}`
                    }
                    data-comp-id={comp.id}
                    data-slot-index={slotIndex}
                    style={{
                      position: 'relative',
                      ...(thumbUrl
                        ? { backgroundImage: `url(${thumbUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                        : {}),
                    }}
                    onClick={() => handleSlotClick(comp, slotIndex)}
                    onDoubleClick={() => handleSlotDoubleClick(comp)}
                    onContextMenu={(e) => handleContextMenu(e, comp, slotIndex)}
                    title={
                      (flags.useLiveSlotTrigger
                        ? t('{name} - Click to trigger live, double-click to open in editor', { name: comp.name })
                        : comp.name) +
                      (slotDeckTitle ? ` | ${t('Preload: {deck}', { deck: slotDeckTitle })}` : '')
                    }
                    draggable
                    onDragStart={(e) => handleDragStart(e, comp)}
                    onDragEnter={handleDragEnter}
                    onDragOver={(e) => handleDragOver(e, slotIndex)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, slotIndex)}
                    onDragEnd={handleDragEnd}
                  >
                    <MiniTimeline
                      timelineData={comp.timelineData}
                      compositionName={comp.name}
                      compositionDuration={comp.duration}
                      isActive={isEditorActive}
                      width={SLOT_SIZE - 4}
                      height={SLOT_SIZE - 4}
                    />
                    <div className="slot-grid-name">{comp.name}</div>
                    <SlotGridTimeOverlay
                      compId={comp.id}
                      duration={comp.duration}
                      isActive={isEditorActive || isLayerActive}
                      layerIndex={rowIndex}
                      slotSize={SLOT_SIZE - 4}
                      initialPosition={comp.timelineData?.playheadPosition ?? 0}
                    />
                    {deckState && (
                      <SlotGridDeckBadge
                        slotIndex={slotIndex}
                        deckState={deckState}
                        slotDeckTitle={slotDeckTitle}
                      />
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={slotIndex}
                  className={`slot-grid-item empty${isDragOver ? ' drag-over' : ''}`}
                  data-slot-index={slotIndex}
                  style={{ position: 'relative' }}
                  onClick={() => handleEmptySlotClick(slotIndex)}
                  onDragEnter={handleDragEnter}
                  onDragOver={(e) => handleDragOver(e, slotIndex)}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => handleDrop(e, slotIndex)}
                  title={slotDeckTitle ? t('Deck: {deck}', { deck: slotDeckTitle }) : undefined}
                >
                  {deckState && (
                    <SlotGridDeckBadge
                      slotIndex={slotIndex}
                      deckState={deckState}
                      slotDeckTitle={slotDeckTitle}
                    />
                  )}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <div
          className="slot-grid-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button onClick={handleOpenInEditor}>{t('Open in Editor')}</button>
          <button onClick={handleMapMIDISlot}>
            {t('Map MIDI to Slot {slot}', { slot: getSlotGridLabel(contextMenu.slotIndex) })}
          </button>
          <button onClick={handleRemoveFromSlot}>{t('Remove from Slot')}</button>
        </div>
      )}
    </div>
  );
}
