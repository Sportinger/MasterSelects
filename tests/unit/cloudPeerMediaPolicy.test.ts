import { afterEach, expect, it, vi } from 'vitest';
import { peerMediaPolicy } from '../../src/services/collab/media/cloudMediaClient';

afterEach(() => { vi.unstubAllGlobals(); });

it('defers peer transfers when the cloud policy is unknown and shares the answer across files', async () => {
  const request = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ projectOnly: true }))
    .mockResolvedValueOnce(Response.json({ projectOnly: false }));
  vi.stubGlobal('fetch', request);
  const policy = peerMediaPolicy({ roomId: 'room-1' });
  expect(await policy.allowed()).toBe(true);
  expect(request).not.toHaveBeenCalled();
  policy.setCloud(true);
  expect(await policy.allowed()).toBe(false);
  expect(await Promise.all([policy.allowed(), policy.allowed()])).toEqual([false, false]);
  expect(request).toHaveBeenCalledTimes(2);
  policy.setCloud(false);
  expect(await policy.allowed()).toBe(true);
  policy.setCloud(true);
  expect(await policy.allowed()).toBe(true);
});
