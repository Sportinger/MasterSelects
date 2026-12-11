import { useCallback, useEffect, useMemo, useState } from 'react';
import { audioRoutingManager } from '../../../services/audioRoutingManager';
import { useUiSettingsStore, type AudioLatencyHint } from '../../../stores/uiSettingsStore';
import { msg, t } from '../../../i18n';

const latencyOptions: { id: AudioLatencyHint; label: string }[] = [
  { id: 'interactive', label: t('Interactive') },
  { id: 'balanced', label: t('Balanced') },
  { id: 'playback', label: t('Playback') },
];

function getOutputRoutingSupport(): string {
  const audioContextProto = globalThis.AudioContext?.prototype as { setSinkId?: unknown } | undefined;
  const mediaProto = globalThis.HTMLMediaElement?.prototype as { setSinkId?: unknown } | undefined;
  if (typeof audioContextProto?.setSinkId === 'function') return msg('AudioContext output routing');
  if (typeof mediaProto?.setSinkId === 'function') return msg('Media element output routing');
  return msg('Browser default output only');
}

function getDeviceLabel(device: MediaDeviceInfo, fallback: string): string {
  return device.label || fallback;
}

export function AudioSettings() {
  const audioOutputDeviceId = useUiSettingsStore((s) => s.audioOutputDeviceId);
  const setAudioOutputDeviceId = useUiSettingsStore((s) => s.setAudioOutputDeviceId);
  const audioInputDeviceId = useUiSettingsStore((s) => s.audioInputDeviceId);
  const setAudioInputDeviceId = useUiSettingsStore((s) => s.setAudioInputDeviceId);
  const audioLatencyHint = useUiSettingsStore((s) => s.audioLatencyHint);
  const setAudioLatencyHint = useUiSettingsStore((s) => s.setAudioLatencyHint);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [permissionState, setPermissionState] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');
  const [refreshTick, setRefreshTick] = useState(0);

  const canEnumerateDevices = Boolean(navigator.mediaDevices?.enumerateDevices);
  const inputDevices = useMemo(() => devices.filter(device => device.kind === 'audioinput'), [devices]);
  const outputDevices = useMemo(() => devices.filter(device => device.kind === 'audiooutput'), [devices]);
  const activeContext = audioRoutingManager.getActiveContext();
  const outputSupport = getOutputRoutingSupport();

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const nextDevices = await navigator.mediaDevices.enumerateDevices();
    setDevices(nextDevices);
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      void refreshDevices();
    }, 0);
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) {
      return () => window.clearTimeout(initialRefresh);
    }
    const handleDeviceChange = () => {
      void refreshDevices();
      setRefreshTick(tick => tick + 1);
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      window.clearTimeout(initialRefresh);
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshDevices]);

  const requestInputPermission = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    setPermissionState('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      setPermissionState('granted');
      await refreshDevices();
    } catch {
      setPermissionState('denied');
    }
  }, [refreshDevices]);

  return (
    <div className="settings-category-content">
      <h2>{t('Audio')}</h2>

      <div className="settings-group">
        <div className="settings-group-title">{t('Devices')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Output device')}</span>
          <select
            value={audioOutputDeviceId}
            onChange={(event) => setAudioOutputDeviceId(event.target.value)}
            className="settings-select"
            disabled={!canEnumerateDevices || outputDevices.length === 0}
          >
            <option value="">{t('System default')}</option>
            {outputDevices.map((device, index) => (
              <option key={device.deviceId || `output-${index}`} value={device.deviceId}>
                {getDeviceLabel(device, t('Output {number}', { number: index + 1 }))}
              </option>
            ))}
          </select>
        </label>

        <label className="settings-row">
          <span className="settings-label">{t('Recording input')}</span>
          <select
            value={audioInputDeviceId}
            onChange={(event) => setAudioInputDeviceId(event.target.value)}
            className="settings-select"
            disabled={!canEnumerateDevices || inputDevices.length === 0}
          >
            <option value="">{t('System default')}</option>
            {inputDevices.map((device, index) => (
              <option key={device.deviceId || `input-${index}`} value={device.deviceId}>
                {getDeviceLabel(device, t('Input {number}', { number: index + 1 }))}
              </option>
            ))}
          </select>
        </label>

        <div className="settings-row-actions">
          <button
            type="button"
            className="settings-button"
            onClick={requestInputPermission}
            disabled={!navigator.mediaDevices?.getUserMedia || permissionState === 'requesting'}
          >
            {permissionState === 'requesting' ? t('Requesting...') : t('Unlock device names')}
          </button>
          <button
            type="button"
            className="settings-button"
            onClick={() => {
              void refreshDevices();
              setRefreshTick(tick => tick + 1);
            }}
            disabled={!canEnumerateDevices}
          >
            {t('Refresh')}
          </button>
        </div>
        <p className="settings-hint">
          {t('Browser privacy hides exact device names until microphone permission is granted.')}
        </p>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">{t('Browser Audio Pipeline')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Latency mode')}</span>
          <select
            value={audioLatencyHint}
            onChange={(event) => setAudioLatencyHint(event.target.value as AudioLatencyHint)}
            className="settings-select"
          >
            {latencyOptions.map(option => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>

        <div className="settings-status">
          <span className={`status-indicator ${canEnumerateDevices ? 'connected' : 'disconnected'}`} />
          <span className="status-text">{canEnumerateDevices ? t('Device API: available') : t('Device API: not available')}</span>
        </div>
        <div className="settings-status">
          <span className={`status-indicator ${outputSupport !== 'Browser default output only' ? 'connected' : 'disconnected'}`} />
          <span className="status-text">{t('Output routing: {mode}', { mode: t(outputSupport) })}</span>
        </div>
        <div className="settings-status">
          <span className={`status-indicator ${activeContext ? 'connected' : 'disconnected'}`} />
          <span className="status-text">
            {activeContext
              ? t('AudioContext: {state}, {sampleRate} Hz', { state: activeContext.state, sampleRate: activeContext.sampleRate })
              : t('AudioContext: not created yet')}
          </span>
        </div>
        {activeContext && (
          <p className="settings-hint">
            {t('Base latency: {base} ms | Output latency: {output} ms | Routes: {routes} | Refresh: {refresh}', {
              base: Math.round((activeContext.baseLatency ?? 0) * 1000),
              output: Math.round(((activeContext as AudioContext & { outputLatency?: number }).outputLatency ?? 0) * 1000),
              routes: audioRoutingManager.activeRouteCount,
              refresh: refreshTick,
            })}
          </p>
        )}
      </div>
    </div>
  );
}
