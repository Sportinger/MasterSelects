// Connection to tools/live-stems-server (protocol in its server.py): sends the
// sound, gets the split bass and melody back. Reconnects while it is wanted.

import { VOICE_WINDOW } from './voicePitch';
import { LIVE_INSTRUMENTS, type LiveInstrument, type LivePart, type LiveSplitMode, type LiveSplitState } from './liveVoicesTypes';

const URL = 'ws://127.0.0.1:5566';
const HEADER = 8;
const RETRY_MS = 3000;

export interface StemsStep {
  bass: Float32Array;
  melody: Float32Array;
  rms: Record<LivePart, number>;
  passMs: number;
}

export class StemsClient {
  state: LiveSplitState = 'off';
  instruments: Record<LiveInstrument, number> | null = null;
  private mode: LiveSplitMode = 'off';
  private socket: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private readonly onStep: (step: StemsStep) => void;
  private readonly onError: (message: string) => void;

  constructor(onStep: (step: StemsStep) => void, onError: (message: string) => void) {
    this.onStep = onStep;
    this.onError = onError;
  }

  setMode(mode: LiveSplitMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    clearTimeout(this.retry);
    const old = this.socket;
    this.socket = null;
    old?.close();
    this.instruments = null;
    this.state = 'off';
    if (mode !== 'off') this.connect();
  }

  send(samples: Float32Array): void {
    if (this.state === 'on' && this.socket?.readyState === WebSocket.OPEN) this.socket.send(samples as Float32Array<ArrayBuffer>);
  }

  private connect(): void {
    if (this.state !== 'offline') this.state = 'connecting';
    const socket = new WebSocket(URL);
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => socket.send(JSON.stringify({ type: 'start', quality: this.mode }));
    socket.onmessage = ({ data }: MessageEvent<ArrayBuffer | string>) => {
      if (this.socket !== socket) return;
      if (typeof data === 'string') this.handleText(data);
      else this.handleStep(new Float32Array(data));
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.state = 'offline';
      this.instruments = null;
      this.retry = setTimeout(() => this.connect(), RETRY_MS);
    };
  }

  private handleText(text: string): void {
    const message = JSON.parse(text) as { type: string; state?: string; message?: string; scores?: Partial<Record<LiveInstrument, number>> };
    if (message.type === 'status') this.state = message.state === 'ready' ? 'on' : 'loading';
    else if (message.type === 'error') this.onError(`Split instruments: ${message.message}`);
    else if (message.type === 'instruments') {
      this.instruments = Object.fromEntries(LIVE_INSTRUMENTS.map((name) => [name, message.scores?.[name] ?? 0])) as Record<LiveInstrument, number>;
    }
  }

  private handleStep(data: Float32Array): void {
    if (data.length !== HEADER + 2 * VOICE_WINDOW) return;
    const [drums, bass, rest, vocals, passMs] = data;
    this.onStep({
      bass: data.subarray(HEADER, HEADER + VOICE_WINDOW),
      melody: data.subarray(HEADER + VOICE_WINDOW),
      rms: { drums, bass, vocals, rest },
      passMs,
    });
  }
}
