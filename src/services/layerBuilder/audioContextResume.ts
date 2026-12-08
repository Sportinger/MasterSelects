import { Logger } from '../logger';

const log = Logger.create('AudioContextResume');

/**
 * Starts a suspended context. Pausing closes the context, which rejects a resume still under way: with
 * `isInUse` false that is the pause, not a failure.
 */
export function resumeSuspendedContext(context: AudioContext, isInUse: () => boolean): void {
  if (context.state !== 'suspended') return;
  context.resume().catch((error: unknown) => {
    if (isInUse()) log.warn('Audio playback could not start', error);
  });
}
