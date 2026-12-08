import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MediaReconnectButton } from '../../src/components/panels/media/MediaReconnectButton';
import { startSharedMedia, whyNotHere } from '../../src/services/collab/media/sharedMedia';
import { setActiveProject } from '../../src/services/collab/editorCollab';
import { COLLAB_IDLE, useCollabStore } from '../../src/stores/collabStore';
import { useMediaStore } from '../../src/stores/mediaStore';

vi.unmock('../../src/stores/mediaStore'); vi.unmock('../../src/services/fileSystemService');
const MB = 1024 * 1024, original = (size: number) => ({ original: { name: 'church.glb', type: '', size } });
afterEach(() => { cleanup(); vi.useRealTimers(); setActiveProject(null); useCollabStore.setState(COLLAB_IDLE); });

it('names the reason for each file that does not come by itself', () => {
  expect([whyNotHere({}, { original: null }), whyNotHere({}, original(301 * MB)), whyNotHere({ modelSequence: {} as never }, original(1)), whyNotHere({}, original(20 * MB))].map(why => why?.label)).toEqual(['Needs direct line', 'Too large', 'Not sent', undefined]);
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
