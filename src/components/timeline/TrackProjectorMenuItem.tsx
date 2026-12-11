// Track header menu entry of projector tracks: switch and light settings.
import { useTimelineStore } from '../../stores/timeline';
import { startBatch, endBatch } from '../../stores/historyStore';
import type { TrackProjectorSettings } from '../../types/trackProjector';
import { handleSubmenuHover, handleSubmenuLeave } from '../panels/media/submenuPosition';
import './TrackProjector.css';
import { t, msg } from '../../i18n';

const SLIDERS: { key: keyof TrackProjectorSettings; label: string; min: number; max: number; step: number; format: (value: number) => string }[] = [
  { key: 'lumens', label: msg('Brightness'), min: 0, max: 60000, step: 500, format: value => `${value} lm` },
  { key: 'gauze', label: msg('Gauze'), min: 0, max: 1, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: 'roomLight', label: msg('Room light'), min: 0, max: 2, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: 'gapLight', label: msg('Room light in gaps'), min: 0, max: 2, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: 'exposure', label: msg('Exposure'), min: -10, max: 6, step: 0.1, format: value => `${value.toFixed(1)} EV` },
];

export function TrackProjectorMenuItem({ trackId, onClose }: { trackId: string; onClose: () => void }) {
  const track = useTimelineStore(state => state.tracks.find(candidate => candidate.id === trackId));
  const setTrackProjector = useTimelineStore(state => state.setTrackProjector);
  if (track?.type !== 'video') return null;
  const projector = track.projector;
  const set = (patch: Partial<TrackProjectorSettings> | null) => setTrackProjector(trackId, patch);
  const toggle = () => { set(projector ? null : {}); onClose(); };
  const title = t('Everything on this track becomes the picture of a projector that lights 3D models with baked light paths');
  if (!projector) return <div className="context-menu-item" title={title} onClick={toggle}>{t('Use as Projector')}</div>;
  return (
    <div className="context-menu-item has-submenu" title={title} onMouseEnter={handleSubmenuHover} onMouseLeave={handleSubmenuLeave}>
      <span>{'\u2713'} {t('Projector')}</span>
      <span className="submenu-arrow">{'\u25B6'}</span>
      <div className="context-submenu track-projector-settings">
        {SLIDERS.map(({ key, label, min, max, step, format }) => (
          <label key={key}>
            <span>{t(label)}</span><output>{format(projector[key])}</output>
            <input type="range" min={min} max={max} step={step} value={projector[key]}
              onPointerDown={() => { startBatch(`Projector ${label}`); window.addEventListener('pointerup', () => endBatch(), { once: true }); }}
              onChange={event => set({ [key]: Number(event.target.value) })} />
          </label>
        ))}
        <div className="track-projector-note">{t('Clips with their own Projector effect keep its settings.')}</div>
        <div className="context-menu-item" onClick={toggle}>{t('Turn Projector Off')}</div>
      </div>
    </div>
  );
}
