// AudioWorklet of the Live Notes capture: wraps LiveCaptureCore and posts
// 294-sample blocks (6.7 ms, a third of a hop; transferred) and onsets to the analysis worker over a
// MessagePort, without a round trip through the main thread.

import { LiveCaptureCore } from './liveCaptureCore';
import { RHYTHM_STEP } from '../rhythm/rhythmSpectrum';

export const LIVE_CAPTURE_PROCESSOR = 'masterselects-live-pitch-capture';

export function buildLiveCaptureWorkletSource(): string {
  return `const LiveCaptureCore = (${LiveCaptureCore.toString()});
class MasterSelectsLivePitchCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.core = new LiveCaptureCore(sampleRate, { channel: typeof opts.channel === 'number' ? opts.channel : -1, blockSize: ${RHYTHM_STEP} });
    this.target = null;
    this.channels = 0;
    this.stopped = false;
    this.core.onBlock = (block) => {
      if (!this.target) return;
      this.target.postMessage(
        { type: 'block', samples: block.samples, peak: block.peak, sumSquares: block.sumSquares },
        [block.samples.buffer],
      );
    };
    this.core.onOnset = (onset) => {
      if (this.target) this.target.postMessage({ type: 'onset', strengthDb: onset.strengthDb, levelDb: onset.levelDb });
    };
    this.port.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === 'port') {
        this.target = data.port;
        this.target.postMessage({ type: 'format', inputRate: sampleRate, channels: this.channels });
      } else if (data.type === 'channel') {
        this.core.channel = data.channel;
      } else if (data.type === 'stop') {
        this.stopped = true;
        if (this.target) this.target.close();
        this.target = null;
      }
    };
  }
  process(inputs) {
    if (this.stopped) return false;
    const input = inputs[0];
    if (input && input.length) {
      if (input.length !== this.channels) {
        this.channels = input.length;
        if (this.target) this.target.postMessage({ type: 'format', inputRate: sampleRate, channels: this.channels });
      }
      this.core.process(input);
    }
    return true;
  }
}
registerProcessor('${LIVE_CAPTURE_PROCESSOR}', MasterSelectsLivePitchCapture);
`;
}

const installed = new WeakMap<BaseAudioContext, Promise<void>>();

export function ensureLiveCaptureWorklet(context: BaseAudioContext): Promise<void> {
  let pending = installed.get(context);
  if (!pending) {
    const url = URL.createObjectURL(new Blob([buildLiveCaptureWorkletSource()], { type: 'text/javascript' }));
    pending = context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    pending.catch(() => installed.delete(context));
    installed.set(context, pending);
  }
  return pending;
}

export interface LiveCaptureNode {
  node: AudioWorkletNode;
  setChannel(channel: number): void;
  dispose(): void;
}

/**
 * Create the capture node and hand its output port to `workerPort`. The input
 * takes as many channels as the source delivers ('max', discrete), so a
 * multichannel interface is neither down-mixed nor padded with silent
 * channels before the channel pick; the worklet reports the real count.
 * The node's silent output keeps it pulled.
 */
export async function createLiveCaptureNode(
  context: AudioContext,
  channel: number,
  workerPort: MessagePort,
): Promise<LiveCaptureNode> {
  await ensureLiveCaptureWorklet(context);
  const node = new AudioWorkletNode(context, LIVE_CAPTURE_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCountMode: 'max',
    channelInterpretation: 'discrete',
    processorOptions: { channel },
  });
  const mute = context.createGain();
  mute.gain.value = 0;
  node.connect(mute);
  mute.connect(context.destination);
  node.port.postMessage({ type: 'port', port: workerPort }, [workerPort]);
  return {
    node,
    setChannel: (next) => node.port.postMessage({ type: 'channel', channel: next }),
    dispose: () => {
      node.port.postMessage({ type: 'stop' });
      try {
        node.disconnect();
        mute.disconnect();
      } catch {
        // Already disconnected.
      }
    },
  };
}
