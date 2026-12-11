import { useSyncExternalStore, type ChangeEvent } from 'react';
import {
  disableAgentAccess,
  enableAgentAccess,
  getAgentAccessSnapshot,
  subscribeAgentAccess,
} from '../../../services/aiTools/agentAccess/agentAccessState';
import { AgentRelaySettings } from './AgentRelaySettings';
import { t } from '../../../i18n';

export function AgentAccessSettings() {
  const access = useSyncExternalStore(subscribeAgentAccess, getAgentAccessSnapshot, getAgentAccessSnapshot);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    // The browser's own click or key event travels along: a click made by a script does not switch it on.
    if (event.target.checked) enableAgentAccess(event.nativeEvent);
    else disableAgentAccess();
  };

  return (
    <div className="settings-group">
      <div className="settings-group-title">{t('Agent access')}</div>
      <label className="settings-row">
        <span className="settings-label">{t('Let agents use the editor tools in this browser')}</span>
        <input
          checked={access.enabled}
          className="settings-checkbox"
          data-testid="agent-access-switch"
          onChange={handleChange}
          type="checkbox"
        />
      </label>
      <p className="settings-hint">
        For a coding agent that controls this browser: it reads and edits the open project through
        window.masterselects.agent. While this is on, every script in this page, browser extensions
        included, can do the same, and a marker stays on screen. Tools that spend credits, reach your
        account or sharing, or send data to other services stay closed; files by path are read only
        through the Native Helper. Off by default; the choice is kept for this browser profile.
        {access.enabled && !access.persisted ? ' This browser does not store it, so it ends when the page reloads.' : ''}
      </p>
      {access.enabled && <AgentRelaySettings />}
    </div>
  );
}
