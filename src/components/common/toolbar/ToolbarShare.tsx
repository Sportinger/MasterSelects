import { IconUsers } from '@tabler/icons-react';
import { useCollabStore } from '../../../stores/collabStore';
import { useSettingsStore } from '../../../stores/settingsStore';
import { NativeHelperClient } from '../../../services/nativeHelper/NativeHelperClient';
import './ToolbarSaveStatus.css';
import { t } from '../../../i18n';

const STATES = { offline: 'Not connected', joining: 'Connecting', live: 'Connected', refused: 'No access', reload: 'Reload needed' } as const;

/** Opens sharing; in a shared project it shows who is here and whether own edits still wait. */
export function ToolbarShare() {
  const { roomId, connection, waiting, room, available, features, setDialog } = useCollabStore();
  const people = new Set(room?.peers.map(peer => peer.memberId)).size;
  const state = connection === 'live' && !waiting ? `${people} here` : waiting ? `${waiting} to send` : STATES[connection];
  // Sharing in the own network needs the helper on this computer instead of the server.
  const helper = useSettingsStore(state => state.nativeHelperConnected) && features.includes('network') && NativeHelperClient.supportsLan();
  if (!available && !helper && !roomId) return null;
  return (
    <button type="button" className="toolbar-chip toolbar-share" data-phase={roomId && connection !== 'live' ? 'unsaved' : undefined}
      aria-haspopup="dialog" aria-label={roomId ? `People in this project: ${state}` : t('Share')}
      title={roomId ? `${STATES[connection]}. ${waiting ? `${waiting} of your edits are saved here and will be sent.` : 'People in this project'}` : t('Edit this project together with others')}
      onClick={event => { if (event.detail > 0) event.currentTarget.blur(); setDialog('share'); }}>
      <IconUsers size={13} aria-hidden="true" />
      <span>{roomId ? state : t('Share')}</span>
    </button>
  );
}
