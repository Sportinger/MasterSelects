import { useRef, useState } from 'react';
import type { PlanarTrack } from '../../../../types/planarTracking';
import { parseDenseTerrain, MAX_TERRAIN_IMPORT_BYTES } from '../../../../services/planarTracking/denseTerrainImport';
import { defaultTerrainPlacement } from '../../../../services/planarTracking/terrainPlacement';
import { editSurfaceTracks } from '../../../../services/planarTracking/surfaceTrackEditing';
import { useTimelineStore } from '../../../../stores/timeline';
import { FootstepSequenceControls } from './FootstepSequenceControls';
import { t as translate, formatNumber, plural, msg } from '../../../../i18n';

export function DenseTerrainControls({clipId,track,sourceName,disabled,onBusy,onTrace}:{clipId:string;track:PlanarTrack;sourceName?:string;disabled:boolean;onBusy:(value:boolean)=>void;onTrace:()=>void}){
  const input=useRef<HTMLInputElement>(null);
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[address,setAddress]=useState('');
  const update=(patch:Partial<PlanarTrack>)=>{try{editSurfaceTracks(clipId,msg('Edit mesh marker'),list=>list.map(t=>t.id===track.id?{...t,...patch}:t));}catch(e){setMessage(String(e));}};
  const load=async(file?:File)=>{
    setBusy(true);onBusy(true);setMessage(translate('Reading camera and mesh…'));
    try{
      let text:string;
      if(file){if(file.size>MAX_TERRAIN_IMPORT_BYTES)throw new Error(translate('Reconstruction exceeds 100 MB.'));text=await file.text();}
      else{
        const url=new URL(address);if(!['https:','http:'].includes(url.protocol))throw new Error(translate('Enter an HTTP or HTTPS reconstruction URL.'));
        const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(60000)});
        if(!response.ok)throw new Error(translate('Download failed ({status}).',{status:response.status}));
        const reader=response.body?.getReader();if(!reader)throw new Error(translate('Empty reconstruction response.'));
        const parts:Uint8Array<ArrayBuffer>[]=[];let size=0;
        try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_TERRAIN_IMPORT_BYTES)throw new Error(translate('Reconstruction exceeds 100 MB.'));parts.push(value as Uint8Array<ArrayBuffer>);}}
        finally{await reader.cancel();reader.releaseLock();}
        text=await new Blob(parts).text();
      }
      const terrain=parseDenseTerrain(text,sourceName);
      const current=useTimelineStore.getState().clips.find(c=>c.id===clipId);
      if(!current||(current.source?.mediaFileId??current.mediaFileId??clipId)!==track.sourceId)throw new Error(translate('The video source changed during import.'));
      editSurfaceTracks(clipId,msg('Import dense camera and ground mesh'),list=>{
        if(list.find(t=>t.id===track.id)!==track)throw new Error(translate('The surface changed during import. Import again.'));
        return list.map(t=>t.id===track.id?{...t,terrain,projection:'mesh',placement:defaultTerrainPlacement(terrain.denseMesh!),showMesh:false,...(terrain.footsteps?.length?{visibleFrom:terrain.cameras[0].time,visibleTo:terrain.cameras.at(-1)!.time+terrain.cameras.at(-1)!.duration,footstepLookAhead:3,fade:.1}:{} )}:t);
      });
      setMessage(plural(terrain.cameras.length, 'Imported {count} camera frame and {triangles} triangles.', 'Imported {count} camera frames and {triangles} triangles.', {triangles:formatNumber(terrain.denseMesh!.indices.length/3)}));
    }catch(e){setMessage(translate(e instanceof Error?e.message:String(e)));}
    finally{setBusy(false);onBusy(false);if(input.current)input.current.value='';}
  };
  const mesh=track.terrain?.denseMesh,placement=mesh?(track.placement??defaultTerrainPlacement(mesh)):null;
  return <fieldset className="surface-terrain" disabled={disabled||busy}><legend>{translate('Dense reconstruction')}</legend>
    <input ref={input} hidden type="file" accept=".json,.msterrain.json" onChange={e=>{const file=e.target.files?.[0];if(file)void load(file);}}/>
    <button type="button" onClick={()=>input.current?.click()}>{translate('Import camera + mesh…')}</button>
    <details><summary>{translate('Import from URL')}</summary><label>{translate('Reconstruction URL')} <input type="url" aria-label={translate('Reconstruction URL')} value={address} onChange={e=>setAddress(e.target.value)}/></label><button type="button" disabled={!address} onClick={()=>void load()}>{translate('Load reconstruction')}</button></details>
    {mesh&&placement&&<>
      <FootstepSequenceControls clipId={clipId} track={track} onChange={update}/>
      <p className="surface-quality">{track.terrain?.footsteps?.length?plural(track.terrain.footsteps.length, '{count} local ground patch · reusable ground reconstruction', '{count} local ground patches · reusable ground reconstruction'):translate('{triangles} triangles · reusable ground reconstruction',{triangles:formatNumber(mesh.indices.length/3)})}</p>
      <p className="surface-help">{translate('Position and dimensions use the reconstruction’s relative units. A traced contact area takes its size from the video.')}</p>
      {!track.terrain?.footsteps?.length&&<>
      {(['x','y','width','height','rotation'] as const).map(key=><label key={key}>{({x:translate('Across ground'),y:translate('Along ground'),width:translate('Marker width'),height:translate('Marker length'),rotation:translate('Marker rotation')})[key]}<input aria-label={translate('Mesh marker {key}',{key})} type="number" step={key==='rotation'?1:Math.min(...mesh.size)/100} value={Number(placement[key].toFixed(5))} min={key==='width'||key==='height'?0.00001:undefined} onChange={e=>{const value=e.currentTarget.valueAsNumber;if(Number.isFinite(value)&&(!(key==='width'||key==='height')||value>0))update({placement:{...placement,[key]:value}});}}/></label>)}
      {placement.contour&&<label><input type="checkbox" checked={placement.profile==='hiking'} onClick={event=>{if(event.detail>0)event.currentTarget.blur();}} onChange={event=>update({placement:{...placement,profile:event.target.checked?'hiking':undefined}})}/>{translate('Hiking sole tread')}</label>}
      <button type="button" onClick={onTrace}>{translate('Trace footprint on this frame')}</button>
      {placement.contour&&<><p className="surface-help">{translate('Contact captured at {time}s. Use “Start here” on an earlier frame to reveal this footprint before landing.',{time:placement.contactTime?.toFixed(3)??''})}</p><button type="button" onClick={()=>update({placement:{...placement,contour:undefined,contactTime:undefined}})}>{translate('Use standard marker shape')}</button></>}
      <button type="button" onClick={()=>{try{editSurfaceTracks(clipId,msg('Duplicate mesh marker'),list=>[...list,{...track,id:crypto.randomUUID(),name:`${track.name} copy`,placement:{...placement}}]);setMessage(translate('Marker duplicated. Select its copy in the Surface list.'));}catch(e){setMessage(String(e));}}}>{translate('Duplicate marker on this mesh')}</button>
      </>}
    </>}
    <p role="status">{message}</p>
  </fieldset>;
}
