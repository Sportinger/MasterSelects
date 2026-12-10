/** The others' carets and selections in a text clip, laid out like the preview draws its text. */
import type { TextClipProperties } from '../../../types/text';
import type { OverlayPoint } from '../editModeOverlayMath';
import type { RemoteCaret } from '../../collab/sharedText/useRemoteTextCarets';
import { caretPolygon, layoutPreviewText, rangePolygons } from './textPreviewLayout';
import type { EditorGeometry, SelectionPolygon } from './textPreviewTypes';

export interface RemoteTextMark {
  id: string;
  name: string;
  color: string;
  selection: SelectionPolygon[];
  caret: string | null;
  /** Where the name stands: above the caret. */
  label: OverlayPoint | null;
}

export function buildRemoteTextMarks(
  geometry: EditorGeometry | null,
  textProperties: TextClipProperties | undefined,
  text: string,
  carets: readonly RemoteCaret[],
): RemoteTextMark[] {
  if (!geometry || !textProperties || !carets.length) return [];
  const layout = layoutPreviewText(geometry, textProperties, text);
  if (!layout) return [];
  return carets.map(caret => {
    const head = caretPolygon(layout, caret.head);
    return {
      id: caret.id,
      name: caret.name,
      color: caret.color,
      selection: rangePolygons(layout, Math.min(caret.anchor, caret.head), Math.max(caret.anchor, caret.head), caret.id),
      caret: head?.points ?? null,
      label: head?.top ?? null,
    };
  });
}
