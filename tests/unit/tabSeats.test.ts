// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { FollowerSeat, WriterSeat, type TabHost } from '../../src/services/project/repository/tabs/tabSeats';

const host = (seat: WriterSeat): TabHost => ({ join(tab) { seat.send(tab, 'state'); }, left() {}, message() {}, call: () => new Promise(() => {}) });
async function pair(takeOver: () => Promise<boolean>, left: () => boolean) {
  const name = crypto.randomUUID(), writer = WriterSeat.open(name)!; writer.setHost(host(writer));
  const follower = (await FollowerSeat.join(name))!, lost = vi.fn(), promoted = vi.fn();
  follower.start({ message() {}, rejoin: () => null, takeOver, promoted, left, lost });
  return { writer, follower, lost, promoted };
}
describe('a tab whose writing tab is gone', () => {
  it('goes on writing when the files are free', async () => {
    const { writer, follower, promoted, lost } = await pair(async () => true, () => false);
    expect(writer.followers).toBe(1); writer.close();
    await vi.waitFor(() => expect(promoted).toHaveBeenCalledOnce()); expect(lost).not.toHaveBeenCalled(); follower.close();
  });
  it('can close its project although nobody writes any more', async () => {
    const { writer, follower, lost } = await pair(async () => false, () => true), flushed = follower.call('flush');
    writer.close(); await expect(flushed).resolves.toBeNull(); expect(lost).not.toHaveBeenCalled(); follower.close();
  });
  it('says once that it cannot go on when another editor holds the files', async () => {
    const { writer, follower, lost } = await pair(async () => false, () => false), stored = follower.call('journal').catch(error => String(error));
    writer.close(); await vi.waitFor(() => expect(lost).toHaveBeenCalledOnce(), { timeout: 8000 }); expect(await stored).toContain('is gone');
    await new Promise(resolve => setTimeout(resolve, 700)); expect(lost).toHaveBeenCalledOnce(); await expect(follower.call('flush')).resolves.toBeNull(); follower.close();
  }, 12_000);
});
