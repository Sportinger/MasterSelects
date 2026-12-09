import { afterEach, expect, it, vi } from 'vitest';
import { startSharedMedia } from '../../src/services/collab/media/sharedMedia';
import { setActiveProject } from '../../src/services/collab/editorCollab';
import { markStandIn } from '../../src/services/mediaRuntime/remoteFile';
import { COLLAB_IDLE, useCollabStore } from '../../src/stores/collabStore';
import { useMediaStore } from '../../src/stores/mediaStore';

// The cloud copy of the project's media, as this test sets it.
const cloud = vi.hoisted(() => ({
  keeps: false,
  waitsForWifi: false,
  ask: vi.fn(async (_ask: { kind: string; media?: string }) => null as unknown),
}));
vi.mock('../../src/services/collab/media/cloudSource', () => ({
  askCloud: (ask: { kind: string; media?: string }) => cloud.ask(ask),
  cloudKeepsMedia: () => cloud.keeps,
  cloudOriginalWaits: async () => cloud.waitsForWifi,
}));
vi.unmock('../../src/stores/mediaStore');
vi.unmock('../../src/services/fileSystemService');

afterEach(() => {
  vi.useRealTimers();
  setActiveProject(null);
  useCollabStore.setState(COLLAB_IDLE);
  cloud.ask.mockClear();
  cloud.keeps = false;
  cloud.waitsForWifi = false;
});

/** A new device alone in the room: the file shows a received preview, nobody else is online. */
async function aloneWithAPreview(): Promise<() => void> {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const preview = markStandIn(new File(['preview'], 'take.wav', { type: 'audio/wav' }));
  useMediaStore.setState({
    files: [{ id: 'take', name: 'take.wav', type: 'audio', parentId: null, createdAt: 0, file: preview, fileSize: 7 } as never],
  });
  useCollabStore.setState({ roomId: 'r', deviceId: 'me', room: { peers: [{ deviceId: 'me' }], members: [] } as never });
  const ask = vi.fn(async () => null);
  setActiveProject({ session: { coordinator: { repositoryId: 'p' } }, record: { deviceId: 'me', roomId: 'r' }, media: { ask } } as never);
  const stop = startSharedMedia();
  await vi.advanceTimersByTimeAsync(5_000);
  return stop;
}
const askedForOriginal = () => cloud.ask.mock.calls.some(([ask]) => ask.kind === 'info' && ask.media === 'take');

it('alone without media in the cloud, a device does not go looking for originals', async () => {
  const stop = await aloneWithAPreview();
  try {
    expect(askedForOriginal()).toBe(false);
  } finally {
    stop();
  }
});
it('alone with media in the cloud, a device asks the cloud for the original and says why it waits', async () => {
  cloud.keeps = true;
  const stop = await aloneWithAPreview();
  try {
    expect(askedForOriginal()).toBe(true);
    // The cloud holds no whole original of this file yet: the person reads that it is on another device.
    expect(useCollabStore.getState().mediaNotes.take?.label).toBe('Not here yet');
  } finally {
    stop();
  }
});
it('alone on mobile data, the original in the cloud waits for Wi-Fi and says so', async () => {
  cloud.keeps = true;
  cloud.waitsForWifi = true;
  const stop = await aloneWithAPreview();
  try {
    expect(useCollabStore.getState().mediaNotes.take?.label).toBe('Waiting for Wi-Fi');
  } finally {
    stop();
  }
});
