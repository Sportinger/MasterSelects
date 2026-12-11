import { useMediaStore } from '../../stores/mediaStore';
import type { SourceAnnotation } from '../../types/sourceAnnotation';
import { runEditorAction } from './repository/transaction/editorMutationRuntime';
import { msg } from '../../i18n';

/** Replaces the annotations of a media file as one editor action: one Undo step per edit in the Annotations panel. */
export function setSourceAnnotations(mediaFileId: string, annotations: SourceAnnotation[]): void {
  runEditorAction('media', msg('Edit annotations'), () => useMediaStore.setState(state => ({
    files: state.files.map(file => (file.id === mediaFileId ? { ...file, sourceAnnotations: annotations } : file)),
  })));
}
