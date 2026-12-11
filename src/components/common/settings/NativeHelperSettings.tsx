import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import { NativeHelperClient, isNativeHelperAvailable } from '../../../services/nativeHelper';
import type { SystemInfo, ConnectionStatus } from '../../../services/nativeHelper';
import {
  compareNativeHelperVersions,
  fetchLatestPublishedNativeHelperRelease,
  NATIVE_HELPER_RELEASES_URL,
  NATIVE_HELPER_TARGET_VERSION,
  type NativeHelperPublishedRelease,
} from '../../../services/nativeHelper/releases';
import { useSettingsStore } from '../../../stores/settingsStore';
import { t } from '../../../i18n';

type Platform = 'mac' | 'windows' | 'linux' | 'unknown';

type ExtendedSystemInfo = SystemInfo & {
  ytdlp_available?: boolean;
  fs_commands?: boolean;
  matanyone_available?: boolean;
  matanyone_status?: string;
};

const NATIVE_HELPER_VERSION = NATIVE_HELPER_TARGET_VERSION;

function detectPlatform(): Platform {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('mac')) return 'mac';
  if (ua.includes('win')) return 'windows';
  if (ua.includes('linux')) return 'linux';
  return 'unknown';
}

function getInstallSteps(platform: Platform): { steps: string[]; command?: string } {
  switch (platform) {
    case 'windows':
      return {
        steps: [
          t('Download the newest MSI from GitHub releases.'),
          t('Run the installer. It includes yt-dlp for downloads.'),
          t('Keep the helper running in the system tray.'),
          t('Return here and press Check connection.'),
        ],
      };
    case 'mac':
      return {
        steps: [
          t('Download the current helper build from the release page.'),
          t('Move the app to Applications and launch it once.'),
          t('Keep the menu bar app running while using MasterSelects.'),
        ],
        command: 'brew install yt-dlp',
      };
    case 'linux':
      return {
        steps: [
          t('Download and extract the helper binary from the release page.'),
          t('Launch the binary and keep it running.'),
        ],
        command: 'sudo apt install yt-dlp || pip install yt-dlp',
      };
    default:
      return {
        steps: [
          t('Download the helper from GitHub releases.'),
          t('Install, launch, and press Check connection.'),
        ],
      };
  }
}

type CapTone = 'good' | 'warn' | 'neutral';

function CapPill({ children, tone = 'neutral' }: { children: ReactNode; tone?: CapTone }) {
  const bg: Record<CapTone, string> = {
    good: 'rgba(34,197,94,0.15)',
    warn: 'rgba(250,204,21,0.15)',
    neutral: 'rgba(255,255,255,0.06)',
  };
  const color: Record<CapTone, string> = {
    good: '#4ade80',
    warn: '#fbbf24',
    neutral: 'var(--text-secondary)',
  };

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 4,
        fontSize: 10,
        fontWeight: 500,
        background: bg[tone],
        color: color[tone],
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

export function NativeHelperSettings() {
  const {
    turboModeEnabled,
    nativeHelperPort,
    nativeHelperConnected,
    setTurboModeEnabled,
    setNativeHelperPort,
    setNativeHelperConnected,
  } = useSettingsStore();

  const [status, setStatus] = useState<ConnectionStatus>(nativeHelperConnected ? 'connected' : 'disconnected');
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [publishedRelease, setPublishedRelease] = useState<NativeHelperPublishedRelease | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const helperEnabled = turboModeEnabled;
  const platform = useMemo(() => detectPlatform(), []);
  const installInfo = useMemo(() => getInstallSteps(platform), [platform]);
  const helperInfo = status === 'connected' ? (info as ExtendedSystemInfo | null) : null;

  const checkConnection = useCallback(async () => {
    if (!helperEnabled) {
      setStatus('disconnected');
      setNativeHelperConnected(false);
      return;
    }
    setChecking(true);
    try {
      NativeHelperClient.configure({ port: nativeHelperPort });
      const available = await isNativeHelperAvailable();
      setStatus(available ? 'connected' : 'disconnected');
      setNativeHelperConnected(available);
    } catch {
      setStatus('disconnected');
      setNativeHelperConnected(false);
    }
    setChecking(false);
  }, [helperEnabled, nativeHelperPort, setNativeHelperConnected]);

  useEffect(() => {
    queueMicrotask(() => void checkConnection());
    const unsub = NativeHelperClient.onStatusChange((s) => {
      setStatus(s);
      setNativeHelperConnected(s === 'connected');
    });
    return unsub;
  }, [checkConnection, setNativeHelperConnected]);

  useEffect(() => {
    if (status === 'connected') {
      let cancelled = false;
      NativeHelperClient.getInfo(3000)
        .then((nextInfo) => {
          if (!cancelled) setInfo(nextInfo);
        })
        .catch(() => {
          if (!cancelled) setInfo(null);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    void fetchLatestPublishedNativeHelperRelease().then((r) => {
      if (!cancelled) setPublishedRelease(r);
    });
    return () => { cancelled = true; };
  }, []);

  const isConnected = status === 'connected';
  const connectedVersion = helperInfo?.version ?? null;
  const publishedVersion = publishedRelease?.version ?? null;
  const versionKnown = connectedVersion !== null;
  const helperVersionCompare = compareNativeHelperVersions(connectedVersion, NATIVE_HELPER_VERSION);
  const expectedVersionInstalled = versionKnown && helperVersionCompare >= 0;
  const helperNeedsUpdate = isConnected && versionKnown && helperVersionCompare < 0;
  const publishedMatchesTarget = compareNativeHelperVersions(publishedVersion, NATIVE_HELPER_VERSION) >= 0;
  const downloadLink = publishedRelease?.url || NATIVE_HELPER_RELEASES_URL;

  const capabilities: Array<{ label: string; tone: CapTone }> = isConnected && helperInfo
    ? [
        { label: helperInfo.ytdlp_available ? t('Downloads ready') : t('yt-dlp missing'), tone: helperInfo.ytdlp_available ? 'good' : 'warn' },
        { label: helperInfo.fs_commands ? t('Projects ready') : t('Projects unavailable'), tone: helperInfo.fs_commands ? 'good' : 'warn' },
        { label: helperInfo.matanyone_available ? t('MatAnyone2 ready') : t('MatAnyone2 N/A'), tone: helperInfo.matanyone_available ? 'good' : 'neutral' },
      ]
    : [
        { label: t('Downloads'), tone: 'neutral' },
        { label: t('Firefox projects'), tone: 'neutral' },
        { label: t('MatAnyone2'), tone: 'neutral' },
      ];

  return (
    <div className="settings-category-content">
      <h2>{t('Native Helper')}</h2>

      {/* Enable toggle */}
      <div className="settings-group">
        <div className="settings-group-title">{t('Connection')}</div>

        <label className="settings-row">
          <span className="settings-label">{t('Enable Native Helper')}</span>
          <input
            type="checkbox"
            checked={helperEnabled}
            onChange={(e) => setTurboModeEnabled(e.target.checked)}
            className="settings-checkbox"
          />
        </label>
        <p className="settings-hint">
          {t('Required for downloads, Firefox projects, and the AI bridge.')}
        </p>

        <label className="settings-row" style={{ marginTop: 4 }}>
          <span className="settings-label">{t('WebSocket Port')}</span>
          <input
            type="number"
            value={nativeHelperPort}
            onChange={(e) => setNativeHelperPort(Number(e.target.value))}
            className="settings-input settings-input-number"
            min={1024}
            max={65535}
            disabled={!helperEnabled}
          />
        </label>

        <div className="settings-status" style={{ marginTop: 4 }}>
          <span className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`} />
          <span className="status-text">
            {isConnected
              ? (connectedVersion ? t('Connected  -  v{version}', { version: connectedVersion }) : t('Connected'))
              : (helperEnabled ? t('Not running') : t('Disabled'))}
          </span>
        </div>
      </div>

      {/* Version & capabilities */}
      <div className="settings-group">
        <div className="settings-group-title">
          {isConnected ? t('Session') : t('Release info')}
        </div>

        {/* Version row */}
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
            <span className="settings-label" style={{ flex: 1 }}>
              {isConnected
                ? (connectedVersion ? t('Helper v{version}', { version: connectedVersion }) : t('Helper connected'))
                : publishedVersion
                  ? t('GitHub release v{version}', { version: publishedVersion })
                  : t('Native Helper')}
            </span>
            <CapPill tone={isConnected ? (helperNeedsUpdate ? 'warn' : 'good') : 'neutral'}>
              {isConnected
                ? (versionKnown ? (expectedVersionInstalled ? t('Up to date') : t('Update available')) : t('Connected'))
                : (helperEnabled ? t('Waiting...') : t('Disabled'))}
            </CapPill>
          </div>

          {isConnected && publishedVersion && !publishedMatchesTarget && (
            <p className="settings-hint" style={{ margin: 0 }}>
              {t('GitHub publishes v{published}, app targets v{target}.', { published: publishedVersion, target: NATIVE_HELPER_VERSION })}
            </p>
          )}
        </div>

        {/* Capability pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 0' }}>
          {capabilities.map((cap) => (
            <CapPill key={cap.label} tone={cap.tone}>{cap.label}</CapPill>
          ))}
        </div>

        {/* Version pills */}
        {publishedVersion && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, paddingBottom: 6 }}>
            <CapPill tone={publishedMatchesTarget ? 'good' : 'warn'}>
              {t('Public GitHub: v{version}', { version: publishedVersion })}
            </CapPill>
            {!publishedMatchesTarget && (
              <CapPill tone="neutral">{t('App target: v{version}', { version: NATIVE_HELPER_VERSION })}</CapPill>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: 6, paddingTop: 4 }}>
          <a
            href={downloadLink}
            target="_blank"
            rel="noopener noreferrer"
            className="settings-button"
            style={{ textDecoration: 'none', textAlign: 'center' }}
          >
            {t('Open releases')}
          </a>
          <button
            className="settings-button"
            onClick={() => void checkConnection()}
            disabled={checking}
          >
            {checking ? t('Checking...') : t('Check connection')}
          </button>
        </div>
      </div>

      {/* Install guide */}
      <div className="settings-group">
        <button
          className="settings-row"
          onClick={() => setShowInstall((v) => !v)}
          style={{
            cursor: 'pointer',
            background: 'none',
            border: 'none',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
            width: '100%',
            padding: '4px 0',
          }}
        >
          <span className="settings-label">
            {platform === 'windows' ? t('How to install on Windows')
              : platform === 'mac' ? t('How to install on macOS')
                : platform === 'linux' ? t('How to install on Linux')
                  : t('How to install')}
          </span>
          <svg
            width="12" height="12" viewBox="0 0 12 12" fill="none"
            style={{ transform: showInstall ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }}
          >
            <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {showInstall && (
          <div style={{ padding: '6px 0' }}>
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {installInfo.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>

            {installInfo.command && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                <code style={{
                  flex: 1,
                  padding: '4px 8px',
                  background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 3,
                  fontSize: 10,
                  color: 'var(--text-primary)',
                  fontFamily: 'monospace',
                }}>
                  {installInfo.command}
                </code>
                <button
                  className="settings-button"
                  onClick={() => {
                    void navigator.clipboard.writeText(installInfo.command!);
                    setCopiedCmd(true);
                    setTimeout(() => setCopiedCmd(false), 1400);
                  }}
                  style={{ fontSize: 10, padding: '3px 8px' }}
                >
                  {copiedCmd ? t('Copied') : t('Copy')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
