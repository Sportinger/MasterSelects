import type { TimelineClip } from '../../../stores/timeline/types';
import { bindSourceRuntimeForOwner } from '../../../services/mediaRuntime/clipBindings';
import { releaseReservedExportRuntimeBinding } from '../../../services/timeline/exportRuntimeReporting';
import type { WebCodecsPlayer } from '../../WebCodecsPlayer';
import { createRuntimeBindingPlan, reserveExportRuntimeBindingForClip } from './admission';

export function getExportRuntimeOwnerId(clipId: string): string {
  return `export:${clipId}`;
}

export function createExportRuntimeSource(
  clip: TimelineClip,
  runtimeOwnerId: string,
  overridePlayer?: WebCodecsPlayer | null,
  exportRunId?: string,
  /** Receives the run's budget reservation so a clip released before the run ends can return it. */
  onAdmission?: (release: () => void) => void,
): TimelineClip['source'] {
  const runtimePlan = createRuntimeBindingPlan(clip, runtimeOwnerId);
  const admissionReport = reserveExportRuntimeBindingForClip(exportRunId, clip, runtimePlan);
  if (admissionReport && onAdmission) onAdmission(() => releaseReservedExportRuntimeBinding(admissionReport));
  const runtimeSource = bindSourceRuntimeForOwner({
    ownerId: runtimeOwnerId,
    source: clip.source,
    file: clip.file,
    mediaFileId: clip.mediaFileId ?? clip.source?.mediaFileId,
    filePath: clip.source?.filePath,
    sessionPolicy: 'export',
    sessionOwnerId: runtimeOwnerId,
  });

  if (!runtimeSource) {
    if (admissionReport) {
      releaseReservedExportRuntimeBinding(admissionReport);
    }
    return clip.source;
  }

  if (!runtimeSource.runtimeSourceId || !runtimeSource.runtimeSessionKey) {
    if (admissionReport) {
      releaseReservedExportRuntimeBinding(admissionReport);
    }
    return clip.source;
  }

  return {
    ...runtimeSource,
    webCodecsPlayer: overridePlayer ?? undefined,
  };
}
