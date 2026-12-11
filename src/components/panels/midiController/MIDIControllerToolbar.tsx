// Top row of the MIDI Controller panel: connection state, device and profile choice, Calibrate,
// and a menu for the background photo, the assignment plan and the button LEDs.

import { useEffect, useRef, useState } from 'react';
import { useMIDIControllerStore } from '../../../stores/midiControllerStore';
import {
  BUILT_IN_MIDI_CONTROLLER_PROFILES,
  GENERIC_PROFILE_ID,
} from '../../../services/midi/controller/midiControllerProfiles';
import type { MIDIControllerModel } from './useMIDIControllerModel';
import { plural, t, tx } from '../../../i18n';

const CONNECTION_TEXT: Record<MIDIControllerModel['connection'], string> = {
  'midi-off': t('MIDI off'),
  'no-device': t('No device'),
  connected: t('Connected'),
  disconnected: t('Not connected'),
};

interface MIDIControllerToolbarProps {
  model: MIDIControllerModel;
  hasPhoto: boolean;
  photoShown: boolean;
  photoPersistence: 'project' | 'session';
  hasLeds: boolean;
  calibrationActive: boolean;
  calibratedCount: number;
  onStartCalibration: () => void;
  onResetCalibration: () => void;
  onChoosePhoto: (file: File) => void;
  onShowPhoto: (shown: boolean) => void;
  onRemovePhoto: () => void;
  onSavePlan: () => void;
  onPrintPlan: () => void;
}

export function MIDIControllerToolbar({
  model,
  hasPhoto,
  photoShown,
  photoPersistence,
  hasLeds,
  calibrationActive,
  calibratedCount,
  onStartCalibration,
  onResetCalibration,
  onChoosePhoto,
  onShowPhoto,
  onRemovePhoto,
  onSavePlan,
  onPrintPlan,
}: MIDIControllerToolbarProps) {
  const setSelectedDeviceName = useMIDIControllerStore((state) => state.setSelectedDeviceName);
  const setDeviceProfile = useMIDIControllerStore((state) => state.setDeviceProfile);
  const clearLearnedMessages = useMIDIControllerStore((state) => state.clearLearnedMessages);
  const ledsEnabled = useMIDIControllerStore((state) => state.ledsEnabled);
  const setLedsEnabled = useMIDIControllerStore((state) => state.setLedsEnabled);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDevice = model.profile.layout === 'device';

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const deviceNames = [...new Set(model.devices.map((device) => device.name))];
  if (model.deviceName && !deviceNames.includes(model.deviceName)) deviceNames.unshift(model.deviceName);
  const runMenu = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <div className="midi-controller-toolbar">
      <span className={`midi-controller-status is-${model.connection}`} title={CONNECTION_TEXT[model.connection]}>
        <span className="midi-controller-status-dot" />
        <span className="midi-controller-status-text">{CONNECTION_TEXT[model.connection]}</span>
      </span>
      {deviceNames.length > 0 && (
        <select
          className="midi-controller-select"
          value={model.deviceName ?? ''}
          onChange={(event) => setSelectedDeviceName(event.target.value || null)}
          title={t('MIDI input shown in the panel')}
          aria-label={t('MIDI input')}
        >
          {deviceNames.map((name) => {
            const device = model.devices.find((candidate) => candidate.name === name);
            const suffix = !device ? ' (not connected)' : device.virtual ? ' (internal)' : '';
            return <option key={name} value={name}>{name}{suffix}</option>;
          })}
        </select>
      )}
      {model.deviceName && (
        <select
          className="midi-controller-select"
          value={model.profileId}
          onChange={(event) => {
            if (!model.deviceName) return;
            setDeviceProfile(model.deviceName, event.target.value === model.detectedProfileId ? null : event.target.value);
          }}
          title={t('Device profile: the picture and the CC/note map')}
          aria-label={t('Device profile')}
        >
          {BUILT_IN_MIDI_CONTROLLER_PROFILES.map((profile) => (
            <option key={profile.id} value={profile.id}>{profile.name}</option>
          ))}
          <option value={GENERIC_PROFILE_ID}>{t('Generic (learned controls)')}</option>
        </select>
      )}
      <span className="midi-controller-toolbar-spacer" />
      {isDevice && calibratedCount > 0 && (
        <span
          className="midi-controller-badge"
          title={plural(
            calibratedCount,
            '{count} control send something other than the factory map. ⋯ → Reset to factory map undoes it.',
            '{count} controls send something other than the factory map. ⋯ → Reset to factory map undoes it.',
          )}
        >
          {t('custom map')}
        </span>
      )}
      <div className="midi-controller-menu" ref={menuRef}>
        <button
          type="button"
          className="midi-controller-button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={t('Background, assignment plan and more')}
        >
          ⋯
        </button>
        {menuOpen && (
          <div className="midi-controller-menu-list" role="menu">
            {isDevice && (
              <>
                <div className="midi-controller-menu-heading">{t('Background')}</div>
                <button type="button" role="menuitemradio" aria-checked={!photoShown} onClick={runMenu(() => onShowPhoto(false))}>
                  {!photoShown ? '● ' : ''}{tx('picture', 'Drawing')}
                </button>
                <button type="button" role="menuitemradio" aria-checked={photoShown} disabled={!hasPhoto} onClick={runMenu(() => onShowPhoto(true))}>
                  {photoShown ? '● ' : ''}{t('Photo')}
                </button>
                <button type="button" role="menuitem" onClick={() => {
                    setMenuOpen(false);
                    fileInputRef.current?.click();
                  }}>
                  {t('Choose photo…')}
                </button>
                {hasPhoto && <button type="button" role="menuitem" onClick={runMenu(onRemovePhoto)}>{t('Remove photo')}</button>}
                <div className="midi-controller-menu-note">
                  {photoPersistence === 'project'
                    ? t('The photo is saved in the project folder.')
                    : t('Save the project to keep the photo.')}
                </div>
              </>
            )}
            <div className="midi-controller-menu-heading">{t('Assignment plan')}</div>
            <button type="button" role="menuitem" onClick={runMenu(onSavePlan)}>{t('Save as PNG')}</button>
            <button type="button" role="menuitem" onClick={runMenu(onPrintPlan)}>{t('Print / PDF…')}</button>
            {hasLeds && (
              <>
                <div className="midi-controller-menu-heading">{t('Device')}</div>
                <button type="button" role="menuitemcheckbox" aria-checked={ledsEnabled} onClick={runMenu(() => setLedsEnabled(!ledsEnabled))}>
                  {ledsEnabled ? '✓ ' : ''}{t('Button lights show on/off')}
                </button>
              </>
            )}
            {isDevice && (
              <>
                <div className="midi-controller-menu-heading">{t('Controller map')}</div>
                <button type="button" role="menuitem" disabled={calibrationActive} onClick={runMenu(onStartCalibration)}>
                  {t('Re-learn controller map (custom presets)…')}
                </button>
                <button type="button" role="menuitem" disabled={calibratedCount === 0} onClick={runMenu(onResetCalibration)}>
                  {calibratedCount > 0
                    ? t('Reset to factory map ({count} changed)', { count: calibratedCount })
                    : t('Reset to factory map')}
                </button>
                <div className="midi-controller-menu-note">
                  {t('Only needed if your unit runs a custom preset. You touch each control once; the factory map is right for a unit as it ships.')}
                </div>
              </>
            )}
            {!isDevice && model.deviceName && (
              <button type="button" role="menuitem" onClick={runMenu(() => clearLearnedMessages(model.deviceName!))}>
                {t('Forget learned controls')}
              </button>
            )}
          </div>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onChoosePhoto(file);
        }}
      />
    </div>
  );
}
