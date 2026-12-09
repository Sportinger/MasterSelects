import type { RepositorySession } from '../RepositorySession';

/**
 * The open project's repository session and folder, readable without loading the editor lifecycle
 * (`editorRepositoryLifecycle.ts` reaches most of the app). The lifecycle registers itself when it loads;
 * before that no project can be open, so both answer null.
 */
export interface ActiveRepositorySource {
  session(): RepositorySession | null;
  directory(): FileSystemDirectoryHandle | null;
}

let source: ActiveRepositorySource | null = null;

export function registerActiveRepositorySource(next: ActiveRepositorySource): void {
  source = next;
}
export function getActiveRepositorySession(): RepositorySession | null {
  return source?.session() ?? null;
}
export function getActiveRepositoryDirectory(): FileSystemDirectoryHandle | null {
  return source?.directory() ?? null;
}
