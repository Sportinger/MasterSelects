import type { RecordReference, RepositoryRecord, RevisionPayload } from '../contracts';

/**
 * "Open previous version" (error screen): this device opens a project some revisions before the
 * newest one, without deleting anything newer. The mark lives in this browser only.
 */
export interface PreviousVersionPin {
  /** The newest revision when the first step back was asked for. */
  latest: string;
  latestReference: RecordReference;
  /** Revisions back from `latest`; 0 asks to return to it. */
  steps: number;
}

/** Where opening a pinned project lands. */
export interface ResolvedPreviousVersion {
  revisionId: string;
  reference: RecordReference;
  /** Parent to child along the way back, so Redo leads to the newer revisions again. */
  redo: Record<string, string>;
}

const STORAGE_KEY = 'ms.repository.previous-version';

function readAll(): Record<string, PreviousVersionPin> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, PreviousVersionPin>) : {};
  } catch {
    return {};
  }
}

function isPin(value: unknown): value is PreviousVersionPin {
  const pin = value as PreviousVersionPin | null;
  return (
    !!pin &&
    typeof pin.latest === 'string' &&
    !!pin.latestReference &&
    typeof pin.latestReference.hash === 'string' &&
    Number.isSafeInteger(pin.steps) &&
    pin.steps >= 0
  );
}

export function readPreviousVersionPin(repositoryId: string): PreviousVersionPin | null {
  if (typeof localStorage === 'undefined') return null;
  const pin = readAll()[repositoryId];
  return isPin(pin) ? pin : null;
}

export function writePreviousVersionPin(repositoryId: string, pin: PreviousVersionPin | null): void {
  if (typeof localStorage === 'undefined') return;
  const all = readAll();
  if (pin) all[repositoryId] = pin;
  else delete all[repositoryId];
  if (Object.keys(all).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  else localStorage.removeItem(STORAGE_KEY);
}

/** Walks `pin.steps` parents back from the pinned newest revision; null when the history is not that long. */
export async function resolvePreviousVersion(
  pin: PreviousVersionPin,
  read: (reference: RecordReference) => Promise<RepositoryRecord>,
): Promise<ResolvedPreviousVersion | null> {
  let revisionId = pin.latest;
  let reference = pin.latestReference;
  const redo: Record<string, string> = {};
  for (let step = 0; step < pin.steps; step++) {
    const record = await read(reference);
    const revision = record.payload as unknown as RevisionPayload;
    if (record.kind !== 'revision' || revision.revisionId !== revisionId) return null;
    if (!revision.parent || !revision.parentRevisionId) return null;
    redo[revision.parentRevisionId] = revision.revisionId;
    revisionId = revision.parentRevisionId;
    reference = revision.parent;
  }
  return { revisionId, reference, redo };
}
