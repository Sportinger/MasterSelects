import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RenderRequests } from '../../src/components/collab/RenderRequests';
import { setActiveProject } from '../../src/services/collab/editorCollab';
import { answerMedia } from '../../src/services/collab/media/mediaOffer';
import { joinLoad } from '../../src/services/collab/media/joinLoad';
import { askToRender, showRendering, withdrawRenderConsent } from '../../src/services/collab/stage/renderConsent';
import { answerExport } from '../../src/services/collab/stage/sharedExport';
import { StageHost } from '../../src/services/collab/stage/stageHost';
import { COLLAB_IDLE, useCollabStore } from '../../src/stores/collabStore';
import { useMediaStore } from '../../src/stores/mediaStore';

vi.unmock('../../src/stores/mediaStore'); vi.unmock('../../src/services/fileSystemService');
const MB = 1024 * 1024, ask = (device: string, kind: 'picture' | 'export' = 'picture', signal = new AbortController().signal) => askToRender(device, kind, signal);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
let room = 0;
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear();
  const people = [{ memberId: 'me', name: 'Ann', role: 'manage' }, { memberId: 'ben', name: 'Ben', role: 'edit' }, { memberId: 'gast', name: 'Gast', role: 'edit', guest: true }];
  useCollabStore.setState({ ...COLLAB_IDLE, features: ['picture'], roomId: `r${room++}`, member: people[0] as never, room: { members: people, peers: [...people, { memberId: 'me' }].map(({ memberId }, index) => ({ deviceId: index === 3 ? 'phone' : memberId, memberId })) } as never });
  render(<RenderRequests />);
});
afterEach(() => { cleanup(); vi.useRealTimers(); setActiveProject(null); useCollabStore.setState(COLLAB_IDLE); });

it('asks once per person, never for the own devices, and again after Stop', async () => {
  expect(await ask('phone')).toBe(true); expect(await ask('stranger')).toBe(false);
  const first = ask('ben'); await vi.advanceTimersByTimeAsync(0); expect(screen.getByText('Ben wants to render on this computer')).toBeTruthy();
  click('Allow'); expect(await first).toBe(true); expect(await ask('ben', 'export')).toBe(true);
  showRendering('picture', [{ device: 'ben' }]); await vi.advanceTimersByTimeAsync(0); expect(screen.getByText('Ben renders on this computer')).toBeTruthy(); expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
  withdrawRenderConsent('ben', 'picture'); expect(await ask('ben')).toBe(false); await vi.advanceTimersByTimeAsync(11 * 60_000);
  const later = ask('ben'); await vi.advanceTimersByTimeAsync(0); click('Not now'); expect(await later).toBe(false); expect(await ask('ben')).toBe(false); expect(screen.queryByText(/wants to/)).toBeNull();
});
it('asks about a guest every time, and a late yes counts for one start', async () => {
  const first = ask('gast'); await vi.advanceTimersByTimeAsync(0); click('Allow'); expect(await first).toBe(true);
  const second = ask('gast'); await vi.advanceTimersByTimeAsync(45_000); expect(await second).toBe(false); click('Allow'); expect(await ask('gast')).toBe(true);
  const third = ask('gast'); await vi.advanceTimersByTimeAsync(80_000); expect(await third).toBe(false); expect(screen.queryByText(/wants to/)).toBeNull();
});
it('starts no picture without an answer, and forgets the question when the other editor no longer waits', async () => {
  const sent: unknown[] = [], host = new StageHost((_to, data) => { sent.push(data); }, () => true, () => {}), want = { 'stage-host': { want: true, missing: [] } };
  host.signal('ben', want); await vi.advanceTimersByTimeAsync(0); expect(screen.getByText(/Ben wants/)).toBeTruthy();
  host.signal('ben', { 'stage-host': { bye: true } }); await vi.advanceTimersByTimeAsync(0); expect(screen.queryByText(/Ben wants/)).toBeNull(); expect(sent).toEqual([]);
  host.signal('ben', want); await vi.advanceTimersByTimeAsync(45_000); expect(sent).toEqual([{ 'stage-view': { failed: true } }]); expect([host.running(), document.querySelector('iframe')]).toEqual([[], null]); host.dispose();
});
it('starts no export without an answer or after it was cancelled', async () => {
  setActiveProject({ room: {} } as never);
  const start = (job: string) => answerExport({ kind: 'export', job, composition: 'c', sequence: 0, settings: {} as never }, true, 'ben'), refused = { data: { refused: expect.stringContaining('not allowed') } };
  const first = start('1'); await vi.advanceTimersByTimeAsync(0); expect(screen.getByText('Ben wants to export on this computer')).toBeTruthy(); await vi.advanceTimersByTimeAsync(45_000); expect(await first).toEqual(refused);
  const second = start('2'); await vi.advanceTimersByTimeAsync(0); await answerExport({ kind: 'export-stop', job: '2' }, true, 'ben'); expect(await second).toEqual(refused); expect(screen.queryByText(/wants to/)).toBeNull(); expect(document.querySelector('iframe')).toBeNull();
});
it('sends only small files without a preview version through the relay', async () => {
  const file = (size: number) => { const made = new File(['abc'], 'a'); Object.defineProperty(made, 'size', { value: size }); made.slice = () => ({ arrayBuffer: async () => new ArrayBuffer(3) }) as Blob; return made; };
  useMediaStore.setState({ files: [['small', 'model', 90], ['large', 'model', 120], ['photo', 'image', 1]].map(([id, type, size]) => ({ id, type, name: id, file: file(size as number * MB), parentId: null, createdAt: 0 })) as never });
  const offered = async (media: string, direct: boolean) => !!((await answerMedia({ kind: 'info', media }, direct))!.data as { original: unknown }).original, sent = async (media: string) => !!(await answerMedia({ kind: 'original', media, start: 0, end: 3 }, false));
  expect([await offered('small', false), await offered('large', false), await offered('photo', false), await offered('large', true)]).toEqual([true, false, false, true]);
  expect([await sent('small'), await sent('large'), await sent('photo')]).toEqual([true, false, false]);
  const entities = new Map([90, 120].map(size => [String(size), { type: 'media-aggregate', value: { type: 'model', fileSize: size * MB } }])) as never; expect([joinLoad(entities, true).now, joinLoad(entities).now]).toEqual([90 * MB, 210 * MB]);
});
