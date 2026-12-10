import { useEffect, useState, useSyncExternalStore } from 'react';
import { isBrowserStorageFallbackActive } from '../../../services/project/core/browserStorageRoot';
import { projectParentsVersion, subscribeProjectParents } from '../../../services/project/core/projectParents';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/activeRepositorySession';
import type { RepositoryLocation } from '../../../services/project/repository/storageWorkerProtocol';
import { enteredPathKeyOf, enteredPathsVersion, readEnteredPath, subscribeEnteredPaths } from '../../../services/project/enteredProjectPath';
import { learnProjectPath, onHelperConnected } from '../../../services/project/projectPathFromHelper';
import { projectPlaceOf, readParentSegments, type ParentLevels, type ProjectPlace } from '../../../services/project/saveLocations';

const POLL_MS = 1000;

function sameLocation(a: RepositoryLocation | null, b: RepositoryLocation | null): boolean {
  if (!a || !b) return a === b;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'fsa' && b.kind === 'fsa') return a.handle === b.handle;
  return 'path' in a && 'path' in b && a.path === b.path;
}

/** The open project's repository location, checked once a second. */
export function useProjectLocation(): RepositoryLocation | null {
  const [location, setLocation] = useState<RepositoryLocation | null>(() => getActiveRepositorySession()?.location ?? null);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = getActiveRepositorySession()?.location ?? null;
      setLocation((previous) => (sameLocation(previous, next) ? previous : next));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, []);
  return location;
}

/** Where the open project's own files are, with as many folder levels as the browser or the helper confirm. */
export function useProjectPlace(): ProjectPlace | null {
  const location = useProjectLocation();
  // A parent folder chosen or forgotten anywhere reads the levels again.
  const parentsVersion = useSyncExternalStore(subscribeProjectParents, projectParentsVersion, projectParentsVersion);
  const [parent, setParent] = useState<{ handle: FileSystemDirectoryHandle; levels: ParentLevels | null } | null>(null);
  // A path entered or removed anywhere shows at once.
  useSyncExternalStore(subscribeEnteredPaths, enteredPathsVersion, enteredPathsVersion);
  const [helperPath, setHelperPath] = useState<{ handle: FileSystemDirectoryHandle; path: string | null } | null>(null);

  useEffect(() => {
    if (location?.kind !== 'fsa') return undefined;
    let current = true;
    const handle = location.handle;
    void readParentSegments(handle).then((levels) => {
      if (current) setParent({ handle, levels });
    });
    return () => {
      current = false;
    };
  }, [location, parentsVersion]);

  // The real path from the helper, when it runs on this computer (learned once per opening, kept in this browser).
  useEffect(() => {
    const session = getActiveRepositorySession();
    if (location?.kind !== 'fsa' || session?.location !== location) return undefined;
    let current = true;
    const handle = location.handle;
    const ask = () => void learnProjectPath(session).then((path) => {
      if (current) setHelperPath({ handle, path });
    });
    ask();
    // The helper often connects after the project opened: ask again once it is there.
    const stop = onHelperConnected(ask);
    return () => {
      current = false;
      stop();
    };
  }, [location]);

  if (!location) return null;
  const session = getActiveRepositorySession();
  const enteredKey = location.kind === 'fsa' && session?.location === location ? enteredPathKeyOf(session) : null;
  return projectPlaceOf(location, {
    enteredPath: enteredKey ? readEnteredPath(enteredKey) : null,
    parent: location.kind === 'fsa' && parent?.handle === location.handle ? parent.levels : null,
    helperPath: location.kind === 'fsa' && helperPath?.handle === location.handle ? helperPath.path : null,
    temporary: location.kind === 'opfs' && isBrowserStorageFallbackActive(),
  });
}
