import type { PlanarTrack } from '../../../../types/planarTracking';
import { t } from '../../../../i18n';

export function SurfaceStyleControls({track,time,disabled,onChange}:{track:PlanarTrack;time:number;disabled:boolean;onChange:(patch:Partial<PlanarTrack>)=>void}) {
  const footsteps=!!track.terrain?.footsteps?.length;
  return <fieldset disabled={disabled} className="surface-style"><legend>{t('Attached marker')}</legend>
    <label><input type="checkbox" checked={track.enabled} onClick={event=>{if(event.detail>0)event.currentTarget.blur();}} onChange={e=>onChange({enabled:e.target.checked})}/> {t('Show overlay')}</label>
    <label>{t('Name')} <input aria-label={t('Surface name')} value={track.name} maxLength={80} onChange={e=>onChange({name:e.target.value})}/></label>
    <label>{t('Color')} <input type="color" value={track.color} onChange={e=>onChange({color:e.target.value})}/></label>
    <label>{t('Shape')} <select disabled={footsteps} value={footsteps||track.placement?.contour?'footprint':track.shape} onChange={e=>{if(e.target.value==='footprint')return;onChange({shape:e.target.value as PlanarTrack['shape'],...(track.placement?{placement:{...track.placement,contour:undefined,contactTime:undefined}}:{})});}}>{(footsteps||track.placement?.contour)&&<option value="footprint">{footsteps?t('Footprint sequence'):t('Traced footprint')}</option>}<option value="outline">{t('Outline')}</option><option value="ellipse">{t('Ellipse')}</option><option value="cross">{t('Rejected / cross')}</option></select></label>
    {([['opacity',t('Opacity'),0,1,.05],['fill',t('Fill'),0,1,.05],['lineWidth',t('Line width'),1,8,.5],['inset',t('Inset'),0,.45,.01],['fade',t('Fade (seconds)'),0,2,.05]] as const).map(([key,label,min,max,step])=><label key={key}>{label}<input type="number" min={min} max={max} step={step} value={track[key]} disabled={key==='inset'&&(footsteps||!!track.placement?.contour)} onChange={e=>{const value=e.currentTarget.valueAsNumber;if(Number.isFinite(value))onChange({[key]:Math.max(min,Math.min(max,value))});}}/></label>)}
    <div className="surface-buttons"><button type="button" onClick={()=>onChange({visibleFrom:Math.min(time,track.visibleTo)})}>{t('Start here')}</button><button type="button" onClick={()=>onChange({visibleTo:Math.max(time,track.visibleFrom)})}>{t('End here')}</button></div>
    <small>{t('Visible {from}–{to}s in source',{from:track.visibleFrom.toFixed(3),to:track.visibleTo.toFixed(3)})}</small>
  </fieldset>;
}
