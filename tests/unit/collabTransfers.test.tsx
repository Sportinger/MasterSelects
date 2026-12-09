import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ProjectLoadProgressOverlay } from '../../src/components/common/ProjectLoadProgressOverlay';
import { PhoneBackgroundLoadStatus } from '../../src/components/mobileSkin/runtime/PhoneBackgroundLoadStatus';
import { MediaReconnectButton } from '../../src/components/panels/media/MediaReconnectButton';
import { joinLoad } from '../../src/services/collab/media/joinLoad';
import { TransferMeter } from '../../src/services/collab/media/transferMeter';
import { COLLAB_IDLE, useCollabStore, type MediaTransfer } from '../../src/stores/collabStore';
import { useMediaStore } from '../../src/stores/mediaStore';

vi.unmock('../../src/stores/mediaStore'); vi.unmock('../../src/services/fileSystemService');
const MB = 1024 * 1024;
afterEach(() => { cleanup(); vi.useRealTimers(); useCollabStore.setState(COLLAB_IDLE); });

it('measures how far and how fast, counts a repeated range once, waits visibly and ends with nothing', () => {
  vi.useFakeTimers();
  let shown: MediaTransfer[] = []; const meter = new TransferMeter(next => { shown = next; });
  const range = (start: number) => ({ kind: 'original' as const, media: 'm', start, end: start + MB, size: 4 * MB }), answered = meter.waiting('ann', range(2 * MB));
  meter.moved('in', 'ann', range(MB), MB, MB, false); meter.moved('in', 'ann', range(MB), MB, MB, false);
  vi.advanceTimersByTime(500); expect(shown).toMatchObject([{ direction: 'in', kind: 'original', media: 'm', done: 2 * MB, total: 4 * MB, perSecond: 4 * MB, relayed: false }]);
  vi.advanceTimersByTime(20_000); expect(shown).toHaveLength(1); expect(shown[0]!.perSecond).toBeLessThan(1024);
  answered(); vi.advanceTimersByTime(500); expect(shown).toEqual([]); expect(vi.getTimerCount()).toBe(0);
});
it.each([['desktop', ProjectLoadProgressOverlay], ['phone', PhoneBackgroundLoadStatus]])('shows file, progress, speed, person and line in the status card (%s)', (_name, Card) => {
  useMediaStore.setState({ files: [{ id: 'm', name: 'church.glb', type: 'model', parentId: null, createdAt: 0 } as never] });
  render(<><Card /><MediaReconnectButton mediaFileId="m" /></>); expect(screen.queryByTestId('media-transfers')).toBeNull(); cleanup();
  const loading: MediaTransfer = { id: '1', direction: 'in', device: 'a', kind: 'original', media: 'm', done: 10 * MB, total: 25 * MB, perSecond: 3.2 * MB, relayed: false };
  useCollabStore.setState({ room: { peers: [{ deviceId: 'a', memberId: 'ann' }], members: [{ memberId: 'ann', name: 'Ann' }] } as never, mediaNotes: { m: { label: 'Loading', detail: '' } }, transfers: [loading, { ...loading, id: '2', direction: 'out', kind: 'preview', total: null, done: MB, relayed: true }] });
  render(<><Card /><MediaReconnectButton mediaFileId="m" /></>);
  const card = screen.getByTestId('media-transfers'); expect(card.textContent).toBe('↓ Loading church.glb40 % · 3.2 MB/s↑ Sending church.glb3.2 MB/s');
  fireEvent.click(card.querySelector('button')!);
  expect([...card.querySelectorAll('small')].map(line => line.textContent)).toEqual(['original · 40 % · 10 MB of 25 MB · from Ann · direct', 'preview · 1.0 MB · to Ann · relay']);
  expect(screen.getByText('Loading 40 %')).toBeTruthy();
});
it('counts what comes at once apart from what comes while playing', () => {
  const media = (value: object) => ({ type: 'media-aggregate', value }), files = [{ type: 'video', duration: 40, fileSize: 900 * MB }, { type: 'model', fileSize: 25 * MB }, { type: 'model', fileSize: 400 * MB }, { type: 'model', modelSequence: {}, fileSize: 120 * MB }, { type: 'video', liveInput: {} }];
  const load = (list: object[]) => joinLoad(new Map(list.map((value, index) => [String(index), media(value)])) as never);
  const relayed = joinLoad(new Map(files.map((value, index) => [String(index), media(value)])) as never, true);
  expect(load(files)).toEqual({ files: 4, now: 1445 * MB, about: false, playing: 0, originals: true });
  expect(relayed).toEqual({ files: 2, now: 25 * MB, about: false, playing: 40 * 2_096_000 / 8, originals: false });
  expect(load([{ type: 'image' }])).toMatchObject({ files: 1, about: true });
});
