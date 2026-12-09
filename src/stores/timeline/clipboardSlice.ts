import type { ClipboardActions, SliceCreator, ClipboardClipData, Keyframe } from './types';
import type { TimelineClip } from '../../types';
import { createEffectProperty, type AnimatableProperty } from '../../types/animationProperties';
import { ensureColorCorrectionState } from '../../types/colorCorrection';
import { Logger } from '../../services/logger';
import { captureSnapshot, endBatch, startBatch } from '../historyStore';
import { generateEffectId } from './helpers/idGenerator';
import { blobUrlManager } from './helpers/blobUrlManager';
import { cloneClipNodeGraph } from '../../services/nodeGraph';
import { normalizeMotionLayerDefinition } from '../../services/motionDesign/contracts/replicatorTimelineAdapter';
import { getDataOnlyTimelineSource } from './sourceRuntimeSanitizer';
import {
  createTimelineSolidCanvasRuntime,
  createTimelineTextCanvasRuntime,
} from '../../services/timeline/timelineGeneratedCanvasRuntime';
import { createClipboardMediaReloadPatch } from '../../services/timeline/timelineMediaSourceRuntimeRestore';
import { createPastedClipboardClipsPlan } from './clipboard/clipboardClipPastePlanner';
import { createClipboardKeyframes, planPastedKeyframes } from './clipboard/clipboardKeyframeTransfer';
import { filterPasteableClipboardData } from './clipboard/clipboardPastedClipSource';
import { createClipboardClipAnalysisMetadata } from './clipboard/clipboardClipAnalysisMetadata';
import { clearProcessedAudioAnalysisRefsForKeyframeTargets } from './keyframes/audioEffectKeyframeValues';
import { cloneTimelineTrackingMetadata } from './trackingMetadataClone';
import { useMediaStore } from '../mediaStore';
import { normalizeSolidClipSize } from '../../services/timeline/solidClipSize';
import { toMotionParentTransform2D } from '../../services/motionDesign/contracts/timelineStructureAdapter';
import { getPlayheadPosition } from '../../services/layerBuilder/PlayheadState';
import {
  clampClipboardKeyframeTime,
  cloneClipboardEffect,
  cloneClipboardKeyframe,
  generateClipboardKeyframeId,
  getClipboardTargetClipIds,
  parseClipboardEffectKeyframeProperty,
} from './clipboard/clipboardEffectKeyframes';
import { addNewClips } from './helpers/newClipPlacement';
import { captureEditorTransactionBinding } from '../../services/project/repository/transaction/editorTransactionBinding';
const log = Logger.create('Clipboard');
function randomSuffix(): string { return Math.random().toString(36).substr(2, 5); }
export const createClipboardSlice: SliceCreator<ClipboardActions> = (set, get) => ({
  copyClips: () => {
    const { clips, selectedClipIds, clipKeyframes, tracks, playheadPosition } = get();
    const operationTime = getPlayheadPosition(playheadPosition);
    if (selectedClipIds.size === 0) {
      log.debug('No clips selected to copy');
      return;
    }

    // Get all selected clips
    const selectedClips = clips.filter(c => selectedClipIds.has(c.id));

    // Also include linked audio clips if a video clip is selected
    const linkedClipIds = new Set<string>();
    selectedClips.forEach(clip => {
      if (clip.linkedClipId) {
        linkedClipIds.add(clip.linkedClipId);
      }
    });

    // Add linked clips that aren't already selected
    const linkedClips = clips.filter(c => linkedClipIds.has(c.id) && !selectedClipIds.has(c.id));
    const allClipsToCopy = [...selectedClips, ...linkedClips];
    // Convert to clipboard format (serializable, without DOM elements)
    const clipboardData: ClipboardClipData[] = allClipsToCopy.map(clip => {
      const dataOnlySource = getDataOnlyTimelineSource(clip);
      // Get track type for this clip
      const track = tracks.find(t => t.id === clip.trackId);
      const trackType = track?.type || 'video';

      // Get keyframes for this clip
      const keyframes = clipKeyframes.get(clip.id) || [];

      return {
        id: clip.id,
        trackId: clip.trackId,
        trackType,
        name: clip.name,
        mediaFileId: dataOnlySource?.mediaFileId || clip.mediaFileId,
        liveInputId: dataOnlySource?.liveInputId,
        signalAssetId: clip.signalAssetId,
        signalRefId: clip.signalRefId,
        signalRenderAdapterId: clip.signalRenderAdapterId,
        startTime: clip.startTime,
        duration: clip.duration,
        inPoint: clip.inPoint,
        outPoint: clip.outPoint,
        sourceType: dataOnlySource?.type || 'video',
        naturalDuration: dataOnlySource?.naturalDuration,
        vectorAnimationSettings: dataOnlySource?.vectorAnimationSettings
          ? { ...dataOnlySource.vectorAnimationSettings }
          : undefined,
        cameraSettings: dataOnlySource?.type === 'camera' && dataOnlySource.cameraSettings
          ? { ...dataOnlySource.cameraSettings }
          : undefined,
        lightSettings: dataOnlySource?.type === 'light' && dataOnlySource.lightSettings
          ? { ...dataOnlySource.lightSettings }
          : undefined,
        meshType: clip.meshType || dataOnlySource?.meshType,
        modelPrimitiveIndex: dataOnlySource?.type === 'model' ? dataOnlySource.modelPrimitiveIndex : undefined,
        modelMaterialSettings: dataOnlySource?.type === 'model' ? dataOnlySource.modelMaterialSettings : undefined,
        threeDEffectorsEnabled: dataOnlySource?.threeDEffectorsEnabled,
        splatEffectorSettings: dataOnlySource?.type === 'splat-effector' && dataOnlySource.splatEffectorSettings
          ? { ...dataOnlySource.splatEffectorSettings }
          : undefined,
        transform: { ...clip.transform },
        effects: clip.effects.map(e => ({ ...e, params: { ...e.params } })),
        ...cloneTimelineTrackingMetadata(clip),
        colorCorrection: clip.colorCorrection ? structuredClone(clip.colorCorrection) : undefined,
        nodeGraph: cloneClipNodeGraph(clip.nodeGraph),
        masks: clip.masks?.map(m => ({
          ...m,
          vertices: m.vertices.map(v => ({ ...v })),
        })),
        keyframes: keyframes.length > 0 ? keyframes.map(k => structuredClone(k)) : undefined,
        linkedClipId: clip.linkedClipId,
        parentClipId: clip.parentClipId,
        ...(clip.parentClipId
          ? {
              worldTransformAtCopyTime: toMotionParentTransform2D(
                get().getInterpolatedTransform(clip.id, operationTime - clip.startTime),
              ),
            }
          : {}),
        reversed: clip.reversed,
        speed: clip.speed,
        preservesPitch: clip.preservesPitch, followsLinkedVideoSpeed: clip.followsLinkedVideoSpeed,
        freeRun: clip.freeRun,
        textProperties: clip.textProperties ? { ...clip.textProperties } : undefined,
        captionProperties: clip.captionProperties ? structuredClone(clip.captionProperties) : undefined,
        captionLayerBinding: clip.captionLayerBinding ? structuredClone(clip.captionLayerBinding) : undefined,
        text3DProperties: clip.text3DProperties
          ? { ...clip.text3DProperties }
          : clip.source?.text3DProperties
            ? { ...clip.source.text3DProperties }
            : undefined,
        solidColor: dataOnlySource?.type === 'solid' ? (clip.solidColor || clip.name.replace('Solid ', '')) : undefined,
        solidSize: dataOnlySource?.type === 'solid' && clip.solidSize ? { ...clip.solidSize } : undefined,
        labelColor: clip.labelColor,
        transitionOverlay: dataOnlySource?.type === 'transition-overlay'
          ? structuredClone(clip.transitionOverlay ?? dataOnlySource.transitionOverlay)
          : undefined,
        mathScene: dataOnlySource?.type === 'math-scene' && clip.mathScene
          ? structuredClone(clip.mathScene)
          : undefined,
        flock: clip.flock ? structuredClone(clip.flock) : undefined,
        scoreData: dataOnlySource?.type === 'score' && clip.scoreData ? structuredClone(clip.scoreData) : undefined,
        motion: clip.motion ? normalizeMotionLayerDefinition(clip.motion) : undefined,
        // Visual data - reuse existing thumbnails and waveforms
        thumbnails: clip.thumbnails ? [...clip.thumbnails] : undefined,
        waveform: clip.waveform ? [...clip.waveform] : undefined,
        waveformChannels: clip.waveformChannels?.map(channel => [...channel]),
        audioState: clip.audioState ? structuredClone(clip.audioState) : undefined,
        ...createClipboardClipAnalysisMetadata(clip),
        isComposition: clip.isComposition,
        compositionId: clip.compositionId,
        is3D: clip.is3D,
        wireframe: clip.wireframe,
      };
    });
    set({ clipboardData, clipboardKeyframes: null });
    log.info('Copied clips', { count: clipboardData.length, ids: clipboardData.map(c => c.id) });
  },

  pasteClips: (options) => {
    const { clipboardData, playheadPosition, tracks, clipKeyframes, updateDuration, invalidateCache, targetTrackIdByType } = get();

    if (!clipboardData || clipboardData.length === 0) {
      log.debug('No clipboard data to paste');
      return;
    }

    const mediaStore = useMediaStore.getState();
    const pasteableClipboardData = filterPasteableClipboardData(clipboardData, mediaStore.files, mediaStore.activeCompositionId);
    if (pasteableClipboardData.length === 0) {
      log.warn('Live feedback can only be pasted into its source composition');
      return;
    }

    const { idMapping, newClips, newKeyframes } = createPastedClipboardClipsPlan({
      clipboardData: pasteableClipboardData,
      playheadPosition: options?.startTime ?? getPlayheadPosition(playheadPosition),
      tracks,
      clipKeyframes,
      targetTrackIdByType,
      destinationCompositionId: mediaStore.activeCompositionId ?? 'timeline:active',
      timestamp: Date.now(),
      createSuffix: randomSuffix,
      onMissingTrack: (clipData) => {
        log.warn('No suitable track found for clip', { clipName: clipData.name, trackType: clipData.trackType });
      },
    });

    if (newClips.length === 0) {
      log.warn('No clips could be pasted');
      return;
    }

    // Add new clips and keyframes to state. Copies without room go to a free track; lower pictures first.
    // One batch makes the paste, with any track it creates, one undo step; in a repository
    // session it is one transaction (captureSnapshot does nothing there).
    const trackIndex = (clip: TimelineClip) => tracks.findIndex(track => track.id === clip.trackId);
    const historyBatch = startBatch('Paste clips');
    // Loading the pasted media finishes later; those writes join the paste while it is open and
    // otherwise land as a background revision, never as an extra Undo step of their own.
    const transaction = captureEditorTransactionBinding('Paste clips');
    const setLate = (patch: Parameters<typeof set>[0]) => transaction.runLate(() => set(patch));
    try {
      set({
        ...addNewClips(get(), newClips.toSorted((a, b) => trackIndex(b) - trackIndex(a))),
        clipKeyframes: newKeyframes,
        selectedClipIds: new Set(newClips.map(c => c.id)),
      });
      updateDuration();
      invalidateCache();
    } finally {
      if (historyBatch.opened) endBatch();
    }

    log.info('Pasted clips', { count: newClips.length, ids: newClips.map(c => c.id) });

    // Reload media for pasted clips asynchronously
    Promise.resolve().then(async () => {
      const refreshedCompositionIds = new Set<string>();
      for (const newClip of newClips) {
        if (newClip.source?.liveInputId) continue;
        // Skip text clips - they need special handling
        if (newClip.textProperties) {
          createTimelineTextCanvasRuntime({
            textProperties: newClip.textProperties,
          }).then(({ canvas: textCanvas, textProperties }) => {
            setLate(state => ({
              clips: state.clips.map(c =>
                c.id === newClip.id
                  ? {
                      ...c,
                      textProperties,
                      source: {
                        type: 'text' as const,
                        textCanvas,
                        mediaFileId: c.source?.mediaFileId,
                        naturalDuration: c.duration,
                      },
                      isLoading: false,
                      needsReload: false,
                    }
                  : c
              ),
            }));
          });
          continue;
        }

        if (newClip.source?.type === 'camera') {
          continue;
        }

        if (newClip.source?.type === 'light') {
          continue;
        }

        if (newClip.source?.type === 'model' && newClip.meshType) {
          continue;
        }

        if (newClip.source?.type === 'splat-effector') {
          continue;
        }

        if (
          newClip.source?.type === 'motion-shape' ||
          newClip.source?.type === 'motion-null' ||
          newClip.source?.type === 'motion-adjustment' ||
          newClip.source?.type === 'flock'
        ) {
          continue;
        }

        // Handle solid clips - regenerate canvas
        if (newClip.source?.type === 'solid') {
          const originalClipData = clipboardData.find(cd => idMapping.get(cd.id) === newClip.id);
          const color = originalClipData?.solidColor || '#ffffff';
          const pasteComp = mediaStore.getActiveComposition();
          const canvas = createTimelineSolidCanvasRuntime({
            color,
            dimensions: pasteComp ? { width: pasteComp.width, height: pasteComp.height } : undefined,
            size: normalizeSolidClipSize(originalClipData?.solidSize),
          });

          setLate(state => ({
            clips: state.clips.map(c =>
              c.id === newClip.id
                ? {
                    ...c,
                    source: {
                      type: 'solid' as const,
                      textCanvas: canvas,
                      mediaFileId: c.source?.mediaFileId,
                      naturalDuration: c.duration,
                    },
                    isLoading: false,
                    needsReload: false,
                  }
                : c
            ),
          }));
          continue;
        }

        // Restore composition clips from their canonical timeline data. The
        // linked audio wrapper has no nested visual content of its own.
        if (newClip.isComposition) {
          if (
            newClip.source?.type !== 'audio' &&
            newClip.compositionId &&
            !refreshedCompositionIds.has(newClip.compositionId)
          ) {
            refreshedCompositionIds.add(newClip.compositionId);
            await get().refreshCompClipNestedData(newClip.compositionId);
          }
          setLate(state => ({
            clips: state.clips.map(c =>
              c.id === newClip.id
                ? { ...c, isLoading: false, needsReload: false }
                : c
            ),
          }));
          continue;
        }

        const mediaFileId = newClip.source?.mediaFileId;
        if (!mediaFileId) continue;

        const mediaFile = mediaStore.files.find(f => f.id === mediaFileId);
        if (!mediaFile?.file) {
          log.warn('Media file not found for pasted clip', { clipId: newClip.id, mediaFileId });
          continue;
        }

        const reloadPatch = createClipboardMediaReloadPatch({
          clipId: newClip.id,
          duration: newClip.duration,
          mediaFile,
          mediaFileId,
          source: newClip.source,
          createImageUrl: ({ clipId, file }) => blobUrlManager.create(clipId, file, 'image'),
        });

        if (reloadPatch) {
          setLate(state => ({
            clips: state.clips.map(c =>
              c.id === newClip.id
                ? {
                    ...c,
                    ...reloadPatch,
                  }
                : c
            ),
          }));
        }
      }
    });
  },

  hasClipboardData: () => (get().clipboardData?.length ?? 0) > 0,

  copyKeyframes: (keyframeIds) => {
    const { clipKeyframes } = get();
    // Explicit ids (phone keyframe sheet, attribute clipboard) or the keyframe-lane selection.
    const wanted = Array.isArray(keyframeIds) ? new Set(keyframeIds) : get().selectedKeyframeIds;

    if (wanted.size === 0) {
      log.debug('No keyframes selected to copy');
      return;
    }

    // Collect all selected keyframes
    const selectedKfs: Keyframe[] = [];
    clipKeyframes.forEach((keyframes) => {
      keyframes.forEach(kf => {
        if (wanted.has(kf.id)) {
          selectedKfs.push(kf);
        }
      });
    });

    if (selectedKfs.length === 0) return;

    // Relative clip-local timing (flock source-time keys are converted).
    const { keyframes: clipboardKeyframes, skipped } = createClipboardKeyframes(selectedKfs, get().clips, get().getSourceTimeForClip);
    set({ clipboardKeyframes, clipboardData: null });
    log.info('Copied keyframes', { count: clipboardKeyframes.length, skipped });
  },

  pasteKeyframes: (options) => {
    const { clipboardKeyframes, playheadPosition, clips, selectedClipIds, clipKeyframes, invalidateCache, pasteClips } = get();
    const explicitTargets = options && Array.isArray(options.targetClipIds) ? options.targetClipIds : null;

    if (!clipboardKeyframes || clipboardKeyframes.length === 0) {
      if (explicitTargets) {
        log.warn('No copied keyframes to paste', { targetClipIds: explicitTargets });
        return;
      }
      // Fall through to clip paste
      pasteClips();
      return;
    }

    // Explicit targets, else the selected clip, else the original clip.
    const targetClipIds = explicitTargets ?? [selectedClipIds.size === 1
      ? [...selectedClipIds][0]
      : clipboardKeyframes[0].clipId];
    const targetClips = targetClipIds
      .map(id => clips.find(c => c.id === id))
      .filter((clip): clip is NonNullable<typeof clip> => !!clip);
    if (targetClips.length === 0) {
      log.warn('No target clip found for keyframe paste', { targetClipIds });
      return;
    }

    captureSnapshot('Paste keyframes');

    const timestamp = Date.now();
    const newMap = new Map(clipKeyframes);
    let nextClips = clips;
    for (const targetClip of targetClips) {
      const localTime = typeof options?.clipLocalTime === 'number' && Number.isFinite(options.clipLocalTime)
        ? options.clipLocalTime
        : playheadPosition - targetClip.startTime;
      const { keyframes, pasted, skipped } = planPastedKeyframes({
        clipboardKeyframes,
        targetClip,
        clipLocalTime: localTime,
        existing: newMap.get(targetClip.id) || [],
        resolveSourceOffset: get().getSourceTimeForClip,
        createId: () => `kf_${timestamp}_${randomSuffix()}`,
      });
      newMap.set(targetClip.id, keyframes);
      nextClips = clearProcessedAudioAnalysisRefsForKeyframeTargets(nextClips,
        pasted > 0 ? clipboardKeyframes.map(key => ({ clipId: targetClip.id, property: key.property })) : []);
      log.info('Pasted keyframes', { count: pasted, skipped, targetClipId: targetClip.id });
    }
    const retainedIds = new Set([...newMap.values()].flatMap(keys => keys.map(key => key.id)));
    set({
      clipKeyframes: newMap,
      selectedKeyframeIds: new Set([...get().selectedKeyframeIds].filter(id => retainedIds.has(id))),
      clips: nextClips,
    });
    invalidateCache();
  },

  copyClipEffects: (clipId) => {
    const { clips, clipKeyframes } = get();
    const clip = clips.find(c => c.id === clipId);

    if (!clip) {
      log.warn('No source clip found for effects copy', { clipId });
      return;
    }

    const effectIds = new Set((clip.effects || []).map(effect => effect.id));
    const keyframes = (clipKeyframes.get(clipId) || [])
      .filter(keyframe => {
        const parsed = parseClipboardEffectKeyframeProperty(keyframe.property);
        return !!parsed && effectIds.has(parsed.effectId);
      })
      .map(cloneClipboardKeyframe);

    set({
      clipboardEffects: {
        sourceClipId: clipId,
        effects: (clip.effects || []).map(cloneClipboardEffect),
        keyframes,
      },
    });

    log.info('Copied clip effects', {
      clipId,
      effectCount: clip.effects?.length ?? 0,
      keyframeCount: keyframes.length,
    });
  },

  pasteClipEffects: (targetClipIds) => {
    const {
      clipboardEffects,
      selectedClipIds,
      clips,
      clipKeyframes,
      keyframeRecordingEnabled,
      selectedKeyframeIds,
      invalidateCache,
    } = get();

    if (!clipboardEffects) {
      log.debug('No copied effects to paste');
      return;
    }

    const targetIds = getClipboardTargetClipIds(targetClipIds, selectedClipIds);
    const targetIdSet = new Set(targetIds);
    const targetClips = clips.filter(clip => targetIdSet.has(clip.id));

    if (targetClips.length === 0) {
      log.warn('No target clips found for effects paste', { targetClipIds: targetIds });
      return;
    }

    captureSnapshot(targetClips.length === 1 ? 'Paste effects' : 'Paste effects to clips');

    const nextKeyframes = new Map(clipKeyframes);
    let nextSelectedKeyframeIds = selectedKeyframeIds;
    let nextRecordingEnabled = keyframeRecordingEnabled;

    const updatedClips = clips.map(clip => {
      if (!targetIdSet.has(clip.id)) return clip;

      const effectIdMap = new Map<string, string>();
      const pastedEffects = clipboardEffects.effects.map(effect => {
        const nextEffectId = generateEffectId();
        effectIdMap.set(effect.id, nextEffectId);
        return {
          ...cloneClipboardEffect(effect),
          id: nextEffectId,
        };
      });

      const existingKeyframes = nextKeyframes.get(clip.id) || [];
      const removedEffectKeyframeIds = new Set<string>();
      const retainedKeyframes = existingKeyframes.filter(keyframe => {
        if (!keyframe.property.startsWith('effect.')) return true;
        removedEffectKeyframeIds.add(keyframe.id);
        return false;
      });

      const pastedKeyframes: Keyframe[] = clipboardEffects.keyframes
        .map(keyframe => {
          const parsed = parseClipboardEffectKeyframeProperty(keyframe.property);
          if (!parsed) return null;

          const mappedEffectId = effectIdMap.get(parsed.effectId);
          if (!mappedEffectId) return null;

          return {
            ...cloneClipboardKeyframe(keyframe),
            id: generateClipboardKeyframeId(),
            clipId: clip.id,
            time: clampClipboardKeyframeTime(keyframe.time, clip.duration),
            property: createEffectProperty(mappedEffectId, parsed.paramName) as AnimatableProperty,
          };
        })
        .filter((keyframe): keyframe is Keyframe => keyframe !== null);

      const clipKeyframesAfterPaste = [...retainedKeyframes, ...pastedKeyframes]
        .toSorted((a, b) => a.time - b.time);

      if (clipKeyframesAfterPaste.length > 0) {
        nextKeyframes.set(clip.id, clipKeyframesAfterPaste);
      } else {
        nextKeyframes.delete(clip.id);
      }

      if (removedEffectKeyframeIds.size > 0) {
        nextSelectedKeyframeIds = new Set(
          [...nextSelectedKeyframeIds].filter(keyframeId => !removedEffectKeyframeIds.has(keyframeId))
        );
      }

      const recordingPrefix = `${clip.id}:effect.`;
      if ([...nextRecordingEnabled].some(recordingKey => recordingKey.startsWith(recordingPrefix))) {
        nextRecordingEnabled = new Set(
          [...nextRecordingEnabled].filter(recordingKey => !recordingKey.startsWith(recordingPrefix))
        );
      }

      return {
        ...clip,
        effects: pastedEffects,
      };
    });

    set({
      clips: updatedClips,
      clipKeyframes: nextKeyframes,
      keyframeRecordingEnabled: nextRecordingEnabled,
      selectedKeyframeIds: nextSelectedKeyframeIds,
    });
    invalidateCache();

    log.info('Pasted clip effects', {
      targetClipCount: targetClips.length,
      effectCount: clipboardEffects.effects.length,
      keyframeCount: clipboardEffects.keyframes.length,
    });
  },

  hasClipboardEffects: () => {
    return get().clipboardEffects !== null;
  },

  copyClipColor: (clipId) => {
    const { clips, clipKeyframes } = get();
    const clip = clips.find(c => c.id === clipId);

    if (!clip) {
      log.warn('No source clip found for color copy', { clipId });
      return;
    }

    const keyframes = (clipKeyframes.get(clipId) || [])
      .filter(keyframe => keyframe.property.startsWith('color.'))
      .map(cloneClipboardKeyframe);

    set({
      clipboardColor: {
        sourceClipId: clipId,
        colorCorrection: ensureColorCorrectionState(clip.colorCorrection),
        keyframes,
      },
    });

    log.info('Copied clip color', {
      clipId,
      keyframeCount: keyframes.length,
    });
  },

  pasteClipColor: (targetClipIds) => {
    const {
      clipboardColor,
      selectedClipIds,
      clips,
      clipKeyframes,
      keyframeRecordingEnabled,
      selectedKeyframeIds,
      invalidateCache,
    } = get();

    if (!clipboardColor) {
      log.debug('No copied color to paste');
      return;
    }

    const targetIds = getClipboardTargetClipIds(targetClipIds, selectedClipIds);
    const targetIdSet = new Set(targetIds);
    const targetClips = clips.filter(clip => targetIdSet.has(clip.id));

    if (targetClips.length === 0) {
      log.warn('No target clips found for color paste', { targetClipIds: targetIds });
      return;
    }

    captureSnapshot(targetClips.length === 1 ? 'Paste color' : 'Paste color to clips');

    const nextKeyframes = new Map(clipKeyframes);
    let nextSelectedKeyframeIds = selectedKeyframeIds;
    let nextRecordingEnabled = keyframeRecordingEnabled;

    const updatedClips = clips.map(clip => {
      if (!targetIdSet.has(clip.id)) return clip;

      const existingKeyframes = nextKeyframes.get(clip.id) || [];
      const removedColorKeyframeIds = new Set<string>();
      const retainedKeyframes = existingKeyframes.filter(keyframe => {
        if (!keyframe.property.startsWith('color.')) return true;
        removedColorKeyframeIds.add(keyframe.id);
        return false;
      });

      const pastedKeyframes = clipboardColor.keyframes.map(keyframe => ({
        ...cloneClipboardKeyframe(keyframe),
        id: generateClipboardKeyframeId(),
        clipId: clip.id,
        time: clampClipboardKeyframeTime(keyframe.time, clip.duration),
      }));

      const clipKeyframesAfterPaste = [...retainedKeyframes, ...pastedKeyframes]
        .toSorted((a, b) => a.time - b.time);

      if (clipKeyframesAfterPaste.length > 0) {
        nextKeyframes.set(clip.id, clipKeyframesAfterPaste);
      } else {
        nextKeyframes.delete(clip.id);
      }

      if (removedColorKeyframeIds.size > 0) {
        nextSelectedKeyframeIds = new Set(
          [...nextSelectedKeyframeIds].filter(keyframeId => !removedColorKeyframeIds.has(keyframeId))
        );
      }

      const recordingPrefix = `${clip.id}:color.`;
      if ([...nextRecordingEnabled].some(recordingKey => recordingKey.startsWith(recordingPrefix))) {
        nextRecordingEnabled = new Set(
          [...nextRecordingEnabled].filter(recordingKey => !recordingKey.startsWith(recordingPrefix))
        );
      }

      return {
        ...clip,
        colorCorrection: structuredClone(clipboardColor.colorCorrection),
      };
    });

    set({
      clips: updatedClips,
      clipKeyframes: nextKeyframes,
      keyframeRecordingEnabled: nextRecordingEnabled,
      selectedKeyframeIds: nextSelectedKeyframeIds,
    });
    invalidateCache();

    log.info('Pasted clip color', {
      targetClipCount: targetClips.length,
      keyframeCount: clipboardColor.keyframes.length,
    });
  },

  hasClipboardColor: () => {
    return get().clipboardColor !== null;
  },
});
