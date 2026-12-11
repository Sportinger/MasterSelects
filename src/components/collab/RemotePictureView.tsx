import { useEffect, useRef } from 'react';
import { getActiveProject } from '../../services/collab/editorCollab';
import { useCollabStore } from '../../stores/collabStore';
import './Collab.css';
import { t } from '../../i18n';

/** Lies over the own preview while another computer renders it. */
export function RemotePictureView({ width, height, offset }: { width: number; height: number; offset?: { x: number; y: number } }) {
  const picture = useCollabStore(state => state.remotePicture), shown = picture !== null, canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => shown && canvas.current ? getActiveProject()?.remotePicture?.attach(canvas.current) : undefined, [shown]);
  if (!picture) return null;
  return (
    <div className="collab-remote-picture" style={{ width, height, ...(offset ? { translate: `${offset.x}px ${offset.y}px` } : {}) }}>
      <canvas ref={canvas} />
      <span role="status">{picture.hidden
        ? t('MasterSelects is in the background on {name}, so the picture stands still', { name: picture.from })
        : t('Picture from {name}', { name: picture.from })}</span>
    </div>
  );
}
