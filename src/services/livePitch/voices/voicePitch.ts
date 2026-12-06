// Pitch of one voice with SwiftF0 (MIT, github.com/lars76/swift-f0). The bass gets
// its 8 kHz signal presented as 16 kHz: every pitch doubles, which moves the
// model's floor from 47 Hz down to 23 Hz. Reliable from about D1 (37 Hz); the low B of
// a five-string bass is borderline.

import type { InferenceSession, TypedTensor } from 'onnxruntime-common';
import { WindowResampler } from './windowResampler';

/** 44.1 kHz samples a window must hold. */
export const VOICE_WINDOW = 22_050;
const HOP = 256;
/** The newest frame is never voiced: the model has seen only half of its sound. */
const FRAME_FROM_END = 1;
const SILENCE = 3e-3;

export type Voice = 'bass' | 'melody';
const VOICES = {
  bass: { octave: 2, up: 80, frames: 15, min: 24, max: 420 },
  melody: { octave: 1, up: 160, frames: 24, min: 110, max: 2000 },
} as const;

export interface VoicePitch {
  /** MIDI note with fraction, null when no clear pitch sounds. */
  pitch: number | null;
  confidence: number;
  /** Level of the newest 46 ms of the voice's band. */
  rms: number;
}

interface OrtLike {
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => TypedTensor<'float32'>;
}

export class VoicePitchDetector {
  private readonly resamplers = { bass: new WindowResampler(VOICES.bass.up), melody: new WindowResampler(VOICES.melody.up) };
  private readonly ort: OrtLike;
  private readonly session: InferenceSession;

  constructor(ort: OrtLike, session: InferenceSession) {
    this.ort = ort;
    this.session = session;
  }

  async detect(voice: Voice, window: Float32Array): Promise<VoicePitch> {
    const { octave, frames, min, max } = VOICES[voice];
    const audio = this.resamplers[voice].run(window, frames * HOP);
    const recent = audio.subarray(audio.length - (voice === 'bass' ? 368 : 736));
    const rms = Math.sqrt(recent.reduce((sum, value) => sum + value * value, 0) / recent.length);
    let peak = 0;
    for (const value of audio) peak = Math.max(peak, Math.abs(value));
    if (peak < SILENCE || rms < SILENCE / 10) return { pitch: null, confidence: 0, rms };
    for (let i = 0; i < audio.length; i += 1) audio[i] *= 0.5 / peak;
    const scalar = (value: number) => new this.ort.Tensor('float32', Float32Array.of(value), []);
    const result = await this.session.run({
      audio: new this.ort.Tensor('float32', audio, [1, audio.length]), fmin: scalar(min * octave), fmax: scalar(max * octave),
    });
    const pitch = result.pitch.data as Float32Array;
    const confidences = result.confidence.data as Float32Array;
    const at = pitch.length - 1 - FRAME_FROM_END;
    const confidence = confidences[at];
    return { pitch: confidence >= 0.5 ? 69 + 12 * Math.log2(pitch[at] / octave / 440) : null, confidence, rms };
  }
}
