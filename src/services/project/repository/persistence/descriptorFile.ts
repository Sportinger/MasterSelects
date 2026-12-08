import { RepositoryError, type RepositoryBackend, type RepositoryDescriptor } from '../contracts';
import { canonicalBytes, hashBytes, parseJson } from '../segments/canonical';
import { readCommit } from './publication';

export const DESCRIPTOR_PATH = 'project.msrepo.json';
/** Write-once copies of a descriptor, each stored and checked before the descriptor itself is replaced. */
const COPIES = '.masterselects/transport/descriptor/', MAX_BYTES = 64 * 1024;
interface DescriptorCopy { descriptor: RepositoryDescriptor; hash: string }
type Reader = Pick<RepositoryBackend, 'stat' | 'read' | 'list'>;

async function readWhole(backend: Reader, path: string, signal?: AbortSignal): Promise<Uint8Array | null> {
  const stat = await backend.stat(path);
  if (!stat) return null;
  if (stat.length > MAX_BYTES) throw new RepositoryError('corrupt', 'Repository descriptor exceeds size limit');
  return stat.length ? backend.read(path, 0, stat.length, signal) : new Uint8Array();
}
async function paths(backend: Reader, prefix: string, signal?: AbortSignal): Promise<string[]> {
  const found: string[] = []; let cursor: string | undefined;
  do { const page = await backend.list(prefix, cursor, 128, signal); found.push(...page.paths); cursor = page.nextCursor ?? undefined; } while (cursor);
  return found;
}
/** The project the saved history belongs to; null when there is no readable commit or they disagree. */
async function historyOwner(backend: Reader, signal?: AbortSignal): Promise<string | null> {
  const owners = new Set<string>();
  for (const path of await paths(backend, '.masterselects/commits/', signal)) {
    try { owners.add((await readCommit(backend as RepositoryBackend, path, signal)).commit.repositoryId); }
    catch (error) { if (!(error instanceof RepositoryError) || error.code !== 'corrupt') throw error; }
  }
  return owners.size === 1 ? [...owners][0]! : null;
}
/** An intact copy that belongs to the history in this folder. A foreign or damaged one is never used. */
async function readCopy(backend: Reader, signal?: AbortSignal): Promise<RepositoryDescriptor | null> {
  const valid: RepositoryDescriptor[] = [];
  for (const path of await paths(backend, COPIES, signal)) {
    const bytes = await readWhole(backend, path, signal);
    let copy: DescriptorCopy;
    try { copy = parseJson<DescriptorCopy>(bytes ?? new Uint8Array()); } catch { continue; } // an interrupted copy
    if (copy.descriptor?.format === 'masterselects-repository' && await hashBytes(canonicalBytes(copy.descriptor)) === copy.hash) valid.push(copy.descriptor);
  }
  if (!valid.length) return null;
  const owner = await historyOwner(backend, signal), own = valid.filter(descriptor => descriptor.repositoryId === owner);
  if (new Set(own.map(descriptor => descriptor.lineageId)).size !== 1) return null;
  return own.toSorted((a, b) => b.requiredReaderCapabilities.length - a.requiredReaderCapabilities.length)[0]!;
}

/** Reads the descriptor. `damaged`: the file is missing, empty or cut off, and a checked copy stands in for it. */
export async function readDescriptor(backend: Reader, signal?: AbortSignal): Promise<{ descriptor: RepositoryDescriptor; damaged: boolean } | null> {
  const bytes = await readWhole(backend, DESCRIPTOR_PATH, signal);
  let failure: unknown = null;
  if (bytes) { try { return { descriptor: parseJson<RepositoryDescriptor>(bytes), damaged: false }; } catch (error) { failure = error; } }
  const copy = await readCopy(backend, signal);
  if (copy) return { descriptor: copy, damaged: true };
  if (failure) throw failure;
  return null;
}
/** Whether a folder holds a repository, also when only the copy of its descriptor is left. */
export async function hasDescriptor(backend: Reader): Promise<boolean> {
  return !!await backend.stat(DESCRIPTOR_PATH) || (await paths(backend, COPIES)).length > 0;
}
export async function replaceDescriptor(backend: RepositoryBackend, descriptor: RepositoryDescriptor, signal?: AbortSignal): Promise<void> {
  await backend.replaceViewSlot(DESCRIPTOR_PATH, (async function* () { yield canonicalBytes(descriptor); })(), signal);
}
/**
 * Adds a required capability, under the writer lock. Not every folder provider swaps a file in one go, so a checked
 * copy of the new descriptor is stored first: whatever an interruption leaves behind, the project opens again.
 */
export async function requireCapability(backend: RepositoryBackend, capability: string, signal?: AbortSignal): Promise<void> {
  const current = await readDescriptor(backend, signal);
  if (!current) throw new RepositoryError('missing', 'Repository descriptor is missing');
  const { descriptor } = current;
  if (descriptor.requiredReaderCapabilities.includes(capability)) { if (current.damaged) await replaceDescriptor(backend, descriptor, signal); return; }
  const next: RepositoryDescriptor = { ...descriptor, requiredReaderCapabilities: [...descriptor.requiredReaderCapabilities, capability] };
  const bytes = canonicalBytes({ descriptor: next, hash: await hashBytes(canonicalBytes(next)) } satisfies DescriptorCopy), path = `${COPIES}${crypto.randomUUID()}.json`;
  await backend.writeNew(path, (async function* () { yield bytes; })(), signal);
  // Without a readable commit the copy could not be matched to its project later.
  if ((await readCopy(backend, signal))?.repositoryId !== next.repositoryId) throw new RepositoryError('io', 'The project file could not be updated safely. Nothing was changed.');
  await replaceDescriptor(backend, next, signal);
}
