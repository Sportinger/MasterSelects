import { expect, it } from 'vitest';
import { resumeSuspendedContext } from '../../src/services/layerBuilder/audioContextResume';
import { Logger } from '../../src/services/logger';

// Production (Firefox): "Closed before resume completed" as an unhandled error when pausing right after play.
// An unhandled rejection would fail this run.
it('a pause that closes the resuming audio context is silent, a real failure is logged', async () => {
  Logger.clear();
  const failing = { state: 'suspended', resume: async () => { throw new DOMException('Closed before resume completed', 'InvalidStateError'); } } as unknown as AudioContext;
  const warningsAfter = async (inUse: boolean) => {
    resumeSuspendedContext(failing, () => inUse);
    await new Promise(done => setTimeout(done));
    return Logger.search('Audio playback could not start').length;
  };
  expect(await warningsAfter(false)).toBe(0);
  expect(await warningsAfter(true)).toBe(1);
});
