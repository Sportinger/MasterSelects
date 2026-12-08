import { useEffect } from 'react';
import { EditorPlaybackRuntimeHost } from '../components/common/EditorPlaybackRuntimeHost';
import { useEngine } from '../hooks/useEngine';
import { useMediaStore } from '../stores/mediaStore';
import { startStage } from './stageRuntime';

/** Opened by `StageHost` in a hidden frame: the open project of this tab, without any interface. */
export default function RemoteStage() {
  const { canvasRef, isEngineReady } = useEngine();
  const size = useMediaStore(state => { const composition = state.compositions.find(item => item.id === state.activeCompositionId); return `${composition?.width ?? 1920}x${composition?.height ?? 1080}`; });
  useEffect(() => { startStage(); }, []);
  const [width, height] = size.split('x').map(side => Math.max(2, Math.round(Number(side) / 2)));
  return <>{isEngineReady && <canvas ref={canvasRef} width={width} height={height} />}<EditorPlaybackRuntimeHost /></>;
}
