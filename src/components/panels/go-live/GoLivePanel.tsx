import { useEffect, useMemo, useState } from 'react';
import { useStreamStore } from '../../../stores/streamStore';
import type {
  LiveStreamConfig,
  LiveStreamPhase,
  RtmpRelayMode,
  StreamFps,
  StreamResolutionPreset,
  StreamStoreApi,
  StreamTransport,
} from '../../../services/liveStream/streamTypes';
import './GoLivePanel.css';
import { t, tx } from '../../../i18n';

function phaseLabel(phase: LiveStreamPhase): string {
  switch (phase) {
    case 'idle': return tx('stream state', 'idle');
    case 'starting': return tx('stream state', 'starting');
    case 'live': return tx('stream state', 'live');
    case 'stopping': return tx('stream state', 'stopping');
    case 'error': return tx('stream state', 'error');
  }
}

function formatUptime(startedAtMs: number | null, nowMs: number): string {
  const seconds = startedAtMs === null ? 0 : Math.max(0, Math.floor((nowMs - startedAtMs) / 1_000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function clampLevel(level: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
}

function SecretField({
  label,
  revealLabel,
  hideLabel,
  revealed,
  value,
  onChange,
  onToggleReveal,
}: {
  label: string;
  revealLabel: string;
  hideLabel: string;
  revealed: boolean;
  value: string;
  onChange: (value: string) => void;
  onToggleReveal: () => void;
}) {
  return (
    <label className="go-live-field go-live-secret-field">
      <span>{label}</span>
      <span className="go-live-secret-control">
        <input type={revealed ? 'text' : 'password'} value={value} onChange={event => onChange(event.target.value)} autoComplete="off" />
        <button type="button" onClick={onToggleReveal} aria-label={revealed ? hideLabel : revealLabel}>
          {revealed ? t('Hide') : t('Show')}
        </button>
      </span>
    </label>
  );
}

export function GoLivePanel() {
  const config = useStreamStore((state: StreamStoreApi) => state.config);
  const status = useStreamStore((state: StreamStoreApi) => state.status);
  const updateConfig = useStreamStore((state: StreamStoreApi) => state.updateConfig);
  const goLive = useStreamStore((state: StreamStoreApi) => state.goLive);
  const endStream = useStreamStore((state: StreamStoreApi) => state.endStream);
  const refreshHelperAvailability = useStreamStore((state: StreamStoreApi) => state.refreshHelperAvailability);
  const [showRtmpKey, setShowRtmpKey] = useState(false);
  const [showWhipToken, setShowWhipToken] = useState(false);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [nowMs, setNowMs] = useState(Date.now);
  const [dismissedError, setDismissedError] = useState<string | null>(null);

  useEffect(() => { void refreshHelperAvailability(); }, [refreshHelperAvailability]);

  useEffect(() => {
    if (status.phase !== 'live' || status.startedAtMs === null) return;
    const updateClock = () => setNowMs(Date.now());
    const initialTimer = window.setTimeout(updateClock, 0);
    const interval = window.setInterval(updateClock, 1_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [status.phase, status.startedAtMs]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    let active = true;
    const refreshDevices = () => {
      void navigator.mediaDevices.enumerateDevices().then(devices => {
        if (active) setMicrophones(devices.filter(device => device.kind === 'audioinput'));
      }).catch(() => {
        if (active) setMicrophones([]);
      });
    };
    refreshDevices();
    navigator.mediaDevices.addEventListener?.('devicechange', refreshDevices);
    return () => {
      active = false;
      navigator.mediaDevices.removeEventListener?.('devicechange', refreshDevices);
    };
  }, []);

  const locked = status.phase === 'starting' || status.phase === 'live' || status.phase === 'stopping';
  const rtmpRelay = config.rtmpRelay ?? 'auto';
  const requiredFieldsPresent = config.transport === 'rtmp'
    ? config.rtmpUrl.trim().length > 0
      && config.rtmpStreamKey.trim().length > 0
      && (rtmpRelay !== 'helper' || status.helperAvailable)
    : config.whipUrl.trim().length > 0;
  const actionDisabled = status.phase === 'starting' || status.phase === 'stopping' || (!locked && !requiredFieldsPresent);
  const visibleError = status.phase === 'error' && status.lastError !== null && status.lastError !== dismissedError;
  const uptime = useMemo(() => formatUptime(status.startedAtMs, nowMs), [nowMs, status.startedAtMs]);
  const patch = (next: Partial<LiveStreamConfig>) => updateConfig(next);

  return (
    <div className="go-live-panel">
      <header className="panel-header go-live-header">
        <div>
          <h2>{t('Go Live')}</h2>
          <p>{t('Send the program output to an RTMP or WHIP destination.')}</p>
        </div>
        <span className={`go-live-phase go-live-phase-${status.phase}`}>{phaseLabel(status.phase)}</span>
      </header>

      {visibleError && (
        <div className="go-live-error" role="alert">
          <span>{status.lastError && t(status.lastError)}</span>
          <button type="button" onClick={() => setDismissedError(status.lastError)}>{t('Dismiss')}</button>
        </div>
      )}

      <fieldset className="go-live-section" disabled={locked}>
        <legend>{t('Destination')}</legend>
        <label className="go-live-field">
          <span>{t('Transport')}</span>
          <select value={config.transport} onChange={event => patch({ transport: event.target.value as StreamTransport })}>
            <option value="rtmp">{t('RTMP')}</option>
            <option value="whip">{t('WHIP direct')}</option>
          </select>
        </label>
        {config.transport === 'rtmp' ? (
          <>
            <label className="go-live-field">
              <span>{t('Relay')}</span>
              <select value={rtmpRelay} onChange={event => patch({ rtmpRelay: event.target.value as RtmpRelayMode })}>
                <option value="auto">{t('Auto — helper when connected')}</option>
                <option value="helper">{t('Local helper')}</option>
                <option value="cloud">{t('Cloud')}</option>
              </select>
            </label>
            <label className="go-live-field">
              <span>{t('RTMP URL')}</span>
              <input type="url" value={config.rtmpUrl} onChange={event => patch({ rtmpUrl: event.target.value })} placeholder={t('rtmp://host/app')} />
            </label>
            <SecretField
              label={t('Stream key')}
              revealLabel={t('Reveal stream key')}
              hideLabel={t('Hide stream key')}
              revealed={showRtmpKey}
              value={config.rtmpStreamKey}
              onChange={value => patch({ rtmpStreamKey: value })}
              onToggleReveal={() => setShowRtmpKey(value => !value)}
            />
            {rtmpRelay === 'helper' && !status.helperAvailable && (
              <p className="go-live-hint go-live-hint-warning">{t('Native Helper not connected — RTMP needs the helper')}</p>
            )}
            {(rtmpRelay === 'cloud' || (rtmpRelay === 'auto' && !status.helperAvailable)) && (
              <p className="go-live-hint">{t('Streaming via cloud relay (sign-in required)')}</p>
            )}
          </>
        ) : (
          <>
            <label className="go-live-field">
              <span>{t('WHIP URL')}</span>
              <input type="url" value={config.whipUrl} onChange={event => patch({ whipUrl: event.target.value })} placeholder={t('https://host/whip')} />
            </label>
            <SecretField
              label={t('Bearer token')}
              revealLabel={t('Reveal bearer token')}
              hideLabel={t('Hide bearer token')}
              revealed={showWhipToken}
              value={config.whipBearerToken}
              onChange={value => patch({ whipBearerToken: value })}
              onToggleReveal={() => setShowWhipToken(value => !value)}
            />
          </>
        )}
      </fieldset>

      <fieldset className="go-live-section" disabled={locked}>
        <legend>{t('Quality')}</legend>
        <div className="go-live-grid">
          <label className="go-live-field">
            <span>{t('Resolution')}</span>
            <select value={config.resolution} onChange={event => patch({ resolution: event.target.value as StreamResolutionPreset })}>
              <option value="720p">720p</option>
              <option value="1080p">1080p</option>
            </select>
          </label>
          <label className="go-live-field">
            <span>{t('Frame rate')}</span>
            <select value={config.fps} onChange={event => patch({ fps: Number(event.target.value) as StreamFps })}>
              <option value={30}>{t('30 fps')}</option>
              <option value={60}>{t('60 fps')}</option>
            </select>
          </label>
          <label className="go-live-field">
            <span>{t('Video bitrate (kbps)')}</span>
            <input type="number" min={500} max={50_000} step={100} value={config.videoBitrateKbps} onChange={event => patch({ videoBitrateKbps: Number(event.target.value) })} />
          </label>
          <label className="go-live-field">
            <span>{t('Audio bitrate (kbps)')}</span>
            <input type="number" min={64} max={320} step={16} value={config.audioBitrateKbps} onChange={event => patch({ audioBitrateKbps: Number(event.target.value) })} />
          </label>
        </div>
      </fieldset>

      <fieldset className="go-live-section" disabled={locked}>
        <legend>{t('Audio')}</legend>
        <div className="go-live-toggles">
          <label><input type="checkbox" checked={config.includeMasterAudio} onChange={event => patch({ includeMasterAudio: event.target.checked })} /> {t('Include master audio')}</label>
          <label><input type="checkbox" checked={config.includeMicrophone} onChange={event => patch({ includeMicrophone: event.target.checked })} /> {t('Microphone')}</label>
        </div>
        {config.includeMicrophone && (
          <label className="go-live-field">
            <span>{t('Microphone device')}</span>
            <select value={config.microphoneDeviceId ?? ''} onChange={event => patch({ microphoneDeviceId: event.target.value || undefined })}>
              <option value="">{t('System default')}</option>
              {microphones.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label || t('Microphone')}</option>)}
            </select>
          </label>
        )}
        <div className="go-live-meters" aria-label={t('Stream audio levels')}>
          {(['program', 'microphone'] as const).map(channel => (
            <div className="go-live-meter" key={channel}>
              <span>{channel === 'program' ? t('Program') : t('Microphone')}</span>
              <span className="go-live-meter-track"><span style={{ width: `${clampLevel(status.stats.audioLevels[channel]) * 100}%` }} /></span>
            </div>
          ))}
        </div>
      </fieldset>

      <section className="go-live-controls">
        <label className="go-live-record-toggle">
          <input type="checkbox" checked={config.recordLocally} disabled={locked} onChange={event => patch({ recordLocally: event.target.checked })} />
          {t('Record locally and import into Media')}
        </label>

        {status.phase === 'live' && (
          <div className="go-live-stats" aria-label={t('Live stream status')}>
            <div><small>{t('Uptime')}</small><strong>{uptime}</strong></div>
            <div><small>{t('Dropped')}</small><strong>{status.stats.droppedFrames}</strong></div>
            <div><small>{t('Encoder queue')}</small><strong>{status.stats.encodeQueueSize}</strong></div>
            <div><small>{t('Bitrate')}</small><strong>{t('{value} kbps', { value: Math.round(status.stats.bitrateKbpsEstimate) })}</strong></div>
            {config.transport === 'rtmp' && <div><small>{t('Relay queue')}</small><strong>{status.stats.queuedBytes} B</strong></div>}
            {status.activeRtmpRelay && <div><small>{t('Relay')}</small><strong>{t('relay: {mode}', { mode: status.activeRtmpRelay })}</strong></div>}
            {status.recording && <span className="go-live-rec-badge">{t('REC')}</span>}
          </div>
        )}

        <button
          className={`btn go-live-primary${status.phase === 'live' ? ' go-live-primary-end' : ''}`}
          type="button"
          disabled={actionDisabled}
          onClick={() => {
            if (status.phase === 'live') void endStream().catch(() => undefined);
            else {
              setDismissedError(null);
              void goLive().catch(() => undefined);
            }
          }}
        >
          {status.phase === 'starting' && <span className="go-live-spinner" aria-hidden="true" />}
          {status.phase === 'starting' ? t('Starting…') : status.phase === 'stopping' ? t('Ending…') : status.phase === 'live' ? t('End Stream') : t('Go Live')}
        </button>
      </section>
    </div>
  );
}
