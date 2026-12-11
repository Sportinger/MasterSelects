import { useTimelineStore } from '../../../stores/timeline';
import { countLabelGroupPeers } from '../../../types/labelGroupEffects';
import { getLabelHex, LABEL_COLORS } from '../media/labelColors';
import { t, plural } from '../../../i18n';

/** Tells that this adjustment layer's grade and effects are shared with every layer of its color on its track. */
export function ColorLabelGroupInfo({ clipId, subject = 'grade' }: { clipId: string; subject?: 'grade' | 'effects' }) {
  const clip = useTimelineStore(state => state.clips.find(candidate => candidate.id === clipId));
  const peers = useTimelineStore(state => {
    const others = countLabelGroupPeers(state.clips, clipId);
    return others > 0 ? others + 1 : 0;
  });
  if (!clip?.labelColor || peers === 0) return null;
  const name = LABEL_COLORS.find(entry => entry.key === clip.labelColor)?.name ?? clip.labelColor;
  return (
    <div className="properties-color-node-picker properties-camera-grade" title={t('Changes here apply to every adjustment layer of this color on this track. Use a layer on another track for a single clip on top.')}>
      <label>{t('Group')}</label>
      <span className="properties-camera-grade-control">
        <span style={{ width: 10, height: 10, borderRadius: 2, background: getLabelHex(clip.labelColor), flex: 'none' }} />
        <span>{subject === 'effects'
          ? plural(peers, '{count} {color} layer on this track shares these effects', '{count} {color} layers on this track share these effects', { color: t(name) })
          : plural(peers, '{count} {color} layer on this track shares this grade', '{count} {color} layers on this track share this grade', { color: t(name) })}</span>
      </span>
    </div>
  );
}
