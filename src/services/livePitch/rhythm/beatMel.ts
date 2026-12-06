// Mel spectrogram of Beat This! Live, computed at 44.1 kHz: the model expects a
// 1024-point Hann window at 22.05 kHz every 20 ms, which is a 2048-point window
// over our 882-sample hops with the same bins up to 11 kHz. Each frame ends at
// the newest sample, so its centre is 23 ms old.

import { RealFft } from '../dsp/realFft';

export const BEAT_MELS = 128;
export const BEAT_HOP = 882;
/** Age of the frame centre when the frame is ready. */
export const BEAT_MEL_DELAY_SECONDS = 1024 / 44_100;

const FFT = 2048;
const BIN_HZ = 44_100 / FFT;
const LOWEST_HZ = 30;
const HIGHEST_HZ = 11_000;
/** Half for twice the samples, 1/sqrt(1024) as in torch.stft(normalized=True), 1000 before log1p. */
const SCALE = 1000 / 2 / Math.sqrt(1024);

const LOG_STEP = Math.log(6.4) / 27;
const hzToMel = (hz: number) => (hz < 1000 ? (hz * 3) / 200 : 15 + Math.log(hz / 1000) / LOG_STEP);
const melToHz = (mel: number) => (mel < 15 ? (mel * 200) / 3 : 1000 * Math.exp((mel - 15) * LOG_STEP));

interface MelBand {
  first: number;
  weights: Float32Array;
}

function melBands(): MelBand[] {
  const low = hzToMel(LOWEST_HZ);
  const high = hzToMel(HIGHEST_HZ);
  const edges = Array.from({ length: BEAT_MELS + 2 }, (_, i) => melToHz(low + ((high - low) * i) / (BEAT_MELS + 1)));
  return Array.from({ length: BEAT_MELS }, (_, band) => {
    const [from, centre, to] = edges.slice(band, band + 3);
    const first = Math.ceil(from / BIN_HZ);
    const count = Math.max(0, Math.floor(to / BIN_HZ) - first + 1);
    return {
      first,
      weights: Float32Array.from({ length: count }, (_, i) => {
        const hz = (first + i) * BIN_HZ;
        return Math.max(0, Math.min((hz - from) / (centre - from), (to - hz) / (to - centre)));
      }),
    };
  });
}

export class BeatMel {
  private readonly history = new Float32Array(FFT);
  private readonly window = Float32Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));
  private readonly fft = new RealFft(FFT);
  private readonly magnitude = new Float32Array(FFT / 2 + 1);
  private readonly bands = melBands();

  reset(): void {
    this.history.fill(0);
  }

  /** Append one hop and write the 128 log-mel values of the newest frame. */
  push(hop: Float32Array, out: Float32Array): void {
    this.history.copyWithin(0, BEAT_HOP);
    this.history.set(hop, FFT - BEAT_HOP);
    this.fft.magnitude(this.history, this.magnitude, this.window);
    this.bands.forEach(({ first, weights }, band) => {
      let sum = 0;
      for (let i = 0; i < weights.length; i += 1) sum += weights[i] * this.magnitude[first + i];
      out[band] = Math.log1p(SCALE * sum);
    });
  }
}
