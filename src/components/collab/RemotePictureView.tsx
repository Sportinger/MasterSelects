import { useEffect, useRef } from 'react';
import { getActiveProject } from '../../services/collab/editorCollab';
import { useCollabStore } from '../../stores/collabStore';
import './Collab.css';

/** Lies over the own preview while another computer renders it. */
export function RemotePictureView({ width, height, offset }: { width: number; height: number; offset?: { x: number; y: number } }) {
  const picture = useCollabStore(state => state.remotePicture), shown = picture !== null, canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => shown && canvas.current ? getActiveProject()?.remotePicture?.attach(canvas.current) : undefined, [shown]);
  if (!picture) return null;
  return (
    <div className="collab-remote-picture" style={{ width, height, ...(offset ? { translate: `${offset.x}px ${offset.y}px` } : {}) }}>
      <canvas ref={canvas} />
      <span role="status">{picture.hidden ? `${picture.from}’s MasterSelects window is in the background, so the picture stands still` : `Picture from ${picture.from}’s computer`}</span>
    </div>
  );
}
