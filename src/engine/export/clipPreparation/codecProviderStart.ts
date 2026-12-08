import { Logger } from '../../../services/logger';
import { mediaRuntimeRegistry } from '../../../services/mediaRuntime/registry';
import { ensureRuntimeFrameProvider } from '../../../services/mediaRuntime/runtimePlayback';
import type { RuntimeFrameProvider } from '../../../services/mediaRuntime/types';
import type { MediaFile } from '../../../stores/mediaStore/types';
import type { TimelineClip } from '../../../stores/timeline/types';
import { missingSourceMessage } from './missingSource';
import { resolveReadableClipExportFile } from './sourceResolution';

const log = Logger.create('ClipPreparation');

type ExactSeekProvider = RuntimeFrameProvider & Required<Pick<RuntimeFrameProvider, 'seekExact'>>;

/**
 * Starts the codec decoder (HEVC, ProRes, HAP, MXF) of an export clip. Right after a reload the runtime
 * may have no file yet although the project or a stored handle can give it, so that is looked up once.
 */
export async function startExportCodecProvider(
  clip: TimelineClip,
  mediaFile: MediaFile | null | undefined,
  runtimeSource: TimelineClip['source'],
  sourceTime: number,
): Promise<ExactSeekProvider> {
  const start = async () => {
    const provider = await ensureRuntimeFrameProvider(runtimeSource, 'export', sourceTime);
    return provider?.seekExact ? provider as ExactSeekProvider : null;
  };
  const provider = await start();
  if (provider) return provider;

  const resolved = await resolveReadableClipExportFile(clip, mediaFile);
  if (!resolved) throw new Error(missingSourceMessage(clip.name));
  const runtime = runtimeSource?.runtimeSourceId ? mediaRuntimeRegistry.getRuntime(runtimeSource.runtimeSourceId) : null;
  if (runtime && !runtime.descriptor.file?.size) {
    log.warn(`Clip ${clip.name}: its decoder had no source file; using the one found for the export`);
    runtime.updateDescriptor({ file: resolved.file });
    const retried = await start();
    if (retried) return retried;
  }
  throw new Error(`The video decoder for clip "${clip.name}" could not start. Close other tabs or reload the editor, then export again.`);
}
