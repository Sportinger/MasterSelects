import { useEffect, useRef, useState } from 'react';
import type { PlanarTrack, SurfaceQuad } from '../../../../types/planarTracking';
import { useTimelineStore } from '../../../../stores/timeline';
import { editSurfaceTracks } from '../../../../services/planarTracking/surfaceTrackEditing';
import { solveTerrain } from '../../../../services/planarTracking/solveTerrain';
import { TerrainSceneView } from './TerrainSceneView';
import { DenseTerrainControls } from './DenseTerrainControls';
import { t as translate, msg } from '../../../../i18n';

export function TerrainTrackingControls({clipId,track,url,file,time,quad,from,to,disabled,onBusy,sourceName,onTrace}: {
  clipId:string;track:PlanarTrack;url:string;file?:Blob;time:number;quad:SurfaceQuad;from:number;to:number;disabled:boolean;onBusy:(busy:boolean)=>void;
  sourceName?:string;onTrace:()=>void;
}) {
  const [start,setStart]=useState(Math.max(from,time-2)),[end,setEnd]=useState(Math.min(to,time+2));
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const update=(patch:Partial<PlanarTrack>)=>editSurfaceTracks(clipId,msg('Edit 3D surface'),list=>list.map(t=>t.id===track.id?{...t,...patch}:t));
  const run=async()=>{
    const abort=new AbortController();controller.current=abort;setBusy(true);onBusy(true);
    try {
      if(![start,end,time].every(Number.isFinite)||start<from||end>to||start>=end||time<start||time>end)throw new Error(translate('Choose a source range that includes the displayed reference frame and stays inside the clip.'));
      const terrain=await solveTerrain({url,file,from:start,to:end,referenceTime:time,quad,signal:abort.signal,onProgress:setMessage});
      abort.signal.throwIfAborted();
      const current=useTimelineStore.getState().clips.find(c=>c.id===clipId);
      if((current?.source?.mediaFileId??current?.mediaFileId??clipId)!==track.sourceId)throw new Error(translate('The source changed. Solve the current video again.'));
      editSurfaceTracks(clipId,msg('Solve 3D camera and ground mesh'),list=>{
        if(list.find(t=>t.id===track.id)!==track)throw new Error(translate('The surface changed during solving. Run again from the current surface.'));
        return list.map(t=>t.id===track.id?{...t,terrain,projection:'mesh',showMesh:true}:t);
      });
      setMessage(translate('Solved {solved}/{total} camera frames · {triangles} mesh triangles',{solved:terrain.cameras.length,total:terrain.sourceFrameCount,triangles:terrain.triangles.length/3}));
    }catch(error){setMessage(abort.signal.aborted?translate('3D solve cancelled; previous surface kept.'):translate(translate(translate(error instanceof Error?error.message:String(error)))));}
    finally{controller.current=null;setBusy(false);onBusy(false);}
  };
  const blocked=disabled||busy;
  const meshes=track.terrain?.footsteps?.map(step=>step.mesh??track.terrain!.denseMesh!)??(track.terrain?.denseMesh?[track.terrain.denseMesh]:[]);
  const denseVertices=meshes.reduce((sum,mesh)=>sum+mesh.positions.length/3,0),denseTriangles=meshes.reduce((sum,mesh)=>sum+mesh.indices.length/3,0);
  return <><DenseTerrainControls clipId={clipId} track={track} sourceName={sourceName} disabled={blocked} onBusy={onBusy} onTrace={onTrace}/><fieldset className="surface-terrain"><legend>{translate('3D camera & ground mesh')}</legend>
    <p className="surface-help">{translate('Reconstruct a short section around this frame. The first mesh connects sparse 3D observations; small rocks and unsupported areas may remain unresolved.')}</p>
    <label>{translate('Source start')} <input aria-label={translate('3D solve source start')} type="number" min={from} max={to} step="0.1" value={Number(start.toFixed(3))} disabled={blocked} onChange={e=>setStart(e.currentTarget.valueAsNumber)}/></label>
    <label>{translate('Source end')} <input aria-label={translate('3D solve source end')} type="number" min={from} max={to} step="0.1" value={Number(end.toFixed(3))} disabled={blocked} onChange={e=>setEnd(e.currentTarget.valueAsNumber)}/></label>
    <div className="surface-buttons"><button type="button" disabled={blocked} onClick={()=>void run()}>{translate('Solve 3D camera + mesh')}</button>
      {busy&&<button type="button" onClick={()=>controller.current?.abort()}>{translate('Cancel 3D solve')}</button>}</div>
    {track.terrain&&<>
      <label>{translate('Projection')} <select aria-label={translate('Surface projection')} value={track.projection??'planar'} disabled={blocked} onChange={e=>update({projection:e.target.value as 'mesh'|'planar'})}><option value="planar">{translate('Planar track')}</option><option value="mesh">{translate('3D ground mesh')}</option></select></label>
      <label><input type="checkbox" checked={track.showMesh??false} disabled={blocked} onClick={event=>{if(event.detail>0)event.currentTarget.blur();}} onChange={e=>update({showMesh:e.target.checked})}/> {translate('Show mesh wireframe')}</label>
      <div className="surface-quality">{translate('{solved}/{total} camera frames · {vertices} vertices · {triangles} triangles · {error}px median fit',{solved:track.terrain.cameras.length,total:track.terrain.sourceFrameCount,vertices:track.terrain.denseMesh?denseVertices:track.terrain.vertices.length,triangles:track.terrain.denseMesh?denseTriangles:track.terrain.triangles.length/3,error:track.terrain.medianError.toFixed(2)})}</div>
      <p className="surface-help">{translate('Only solved frames are shown. Lens calibration is estimated; the mesh has relative scale. Inspect the wireframe for drift and missing coverage.')}</p>
      {!track.terrain.denseMesh&&<details><summary>{translate('Inspect 3D geometry')}</summary><TerrainSceneView terrain={track.terrain} time={time}/></details>}
    </>}
    <p role="status">{message}</p>
  </fieldset></>;
}
