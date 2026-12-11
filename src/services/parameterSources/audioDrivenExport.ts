import type { SerializableClip, TimelineClip } from '../../types/timeline';
import type { ParameterSources } from '../../types/parameterSources';
import { useMediaStore } from '../../stores/mediaStore';
import { useTimelineStore } from '../../stores/timeline';
import { readMediaRuntimeState, readTimelineRuntimeState } from '../timeline/timelineRuntimeCoordinator';
import { audioParameterLoudness, prepareAudioParameterSources } from './audioParameterRuntime';
import { msg } from '../../i18n';

/** What an export needs from sound-driven nodes: their loudness before the first frame, or a visible note. */

type DrivenClip = Pick<TimelineClip, 'nodeGraph' | 'flock'> & { nestedClips?: readonly DrivenClip[] };
interface AudioDriver { label: 'Audio Envelope' | 'Audio Level'; audioClipId: string }

/** Audio Envelope nodes that reach an enabled parameter; loose nodes change nothing in the picture. */
function drivingEnvelopes({ graph, targets }: ParameterSources): AudioDriver[] {
  const reached = new Set(Object.values(targets).flatMap(target => target.source && target.enabled !== false ? [target.source.nodeId] : []));
  for (const id of reached) for (const edge of graph.edges) if (edge.to === id) reached.add(edge.from);
  return graph.nodes.filter(node => node.operator === 'control.audio-envelope' && reached.has(node.id))
    .map(node => ({ label: msg('Audio Envelope'), audioClipId: String(node.constants?.audioClipId ?? '') }));
}

function audioDrivers(clip: DrivenClip): AudioDriver[] {
  return [
    ...(clip.nodeGraph?.parameterSources ? drivingEnvelopes(clip.nodeGraph.parameterSources) : []),
    // An Audio Level without a clip is at its floor on purpose.
    ...(clip.flock?.nodes ?? []).filter(node => node.operator === 'flock.audio' && !node.bypassed && node.params.clipId)
      .map(node => ({ label: msg('Audio Level'), audioClipId: String(node.params.clipId) })),
    ...(clip.nestedClips ?? []).flatMap(audioDrivers),
  ];
}

export interface AudioDrivenExportNote {
  readonly clipId: string;
  readonly startTime: number;
  readonly duration: number;
  readonly note: string;
}

/**
 * One note per clip and reason where a sound-driven node has no loudness to read. A running analysis
 * gives no note: the export waits for it.
 */
export function audioDrivenExportNotes(
  clips: readonly Pick<TimelineClip, 'id' | 'name' | 'startTime' | 'duration' | 'nodeGraph' | 'flock' | 'nestedClips'>[],
): AudioDrivenExportNote[] {
  return clips.flatMap(clip => {
    const notes = new Set(audioDrivers(clip).flatMap(({ label, audioClipId }) => {
      const loudness = audioParameterLoudness(audioClipId);
      return loudness.status === 'failed' || loudness.status === 'missing'
        ? [`"${clip.name}" exports without its ${label}: ${loudness.message}`] : [];
    }));
    return [...notes].map(note => ({ clipId: clip.id, startTime: clip.startTime, duration: clip.duration, note }));
  });
}

/** Wait until every sound-driven node can read its loudness, or is known not to. */
export async function prepareAudioDrivenExport(): Promise<void> {
  const clips: readonly (TimelineClip | SerializableClip)[] = [
    ...readTimelineRuntimeState(useTimelineStore).clips,
    ...readMediaRuntimeState(useMediaStore).compositions.flatMap(composition => composition.timelineData?.clips ?? []),
  ];
  await prepareAudioParameterSources(clips.flatMap(clip => audioDrivers(clip as DrivenClip)).map(driver => driver.audioClipId));
}
