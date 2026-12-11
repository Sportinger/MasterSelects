// The header row that folds the controller picture: "▾ Controller · Akai MIDImix", clickable over
// its whole width, in the MIDI Mapping tab and in the standalone MIDI Controller panel.

import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import { useMIDIStore } from '../../../stores/midiStore';
import {
  findMIDIControllerProfileId,
  getBuiltInMIDIControllerProfile,
  pickMIDIControllerDevice,
} from '../../../services/midi/controller/midiControllerProfiles';
import { t } from '../../../i18n';

export function MIDIControllerFoldHeader({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const isEnabled = useMIDIStore((state) => state.isEnabled);
  const devices = useMIDIStore((state) => state.devices);
  const virtualDevices = useMIDIStore((state) => state.virtualDevices);
  const selectedDeviceName = useMIDIControllerStore((state) => state.selectedDeviceName);
  const lastDeviceName = useMIDIControllerStore((state) => state.lastDeviceName);
  const profileByDevice = useMIDIControllerStore((state) => state.profileByDevice);
  const deviceName = pickMIDIControllerDevice([...devices, ...virtualDevices], selectedDeviceName, lastDeviceName);
  const profile = deviceName
    ? getBuiltInMIDIControllerProfile(profileByDevice[deviceName] || findMIDIControllerProfileId(deviceName))
    : null;
  const connected = Boolean(deviceName && devices.some((device) => device.name === deviceName));
  const status = !isEnabled ? t('MIDI off') : !deviceName ? t('no device') : connected ? t('connected') : t('not connected');
  return (
    <button
      type="button"
      className={`midi-controller-fold${open ? ' is-open' : ''}`}
      aria-expanded={open}
      onClick={onToggle}
      title={open ? t('Fold the controller picture') : t('Show the controller picture')}
    >
      <span className="midi-controller-fold-chevron" aria-hidden="true">▸</span>
      <span className="midi-controller-fold-title">
        {profile || deviceName ? t('Controller · {name}', { name: profile?.name ?? deviceName ?? '' }) : t('Controller')}
      </span>
      <span className={`midi-controller-fold-status${connected && isEnabled ? ' is-live' : ''}`}>{status}</span>
      <span className="midi-controller-fold-hint">{open ? t('Hide') : t('Show')}</span>
    </button>
  );
}
