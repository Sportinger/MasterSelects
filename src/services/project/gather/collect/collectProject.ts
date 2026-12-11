// "Gather project files → Collect into project folder" for the open project: prepare the overview,
// ask for removal access from the confirm click, run (or continue) the collect and keep its log.

import { projectFileService } from '../../ProjectFileService';
import type { RepositorySession } from '../../repository/RepositorySession';
import type { GatherSourceScan } from '../gatherSources';
import { planCollect, type CollectMode, type CollectPlan, type CollectStructure } from './collectPlan';
import { collectLogLines, isUnfinished, runCollect, type CollectJournal, type CollectProgress, type CollectResult } from './collectRun';
import { projectFolderJournal, projectFolderTarget, requestRemovalAccess } from './collectFileAccess';
import { collectSourceItems, forgetSourceHandles, parseSourceKey, rememberSourceHandles } from './collectSources';
import { collectUnavailableReason, editorCollectPorts, physicalProjectPath, removalAccessHandles } from './collectEditorPorts';
import { PROJECT_FOLDERS } from '../../core/constants';
import { Logger } from '../../../logger';
import { t } from '../../../../i18n';

const log = Logger.create('GatherCollect');

/** The journal of the current or last run; dated logs sit beside it. */
export const COLLECT_LOG_FOLDER = 'Gather Logs';
export const COLLECT_JOURNAL_PATH = `${COLLECT_LOG_FOLDER}/collect-run.json`;

export interface CollectChoices { structure: CollectStructure; rename: boolean; mode: CollectMode; includeProjectFiles: boolean; }
export type CollectPreparation =
  | { kind: 'unavailable'; reason: string }
  | { kind: 'unfinished'; journal: CollectJournal; accessHandles: FileSystemHandle[] }
  | { kind: 'plan'; plan: CollectPlan; accessHandles: FileSystemHandle[] };

function projectRoot(): FileSystemDirectoryHandle | null {
  const handle = projectFileService.getProjectHandle();
  return handle?.kind === 'directory' ? handle : null;
}

/** Every file already in the media folder, as project paths ("Raw/…"), so new names never overwrite one. */
async function existingMediaPaths(root: FileSystemDirectoryHandle): Promise<Set<string>> {
  const paths = new Set<string>();
  const physicalRaw = physicalProjectPath(root, PROJECT_FOLDERS.RAW);
  let directory: FileSystemDirectoryHandle;
  try { directory = await physicalRaw.split('/').reduce<Promise<FileSystemDirectoryHandle>>(async (parent, name) => (await parent).getDirectoryHandle(name), Promise.resolve(root)); }
  catch { return paths; }
  // The run itself also refuses to write over a file it finds at a target; this list only picks free names up front.
  const walk = async (folder: FileSystemDirectoryHandle, prefix: string, depth: number): Promise<void> => {
    if (depth > 12 || paths.size > 200_000) return;
    for await (const [name, handle] of (folder as FileSystemDirectoryHandle & { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (handle.kind === 'file') paths.add(`${prefix}/${name}`);
      else await walk(handle as FileSystemDirectoryHandle, `${prefix}/${name}`, depth + 1);
    }
  };
  await walk(directory, PROJECT_FOLDERS.RAW, 0).catch(error => log.warn('The media folder could not be listed completely', error));
  return paths;
}

/** Media whose source is reached through a picked file's own handle (source key "handle:<media id>"). */
function handleSourceIds(entries: readonly { sourceKey: string | null }[]): string[] {
  return entries.flatMap(entry => {
    const key = parseSourceKey(entry.sourceKey);
    return key?.kind === 'handle' ? [key.mediaId] : [];
  });
}

export async function prepareCollect(session: RepositorySession | null, scan: GatherSourceScan, choices: CollectChoices): Promise<CollectPreparation> {
  const root = projectRoot();
  const reason = await collectUnavailableReason(session, root);
  if (reason || !root) return { kind: 'unavailable', reason: reason ?? t('No project folder.') };
  const previous = await projectFolderJournal(root, COLLECT_JOURNAL_PATH).read();
  if (isUnfinished(previous)) return { kind: 'unfinished', journal: previous, accessHandles: await removalAccessHandles(previous.entries) };
  const items = await collectSourceItems(scan, root);
  const plan = planCollect(items, { ...choices, mediaFolder: PROJECT_FOLDERS.RAW, existingPaths: await existingMediaPaths(root) });
  await rememberSourceHandles(handleSourceIds(plan.entries));
  return { kind: 'plan', plan, accessHandles: await removalAccessHandles(plan.entries) };
}

/** From the confirm click: readwrite access for every source folder or file that is to be removed. */
export function requestCollectAccess(handles: readonly FileSystemHandle[]): Promise<FileSystemHandle[]> {
  return requestRemovalAccess(handles);
}

/** Runs a new plan, or continues the unfinished run when `plan` is null; writes a dated log at the end. */
export async function startCollect(session: RepositorySession, plan: CollectPlan | null,
  options: { signal?: AbortSignal; onProgress?: (progress: CollectProgress) => void } = {}): Promise<CollectResult> {
  const root = projectRoot();
  const reason = await collectUnavailableReason(session, root);
  if (reason || !root) throw new Error(reason ?? t('No project folder.'));
  const store = projectFolderJournal(root, COLLECT_JOURNAL_PATH);
  const result = await runCollect(plan, store, editorCollectPorts({ session, root }), options);
  await keepLog(root, result.journal).catch(error => log.warn('The collect log could not be written', error));
  if (result.journal.phase === 'done') await forgetSourceHandles(handleSourceIds(result.journal.entries));
  log.info('Collect finished', { moved: result.moved.length, copied: result.copied.length, failed: result.failed.length, resumed: result.resumed });
  return result;
}

/** A dated copy of the finished journal and a plain-text list "from → to", to look up and restore by hand. */
async function keepLog(root: FileSystemDirectoryHandle, journal: CollectJournal): Promise<string> {
  const stamp = journal.updatedAt.replace(/[:.]/g, '-').replace('T', ' ').slice(0, 19);
  const base = `${COLLECT_LOG_FOLDER}/collect ${stamp}`;
  const target = projectFolderTarget(root);
  const json = new TextEncoder().encode(JSON.stringify(journal, null, 2));
  const text = new TextEncoder().encode(collectLogLines(journal).join('\n') + '\n');
  await target.writeTarget(`${base}.json`, (async function* () { yield json; })());
  await target.writeTarget(`${base}.txt`, (async function* () { yield text; })());
  return `${base}.txt`;
}
