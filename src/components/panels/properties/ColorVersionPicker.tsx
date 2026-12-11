import type { TimelineClip } from '../../../types/timeline';
import { useTimelineStore } from '../../../stores/timeline';
import { startBatch, endBatch } from '../../../stores/historyStore';
import { getActiveColorVersion } from '../../../types/colorCorrection';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ResolveInspectorRow } from './resolveInspector/ResolveInspectorPrimitives';
import { InspectorNameRow } from './InspectorNameRow';
import { t } from '../../../i18n';

const inBatch = (label: string, run: () => void) => {
  const batch = startBatch(label);
  try { run(); } finally { if (batch.opened) endBatch(); }
};

/**
 * Which grade version (look) this clip shows. With a camera-wide grade the versions are shared by all
 * pieces of the camera while each piece keeps its own choice, like an angle in a multicam edit (for
 * example "Beamer" in projection scenes and "Aufhellung" elsewhere). Choosing only switches this clip;
 * Copy makes a new version from the shown one, Delete removes the shown version.
 */
export function ColorVersionPicker({ clip, disabled }: { clip: TimelineClip; disabled?: boolean }) {
  const setActiveVersion = useTimelineStore(state => state.setActiveColorVersion);
  const duplicateVersion = useTimelineStore(state => state.duplicateColorVersion);
  const deleteVersion = useTimelineStore(state => state.deleteColorVersion);
  const renameVersion = useTimelineStore(state => state.renameColorVersion);
  const correction = clip.colorCorrection;
  if (!correction) return null;
  const active = getActiveColorVersion(correction);
  const options = correction.versions.map(version => ({ value: version.id, label: version.name || version.id }));
  const copy = () => inBatch('Copy color version', () => {
    const copyId = duplicateVersion(clip.id);
    if (active) renameVersion(clip.id, copyId, `${active.name} copy`);
  });
  return (
    <>
      <ResolveInspectorRow label={t('Version')} disabled={disabled}
        actions={<>
          <button type="button" className="effect-bypass-btn color-version-action" disabled={disabled}
            title={t('Make a new version from this one (all clips sharing the grade get it; only this clip switches to it)')}
            aria-label={t('Copy color version')} onClick={copy}>{t('Copy')}</button>
          <button type="button" className="effect-bypass-btn color-version-action" disabled={disabled || options.length < 2}
            title={t('Delete version "{name}"; clips showing it switch to another version', { name: active?.name ?? '' })}
            aria-label={t('Delete color version')} onClick={() => active && inBatch('Delete color version', () => deleteVersion(clip.id, active.id))}>{t('Delete')}</button>
        </>}>
        <InspectorSelect ariaLabel={t('Color version')} disabled={disabled || options.length < 2}
          value={correction.activeVersionId} options={options}
          onChange={versionId => inBatch('Choose color version', () => setActiveVersion(clip.id, versionId))} />
      </ResolveInspectorRow>
      {active && <InspectorNameRow key={`${active.id}:${active.name}`} label={t('Version name')} ariaLabel={t('Color version name')}
        name={active.name} disabled={disabled} onCommit={name => renameVersion(clip.id, active.id, name)} />}
    </>
  );
}
