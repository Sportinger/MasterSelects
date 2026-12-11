import { useSyncExternalStore } from 'react';
import {
  disableAgentAccess,
  getAgentAccessSnapshot,
  subscribeAgentAccess,
} from '../../services/aiTools/agentAccess/agentAccessState';
import {
  disconnectAgentRelay,
  getAgentRelaySnapshot,
  subscribeAgentRelay,
} from '../../services/aiTools/agentAccess/relayConnector';
import './AgentAccessIndicator.css';
import { plural, t } from '../../i18n';

const countText = (count: number) => plural(count, '{count} call', '{count} calls');

/**
 * Stays on screen for as long as agent access is on. It cannot be dismissed on its own:
 * the only way to remove it is to close the access. While an agent is connected over the relay it
 * says so, flashes with every relay call and names the last tool.
 */
export function AgentAccessIndicator() {
  const access = useSyncExternalStore(subscribeAgentAccess, getAgentAccessSnapshot, getAgentAccessSnapshot);
  const relay = useSyncExternalStore(subscribeAgentRelay, getAgentRelaySnapshot, getAgentRelaySnapshot);
  if (!access.enabled) return null;
  const relayActive = relay.status === 'connected' || relay.status === 'reconnecting' || relay.status === 'connecting';
  return (
    <div
      className={`agent-access-indicator${relayActive ? ' is-relay' : ''}`}
      role="status"
      data-testid="agent-access-indicator"
      title={relayActive
        ? t('An agent connected over the relay can read and edit the open project of this tab.')
        : t('Scripts in this page can read and edit the open project through window.masterselects.agent.')}
    >
      {/* A new key restarts the flash on every relay call. */}
      <span key={relayActive ? relay.callCount : 'idle'} className={`agent-access-indicator-dot${relayActive && relay.callCount > 0 ? ' is-flashing' : ''}`} aria-hidden="true" />
      <span className="agent-access-indicator-text">
        {relayActive
          ? relay.status === 'connected' ? t('Agent connected') : t('Agent relay reconnecting')
          : t('Agent access is on')}
        {relayActive && relay.callCount > 0 && (
          <span className="agent-access-indicator-calls" data-testid="agent-relay-calls">
            {` · ${countText(relay.callCount)}${relay.lastTool ? ` · ${relay.lastTool}` : ''}`}
          </span>
        )}
        {!relayActive && access.callCount > 0 && <span className="agent-access-indicator-calls">{` · ${countText(access.callCount)}`}</span>}
      </span>
      {relayActive && (
        <button
          type="button"
          className="agent-access-indicator-button"
          data-testid="agent-relay-indicator-disconnect"
          onPointerUp={(event) => event.currentTarget.blur()}
          onClick={() => disconnectAgentRelay()}
        >
          {t('Disconnect')}
        </button>
      )}
      <button
        type="button"
        className="agent-access-indicator-button"
        data-testid="agent-access-close"
        onPointerUp={(event) => event.currentTarget.blur()}
        onClick={disableAgentAccess}
      >
        {t('Close')}
      </button>
    </div>
  );
}
