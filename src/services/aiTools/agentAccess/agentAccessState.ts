// On/off state of agent access for this browser profile.
//
// It lives outside settingsStore and outside project data on purpose: opening a project, importing
// settings, a URL or a tool call can never switch it on. Only enableAgentAccess can, and it accepts
// nothing but an input event the browser itself raised for a real key or pointer action.
import { Logger } from '../../logger';

const log = Logger.create('AgentAccess');

export const AGENT_ACCESS_STORAGE_KEY = 'masterselects.agentAccess.enabled';

export interface AgentAccessSnapshot {
  enabled: boolean;
  /** False when the browser refused to store the choice: agent access then ends with the page. */
  persisted: boolean;
  callCount: number;
  lastTool: string | null;
}

/** The browser's own event for the click or key press that asks for agent access. */
export type AgentAccessGesture = Pick<Event, 'isTrusted'>;

function readStored(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(AGENT_ACCESS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStored(enabled: boolean): boolean {
  try {
    if (enabled) localStorage.setItem(AGENT_ACCESS_STORAGE_KEY, '1');
    else localStorage.removeItem(AGENT_ACCESS_STORAGE_KEY);
    return true;
  } catch (error) {
    log.warn('Agent access choice could not be stored; it lasts until this page closes', error);
    return false;
  }
}

const initiallyEnabled = readStored();
let snapshot: AgentAccessSnapshot = { enabled: initiallyEnabled, persisted: initiallyEnabled, callCount: 0, lastTool: null };
const listeners = new Set<() => void>();

function publish(next: AgentAccessSnapshot): void {
  snapshot = next;
  for (const listener of [...listeners]) listener();
}

export function getAgentAccessSnapshot(): AgentAccessSnapshot {
  return snapshot;
}

export function isAgentAccessEnabled(): boolean {
  return snapshot.enabled;
}

export function subscribeAgentAccess(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Switches agent access on. Refused unless `gesture` is a trusted browser event, so a script that
 * clicks the switch, or any code without a person at the keyboard, cannot open the door.
 */
export function enableAgentAccess(gesture: AgentAccessGesture): boolean {
  if (gesture?.isTrusted !== true) {
    log.warn('Agent access stays off: switching it on needs a real click or key press');
    return false;
  }
  if (snapshot.enabled) return true;
  const persisted = writeStored(true);
  log.info('Agent access switched on');
  publish({ enabled: true, persisted, callCount: 0, lastTool: null });
  return true;
}

export function disableAgentAccess(): void {
  writeStored(false);
  if (!snapshot.enabled) return;
  log.info('Agent access switched off', { calls: snapshot.callCount });
  publish({ enabled: false, persisted: false, callCount: snapshot.callCount, lastTool: snapshot.lastTool });
}

/** Counts a call for the indicator. */
export function noteAgentAccessCall(tool: string): void {
  if (!snapshot.enabled) return;
  publish({ ...snapshot, callCount: snapshot.callCount + 1, lastTool: tool });
}

// Another tab of this profile switched it: follow, so the profile has one answer and every open
// editor shows its indicator.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== AGENT_ACCESS_STORAGE_KEY && event.key !== null) return;
    const enabled = readStored();
    if (enabled === snapshot.enabled) return;
    publish(enabled
      ? { enabled: true, persisted: true, callCount: 0, lastTool: null }
      : { ...snapshot, enabled: false, persisted: false });
  });
}
