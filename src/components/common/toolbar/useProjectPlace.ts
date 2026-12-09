import { useEffect, useState } from 'react';
import { isBrowserStorageFallbackActive } from '../../../services/project/core/browserStorageRoot';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/activeRepositorySession';
import type { RepositoryLocation } from '../../../services/project/repository/storageWorkerProtocol';
import { projectPlaceOf, readParentSegments, type ProjectPlace } from '../../../services/project/saveLocations';

const POLL_MS = 1000;

function sameLocation(a: RepositoryLocation | null, b: RepositoryLocation | null): boolean {
  if (!a || !b) return a === b;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'fsa' && b.kind === 'fsa') return a.handle === b.handle;
  return 'path' in a && 'path' in b && a.path === b.path;
}

/** Where the open project's own files are, with as many folder levels as the browser or the helper confirm. */
export function useProjectPlace(): ProjectPlace | null {
  const [location, setLocation] = useState<RepositoryLocation | null>(() => getActiveRepositorySession()?.location ?? null);
  const [parentSegments, setParentSegments] = useState<string[] | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = getActiveRepositorySession()?.location ?? null;
      setLocation((previous) => (sameLocation(previous, next) ? previous : next));
    }, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (location?.kind !== 'fsa') return undefined;
    let current = true;
    void readParentSegments(location.handle).then((segments) => {
      if (current) setParentSegments(segments);
    });
    return () => {
      current = false;
      setParentSegments(null);
    };
  }, [location]);

  if (!location) return null;
  return projectPlaceOf(location, {
    parentSegments: location.kind === 'fsa' ? parentSegments : null,
    temporary: location.kind === 'opfs' && isBrowserStorageFallbackActive(),
  });
}
