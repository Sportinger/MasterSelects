import { useSyncExternalStore } from 'react';
import {
  disableAgentAccess,
  getAgentAccessSnapshot,
  subscribeAgentAccess,
} from '../../services/aiTools/agentAccess/agentAccessState';
import './AgentAccessIndicator.css';

/**
 * Stays on screen for as long as agent access is on. It cannot be dismissed on its own:
 * the only way to remove it is to close the access.
 */
export function AgentAccessIndicator() {
  const access = useSyncExternalStore(subscribeAgentAccess, getAgentAccessSnapshot, getAgentAccessSnapshot);
  if (!access.enabled) return null;
  const calls = access.callCount === 1 ? '1 call' : `${access.callCount} calls`;
  return (
    <div
      className="agent-access-indicator"
      role="status"
      data-testid="agent-access-indicator"
      title="Scripts in this page can read and edit the open project through window.masterselects.agent."
    >
      <span className="agent-access-indicator-dot" aria-hidden="true" />
      <span className="agent-access-indicator-text">
        Agent access is on
        {access.callCount > 0 && <span className="agent-access-indicator-calls">{` · ${calls}`}</span>}
      </span>
      <button
        type="button"
        className="agent-access-indicator-button"
        data-testid="agent-access-close"
        onPointerUp={(event) => event.currentTarget.blur()}
        onClick={disableAgentAccess}
      >
        Close
      </button>
    </div>
  );
}
