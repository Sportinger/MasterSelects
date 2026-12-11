import { useMIDI } from '../../../hooks/useMIDI';
import { useMIDIStore } from '../../../stores/midiStore';
import {
  describeMIDILearnTarget,
  describeMIDIPermissionState,
  formatMIDINoteBinding,
  getMIDIPermissionHelpText,
  getMIDINoteName,
} from '../../../types/midi';
import { plural, t } from '../../../i18n';

function formatLastMessage(
  lastMessage: ReturnType<typeof useMIDI>['lastMessage']
): string | null {
  if (!lastMessage) {
    return null;
  }

  if (lastMessage.type === 'note-on' || lastMessage.type === 'note-off') {
    const params = {
      channel: lastMessage.channel,
      note: lastMessage.noteName ?? getMIDINoteName(lastMessage.note ?? 0),
      number: lastMessage.note ?? 0,
      velocity: lastMessage.velocity ?? 0,
    };
    return lastMessage.type === 'note-on'
      ? t('Ch {channel} / Note On / {note} ({number}) / Vel {velocity}', params)
      : t('Ch {channel} / Note Off / {note} ({number}) / Vel {velocity}', params);
  }

  return t('Ch {channel} / CC {control} / Val {value}', {
    channel: lastMessage.channel,
    control: lastMessage.control ?? 0,
    value: lastMessage.value ?? 0,
  });
}

export function MidiSettings() {
  const virtualDevices = useMIDIStore((state) => state.virtualDevices);
  const {
    isSupported,
    isEnabled,
    connectionStatus,
    connectionError,
    permissionState,
    devices,
    lastMessage,
    learnTarget,
    transportBindings,
    enableMIDI,
    disableMIDI,
    startLearningTransportBinding,
    clearTransportBinding,
    cancelLearning,
  } = useMIDI();

  const learnDescription = describeMIDILearnTarget(learnTarget);
  const permissionDescription = describeMIDIPermissionState(permissionState);
  const permissionHelpText = getMIDIPermissionHelpText(permissionState);
  const lastMessageLabel = formatLastMessage(lastMessage);
  const statusText =
    connectionStatus === 'requesting'
      ? t('Requesting MIDI access...')
      : connectionStatus === 'error'
        ? permissionState === 'denied'
          ? t('Browser MIDI permission is blocked for this site.')
          : connectionError || t('Could not connect to MIDI.')
        : devices.length > 0
          ? plural(devices.length, '{count} device connected', '{count} devices connected')
          : permissionState === 'granted'
            ? t('Permission granted. No devices detected')
            : t('No devices detected');
  const shouldShowConnectionState =
    isEnabled
    || connectionStatus === 'requesting'
    || connectionStatus === 'error'
    || (permissionState !== null && permissionState !== 'unsupported');

  return (
    <div className="settings-category-content">
      <h2>{t('MIDI Control')}</h2>

      <div className="settings-group">
        <div className="settings-group-title">{t('Overview')}</div>
        <p className="settings-description">
          {t('Browser MIDI runs directly over the Web MIDI API. Marker-specific bindings are assigned from the marker right-click menu in the timeline.')}
        </p>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">{t('Connection')}</div>

        {isSupported ? (
          <>
            <label className="settings-row">
              <span className="settings-label">{t('Enable MIDI')}</span>
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => {
                  if (e.target.checked) {
                    void enableMIDI();
                  } else {
                    disableMIDI();
                  }
                }}
                className="settings-checkbox"
              />
            </label>

            {shouldShowConnectionState && (
              <>
                <div className="settings-status">
                  <span
                    className={`status-indicator ${connectionStatus === 'connected' && devices.length > 0 ? 'connected' : 'disconnected'}`}
                  />
                  <span className="status-text">
                    {statusText}
                  </span>
                </div>

                {permissionDescription && (
                  <p className="settings-hint">
                    {permissionDescription}
                  </p>
                )}

                {permissionHelpText && (
                  <p className="settings-hint">
                    {permissionHelpText}
                  </p>
                )}

                {devices.length > 0 && (
                  <div className="settings-group" style={{ marginTop: 8 }}>
                    <div className="settings-group-title">{t('Devices')}</div>
                    {devices.map((device) => (
                      <div key={device.id} className="settings-row">
                        <span className="settings-label">{device.name}</span>
                        <span className="settings-hint" style={{ margin: 0 }}>
                          {device.manufacturer !== 'Unknown' ? device.manufacturer : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {learnDescription && (
                  <div className="midi-learn-status">
                    <span>{learnDescription}</span>
                    <button className="settings-button" onClick={cancelLearning}>
                      {t('Cancel Learn')}
                    </button>
                  </div>
                )}

                {lastMessageLabel && (
                  <div className="settings-group" style={{ marginTop: 8 }}>
                    <div className="settings-group-title">{t('Last Message')}</div>
                    <div className="settings-row">
                      <span className="settings-label">{lastMessageLabel}</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <p className="settings-hint">
            {t('MIDI is not supported in this browser. Use Chrome or Edge for Web MIDI API support.')}
          </p>
        )}
      </div>

      <div className="settings-group">
        <div className="settings-group-title">{t('Transport')}</div>

        <div className="settings-row">
          <span className="settings-label">{t('Play / Pause')}</span>
          <div className="settings-row-actions">
            <span className="midi-binding-value">{formatMIDINoteBinding(transportBindings.playPause)}</span>
            <button className="settings-button" onClick={() => startLearningTransportBinding('playPause')}>
              {t('Learn')}
            </button>
            <button
              className="settings-button"
              onClick={() => clearTransportBinding('playPause')}
              disabled={!transportBindings.playPause}
            >
              {t('Clear')}
            </button>
          </div>
        </div>

        <div className="settings-row">
          <span className="settings-label">{t('Stop')}</span>
          <div className="settings-row-actions">
            <span className="midi-binding-value">{formatMIDINoteBinding(transportBindings.stop)}</span>
            <button className="settings-button" onClick={() => startLearningTransportBinding('stop')}>
              {t('Learn')}
            </button>
            <button
              className="settings-button"
              onClick={() => clearTransportBinding('stop')}
              disabled={!transportBindings.stop}
            >
              {t('Clear')}
            </button>
          </div>
        </div>

        <p className="settings-hint">
          {t('Marker commands are assigned per marker: right-click a timeline marker, then choose Jump To Marker or Play From Marker learning.')}
        </p>
      </div>

      {virtualDevices.length > 0 && (
        <div className="settings-group">
          <div className="settings-group-title">{t('Internal devices')}</div>
          {virtualDevices.map((device) => (
            <div key={device.id} className="settings-row">
              <span className="settings-label">{device.name}</span>
              <span className="settings-hint" style={{ margin: 0 }}>{device.manufacturer}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
