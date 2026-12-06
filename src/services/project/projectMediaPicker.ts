import { getEditorRepositorySession } from './repository/transaction/editorMutationRuntime';
import { projectMediaPickerId } from './pickerMemory';

export interface ProjectMediaPickerContext {
  /** Picker id of the open project's media relinks (see pickerMemory). */
  id: string;
  /** The open project's own folder, a start for a project whose media were never relinked here. */
  projectFolder: FileSystemDirectoryHandle | null;
}

/** Media pickers belong to the open project, so another project's last folder never shows up. */
export function getProjectMediaPickerContext(): ProjectMediaPickerContext {
  const session = getEditorRepositorySession();
  const location = session?.location;
  return {
    id: projectMediaPickerId(session?.descriptor),
    projectFolder: location?.kind === 'fsa' ? location.handle : null,
  };
}
