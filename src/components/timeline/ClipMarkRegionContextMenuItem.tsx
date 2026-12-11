import { useShallow } from 'zustand/react/shallow';
import { withShortcutHint } from '../../services/shortcutRegistry';
import { useTimelineStore } from '../../stores/timeline';
import type { TimelineClip } from '../../types/timeline';
import { resolveClipRegionKind } from './utils/clipRegionMarking';
import { markSelectedClipRegion } from './utils/markSelectedClipRegion';
import { t } from '../../i18n';

const LABELS = { audio: t('Mark Audio Region'), spectral: t('Mark Spectral Region'), 'video-bake': t('Mark Bake Region') };

interface ClipMarkRegionContextMenuItemProps {
  clip: TimelineClip | null | undefined;
  onDone: () => void;
}

export function ClipMarkRegionContextMenuItem({ clip, onDone }: ClipMarkRegionContextMenuItemProps) {
  const store = useTimelineStore(
    useShallow(state => ({
      activeTimelineToolId: state.activeTimelineToolId,
      audioDisplayMode: state.audioDisplayMode,
      trackFocusMode: state.trackFocusMode,
      clips: state.clips,
      tracks: state.tracks,
      selectedClipIds: state.selectedClipIds,
      inPoint: state.inPoint,
      outPoint: state.outPoint,
      setAudioRegionSelection: state.setAudioRegionSelection,
      setAudioSpectralRegionSelection: state.setAudioSpectralRegionSelection,
      setVideoBakeRegionSelection: state.setVideoBakeRegionSelection,
      addClipVideoBakeRegion: state.addClipVideoBakeRegion,
    })),
  );
  const track = clip && store.tracks.find(candidate => candidate.id === clip.trackId);
  const kind = clip && track ? resolveClipRegionKind(clip, track, store) : null;
  if (!clip || !kind) return null;

  return (
    <div
      className="context-menu-item"
      onClick={() => {
        markSelectedClipRegion(store, clip.id);
        onDone();
      }}
    >
      {withShortcutHint(LABELS[kind], 'edit.markRegion')}
    </div>
  );
}
