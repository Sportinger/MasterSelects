import { Logger } from '../../../services/logger';
import type { TimelineClip } from '../../../stores/timeline/types';
import type { MediaFile } from '../../../stores/mediaStore/types';
import { releaseReservedExportFrameProvider, reserveExportFrameProvider } from '../../../services/timeline/exportRuntimeReporting';
import type { WebCodecsPlayer } from '../../WebCodecsPlayer';
import type { RuntimeFrameProvider } from '../../../services/mediaRuntime/types';
import { flags } from '../../featureFlags';
import { describeUnsupportedProviderPlan, isCodecProviderBackend, isCodecProviderPlan, selectRuntimeFrameProviderPlan } from '../../../services/mediaRuntime/providerSelection';
import { ensureRuntimeFrameProvider } from '../../../services/mediaRuntime/runtimePlayback';
import { releaseExportClipRuntime } from './cleanup';
import type { ClipPreparationModeResult, ExportClipState } from '../ClipPreparation';
import {
  createExportPreparationAdmissionError,
  createRuntimeBindingPlan,
  createSequentialFrameProviderAdmissionReport,
  getClipMediaFileId,
} from './admission';
import { initializeParallelDecoding } from './parallelMode';
import type { ClipFileDataCache } from './sourceResolution';
import { loadFastExportSource } from './fastSourceLoading';
import { createExportRuntimeSource, getExportRuntimeOwnerId } from './runtimeBinding';
import { getClipWarmupSourceTime } from './mediaElements';
import { collectNestedVideoClips, type NestedVideoClip } from './nestedVideoClips';
import {
  collectShareableRegularVideoSourceKeys,
  getExportSourceKey,
} from './sourceSharing';

const log = Logger.create('ClipPreparation');

export async function initializeFastMode(
  videoClips: TimelineClip[],
  mediaFiles: MediaFile[],
  startTime: number,
  endTime: number,
  clipStates: Map<string, ExportClipState>,
  fps: number,
  exportRunId: string | undefined,
  endPrepare: () => void
): Promise<ClipPreparationModeResult> {
  const { WebCodecsPlayer } = await import('../../WebCodecsPlayer');
  const fileDataCache: ClipFileDataCache = new Map();
  const shareableSourceKeys = collectShareableRegularVideoSourceKeys(videoClips);
  const preparedFrameSources = new Map<
    string,
    {
      frameProvider: RuntimeFrameProvider;
      player: WebCodecsPlayer | null;
      runtimeOwnerId: string;
      runtimeSource: TimelineClip['source'];
    }
  >();
  const initializeSequentialClip = async (clip: TimelineClip): Promise<void> => {
    const sourceKey = getExportSourceKey(clip);
    const shareSourceResources = shareableSourceKeys.has(sourceKey);
    const preparedSource = shareSourceResources
      ? preparedFrameSources.get(sourceKey)
      : undefined;
    if (preparedSource) {
      clipStates.set(clip.id, {
        clipId: clip.id,
        frameProvider: preparedSource.frameProvider,
        webCodecsPlayer: preparedSource.player,
        lastSampleIndex: preparedSource.player?.getCurrentSampleIndex() ?? 0,
        isSequential: preparedSource.player !== null,
        runtimeSource: preparedSource.runtimeSource,
      });
      log.debug(`Clip ${clip.name}: reusing shared FAST source decoder`);
      return;
    }

    const mediaFileId = getClipMediaFileId(clip);
    const mediaFile = mediaFileId ? mediaFiles.find(f => f.id === mediaFileId) : null;
    const runtimeOwnerId = getExportRuntimeOwnerId(clip.id);
    const runtimePlan = createRuntimeBindingPlan(clip, runtimeOwnerId);
    const providerPlan = selectRuntimeFrameProviderPlan({
      videoCodecId: mediaFile?.videoCodecId,
      turboResEnabled: flags.turboResProRes,
    });
    if (providerPlan.backend === 'unsupported') {
      throw new Error(`Export does not support ${describeUnsupportedProviderPlan(providerPlan)} for clip "${clip.name}".`);
    }

    const clipTime = getClipWarmupSourceTime(clip, startTime);

    if (isCodecProviderPlan(providerPlan) && !shareSourceResources) {
      const state: ExportClipState = {
        clipId: clip.id,
        frameProvider: null,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
        runtimeOwnerId,
      };
      state.lazyFrameProvider = {
        start: async () => {
          const runtimeSource = createExportRuntimeSource(clip, runtimeOwnerId, null, exportRunId, release => {
            if (state.lazyFrameProvider) state.lazyFrameProvider.releaseAdmission = release;
          });
          state.runtimeSource = runtimeSource;
          const frameProvider = await ensureRuntimeFrameProvider(runtimeSource, 'export', clipTime);
          if (!frameProvider?.seekExact) {
            releaseExportClipRuntime(state);
            throw new Error(`Codec-provider export failed to initialize for clip "${clip.name}".`);
          }
          state.frameProvider = frameProvider;
        },
        release: () => releaseExportClipRuntime(state),
      };
      clipStates.set(clip.id, state);
      log.debug(`Clip ${clip.name}: codec-provider export starts when the export reaches it`);
      return;
    }

    if (isCodecProviderPlan(providerPlan)) {
      const runtimeSource = createExportRuntimeSource(
        clip,
        runtimeOwnerId,
        null,
        exportRunId,
      );
      clipStates.set(clip.id, {
        clipId: clip.id,
        frameProvider: null,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
        runtimeOwnerId,
        runtimeSource,
      });
      const frameProvider = await ensureRuntimeFrameProvider(
        runtimeSource,
        'export',
        clipTime,
      );
      if (!frameProvider?.seekExact) {
        throw new Error(`Codec-provider export failed to initialize for clip "${clip.name}".`);
      }
      await frameProvider.seekExact(clipTime);
      clipStates.set(clip.id, {
        clipId: clip.id,
        frameProvider,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
        runtimeOwnerId,
        runtimeSource,
      });
      if (shareSourceResources) {
        preparedFrameSources.set(sourceKey, {
          frameProvider,
          player: null,
          runtimeOwnerId,
          runtimeSource,
        });
      }
      log.debug(`Clip ${clip.name}: TurboRes exact-frame export enabled`);
      return;
    }

    const providerAdmissionReport = exportRunId
      ? createSequentialFrameProviderAdmissionReport(exportRunId, clip, mediaFile, runtimePlan)
      : null;
    if (providerAdmissionReport) {
      const providerDecision = reserveExportFrameProvider(providerAdmissionReport);
      if (!providerDecision.admitted) {
        throw createExportPreparationAdmissionError('FAST WebCodecs frame provider', clip, providerDecision);
      }
    }

    let exportPlayer: WebCodecsPlayer | null = null;
    try {
      exportPlayer = new WebCodecsPlayer({ useSimpleMode: false, loop: false });
      await loadFastExportSource(exportPlayer, clip, mediaFile, fileDataCache);

      const endSeqPrep = log.time(`prepareForSequentialExport "${clip.name}"`);
      await exportPlayer.prepareForSequentialExport(clipTime);
      endSeqPrep();

      const runtimeSource = createExportRuntimeSource(
        clip,
        runtimeOwnerId,
        exportPlayer,
        exportRunId,
      );
      clipStates.set(clip.id, {
        clipId: clip.id,
        frameProvider: exportPlayer,
        webCodecsPlayer: exportPlayer,
        lastSampleIndex: exportPlayer.getCurrentSampleIndex(),
        isSequential: true,
        runtimeOwnerId,
        runtimeSource,
      });
      if (shareSourceResources) {
        preparedFrameSources.set(sourceKey, {
          frameProvider: exportPlayer,
          player: exportPlayer,
          runtimeOwnerId,
          runtimeSource,
        });
      }

      log.debug(`Clip ${clip.name}: FAST mode enabled (${exportPlayer.width}x${exportPlayer.height})`);
    } catch (e) {
      if (!clipStates.has(clip.id) && providerAdmissionReport) {
        releaseReservedExportFrameProvider(providerAdmissionReport);
      }
      if (!clipStates.has(clip.id) && exportPlayer) {
        try {
          exportPlayer.destroy();
        } catch {
          // Ignore cleanup errors for a failed export-preparation player.
        }
      }
      throw e;
    }
  };

  const regularVideoClips: TimelineClip[] = [];
  const nestedVideoClips: NestedVideoClip[] = [];
  const preparedVideoClipIds = new Set<string>();

  for (const clip of videoClips) {
    if (clip.isComposition) {
      clipStates.set(clip.id, {
        clipId: clip.id,
        webCodecsPlayer: null,
        lastSampleIndex: 0,
        isSequential: false,
      });
      log.debug(`Clip ${clip.name}: Composition with nested clips`);

      for (const nestedVideoClip of collectNestedVideoClips(clip)) {
        if (!preparedVideoClipIds.has(nestedVideoClip.clip.id)) {
          preparedVideoClipIds.add(nestedVideoClip.clip.id);
          nestedVideoClips.push(nestedVideoClip);
        }
      }
    } else if (clip.source?.type === 'video' && !preparedVideoClipIds.has(clip.id)) {
      preparedVideoClipIds.add(clip.id);
      regularVideoClips.push(clip);
    }
  }

  const totalVideoClips = regularVideoClips.length + nestedVideoClips.length;
  const sequentialClips = [
    ...regularVideoClips,
    ...nestedVideoClips.map((entry) => entry.clip),
  ];
  const hasTurboResClip = sequentialClips.some((clip) => {
    const mediaFileId = getClipMediaFileId(clip);
    const mediaFile = mediaFileId ? mediaFiles.find((candidate) => candidate.id === mediaFileId) : null;
    const backend = selectRuntimeFrameProviderPlan({
      videoCodecId: mediaFile?.videoCodecId,
      turboResEnabled: flags.turboResProRes,
    }).backend;
    return isCodecProviderBackend(backend);
  });
  if (nestedVideoClips.length > 0 && !hasTurboResClip) {
    log.info(`Using PARALLEL decoding for ${regularVideoClips.length} regular + ${nestedVideoClips.length} nested = ${totalVideoClips} video clips`);
    return initializeParallelDecoding(
      regularVideoClips,
      mediaFiles,
      startTime,
      endTime,
      nestedVideoClips,
      clipStates,
      fps,
      exportRunId,
      endPrepare,
      fileDataCache
    );
  }

  if (totalVideoClips >= 2) {
    log.info(
      `Using source-shared frame-provider export for ${totalVideoClips} video clips`
    );
    for (const clip of [...sequentialClips].sort((a, b) => a.startTime - b.startTime)) {
      await initializeSequentialClip(clip);
    }

    const decoderCount = new Set(
      Array.from(clipStates.values())
        .map(state => state.frameProvider ?? state.webCodecsPlayer)
        .filter((provider): provider is RuntimeFrameProvider => provider != null)
    ).size;
    log.info(
      `All ${totalVideoClips} clips using ` +
      `${decoderCount} FAST frame provider${decoderCount === 1 ? '' : 's'}`
    );
    endPrepare();

    return {
      clipStates,
      parallelDecoder: null,
      useParallelDecode: false,
      exportMode: 'fast',
    };
  }

  for (const clip of sequentialClips) {
    await initializeSequentialClip(clip);
  }

  log.info(`All ${videoClips.length} clips using FAST WebCodecs sequential decoding`);
  endPrepare();

  return {
    clipStates,
    parallelDecoder: null,
    useParallelDecode: false,
    exportMode: 'fast',
  };
}
