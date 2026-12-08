import { useSyncExternalStore } from 'react';
import type { RepositorySession } from '../../../services/project/repository/RepositorySession';
import {
  getRepositoryLifecycleState,
  subscribeRepositoryLifecycle,
} from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';

let settledSession: RepositorySession | null = null;

/** The open project's storage session; keeps the previous one until a project switch is complete. */
function readSettledSession(): RepositorySession | null {
  const state = getRepositoryLifecycleState();
  if (!state.switching) settledSession = state.session;
  return settledSession;
}

/** Changes once per completed project switch, when the new project accepts edits. */
export function useTutorialProjectEpoch(): RepositorySession | null {
  return useSyncExternalStore(subscribeRepositoryLifecycle, readSettledSession);
}
