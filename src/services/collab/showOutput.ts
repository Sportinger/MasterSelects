import { hasCollabFeature, useCollabStore } from '../../stores/collabStore';
import { useMediaStore } from '../../stores/mediaStore';
import { usePresenceStore, type PresenceState, type ShowCue } from '../../stores/presenceStore';
import { useTimelineStore } from '../../stores/timeline';
import { getPlayheadPosition } from '../layerBuilder';
import { jumpPlayhead } from '../layerBuilder/jumpPlayhead';
import { Logger } from '../logger';
import { isStandIn } from '../mediaRuntime/remoteFile';
import { mediaNeedsRelink } from '../project/relinkMedia';
import { getActiveProject } from './editorCollab';
import { usedMedia } from './stage/usedMedia';

const log = Logger.create('ShowOutput');
const KEY = 'masterselects-show-output',
  SAVE_MS = 500;
interface Saved {
  repositoryId: string;
  compositionId: string | null;
  time: number;
  playing: boolean;
  at: number;
  cue: number;
}

let applied = 0,
  ownCue: ShowCue | null = null,
  savedAt = 0,
  checked = '',
  queue = Promise.resolve();
const now = (): number => getPlayheadPosition(useTimelineStore.getState().playheadPosition);
const repository = (): string | null => getActiveProject()?.session.coordinator.repositoryId ?? null;
function read(): Saved | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null;
  } catch {
    return null;
  }
}

/** This computer plays what the others start; its own window takes no part until it is switched off. */
export function setShowOutput(on: boolean): void {
  if (on && !hasCollabFeature('show')) return;
  if (on) applied = latest();
  else {
    sessionStorage.removeItem(KEY);
    checked = repository() ?? '';
  }
  usePresenceStore.setState({ output: on });
  savedAt = 0;
}
/** Guests who only watch or comment cannot run the show. */
function mayOperate(memberId: string): boolean {
  const { member, room } = useCollabStore.getState(),
    role = room?.members.find(item => item.memberId === memberId)?.role;
  return memberId === (member?.memberId ?? 'local') || role === 'edit' || role === 'manage';
}
const latest = (): number =>
  Math.max(
    applied,
    ownCue?.number ?? 0,
    ...usePresenceStore.getState().people.map(({ state }) => Math.max(state.cue?.number ?? 0, state.output?.cue ?? 0)),
  );
/** Tells every output computer what to do. The newest cue counts, whoever gave it. */
export function giveCue(action: 'go' | 'show' | 'pause'): void {
  if (!hasCollabFeature('show')) return;
  ownCue = { number: latest() + 1, action, compositionId: useMediaStore.getState().activeCompositionId, time: now() };
}

function play(cue: Omit<ShowCue, 'number'>): void {
  queue = queue
    .then(async () => {
      if (cue.action === 'pause') {
        useTimelineStore.getState().pause();
        return;
      }
      const media = useMediaStore.getState();
      if (
        cue.compositionId &&
        cue.compositionId !== media.activeCompositionId &&
        media.compositions.some(item => item.id === cue.compositionId)
      )
        await media.openCompositionTab(cue.compositionId);
      if (cue.action === 'show') useTimelineStore.getState().pause();
      jumpPlayhead(cue.time);
      if (cue.action === 'go' && !useTimelineStore.getState().isPlaying) await useTimelineStore.getState().play();
    })
    .catch(error => log.error('A cue could not be played', error));
}
/** Called with every presence tick. The state for the others. */
export function tickShowOutput(): Pick<PresenceState, 'cue' | 'output'> {
  if (!hasCollabFeature('show')) return {};
  const id = repository(),
    { people } = usePresenceStore.getState(),
    cue = ownCue ? { cue: ownCue } : {};
  if (id && checked !== id) {
    // A reloaded output computer goes on where the show is by now.
    checked = id;
    const saved = read();
    if (saved?.repositoryId === id) {
      applied = saved.cue;
      usePresenceStore.setState({ output: true });
      play({
        action: saved.playing ? 'go' : 'show',
        compositionId: saved.compositionId,
        time: saved.time + (saved.playing ? (Date.now() - saved.at) / 1000 : 0),
      });
    } else if (usePresenceStore.getState().output) usePresenceStore.setState({ output: false });
  }
  if (!id || !usePresenceStore.getState().output) return cue;
  const next = people
    .flatMap(({ state, memberId }) =>
      state.cue && state.cue.number > applied && mayOperate(memberId) ? [state.cue] : [],
    )
    .toSorted((a, b) => b.number - a.number)[0];
  if (next) {
    applied = next.number;
    play(next);
  }
  const { isPlaying: playing, clips } = useTimelineStore.getState(),
    { activeCompositionId: compositionId, files } = useMediaStore.getState();
  if (Date.now() - savedAt > SAVE_MS) {
    savedAt = Date.now();
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        repositoryId: id,
        compositionId,
        time: now(),
        playing,
        at: savedAt,
        cue: applied,
      } satisfies Saved),
    );
  }
  const used = usedMedia(clips);
  return {
    ...cue,
    output: {
      cue: applied,
      incomplete: files.filter(file => used.has(file.id) && (mediaNeedsRelink(file) || isStandIn(file.file))).length,
    },
  };
}
