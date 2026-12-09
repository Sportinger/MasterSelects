// What the person allowed for the current agent relay connection, beyond the door's surface.
//
// In memory only: it belongs to one connection, starts empty with every new one, and is never stored,
// so a reload or a leaked key cannot widen it.

export type AgentRelayGrant = 'localFiles' | 'localProjects' | 'diagnosticLogs';

let grants: ReadonlySet<AgentRelayGrant> = new Set();

export function getAgentRelayGrants(): ReadonlySet<AgentRelayGrant> {
  return grants;
}

export function setAgentRelayGrants(next: Iterable<AgentRelayGrant>): void {
  grants = new Set(next);
}

export function clearAgentRelayGrants(): void {
  grants = new Set();
}
