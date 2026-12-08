import { useTimelineStore } from '../../../stores/timeline';
import { renderHostPort } from '../../render/renderHostPort';

/**
 * How far the videos in the drawn preview are behind the playhead, in timeline seconds. Null while one of them has
 * no picture yet. Hosts that draw in a worker report nothing and count as exact.
 */
export function videoLag(): number | null {
  const snapshot = renderHostPort.getRenderDispatcherDebugSnapshot(), { clips } = useTimelineStore.getState(), drawn = new Set(snapshot?.collectedLayerDetails?.map(layer => layer.id));
  if (snapshot?.inputLayerDetails?.some(layer => layer.sourceType === 'video' && layer.opacity > 0 && !drawn.has(layer.id))) return null;
  let most = 0;
  for (const layer of snapshot?.collectedLayerDetails ?? []) {
    const clip = clips.find(item => item.id === layer.sourceClipId);
    if (!clip || layer.targetMediaTime === undefined || layer.displayedMediaTime === undefined) continue;
    const lag = (layer.targetMediaTime - layer.displayedMediaTime) / ((clip.speed || 1) * (clip.reversed ? -1 : 1));
    if (Math.abs(lag) > Math.abs(most)) most = lag;
  }
  return most;
}
