import { liveSketch } from '../../collab/comments/reviewComments';
import { deriveOperation } from '../../collab/operations/deriveOperation';
import type { OperationBody } from '../../collab/protocol';
import { hasCollabFeature, useCollabStore } from '../../stores/collabStore';
import { useDockStore } from '../../stores/dockStore';
import { useMediaStore } from '../../stores/mediaStore';
import {
  usePresenceStore,
  type PresenceAgent,
  type PresenceObject,
  type PresencePerson,
  type PresenceState,
} from '../../stores/presenceStore';
import { useReviewStore } from '../../stores/reviewStore';
import { useTimelineStore } from '../../stores/timeline';
import type { DockLayout, PanelType } from '../../types/dock';
import { isAgentRequestRunning } from '../aiTools/agentTransaction';
import { playheadState } from '../layerBuilder/PlayheadState';
import { Logger } from '../logger';
import type { JsonValue } from '../project/repository/contracts';
import {
  getEditorRepositorySession,
  readEditorGestureChanges,
} from '../project/repository/transaction/editorMutationRuntime';
import { isAgentRevisionSource, isSystemRevisionSource } from '../project/repository/transaction/historyNavigationPlan';
import {
  connectPresence,
  connectPreview,
  getActiveProject,
  isTakingChanges,
  relayToTabs,
  showPreview,
} from './editorCollab';
import { GesturePreview } from './gesturePreview';
import { ownTextCaret } from './text/collabText';
import { jumpPlayhead } from '../layerBuilder/jumpPlayhead';
import { tickShowOutput } from './showOutput';
import { isStagePage } from './stage/stageProtocol';
import { t } from '../../i18n';

const log = Logger.create('Presence');
const TICK_MS = 50,
  ALONE_MS = 5000,
  AGENT_MS = 10_000,
  MAX_CHARS = 14_000,
  MAX_GESTURE_CHARS = 8000,
  FOLLOW_DRIFT_S = 0.25,
  MARKED = 200;
const COLORS = ['#f2994a', '#56ccf2', '#bb6bd9', '#6fcf97', '#f2c94c', '#eb5757', '#2d9cdb', '#f78fb3'];
/** One tab of a person. Another device receives all tabs of a device at once. */
type Wire = { tab: PresenceState | null } | { tabs: Record<string, PresenceState> };
const OWN = crypto.randomUUID();
const tabs = new Map<string, PresenceState>(),
  agents = new Map<string, PresenceAgent & { at: number }>();
let last = '',
  lastAt = 0,
  announce = true,
  preview: { session: unknown; gestures: GesturePreview } | null = null;
let place: Pick<PresenceState, 'panel' | 'object' | 'field'> = { panel: null, object: null, field: null },
  pointer: PresenceState['pointer'] = null;

const colorOf = (id: string): string =>
  COLORS[[...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7) % COLORS.length]!;
function nameOf(memberId: string, device = ''): string {
  const { member, room } = useCollabStore.getState();
  if (memberId === (member?.memberId ?? 'local'))
    return room?.peers.some(peer => peer.deviceId === device) ? 'You, other device' : 'You, other tab';
  return room?.members.find(person => person.memberId === memberId)?.name ?? 'Guest';
}

function locate(target: EventTarget | null): typeof place | null {
  if (!(target instanceof Element)) return null;
  const panel = target.closest<HTMLElement>('[data-panel-type]')?.dataset.panelType as PanelType | undefined;
  if (!panel) return null;
  const marked = target.closest<HTMLElement>('[data-node-id], [data-clip-id], [data-item-id], [data-comp-id]'),
    { nodeId, clipId, itemId, compId } = marked?.dataset ?? {};
  const clip = useTimelineStore.getState().primarySelectedClipId;
  const object: PresenceObject | null = nodeId
    ? { kind: 'node', id: nodeId }
    : clipId
      ? { kind: 'clip', id: clipId }
      : itemId
        ? { kind: 'media', id: itemId }
        : compId
          ? { kind: 'composition', id: compId }
          : clip && panel !== 'media'
            ? { kind: 'clip', id: clip }
            : null;
  const control = target.closest<HTMLElement>('input, select, textarea, button, [role="slider"], [aria-label]');
  const field = control?.getAttribute('aria-label') ?? control?.closest('label')?.textContent ?? null;
  return { panel, object, field: field?.trim().slice(0, 60) || null };
}
function named(object: PresenceObject | null): PresenceObject | null {
  if (!object) return null;
  const media = useMediaStore.getState();
  const name =
    object.kind === 'clip'
      ? useTimelineStore.getState().clips.find(clip => clip.id === object.id)?.name
      : object.kind === 'media'
        ? media.files.find(file => file.id === object.id)?.name
        : object.kind === 'composition'
          ? media.compositions.find(comp => comp.id === object.id)?.name
          : undefined;
  return name ? { ...object, name: name.slice(0, 80) } : object;
}
function ownGesture(): OperationBody | null {
  const coordinator = getActiveProject()?.session.coordinator;
  if (!coordinator?.hasOpenEdits()) return null;
  try {
    const changes = [
      ...new Map(
        [...coordinator.openChanges(source => !isSystemRevisionSource(source)), ...readEditorGestureChanges()].map(
          change => [change.entityKey, change],
        ),
      ).values(),
    ];
    if (!changes.length || changes.length > 40) return null;
    const entities = coordinator.getEntities(),
      after = new Map(changes.map(change => [change.entityKey, change.after]));
    const body = deriveOperation(
      changes,
      { get: key => (after.has(key) ? (after.get(key) ?? undefined) : entities.get(key)) },
      { label: '', source: 'user', createdAt: 0 },
    )?.body;
    return body && previews()!.withoutPreviewed(body).steps.length && JSON.stringify(body).length <= MAX_GESTURE_CHARS
      ? body
      : null;
  } catch (error) {
    log.debug('An unfinished edit could not be previewed', error);
    return null;
  }
}
/** An assistant is where it edited last, for as long as its request runs or a little longer. */
function noteAgent({ source, steps }: OperationBody): void {
  if (!isAgentRevisionSource(source)) return;
  const clips = steps.flatMap(({ entity }) => {
      const [domain, composition, id] = entity.split('/').map(decodeURIComponent);
      return domain === 'clip' ? [{ composition: composition!, id: id! }] : [];
    }),
    place = clips[0]?.composition ?? agents.get(source)?.compositionId ?? null;
  agents.set(source, {
    id: source,
    compositionId: place,
    clips: [...new Set(clips.filter(clip => clip.composition === place).map(clip => clip.id))].slice(0, 20),
    at: Date.now(),
  });
}
function ownAgents(): PresenceAgent[] {
  for (const [source, agent] of agents)
    if (Date.now() - agent.at > AGENT_MS && !isAgentRequestRunning(source.slice(source.indexOf(':') + 1)))
      agents.delete(source);
  return [...agents.values()].map(({ at: _at, ...agent }) => agent);
}
function agentPeople(key: string, memberId: string, state: PresenceState): PresencePerson[] {
  const owner = nameOf(memberId),
    name =
      memberId === (useCollabStore.getState().member?.memberId ?? 'local')
        ? t('Your assistant, other tab')
        : t('{name}’s assistant', { name: owner });
  return (state.agents ?? []).map(agent => ({
    id: `${key}/${agent.id}`,
    memberId,
    name,
    color: colorOf(`${key}/${agent.id}`),
    agent: true,
    state: {
      ...state,
      id: agent.id,
      agents: [],
      cue: undefined,
      output: undefined,
      panel: agent.clips.length ? 'timeline' : null,
      object: agent.clips[0] ? named({ kind: 'clip', id: agent.clips[0] }) : null,
      field: null,
      // Only what it edits is marked: it has no playhead.
      compositionId: agent.clips.length ? agent.compositionId : null,
      playhead: -1,
      playing: false,
      clips: agent.clips,
      media: [],
      pointer: null,
      drag: [],
      gesture: null,
      following: null,
      layout: null,
      sketch: undefined,
      text: undefined,
    },
  }));
}
function ownState(): PresenceState {
  const timeline = useTimelineStore.getState(),
    media = useMediaStore.getState(),
    { following, people } = usePresenceStore.getState();
  const followed = people.some(person => person.state.following === OWN);
  const { strokes } = useReviewStore.getState(),
    show = tickShowOutput();
  const layout = followed ? useDockStore.getState().layout : null;
  return {
    ...place,
    ...show,
    ...(hasCollabFeature('chat') ? { chat: true } : {}),
    ...ownTextCaret(),
    ...(strokes.length ? { sketch: liveSketch(strokes), sketchOn: media.activeCompositionId } : {}),
    id: OWN,
    object: named(place.object),
    compositionId: media.activeCompositionId,
    playhead: playheadState.isUsingInternalPosition ? playheadState.position : timeline.playheadPosition,
    playing: timeline.isPlaying,
    clips: [...timeline.selectedClipIds].slice(0, MARKED),
    media: media.selectedIds.slice(0, MARKED),
    pointer,
    gesture: ownGesture(),
    agents: ownAgents(),
    drag: Object.entries(timeline.clipDragPreview?.patches ?? {})
      .slice(0, MARKED)
      .flatMap(([id, patch]) => {
        const clip = timeline.clips.find(candidate => candidate.id === id);
        return clip
          ? [
              {
                clip: id,
                track: patch.trackId ?? clip.trackId,
                start: patch.startTime ?? clip.startTime,
                duration: clip.duration,
              },
            ]
          : [];
      }),
    view: { zoom: timeline.zoom, scrollX: timeline.scrollX },
    following: people.find(person => person.id === following)?.state.id ?? null,
    layout: layout && JSON.stringify(layout).length < MAX_CHARS / 2 ? layout : null,
  };
}
function tick(): void {
  const active = getActiveProject();
  if (isStagePage()) {
    preview?.gestures.settle();
    return;
  }
  if (!active) {
    if (usePresenceStore.getState().people.length || preview) forget();
    last = '';
    announce = true;
    return;
  }
  preview?.gestures.settle();
  const alone = !usePresenceStore.getState().people.length,
    now = Date.now();
  if (alone && !announce && now - lastAt < ALONE_MS) return;
  const state = ownState(),
    text = JSON.stringify([state, [...tabs]]);
  // A running playhead changes always; the others move it on by themselves between these updates.
  if (text === last && !announce && !alone) return;
  last = text;
  lastAt = now;
  announce = false;
  if (active.session.follower) {
    active.project.client.sendPresence({ tab: state } as unknown as JsonValue);
    return;
  }
  relayToTabs(OWN, { tab: state } as unknown as JsonValue);
  const all: Wire = { tabs: Object.fromEntries([[OWN, state], ...tabs]) };
  if (JSON.stringify(all).length > MAX_CHARS)
    for (const tab of Object.values(all.tabs))
      Object.assign(tab, {
        gesture: null,
        layout: null,
        clips: tab.clips.slice(0, 20),
        media: tab.media.slice(0, 20),
        drag: tab.drag.slice(0, 20),
      });
  active.project.client.sendPresence(all as unknown as JsonValue);
}

/** For what cannot wait for the next tick. */
export function sendPresenceNow(): void {
  announce = true;
  tick();
}
function heard(memberId: string, id: string, message: JsonValue | null): void {
  const wire = message as unknown as Wire | null,
    store = usePresenceStore.getState();
  const next = new Map<string, PresenceState>();
  if (wire && 'tabs' in wire) for (const [tab, state] of Object.entries(wire.tabs)) next.set(`${id}/${tab}`, state);
  else if (wire?.tab) next.set(id, wire.tab);
  if (wire === null || 'tab' in wire) {
    if (wire?.tab && !getActiveProject()?.session.follower) tabs.set(id, wire.tab);
    else tabs.delete(id);
  }
  const kept = store.people.filter(person => person.id !== id && !person.id.startsWith(`${id}/`)),
    known = new Set(store.people.map(person => person.id));
  const people: PresencePerson[] = [
    ...kept,
    ...[...next].flatMap(([key, state]) => [
      {
        id: key,
        memberId,
        name: nameOf(memberId, id),
        color: colorOf(memberId === (useCollabStore.getState().member?.memberId ?? 'local') ? key : memberId),
        state,
      },
      ...agentPeople(key, memberId, state),
    ]),
  ].toSorted((a, b) => (a.id < b.id ? -1 : 1));
  if (!wire || [...next.keys()].some(key => !known.has(key))) announce = true;
  usePresenceStore.setState({ people });
  const gestures = previews();
  for (const person of store.people)
    if (!people.some(({ id: key }) => key === person.id)) {
      gestures?.set(person.id, null);
      if (store.following === person.id) stopFollowing();
    }
  if (gestures && isTakingChanges())
    for (const [key, state] of next) gestures.set(key, store.quiet ? null : state.gesture);
  if (store.output) tickShowOutput();
  const followed = store.following && next.get(store.following);
  if (followed) void apply(followed);
}
function previews(): GesturePreview | null {
  const session = getActiveProject()?.session;
  if (!session) return null;
  if (preview?.session !== session)
    preview = { session, gestures: new GesturePreview(session.coordinator, showPreview) };
  return preview.gestures;
}
const withoutPreviewed = (body: OperationBody): OperationBody => {
  noteAgent(body);
  return preview?.gestures.withoutPreviewed(body) ?? body;
};
function forget(): void {
  if (preview && preview.session === getEditorRepositorySession()) preview.gestures.clear();
  preview = null;
  tabs.clear();
  stopFollowing();
  usePresenceStore.setState({ people: [] });
}

/** Opens the panel and the object another person is at. The own layout only gains what is missing. */
export async function goTo(id: string): Promise<void> {
  const state = usePresenceStore.getState().people.find(person => person.id === id)?.state;
  if (!state) return;
  await openComposition(state.compositionId);
  if (state.panel) useDockStore.getState().activatePanelType(state.panel);
  const { object } = state,
    timeline = useTimelineStore.getState();
  if (object?.kind === 'media') useMediaStore.getState().setSelection([object.id]);
  const clip = timeline.clips.find(
    candidate => candidate.id === (object?.kind === 'clip' ? object.id : state.clips[0]),
  );
  if (clip) {
    timeline.selectClip(clip.id);
    showTime(clip.startTime + Math.min(clip.duration / 2, 2));
  } else showTime(state.playhead);
  const selector =
    object &&
    { clip: 'data-clip-id', media: 'data-item-id', node: 'data-node-id', composition: 'data-comp-id' }[object.kind];
  if (selector)
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-panel-type="${state.panel}"] [${selector}="${CSS.escape(object!.id)}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    );
}
/** Opens the composition an object of the project belongs to, and selects it. */
export async function showEntity(key: string): Promise<void> {
  const [domain, owner, id] = key.split('/').map(decodeURIComponent);
  if (domain === 'media') {
    useDockStore.getState().activatePanelType('media');
    useMediaStore.getState().setSelection([id!]);
    return;
  }
  await openComposition(domain === 'composition' ? id! : owner === 'project' ? null : (owner ?? null));
  const timeline = useTimelineStore.getState(),
    clip = domain === 'clip' ? timeline.clips.find(candidate => candidate.id === id) : undefined;
  if (clip) {
    timeline.selectClip(clip.id);
    showTime(clip.startTime + Math.min(clip.duration / 2, 2));
  }
}
async function openComposition(id: string | null): Promise<void> {
  const media = useMediaStore.getState();
  if (id && id !== media.activeCompositionId && media.compositions.some(comp => comp.id === id))
    await media.openCompositionTab(id);
}
/** Brings a moment of the open composition into the timeline view. */
function showTime(time: number): void {
  const { zoom, scrollX, setScrollX } = useTimelineStore.getState(),
    width = document.querySelector('[data-panel-type="timeline"] .track-lane')?.getBoundingClientRect().width ?? 600,
    x = time * zoom - scrollX;
  if (x < 0 || x > width) setScrollX(Math.max(0, time * zoom - width / 2));
}

let before: { layout: DockLayout; zoom: number; scrollX: number } | null = null,
  applying = false,
  shownLayout = '';
export function follow(id: string): void {
  const { zoom, scrollX } = useTimelineStore.getState();
  before ??= { layout: useDockStore.getState().layout, zoom, scrollX };
  shownLayout = '';
  announce = true;
  usePresenceStore.setState({ following: id });
  const state = usePresenceStore.getState().people.find(person => person.id === id)?.state;
  if (state) void apply(state);
}
/** The own view and layout come back. */
export function stopFollowing(): void {
  if (!usePresenceStore.getState().following) return;
  usePresenceStore.setState({ following: null });
  announce = true;
  if (useTimelineStore.getState().isPlaying) useTimelineStore.getState().pause();
  if (before) {
    const timeline = useTimelineStore.getState();
    if (shownLayout) useDockStore.getState().setLayoutFromProject(before.layout);
    timeline.setZoom(before.zoom);
    timeline.setScrollX(before.scrollX);
  }
  before = null;
}
async function apply(state: PresenceState): Promise<void> {
  if (applying) return;
  applying = true;
  try {
    const layout = state.layout ? JSON.stringify(state.layout) : '';
    if (layout && layout !== shownLayout) {
      shownLayout = layout;
      useDockStore.getState().setLayoutFromProject(state.layout!);
    }
    await openComposition(state.compositionId);
    if (!usePresenceStore.getState().following) return;
    const timeline = useTimelineStore.getState();
    if (timeline.zoom !== state.view.zoom) timeline.setZoom(state.view.zoom);
    if (timeline.scrollX !== state.view.scrollX) timeline.setScrollX(state.view.scrollX);
    const position = playheadState.isUsingInternalPosition ? playheadState.position : timeline.playheadPosition;
    if (timeline.isPlaying && !state.playing) timeline.pause();
    if (Math.abs(position - state.playhead) > (state.playing ? FOLLOW_DRIFT_S : 0.0005)) jumpPlayhead(state.playhead);
    if (!timeline.isPlaying && state.playing) await timeline.play();
  } finally {
    applying = false;
  }
}

/** Watches where this person works. Runs as long as the editor; sends only while someone can see it. */
export function startPresence(): () => void {
  connectPresence(heard);
  connectPreview(withoutPreviewed);
  const acted = (event: Event): void => {
    if (event.target instanceof Element && event.target.closest('.presence-people')) return;
    const next = locate(event.target);
    if (next) place = next;
    if (event.isTrusted && event.type !== 'focusin') stopFollowing();
  };
  const moved = (event: PointerEvent): void => {
    const panel = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-panel-type]') : null,
      box = panel?.getBoundingClientRect();
    pointer =
      panel && box?.width && box.height
        ? {
            panel: panel.dataset.panelType as PanelType,
            x: Math.round(((event.clientX - box.left) / box.width) * 1e4) / 1e4,
            y: Math.round(((event.clientY - box.top) / box.height) * 1e4) / 1e4,
          }
        : null;
  };
  const left = (): void => {
    pointer = null;
  };
  // A closed window disappears at once, not when its connection times out.
  const gone = (): void => {
    if (isStagePage()) return;
    const active = getActiveProject();
    if (active)
      active.project.client.sendPresence((active.session.follower ? { tab: null } : { tabs: {} }) as JsonValue);
    announce = true;
  };
  window.addEventListener('pagehide', gone);
  const acts = ['pointerdown', 'focusin', 'keydown', 'wheel'] as const;
  for (const type of acts) window.addEventListener(type, acted, { capture: true, passive: true });
  window.addEventListener('pointermove', moved, { capture: true, passive: true });
  document.documentElement.addEventListener('pointerleave', left);
  const timer = setInterval(tick, TICK_MS),
    unsubscribe = usePresenceStore.subscribe(
      state => state.quiet,
      quiet => {
        if (quiet) previews()?.clear();
      },
    );
  return () => {
    clearInterval(timer);
    unsubscribe();
    connectPresence(() => {});
    forget();
    for (const type of acts) window.removeEventListener(type, acted, { capture: true });
    window.removeEventListener('pointermove', moved, { capture: true });
    document.documentElement.removeEventListener('pointerleave', left);
    window.removeEventListener('pagehide', gone);
  };
}
