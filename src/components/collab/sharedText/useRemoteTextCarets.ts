/** Which text fields are typed in together right now, and where the others' carets are in them. */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { OperationPath } from '../../../collab/protocol';
import { CLIP_TEXT_PATH } from '../../../collab/text/sharedText';
import { entityKey } from '../../../services/project/repository/domains/jsonBoundary';
import { resolveTextCaret, sharedTextPlace, type TextPlace } from '../../../services/collab/text/collabText';
import { useCollabStore } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { usePresenceStore, type PresencePerson } from '../../../stores/presenceStore';
import { useTimelineStore } from '../../../stores/timeline';
import type { TimelineClip } from '../../../types/timeline';

/** A text of a clip in the open composition (`path`: a module constant), when it is typed in together; else null. */
export function useClipTextPlace(clipId: string | null | undefined, path: OperationPath = CLIP_TEXT_PATH): TextPlace | null {
  const together = useCollabStore(state => state.together),
    composition = useMediaStore(state => state.activeCompositionId);
  return useMemo(
    () => (together && composition && clipId ? sharedTextPlace(entityKey('clip', composition, clipId), path) : null),
    [together, composition, clipId, path],
  );
}

/** Another person's caret (`anchor` = `head`) or selection, in positions of the text shown here. */
export interface RemoteCaret {
  id: string;
  name: string;
  color: string;
  anchor: number;
  head: number;
}
const samePath = (a: OperationPath, b: OperationPath): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The carets of the others in `place`; `text` is the text this field shows (positions are clamped to it). */
export function remoteCaretsIn(people: readonly PresencePerson[], place: TextPlace, text: string): RemoteCaret[] {
  return people.flatMap(person => {
    const cursor = person.state.text;
    if (person.agent || !cursor || cursor.entity !== place.entity || !samePath(cursor.path, place.path)) return [];
    const at = resolveTextCaret(cursor);
    if (!at) return [];
    const clamp = (index: number) => Math.max(0, Math.min(text.length, index));
    return [{ id: person.id, name: person.name, color: person.color, anchor: clamp(at.anchor), head: clamp(at.head) }];
  });
}

/** Others' carets and selections in a shared text field, following their presence and the text. */
export function useRemoteTextCarets(place: TextPlace | null, text: string): RemoteCaret[] {
  const people = usePresenceStore(state => state.people),
    quiet = usePresenceStore(state => state.quiet);
  return useMemo(() => (place && !quiet ? remoteCaretsIn(people, place, text) : []), [people, quiet, place, text]);
}

/** In a shared project whose room still lets the text typed last win, although this editor could merge typing. */
export function useLaterTextWins(): boolean {
  return useCollabStore(state => state.together && !state.typingTogether && state.features.includes('text'));
}

/**
 * Reads the stored text of a clip at the moment of the call: others' typing may have arrived since the last render.
 * Follows the clips by subscription, so the field does not render again for every change of another clip.
 */
export function useClipTextReader(field: 'textProperties' | 'text3DProperties'): (clipId: string) => string | undefined {
  const clips = useRef<readonly TimelineClip[]>([]);
  useEffect(
    () => useTimelineStore.subscribe(state => state.clips, next => { clips.current = next; }, { fireImmediately: true }),
    [],
  );
  return useCallback((clipId: string) => clips.current.find(clip => clip.id === clipId)?.[field]?.text, [field]);
}
