import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MediaReconnectButton } from '../../src/components/panels/media/MediaReconnectButton';
import { whyNotHere } from '../../src/services/collab/media/mediaNotes';
import { startSharedMedia } from '../../src/services/collab/media/sharedMedia';
import { setActiveProject } from '../../src/services/collab/editorCollab';
import { COLLAB_IDLE, useCollabStore } from '../../src/stores/collabStore';
import { useMediaStore } from '../../src/stores/mediaStore';

const relink = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../../src/services/project/relinkMedia', async load => ({ ...await load<object>(), applyRelinkMatch: relink }));
vi.mock('../../src/services/project/mediaSourceValidation', async load => ({ ...await load<object>(), readMediaSourceFingerprint: async (file: File) => file.name === 'church 2.glb' ? 'abc' : 'other' }));
vi.unmock('../../src/stores/mediaStore'); vi.unmock('../../src/services/fileSystemService');
const MB = 1024 * 1024, original = (size: number) => ({ original: { name: 'church.glb', type: '', size } });
afterEach(() => { cleanup(); vi.useRealTimers(); setActiveProject(null); useCollabStore.setState(COLLAB_IDLE); });

it('names the reason for each file that does not come by itself', () => {
  expect([whyNotHere({}, { original: null }), whyNotHere({}, { original: null, size: 120 * MB }), whyNotHere({}, { original: null, size: 400 * MB }), whyNotHere({}, original(301 * MB)), whyNotHere({ modelSequence: {} as never }, original(1)), whyNotHere({}, original(20 * MB))].map(why => why?.label)).toEqual(['Needs direct line', 'Needs direct line', 'Needs direct line', undefined, 'Not sent', undefined]);
});
it('says once that a model needs a direct line, and again when someone taps the item', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useMediaStore.setState({ files: [{ id: 'm', name: 'church.glb', type: 'model', parentId: null, createdAt: 0 } as never], reloadFile: async () => false });
  useCollabStore.setState({ roomId: 'r', room: { peers: [{ deviceId: 'me' }, { deviceId: 'other' }], members: [] } as never });
  const ask = vi.fn(async () => ({ data: { version: 'v', stream: null, original: null } }));
  setActiveProject({ session: { coordinator: { repositoryId: 'p' } }, record: { deviceId: 'me' }, media: { ask } } as never);
  const stop = startSharedMedia();
  try {
    await vi.advanceTimersByTimeAsync(30_000); expect(ask.mock.calls.length).toBeGreaterThan(1);
    expect(useCollabStore.getState().messages.map(message => message.text)).toEqual(['church.glb is not here yet']);
    render(<MediaReconnectButton mediaFileId="m" />); fireEvent.click(screen.getByText('Needs direct line'));
    await waitFor(() => expect(useCollabStore.getState().messages).toHaveLength(2)); expect(useCollabStore.getState().messages[1]!.detail).toContain('same Wi-Fi');
  } finally { stop(); }
});
it('says that the relay is used up when someone could only be reached through it', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useMediaStore.setState({ files: [{ id: 'n', name: 'church.glb', type: 'model', parentId: null, createdAt: 0 } as never] });
  useCollabStore.setState({ roomId: 'r', deviceId: 'me', room: { relay: 'limit', peers: [{ deviceId: 'me' }, { deviceId: 'other' }], members: [] } as never });
  setActiveProject({ session: { coordinator: { repositoryId: 'p' } }, record: { deviceId: 'me' }, media: { ask: async () => null, reaches: () => false } } as never);
  const stop = startSharedMedia();
  try { await vi.advanceTimersByTimeAsync(30_000); expect(useCollabStore.getState().mediaNotes.n?.label).toBe('Relay limit'); } finally { stop(); }
});
it('links an original that already lies beside the project before it asks others', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useMediaStore.setState({ files: [{ id: 'kept', name: 'church.glb', type: 'model', parentId: null, createdAt: 0, fileSize: 3, fileHash: 'ABC' } as never] });
  useCollabStore.setState({ roomId: 'r', room: { peers: [{ deviceId: 'other' }], members: [] } as never });
  const ask = vi.fn(async () => null), files = ['church.glb', 'church 2.glb'].map(name => ({ kind: 'file', name, getFile: async () => new File(['123'], name) }));
  const handle = { getDirectoryHandle: async () => ({ async *values() { yield* files; } }) };
  setActiveProject({ session: { coordinator: { repositoryId: 'p' }, location: { kind: 'fsa', handle } }, record: { deviceId: 'me' }, media: { ask } } as never);
  const stop = startSharedMedia();
  try { await vi.advanceTimersByTimeAsync(30_000); expect(useMediaStore.getState().files[0]!.file?.name).toBe('church 2.glb'); expect(ask).not.toHaveBeenCalled(); } finally { stop(); }
});

/** A browser cache that survives a "reload" of the test. */
function keepCaches(): void {
  const stores = new Map<string, Map<string, Response>>();
  vi.stubGlobal('caches', { open: async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return { match: async (url: string) => store.get(url)?.clone(), put: async (url: string, response: Response) => void store.set(url, response), keys: async () => [...store.keys()].map(url => ({ url: `http://test${url}` })), delete: async () => true };
  } });
}
it('shows a received picture again after a reload while its owner is away, and says whose it is', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  keepCaches();
  const missing = { id: 'picture', name: 'poster.png', type: 'image', parentId: null, createdAt: 0, fileHash: 'hash' } as never;
  const room = (peers: object[]) => useCollabStore.setState({ roomId: 'r', deviceId: 'me', room: { peers, members: [{ memberId: 'ben', name: 'Ben' }] } as never });
  const ask = vi.fn(async (_device: string, { kind }: { kind: string }) => kind === 'info' ? { data: { version: 'hash', stream: null, original: null } } : { bytes: Uint8Array.of(1, 2, 3) });
  useMediaStore.setState({ files: [missing] });
  room([{ deviceId: 'me', memberId: 'ann' }, { deviceId: 'bens', memberId: 'ben' }]);
  setActiveProject({ session: { coordinator: { repositoryId: 'p' } }, record: { deviceId: 'me' }, media: { ask } } as never);
  let stop = startSharedMedia();
  try {
    await vi.advanceTimersByTimeAsync(5000);
    expect(useMediaStore.getState().files[0]!.file?.size).toBe(3);
    expect(useCollabStore.getState().mediaNotes.picture).toMatchObject({ label: 'Needs direct line', preview: true });
    stop();
    ask.mockClear();
    useCollabStore.setState(COLLAB_IDLE);
    useMediaStore.setState({ files: [missing] });
    room([{ deviceId: 'me', memberId: 'ann' }]);
    stop = startSharedMedia();
    await vi.advanceTimersByTimeAsync(5000);
    expect(useMediaStore.getState().files[0]!.file?.size).toBe(3);
    expect(useCollabStore.getState().mediaNotes.picture).toMatchObject({ label: 'From Ben', preview: true });
    expect(ask).not.toHaveBeenCalled();
  } finally { stop(); vi.unstubAllGlobals(); }
});
it('links a received original without resetting what everybody shares about the file', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useMediaStore.setState({ files: [{ id: 'cuts', name: 'church.glb', type: 'model', parentId: null, createdAt: 0, fileSize: 3, fileHash: 'ABC', waveform: [1], sceneCutStatus: 'ready' } as never] });
  useCollabStore.setState({ roomId: 'r', room: { peers: [], members: [] } as never });
  const file = { kind: 'file', name: 'church 2.glb', getFile: async () => new File(['123'], 'church 2.glb') };
  setActiveProject({ session: { coordinator: { repositoryId: 'p' }, location: { kind: 'fsa', handle: { getDirectoryHandle: async () => ({ async *values() { yield file; } }) } } }, record: { deviceId: 'me' }, media: {} } as never);
  const stop = startSharedMedia();
  try {
    await vi.advanceTimersByTimeAsync(5000);
    expect(useMediaStore.getState().files[0]).toMatchObject({ file: expect.any(File), waveform: [1], sceneCutStatus: 'ready', fileHash: 'ABC' });
  } finally { stop(); }
});
