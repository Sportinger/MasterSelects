import { useTimelineStore } from '../../../../stores/timeline';
import type { TerrainPlacement } from '../../../../types/terrainTracking';
import { layerBuilder } from '../../../../services/layerBuilder';
import { renderHostPort } from '../../../../services/render/renderHostPort';
import './surfaceTracking.css';
import { t } from '../../../../i18n';

/** Ordinary composition clips keep their terrain placement independently editable. */
export function TerrainAttachmentControls({clipId}:{clipId:string}) {
  const clip=useTimelineStore(state=>state.clips.find(value=>value.id===clipId));
  const attachment=clip?.terrainAttachment??clip?.terrainScreenAnchor?.attachment;
  if(!clip||!attachment)return null;
  const change=(placement:Partial<TerrainPlacement>)=>{
    const current=useTimelineStore.getState().clips.find(value=>value.id===clipId);
    if(!current)return;
    const original=current.terrainAttachment??current.terrainScreenAnchor?.attachment;
    if(!original)return;
    const next={...original,placement:{...original.placement,...placement}};
    useTimelineStore.getState().updateClip(clipId,current.terrainAttachment?{terrainAttachment:next}:{terrainScreenAnchor:{...current.terrainScreenAnchor!,attachment:next}});
    layerBuilder.invalidateCache();renderHostPort.requestRender();
  };
  return <div className="surface-tracking">
    <p className="surface-quality">{clip.terrainAttachment?t('Terrain projection'):t('Tracked screen anchor')}</p>
    <p className="surface-help">{t('The video owns the camera and mesh. This clip owns its placement. Open the composition to edit its shapes, text and masks; trim the parent clip to change its timing.')}</p>
    {clip.terrainScreenAnchor?.labelLayout&&<button type="button" onPointerDown={event=>event.preventDefault()} onClick={()=>{
      const current=useTimelineStore.getState().clips.find(value=>value.id===clipId);if(!current?.terrainScreenAnchor)return;
      useTimelineStore.getState().updateClip(clipId,{terrainScreenAnchor:{...current.terrainScreenAnchor,labelLayout:undefined}});layerBuilder.invalidateCache();renderHostPort.requestRender();
    }}>{t('Use manual card offsets')}</button>}
    {(['x','y','width','height','rotation'] as const).map(key=><label key={key}>{({x:t('Across terrain'),y:t('Along terrain'),width:t('Projection width'),height:t('Projection height'),rotation:t('Projection rotation')})[key]}
      <input aria-label={t('Terrain attachment {key}',{key})} type="number" step={key==='rotation'?1:.01} value={Number(attachment.placement[key].toFixed(5))}
        onChange={event=>{const value=event.currentTarget.valueAsNumber;if(Number.isFinite(value)&&(!['width','height'].includes(key)||value>0))change({[key]:value});}} />
    </label>)}
    {clip.terrainScreenAnchor&&(['x','y'] as const).map(axis=><label key={axis}>{t('Card offset {axis}',{axis:axis.toUpperCase()})}
      <input aria-label={t('Terrain card offset {axis}',{axis})} type="number" step={.01} value={clip.terrainScreenAnchor!.offset[axis]}
        onChange={event=>{const value=event.currentTarget.valueAsNumber;if(!Number.isFinite(value))return;const current=useTimelineStore.getState().clips.find(item=>item.id===clipId);if(!current?.terrainScreenAnchor)return;
          useTimelineStore.getState().updateClip(clipId,{terrainScreenAnchor:{...current.terrainScreenAnchor,offset:{...current.terrainScreenAnchor.offset,[axis]:value}}});layerBuilder.invalidateCache();renderHostPort.requestRender();}} />
    </label>)}
  </div>;
}
