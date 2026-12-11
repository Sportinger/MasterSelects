import { otherDevices, resolveRenderDevice } from '../../../services/collab/stage/renderDevice';
import { useCollabStore } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ExportInspectorRow } from './ExportInspectorPrimitives';
import { t } from '../../../i18n';

/** Shown while other computers work on the project: one of them can do the rendering. */
export function ExportRenderDeviceRow() {
  const room = useCollabStore(state => state.room), member = useCollabStore(state => state.member), deviceId = useCollabStore(state => state.deviceId), exportOn = useCollabStore(state => state.exportOn);
  const files = useMediaStore(state => state.files), clips = useTimelineStore(state => state.clips), devices = otherDevices({ room, member, deviceId });
  if (!devices.length) return null;
  return (
    <ExportInspectorRow label={t('Render on')}>
      <InspectorSelect
        ariaLabel={t('Render on')}
        onChange={(value: string) => useCollabStore.setState({ exportOn: value })}
        options={[{ label: t('This device'), value: 'here' }, ...devices.map(device => ({ label: device.name, value: device.id }))]}
        value={resolveRenderDevice({ room, member, deviceId, exportOn }, files, clips) ?? 'here'}
      />
    </ExportInspectorRow>
  );
}
