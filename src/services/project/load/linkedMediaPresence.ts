import { fileSystemService } from '../../fileSystemService';
import { projectDB } from '../../projectDB';
import { getStoredProjectFileHandle } from '../mediaSourceResolver';
import { readProjectMediaSourceFile } from '../mediaSourceRoots';
import type { ProjectMediaFile } from '../types';

async function readable(handle: FileSystemHandle | null | undefined): Promise<boolean> {
  if (handle?.kind !== 'file') return false;
  try {
    // getFile returns a snapshot with size and mtime. Never read or decode the bytes here.
    return (await (handle as FileSystemFileHandle).getFile()).size > 0;
  } catch {
    return false;
  }
}

/** Check saved locations only. A replacement found by name still needs normal relink validation. */
export async function hasLinkedMediaLocation(item: ProjectMediaFile, rawNames: ReadonlySet<string>): Promise<boolean> {
  if (item.projectPath && rawNames.has(item.projectPath.replace(/^Raw\//, ''))) return true;
  if (await readable(await getStoredProjectFileHandle(item.id))) return true;
  const handle = fileSystemService.getFileHandle(item.id)
    ?? await projectDB.getStoredHandle('media_' + item.id).catch(() => null);
  if (await readable(handle)) return true;
  if (!item.sourceRootId) return false;
  const restored = await readProjectMediaSourceFile(item.sourceRootId, item.sourceRelativePath ?? item.sourcePath);
  return Boolean(restored?.file.size);
}
