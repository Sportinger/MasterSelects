import { useState, useSyncExternalStore, type MouseEvent } from 'react';
import {
  connectAgentRelay,
  disconnectAgentRelay,
  getAgentRelaySnapshot,
  hideAgentRelayKey,
  subscribeAgentRelay,
} from '../../../services/aiTools/agentAccess/relayConnector';
import type { AgentRelayGrant } from '../../../services/aiTools/policy/agentRelayGrants';
import './AgentRelaySettings.css';
import { plural, t, getLanguage } from '../../../i18n';

const releasePointerFocus = (event: { currentTarget: HTMLElement }) => event.currentTarget.blur();

function CopyRow({ label, value, testId }: { label: string; value: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <div className="settings-row agent-relay-copy-row">
      <span className="settings-label">{label}</span>
      <code className="agent-relay-value" data-testid={testId}>{value}</code>
      <button type="button" className="settings-button" onClick={copy} onPointerUp={releasePointerFocus}>
        {copied ? t('Copied') : t('Copy')}
      </button>
    </div>
  );
}

function expiryText(expiresAt: number | null): string {
  if (expiresAt === null) return '';
  const time = new Date(expiresAt).toLocaleTimeString(getLanguage(), { hour: '2-digit', minute: '2-digit' });
  return ` ${t('The key ends at {time} at the latest.', { time })}`;
}

/** Connect an agent that is not in this browser: over the relay on masterselects.com, with a key. */
export function AgentRelaySettings() {
  const relay = useSyncExternalStore(subscribeAgentRelay, getAgentRelaySnapshot, getAgentRelaySnapshot);
  const [grants, setGrants] = useState<ReadonlySet<AgentRelayGrant>>(new Set());
  const active = relay.status === 'connecting' || relay.status === 'connected' || relay.status === 'reconnecting';

  const toggleGrant = (grant: AgentRelayGrant, on: boolean) => {
    const next = new Set(grants);
    if (on) next.add(grant); else next.delete(grant);
    setGrants(next);
  };
  // The browser's own click travels along: a script cannot connect an agent by clicking this.
  const connect = (event: MouseEvent<HTMLButtonElement>) => { void connectAgentRelay(event.nativeEvent, grants); };

  return (
    <div className="agent-relay-settings" data-testid="agent-relay-settings">
      <div className="settings-row">
        <span className="settings-label">{t('Connect an agent from anywhere')}</span>
        {active
          ? <button type="button" className="settings-button" data-testid="agent-relay-disconnect" onClick={() => disconnectAgentRelay()} onPointerUp={releasePointerFocus}>{t('Disconnect')}</button>
          : <button type="button" className="settings-button" data-testid="agent-relay-connect" onClick={connect} onPointerUp={releasePointerFocus}>{t('Connect agent')}</button>}
      </div>
      {!active && (
        <>
          <label className="settings-row">
            <span className="settings-label">{t('Also allow files on this computer (Native Helper)')}</span>
            <input type="checkbox" className="settings-checkbox" checked={grants.has('localFiles')}
              onChange={(event) => toggleGrant('localFiles', event.target.checked)} />
          </label>
          <label className="settings-row">
            <span className="settings-label">{t('Also allow project folders on this computer')}</span>
            <input type="checkbox" className="settings-checkbox" checked={grants.has('localProjects')}
              onChange={(event) => toggleGrant('localProjects', event.target.checked)} />
          </label>
          <label className="settings-row">
            <span className="settings-label">{t('Also allow logs and runtime diagnostics')}</span>
            <input type="checkbox" className="settings-checkbox" checked={grants.has('diagnosticLogs')}
              onChange={(event) => toggleGrant('diagnosticLogs', event.target.checked)} />
          </label>
        </>
      )}
      {relay.mcpUrl && <CopyRow label={t('MCP address')} value={relay.mcpUrl} testId="agent-relay-url" />}
      {relay.agentKey && (
        <>
          <CopyRow label={t('Agent key')} value={relay.agentKey} testId="agent-relay-key" />
          <CopyRow
            label={t('Claude Code')}
            value={`claude mcp add --transport http masterselects ${relay.mcpUrl ?? ''} --header "Authorization: Bearer ${relay.agentKey}"`}
            testId="agent-relay-snippet"
          />
          <div className="settings-row">
            <span className="settings-hint">{t('Shown once. Copy it now; the relay keeps only a fingerprint of it.')}</span>
            <button type="button" className="settings-button" onClick={hideAgentRelayKey} onPointerUp={releasePointerFocus}>{t('Hide key')}</button>
          </div>
        </>
      )}
      <p className="settings-hint" data-testid="agent-relay-status">
        {relay.status === 'connected' && `${plural(relay.callCount, 'Connected. {count} call so far.', 'Connected. {count} calls so far.')}${expiryText(relay.expiresAt)}`}
        {relay.status === 'connecting' && t('Connecting…')}
        {relay.status === 'reconnecting' && t('The connection dropped; reconnecting…')}
        {relay.message && ` ${t(relay.message)}`}
        {relay.status === 'idle' && !relay.message && t('An agent anywhere, also in the cloud, gets the editor tools of this tab with the key. Signed-in accounts only. Local files, project folders and logs stay closed unless you tick them. The key ends when you disconnect, close this tab, after 15 minutes without a call, or after 8 hours.')}
      </p>
    </div>
  );
}
