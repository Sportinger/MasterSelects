import { useTimelineStore } from '../../stores/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { Logger } from '../logger';
import { prepareSourceLoudness, resolveSourceLoudness, type SourceLoudness } from '../audio/sourceLoudness';
import type { EffectOperatorGraph } from '../../types/operatorGraph';
import type { TimelineClip, SerializableClip } from '../../types/timeline';
import type { AudioParameterContext, AudioParameterSource } from './audioParameterContext';

const log = Logger.create('AudioParameter');
type AudioClip = TimelineClip | SerializableClip;
function availableClips(): AudioClip[] {
  const clips: AudioClip[] = [];
  const collect = (items: readonly AudioClip[]) => { for (const clip of items) {
    clips.push(clip); if ('nestedClips' in clip && clip.nestedClips) collect(clip.nestedClips);
  } };
  collect(useTimelineStore.getState().clips);
  for (const composition of useMediaStore.getState().compositions) collect(composition.timelineData?.clips ?? []);
  return clips;
}

/** IDs remain authored; runtime values are read at the requested render time. */
export function liveAudioParameterContext(graph: EffectOperatorGraph, loadMissing = true): AudioParameterContext {
  const result = new Map<string, AudioParameterSource>();
  const nodes = graph.nodes.filter(node => node.operator === 'control.audio-envelope');
  if (!nodes.length) return result;
  const timeline = useTimelineStore.getState(), clips = availableClips();
  for (const node of nodes) {
    const id = String(node.constants?.audioClipId ?? ''), clip = clips.find(clip => clip.id === id);
    const loudness = clip && resolveSourceLoudness(clip, { start: loadMissing });
    if (!clip || loudness?.status !== 'ready') continue;
    result.set(id, { clip: { startTime: clip.startTime, duration: clip.duration, inPoint: clip.inPoint,
      outPoint: clip.outPoint, speed: clip.speed, videoInspectorSections: clip.videoInspectorSections,
      transitionSourceMap: clip.transitionSourceMap }, mediaId: loudness.key, artifactId: loudness.refId,
      keyframes: timeline.clipKeyframes.get(id) ?? (clip as TimelineClip & { keyframes?: AudioParameterSource['keyframes'] }).keyframes ?? [],
      envelope: loudness.envelope });
  }
  return result;
}

/** Where the loudness of a node's chosen audio source stands: ready, in progress, or what to do. */
export function audioParameterLoudness(audioClipId: string): SourceLoudness {
  if (!audioClipId) return { status: 'missing', message: 'Choose an audio source.' };
  const clip = availableClips().find(clip => clip.id === audioClipId);
  return clip ? resolveSourceLoudness(clip)
    : { status: 'missing', message: 'The chosen audio clip no longer exists. Choose another audio source.' };
}

/** Analyze on request, also after a failure and for files too large to analyze automatically. */
export async function analyzeAudioParameterSource(audioClipId: string): Promise<void> {
  await prepareSourceLoudness(availableClips().find(clip => clip.id === audioClipId), { explicit: true });
}

export async function prepareAudioParameterGraphs(graphs: readonly EffectOperatorGraph[]): Promise<void> {
  const ids = new Set(graphs.flatMap(graph => graph.nodes).filter(node => node.operator === 'control.audio-envelope')
    .map(node => String(node.constants?.audioClipId ?? '')).filter(Boolean));
  if (!ids.size) return;
  const clips = availableClips();
  await Promise.all([...ids].map(async id => {
    const loudness = await prepareSourceLoudness(clips.find(clip => clip.id === id));
    if (loudness.status !== 'ready') log.warn('Export renders without an Audio Envelope source', { audioClipId: id, reason: loudness.message });
  }));
}
