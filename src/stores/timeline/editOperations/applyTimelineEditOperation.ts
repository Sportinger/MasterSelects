import { endBatch, startBatch } from '../../historyStore';
import type { SliceCreator, TimelineEditOperationActions } from '../types';
import { cleanupDeletedClipResources } from '../deletedClipResources';
import { applyDeleteClipsOperation } from './deleteOperations';
import { applyMoveClipsOperation } from './moveOperations';
import { applyRangeEditOperation } from './rangeOperations';
import { selectClipsFromTimeOperation } from './selectionOperations';
import { applyPlaceTimelineRangeOperation } from './placementOperations';
import { applySplitAtTimesOperation } from './splitBatchOperations';
import { applyMergeMidiClipsOperation } from './mergeOperations';
import { generateMidiClipId, generateMidiNoteId } from '../helpers/idGenerator';
import { resolveSplitAllAtTimeTargets, resolveSplitAtTimeTargets } from './splitOperations';
import { applyRippleDeleteSelectionOperation } from './rippleOperations';
import { applyGapDeletionOperation } from './gapDeletionOperation';
import { applyTimelineTrimOperation } from './applyTimelineTrimOperation';
import type { TimelineEditOperation, TimelineEditResult } from './types';
import {
  applyTransitionApplyOperation,
  pruneInvalidClipTransitions,
  applyTransitionRemoveOperation,
  applyTransitionUpdateDurationOperation,
  applyTransitionUpdateOffsetOperation,
  applyTransitionUpdateTypeOperation,
  applyTransitionUpdateParamsOperation,
  shouldClearTransitionPropertiesSelection,
} from './transitionOperations';
import { DEFAULT_TRANSITION_PLACEMENT, planTransition } from './transitionPlanner';
import { buildTransitionToolPreviewGhostRanges } from './transitionToolPreview';
import { createTimelineTransitionMediaDurationResolver } from '../../../services/timeline/timelineTransitionMediaDurations';
import { aborted, blockedByExport, hasOnlyNoopWarnings, resultFromWarnings, uniqueIds } from './editOperationResults';
import { applyFadeTransactionOperation, isFadeTransactionOperation } from './fadeTransactionOperations';
import { applyKeyframeTransactionOperation, isKeyframeTransactionOperation } from './keyframeTransactionOperations';
import { applyKeyboardEditCommandOperation, isKeyboardEditCommandOperation } from './keyboardEditCommandOperations';
import { refuseNewClipOverlap } from './clipOverlapGuard';
import { rerouteOccupiedLinkedAudio } from './linkedAudioTrackReroute';
import { applyResolvedMoveClipsOperation } from './resolvedMoveApplyOperation';
import { ensureTransitionCompositionsForChangedClips, getChangedClipIdsAfterReplacement, removeDetachedTransitionCompositions, setClipsAndCleanupTransitionComps } from './transitionCompositionMaintenance';
import { buildTrimmedKeyframeState } from './trimKeyframeAnchoring';
import { trimmedParameterSourceClips } from '../../../services/parameterSources/parameterSourceLifecycle';
import { getPlayheadPosition } from '../../../services/layerBuilder/PlayheadState';
import { compositionRuleSplitWarning } from '../../../services/compositionRules/beatRuleOwnership';
import { msg } from '../../../i18n';
export const createTimelineEditOperationSlice: SliceCreator<TimelineEditOperationActions> = (set, get) => ({
  applyTimelineEditOperation: (operation: TimelineEditOperation, options): TimelineEditResult => {
    const operationId = operation.id;

    if (options.signal?.aborted) return aborted(operationId);
    if (get().isExporting && operation.type !== 'select-clips-from-time') {
      return blockedByExport(operationId);
    }
    if (options.previewOnly) {
      return {
        success: true,
        operationId,
        changedClipIds: [],
        warnings: [],
      };
    }

    if (isFadeTransactionOperation(operation)) {
      return applyFadeTransactionOperation(operation, { set, get, options });
    }

    if (isKeyframeTransactionOperation(operation)) {
      return applyKeyframeTransactionOperation(operation, { set, get, options });
    }

    if (operation.type === 'transition-preview-drop') {
      const junction = operation.junction;
      const clipA = junction ? get().clips.find(clip => clip.id === junction.clipAId) : undefined;
      const clipB = junction ? get().clips.find(clip => clip.id === junction.clipBId) : undefined;
      const getMediaDuration = createTimelineTransitionMediaDurationResolver();
      const plan = clipA && clipB
        ? planTransition({
            outgoingClip: clipA,
            incomingClip: clipB,
            transitionType: operation.transitionType,
            requestedDuration: operation.requestedDuration,
            limitToMaxDuration: true,
            placement: DEFAULT_TRANSITION_PLACEMENT,
            edgePolicy: 'hold',
            junctionTime: junction?.junctionTime,
            getMediaDuration,
          })
        : null;
      const ghostRanges = plan
        ? buildTransitionToolPreviewGhostRanges(plan, operation.id, operation.transitionType)
        : [];
      set({
        timelineToolPreview: junction && plan
          ? {
              toolId: 'select',
              plane: 'section-scrolled',
              trackId: junction.trackId,
              trackIds: [junction.trackId],
              time: junction.junctionTime,
              startTime: plan.bodyStart,
              endTime: plan.bodyEnd,
              label: operation.transitionType,
              ghostRanges,
              zIndex: 16,
            }
          : {
              toolId: 'select',
              plane: 'section-scrolled',
              label: operation.transitionType,
              blocked: true,
              message: junction ? msg('Transition cannot be planned for the current drop target.') : msg('No transition junction at the current drop target.'),
              zIndex: 16,
            },
      });

      return {
        success: true,
        operationId,
        changedClipIds: [],
        warnings: junction && plan ? [] : [{
          code: 'invalid-range',
          message: junction ? msg('Transition cannot be planned for the current drop target.') : msg('No transition junction at the current drop target.'),
        }],
      };
    }

    if (operation.type === 'transition-clear-preview') {
      set({ timelineToolPreview: null });
      return {
        success: true,
        operationId,
        changedClipIds: [],
        warnings: [],
      };
    }

    if (operation.type === 'select-clips-from-time') {
      const { selectedClipIds, warnings } = selectClipsFromTimeOperation(operation, get().clips, get().tracks);
      set({
        selectedClipIds: new Set(selectedClipIds),
        primarySelectedClipId: selectedClipIds[0] ?? null,
      });
      return {
        success: selectedClipIds.length > 0,
        operationId,
        changedClipIds: [],
        selectedClipIds,
        warnings,
      };
    }

    if (operation.type === 'split-at-time' || operation.type === 'split-all-at-time') {
      const resolved = operation.type === 'split-at-time'
        ? resolveSplitAtTimeTargets(operation, get().clips, get().tracks)
        : resolveSplitAllAtTimeTargets(operation, get().clips, get().tracks);
      if (resolved.clipIds.length === 0) return resultFromWarnings(operationId, resolved.warnings);
      const ruleWarning = compositionRuleSplitWarning(get().compositionGraph, get().clips, resolved.clipIds);
      if (ruleWarning) return resultFromWarnings(operationId, [ruleWarning]);

      const previousClips = get().clips;
      const historyBatch = startBatch(options.historyLabel ?? msg('Timeline split'));
      try {
        for (const clipId of resolved.clipIds) {
          get().splitClip(clipId, operation.time);
        }
        const nextClips = get().clips;
        removeDetachedTransitionCompositions(previousClips, nextClips);
        ensureTransitionCompositionsForChangedClips(set, get, uniqueIds(getChangedClipIdsAfterReplacement(previousClips, nextClips, resolved.clipIds)), previousClips);
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds: resolved.clipIds,
        warnings: resolved.warnings,
      };
    }

    if (operation.type === 'merge-midi-clips') {
      const result = applyMergeMidiClipsOperation(
        operation,
        get().clips,
        get().tracks,
        generateMidiNoteId,
        generateMidiClipId,
      );
      if (result.changedClipIds.length === 0 || hasOnlyNoopWarnings(result.warnings)) {
        return resultFromWarnings(operationId, result.warnings);
      }

      const historyBatch = startBatch(options.historyLabel ?? msg('Glue MIDI clips'));
      try {
        set({
          clips: result.clips,
          selectedClipIds: result.selectedClipIds,
          primarySelectedClipId: result.mergedClipId,
        });
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds: result.changedClipIds,
        selectedClipIds: [...result.selectedClipIds],
        warnings: result.warnings,
      };
    }

    if (operation.type === 'split-at-times') {
      const ruleWarning = compositionRuleSplitWarning(get().compositionGraph, get().clips, [operation.clipId], operation.includeLinked !== false);
      if (ruleWarning) return resultFromWarnings(operationId, [ruleWarning]);
      const previousClips = get().clips;
      const result = applySplitAtTimesOperation(
        operation,
        previousClips,
        get().tracks,
        {
          clipKeyframes: get().clipKeyframes,
          timelineTime: getPlayheadPosition(get().playheadPosition),
        },
      );
      if (result.changedClipIds.length === 0) return resultFromWarnings(operationId, result.warnings);

      const historyBatch = startBatch(options.historyLabel ?? msg('Timeline split'));
      try {
        setClipsAndCleanupTransitionComps(set, previousClips, {
          clips: result.clips,
          ...(result.clipKeyframes ? { clipKeyframes: result.clipKeyframes } : {}),
          selectedClipIds: result.selectedClipIds,
          primarySelectedClipId: [...result.selectedClipIds][0] ?? null,
        });
        ensureTransitionCompositionsForChangedClips(set, get, result.changedClipIds, previousClips);
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds: result.changedClipIds,
        selectedClipIds: [...result.selectedClipIds],
        warnings: result.warnings,
      };
    }

    if (operation.type === 'ripple-delete-selection') {
      const previousClips = get().clips;
      const result = applyRippleDeleteSelectionOperation(
        operation,
        previousClips,
        get().tracks,
        get().selectedClipIds,
      );
      if (result.changedClipIds.length === 0) return resultFromWarnings(operationId, result.warnings);
      const rippleRefusal = refuseNewClipOverlap(operationId, options.source, previousClips, result.clips, get().tracks);
      if (rippleRefusal) return rippleRefusal;
      const prunedTransitions = pruneInvalidClipTransitions(result.clips);
      const nextClips = prunedTransitions.clips;
      const changedClipIds = uniqueIds([...result.changedClipIds, ...prunedTransitions.changedClipIds]);

      const historyBatch = startBatch(options.historyLabel ?? msg('Ripple delete'));
      try {
        cleanupDeletedClipResources(result.deletedClips);
        setClipsAndCleanupTransitionComps(set, previousClips, {
          clips: nextClips,
          selectedClipIds: result.selectedClipIds,
          primarySelectedClipId: null,
        });
        ensureTransitionCompositionsForChangedClips(set, get, changedClipIds, previousClips);
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds,
        selectedClipIds: [],
        warnings: result.warnings,
      };
    }

    if (operation.type === 'delete-clips') {
      const previousClips = get().clips;
      const result = applyDeleteClipsOperation(
        operation,
        previousClips,
        get().tracks,
        get().selectedClipIds,
        {
          clipKeyframes: get().clipKeyframes,
          timelineTime: getPlayheadPosition(get().playheadPosition),
        },
      );
      if (result.changedClipIds.length === 0) return resultFromWarnings(operationId, result.warnings);
      const prunedTransitions = pruneInvalidClipTransitions(result.clips);
      const nextClips = prunedTransitions.clips;
      const changedClipIds = uniqueIds([...result.changedClipIds, ...prunedTransitions.changedClipIds]);

      const historyBatch = startBatch(options.historyLabel ?? msg('Delete clips'));
      try {
        cleanupDeletedClipResources(result.deletedClips);
        setClipsAndCleanupTransitionComps(set, previousClips, {
          clips: nextClips,
          ...(result.clipKeyframes ? { clipKeyframes: result.clipKeyframes } : {}),
          selectedClipIds: result.selectedClipIds,
          primarySelectedClipId: [...result.selectedClipIds][0] ?? null,
        });
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds,
        selectedClipIds: [...result.selectedClipIds],
        warnings: result.warnings,
      };
    }

    if (isKeyboardEditCommandOperation(operation)) {
      return applyKeyboardEditCommandOperation(operation, { set, get, options });
    }

    if (
      operation.type === 'transition-apply' ||
      operation.type === 'transition-remove' ||
      operation.type === 'transition-update-duration' ||
      operation.type === 'transition-update-offset' ||
      operation.type === 'transition-update-type' ||
      operation.type === 'transition-update-params'
    ) {
      const getMediaDuration = createTimelineTransitionMediaDurationResolver();
      const previousClips = get().clips;
      const result =
        operation.type === 'transition-apply'
          ? applyTransitionApplyOperation(operation, get().clips, get().tracks, getMediaDuration)
          : operation.type === 'transition-remove'
            ? applyTransitionRemoveOperation(operation, get().clips, get().tracks)
            : operation.type === 'transition-update-duration'
              ? applyTransitionUpdateDurationOperation(operation, get().clips, get().tracks, getMediaDuration)
              : operation.type === 'transition-update-offset'
                ? applyTransitionUpdateOffsetOperation(operation, get().clips, get().tracks, getMediaDuration)
                : operation.type === 'transition-update-type'
                  ? applyTransitionUpdateTypeOperation(operation, get().clips, get().tracks, getMediaDuration)
                  : applyTransitionUpdateParamsOperation(operation, get().clips, get().tracks);

      if (result.changedClipIds.length === 0 || hasOnlyNoopWarnings(result.warnings)) {
        return resultFromWarnings(operationId, result.warnings);
      }

      const historyLabel =
        operation.type === 'transition-apply'
          ? msg('Apply transition')
          : operation.type === 'transition-remove'
            ? msg('Remove transition')
            : operation.type === 'transition-update-duration'
              ? msg('Update transition duration')
              : operation.type === 'transition-update-offset'
                ? msg('Move transition')
                : operation.type === 'transition-update-type'
                  ? msg('Change transition type')
                  : msg('Update transition parameters');

      const historyBatch = startBatch(options.historyLabel ?? historyLabel);
      try {
        set({
          clips: result.clips,
          ...(shouldClearTransitionPropertiesSelection(get().propertiesSelection, result.clips)
            ? { propertiesSelection: null }
            : {}),
        });
        removeDetachedTransitionCompositions(previousClips, result.clips);

        if (operation.type !== 'transition-remove') {
          ensureTransitionCompositionsForChangedClips(set, get, result.changedClipIds, previousClips);
        }
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds: result.changedClipIds,
        warnings: result.warnings,
      };
    }

    if (operation.type === 'delete-gap-at-time' || operation.type === 'delete-all-gaps') {
      return applyGapDeletionOperation(operation, { set, get, options });
    }

    if (operation.type === 'move-clips') {
      const previousClips = get().clips;
      const result = applyMoveClipsOperation(operation, previousClips, get().tracks);
      if (result.changedClipIds.length === 0 || hasOnlyNoopWarnings(result.warnings)) {
        return resultFromWarnings(operationId, result.warnings);
      }
      const { tracks } = get();
      const placed = rerouteOccupiedLinkedAudio(previousClips, { ...get(), clips: result.clips }, result.changedClipIds);
      const refusal = refuseNewClipOverlap(operationId, options.source, previousClips, placed.clips, placed.tracks);
      if (refusal) return refusal;
      const prunedTransitions = pruneInvalidClipTransitions(placed.clips);
      const nextClips = prunedTransitions.clips;
      const changedClipIds = uniqueIds([...result.changedClipIds, ...prunedTransitions.changedClipIds]);

      const historyBatch = startBatch(options.historyLabel ?? msg('Move clips'));
      try {
        setClipsAndCleanupTransitionComps(set, previousClips, {
          clips: nextClips,
          ...(placed.tracks !== tracks ? { tracks: placed.tracks, expandedTracks: placed.expandedTracks } : {}),
          ...(shouldClearTransitionPropertiesSelection(get().propertiesSelection, nextClips)
            ? { propertiesSelection: null }
            : {}),
        });
        ensureTransitionCompositionsForChangedClips(set, get, changedClipIds, previousClips);
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds,
        warnings: result.warnings,
      };
    }

    if (operation.type === 'move-clips-resolved') {
      return applyResolvedMoveClipsOperation(operation, { set, get, options });
    }

    if (operation.type === 'lift-range' || operation.type === 'extract-range') {
      const previousClips = get().clips;
      const result = applyRangeEditOperation(
        operation,
        previousClips,
        get().tracks,
        get().selectedClipIds,
        get().timelineRangeSelection,
      );
      if (result.changedClipIds.length === 0 || hasOnlyNoopWarnings(result.warnings)) {
        return resultFromWarnings(operationId, result.warnings);
      }
      const prunedTransitions = pruneInvalidClipTransitions(result.clips);
      const nextClips = prunedTransitions.clips;
      const changedClipIds = uniqueIds([...result.changedClipIds, ...prunedTransitions.changedClipIds]);

      const historyBatch = startBatch(options.historyLabel ?? (operation.type === 'extract-range' ? msg('Extract range') : msg('Lift range')));
      try {
        cleanupDeletedClipResources(result.deletedClips);
        setClipsAndCleanupTransitionComps(set, previousClips, {
          clips: nextClips,
          selectedClipIds: result.selectedClipIds,
          primarySelectedClipId: [...result.selectedClipIds][0] ?? null,
          timelineRangeSelection: null,
        });
        ensureTransitionCompositionsForChangedClips(set, get, changedClipIds, previousClips);
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds,
        selectedClipIds: [...result.selectedClipIds],
        warnings: result.warnings,
      };
    }

    if (
      operation.type === 'trim-clip' ||
      operation.type === 'trim-edge-to-time' ||
      operation.type === 'ripple-trim-edge-to-time' ||
      operation.type === 'rolling-edit' ||
      operation.type === 'slip-clip' ||
      operation.type === 'slide-clip' ||
      operation.type === 'rate-stretch-clip'
    ) {
      const previousClips = get().clips;
      const result = applyTimelineTrimOperation(operation, previousClips, get().tracks, get().selectedClipIds);
      if (result.changedClipIds.length === 0 || hasOnlyNoopWarnings(result.warnings)) {
        return resultFromWarnings(operationId, result.warnings);
      }
      const refusal = refuseNewClipOverlap(operationId, options.source, previousClips, result.clips, get().tracks);
      if (refusal) return refusal;
      const prunedTransitions = pruneInvalidClipTransitions(result.clips);
      const nextClips = prunedTransitions.clips;
      const changedClipIds = uniqueIds([...result.changedClipIds, ...prunedTransitions.changedClipIds]);

      const historyBatch = startBatch(options.historyLabel ?? (
        operation.type === 'ripple-trim-edge-to-time' ? msg('Ripple trim') :
          operation.type === 'rolling-edit' ? msg('Rolling edit') :
            operation.type === 'slip-clip' ? msg('Slip clip') :
              operation.type === 'slide-clip' ? msg('Slide clip') :
                operation.type === 'rate-stretch-clip' ? msg('Rate stretch clip') :
                  msg('Trim clips')
      ));
      try {
        setClipsAndCleanupTransitionComps(set, previousClips, {
          clips: ['trim-clip', 'trim-edge-to-time', 'ripple-trim-edge-to-time', 'rolling-edit'].includes(operation.type)
            ? trimmedParameterSourceClips(previousClips, nextClips) : nextClips,
          ...buildTrimmedKeyframeState(previousClips, nextClips, get().clipKeyframes, operation.type),
          ...(shouldClearTransitionPropertiesSelection(get().propertiesSelection, nextClips)
            ? { propertiesSelection: null }
            : {}),
        });
        ensureTransitionCompositionsForChangedClips(set, get, changedClipIds, previousClips);
        get().updateDuration();
        get().invalidateCache();
      } finally {
        if (historyBatch.opened) endBatch();
      }

      return {
        success: true,
        operationId,
        changedClipIds,
        warnings: result.warnings,
      };
    }

    if (operation.type === 'place-timeline-range') {
      const previousClips = get().clips;
      const result = applyPlaceTimelineRangeOperation(operation, previousClips, get().tracks);
      const hasMutation = result.changedClipIds.length > 0 || result.deletedClips.length > 0;

      if (!hasMutation && hasOnlyNoopWarnings(result.warnings)) {
        return resultFromWarnings(operationId, result.warnings);
      }

      let changedClipIds = result.changedClipIds;
      if (hasMutation) {
        // Insert and ripple overwrite shift linked sound on tracks that were not cleared; it keeps its time on a free track.
        const placed = rerouteOccupiedLinkedAudio(previousClips, { ...get(), clips: result.clips }, result.changedClipIds);
        const refusal = refuseNewClipOverlap(operationId, options.source, previousClips, placed.clips, placed.tracks);
        if (refusal) return refusal;
        const prunedTransitions = pruneInvalidClipTransitions(placed.clips);
        const nextClips = prunedTransitions.clips;
        changedClipIds = uniqueIds([...result.changedClipIds, ...prunedTransitions.changedClipIds]);
        const historyBatch = startBatch(options.historyLabel ?? (
          operation.mode === 'insert' ? msg('Insert placement range') :
            operation.mode === 'ripple-overwrite' ? msg('Ripple overwrite placement range') :
              operation.mode === 'replace' ? msg('Replace placement range') :
                operation.mode === 'fit-to-fill' ? msg('Fit to fill placement range') :
                  msg('Overwrite placement range')
        ));
        try {
          cleanupDeletedClipResources(result.deletedClips);
          setClipsAndCleanupTransitionComps(set, previousClips, {
            clips: nextClips,
            ...(placed.tracks !== get().tracks ? { tracks: placed.tracks, expandedTracks: placed.expandedTracks } : {}),
          });
          ensureTransitionCompositionsForChangedClips(set, get, changedClipIds, previousClips);
          get().updateDuration();
          get().invalidateCache();
        } finally {
          if (historyBatch.opened) endBatch();
        }
      }

      return {
        success: true,
        operationId,
        changedClipIds,
        warnings: result.warnings,
      };
    }

    const unsupportedOperation = operation as { type: string };
    return {
      success: false,
      operationId,
      changedClipIds: [],
      warnings: [{
        code: 'unsupported',
        message: `Unsupported timeline edit operation: ${unsupportedOperation.type}`,
      }],
    };
  },

  splitAllClipsAtTime: (time, trackIds) => get().applyTimelineEditOperation(
    { id: `split-all-at-time:${time}`, type: 'split-all-at-time', time, trackIds, includeLinked: true },
    { source: 'ui', historyLabel: msg('Split all clips at time') },
  ),

  selectClipsFromTime: (time, options = {}) => get().applyTimelineEditOperation(
    { id: `select-clips-from-time:${time}`, type: 'select-clips-from-time', time, direction: options.direction ?? 'forward', trackIds: options.trackIds, includeLinked: options.includeLinked ?? true },
    { source: 'ui', historyLabel: msg('Select clips from time') },
  ),

  rippleDeleteSelection: (clipIds) => get().applyTimelineEditOperation({
    id: `ripple-delete-selection:${Date.now()}`,
    type: 'ripple-delete-selection',
    clipIds,
    includeLinked: true,
  }, { source: 'ui', historyLabel: msg('Ripple delete selection') }),

  deleteClipSelection: (clipIds) => get().applyTimelineEditOperation({
    id: `delete-clips:${Date.now()}`,
    type: 'delete-clips',
    clipIds: clipIds ?? [...get().selectedClipIds],
    includeLinked: true,
  }, { source: 'ui', historyLabel: msg('Delete clips') }),

  deleteGapAtTime: (time, trackIds) => get().applyTimelineEditOperation(
    { id: `delete-gap-at-time:${time}`, type: 'delete-gap-at-time', time, trackIds },
    { source: 'ui', historyLabel: msg('Delete gap') },
  ),

  deleteAllGaps: (trackIds, startTime) => get().applyTimelineEditOperation({
    id: `delete-all-gaps:${Date.now()}`,
    type: 'delete-all-gaps',
    trackIds,
    startTime,
  }, {
    source: 'ui',
    historyLabel: trackIds?.length === 1 && startTime !== undefined ? msg('Delete all gaps in layer from time') : msg('Delete all gaps'),
  }),

  trimSelectedClipEdgeToPlayhead: (edge) => get().applyTimelineEditOperation({
    id: `trim-${edge}-to-playhead:${get().playheadPosition}`,
    type: 'trim-edge-to-time',
    edge,
    time: get().playheadPosition,
    includeLinked: true,
  }, { source: 'ui', historyLabel: edge === 'start' ? msg('Trim start to playhead') : msg('Trim end to playhead') }),

  rippleTrimSelectedClipEdgeToPlayhead: (edge) => get().applyTimelineEditOperation({
    id: `ripple-trim-${edge}-to-playhead:${get().playheadPosition}`,
    type: 'ripple-trim-edge-to-time',
    edge,
    time: get().playheadPosition,
    includeLinked: true,
  }, { source: 'ui', historyLabel: edge === 'start' ? msg('Ripple trim start to playhead') : msg('Ripple trim end to playhead') }),

  prepareTimelinePlacementRange: (mode, options) => get().applyTimelineEditOperation({
    id: `place-timeline-range:${mode}:${Date.now()}`,
    type: 'place-timeline-range',
    mode,
    trackIds: options.trackIds,
    startTime: options.startTime,
    duration: options.duration,
    targetClipId: options.targetClipId,
    includeLinked: options.includeLinked ?? true,
    rippleDelta: options.rippleDelta,
  }, { source: options.source ?? 'ui', historyLabel: options.historyLabel ?? msg('Prepare timeline placement') }),

  liftTimelineRange: () => get().applyTimelineEditOperation(
    { id: `lift-range:${Date.now()}`, type: 'lift-range', includeLinked: true },
    { source: 'ui', historyLabel: msg('Lift range') },
  ),
  extractTimelineRange: () => get().applyTimelineEditOperation(
    { id: `extract-range:${Date.now()}`, type: 'extract-range', includeLinked: true },
    { source: 'ui', historyLabel: msg('Extract range') },
  ),
});
