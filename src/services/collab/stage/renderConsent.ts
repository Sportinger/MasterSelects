import { useCollabStore, type Rendering } from '../../../stores/collabStore';

/** The other device waits 50 seconds for a picture and 60 for an export. The question stays a little longer, because the picture is asked for again. */
const HOLD_MS = 45_000,
  LINGER_MS = 30_000,
  ONCE_MS = 60_000,
  KEY = 'ms.collab.render-for',
  MAX_REMEMBERED = 200;
/** An editor that misses media asks again by itself every 20 seconds; an export is always somebody's click. */
const SILENCE_MS: Record<Rendering['kind'], number> = { picture: 10 * 60_000, export: 30_000 };
const held = new Map<string, Set<(allowed: boolean) => void>>(),
  lingering = new Map<string, ReturnType<typeof setTimeout>>(),
  silent = new Map<string, number>(),
  once = new Map<string, number>();

/** Kept per project and person, in this browser only. */
function remembered(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
  } catch {
    return [];
  }
}
function remember(person: string, allowed: boolean): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify(
        [...remembered().filter(item => item !== person), ...(allowed ? [person] : [])].slice(-MAX_REMEMBERED),
      ),
    );
  } catch {
    /* asked again next time */
  }
}
function personOf(device: string): { id: string; name: string; guest: boolean; own: boolean } | null {
  const { room, roomId, member: self } = useCollabStore.getState(),
    member = room?.members.find(item => item.memberId === room.peers.find(peer => peer.deviceId === device)?.memberId);
  return member
    ? {
        id: `${roomId}/${member.memberId}`,
        name: member.name,
        guest: !!member.guest,
        own: member.memberId === self?.memberId,
      }
    : null;
}
const drop = (id: string): void => {
  clearTimeout(lingering.get(id));
  lingering.delete(id);
  useCollabStore.setState(state => ({ renderQuestions: state.renderQuestions.filter(question => question.id !== id) }));
};

/** Whether this computer works for another device. The person here decides once per person, for guests every time; no answer is a no. */
export function askToRender(device: string, kind: Rendering['kind'], signal: AbortSignal): Promise<boolean> {
  const person = personOf(device);
  if (!person || signal.aborted) return Promise.resolve(false);
  const { id, name, guest, own } = person;
  if (own || (!guest && remembered().includes(id))) return Promise.resolve(true);
  if ((once.get(id) ?? 0) > Date.now()) {
    once.delete(id);
    return Promise.resolve(true);
  }
  if ((silent.get(`${kind}/${id}`) ?? 0) > Date.now()) return Promise.resolve(false);
  clearTimeout(lingering.get(id));
  lingering.delete(id);
  useCollabStore.setState(state => ({
    renderQuestions: [...state.renderQuestions.filter(question => question.id !== id), { id, name, kind, guest }],
  }));
  return new Promise(resolve => {
    const waiting = held.get(id) ?? new Set();
    held.set(id, waiting);
    const done = (allowed: boolean): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      waiting.delete(done);
      if (!waiting.size && held.get(id) === waiting) held.delete(id);
      resolve(allowed);
    };
    const cancel = (): void => {
      done(false);
      if (!held.has(id)) drop(id);
    };
    const timer = setTimeout(() => {
      done(false);
      if (!held.has(id))
        lingering.set(
          id,
          setTimeout(() => drop(id), LINGER_MS),
        );
    }, HOLD_MS);
    waiting.add(done);
    signal.addEventListener('abort', cancel);
  });
}
export function answerRenderQuestion(id: string, allowed: boolean): void {
  const question = useCollabStore.getState().renderQuestions.find(item => item.id === id),
    waiting = [...(held.get(id) ?? [])];
  if (!question) return;
  drop(id);
  if (!allowed) silent.set(`${question.kind}/${id}`, Date.now() + SILENCE_MS[question.kind]);
  else if (!question.guest) remember(id, true);
  // Asked just before: the next attempt of the other device may start.
  else if (!waiting.length) once.set(id, Date.now() + ONCE_MS);
  // One yes to a guest is one start.
  waiting.forEach((done, index) => done(allowed && (!question.guest || index === 0)));
}
/** After Stop the person has to be allowed again. */
export function withdrawRenderConsent(device: string, kind: Rendering['kind']): void {
  const person = personOf(device);
  if (!person) return;
  remember(person.id, false);
  once.delete(person.id);
  silent.set(`${kind}/${person.id}`, Date.now() + SILENCE_MS[kind]);
}
/** Shows for whom this computer works right now. */
export function showRendering(kind: Rendering['kind'], now: { device: string; percent?: number }[]): void {
  useCollabStore.setState(state => ({
    rendering: [
      ...state.rendering.filter(item => item.kind !== kind),
      ...now.map(({ device, percent }) => ({
        device,
        kind,
        name: personOf(device)?.name ?? state.rendering.find(item => item.device === device)?.name ?? 'Someone',
        percent: percent ?? null,
      })),
    ],
  }));
}
