// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FFmpegBridge } from '../../src/engine/ffmpeg/FFmpegBridge';
import { runFFmpegCommand, type FFmpegRunnableCore } from '../../src/engine/ffmpeg/bridge/ffmpegCoreRun';
import type { FFmpegExportSettings } from '../../src/engine/ffmpeg/types';

const FRAME_BYTES = 8; // 2x1 RGBA
const settings: FFmpegExportSettings = {
  codec: 'mjpeg', container: 'mov', width: 2, height: 1, fps: 30, startTime: 0, endTime: 1,
};

/** A core whose nth run (1-based) traps; each output file holds the bytes of its inputs. */
function fakeCore(crashes: number[] = []) {
  const files = new Map<string, Uint8Array | string>();
  let runs = 0;
  const core = {
    FS: {
      writeFile: (file: string, data: Uint8Array | string) => { files.set(file, typeof data === 'string' ? data : data.slice()); },
      readFile: (file: string) => files.get(file) as Uint8Array<ArrayBuffer>,
      unlink: (file: string) => { files.delete(file); },
      readdir: (dir: string) => ['.', '..', ...[...files.keys()].filter(file => file.startsWith(`${dir}/`)).map(file => file.slice(dir.length + 1))],
      mkdir: () => undefined,
      stat: (file: string) => ({ size: files.get(file)?.length ?? 0 }),
    },
    exec: vi.fn((...args: string[]) => {
      runs += 1;
      if (crashes.includes(runs)) throw new WebAssembly.RuntimeError('memory access out of bounds');
      const input = args[args.indexOf('-i') + 1];
      const output = args[args.length - 1];
      const parts = input.endsWith('.ffconcat')
        ? [...(files.get(input) as string).matchAll(/file '([^']+)'/g)].map(match => files.get(match[1]) as Uint8Array)
        : [files.get(input) as Uint8Array];
      files.set(output, new Uint8Array(parts.flatMap(part => [...part])));
      return 0;
    }),
    setLogger: () => undefined, setProgress: () => undefined, reset: () => undefined, ret: 0,
  };
  return { core, files };
}

function bridgeWith(...cores: unknown[]) {
  const bridge = new FFmpegBridge();
  const internals = bridge as unknown as { ffmpeg: unknown };
  internals.ffmpeg = cores.shift();
  const load = vi.spyOn(bridge, 'load').mockImplementation(async () => { internals.ffmpeg ??= cores.shift(); });
  return { bridge, load };
}

async function exportFrames(bridge: FFmpegBridge, count: number): Promise<number[]> {
  const stream = await bridge.openFrameStream(settings, count, { segmentBudgetBytes: 2 * FRAME_BYTES });
  try {
    for (let frame = 0; frame < count; frame += 1) await stream.writeFrame(new Uint8Array(FRAME_BYTES).fill(frame));
    const bytes = new Uint8Array(await (await stream.finish()).arrayBuffer());
    return [...bytes].filter((_, index) => index % FRAME_BYTES === 0);
  } finally {
    stream.abort();
  }
}

describe('FFmpeg export after a core crash', () => {
  it.each([['a segment', 3], ['the final join', 5]])('repeats %s on a fresh core and keeps every frame in order', async (_where, run) => {
    const first = fakeCore([run]);
    const second = fakeCore();
    const { bridge, load } = bridgeWith(first.core, second.core);
    expect(await exportFrames(bridge, 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(load).toHaveBeenCalledOnce();
    expect(first.files.size).toBe(0);
    expect(second.files.size).toBe(0);
  });

  it('stops after the second crash at the same segment', async () => {
    const second = fakeCore([1]);
    const { bridge, load } = bridgeWith(fakeCore([3]).core, second.core, fakeCore().core);
    await expect(exportFrames(bridge, 8)).rejects.toThrow(/crashed twice.*memory access out of bounds/);
    expect(load).toHaveBeenCalledOnce();
    expect(second.core.exec).toHaveBeenCalledOnce();
  });

  it('does not repeat a command that FFmpeg itself refused', async () => {
    const { core } = fakeCore();
    core.exec.mockReturnValue(1);
    const { bridge, load } = bridgeWith(core, fakeCore().core);
    await expect(exportFrames(bridge, 4)).rejects.toThrow('exited with code 1');
    expect(load).not.toHaveBeenCalled();
  });
});

describe('the shipped FFmpeg core', () => {
  it('runs 90 MJPEG commands on one core (it crashed at the 65th)', { timeout: 120_000 }, async () => {
    const directory = path.resolve(__dirname, '../../node_modules/@ffmpeg/core/dist/umd');
    const createCore = createRequire(import.meta.url)(path.join(directory, 'ffmpeg-core.js')) as (options: object) => Promise<FFmpegRunnableCore & {
      FS: { writeFile(file: string, data: Uint8Array): void; stat(file: string): { size: number } };
      reset(): void; setLogger(logger: () => void): void;
    }>;
    const core = await createCore({ wasmBinary: readFileSync(path.join(directory, 'ffmpeg-core.wasm')) });
    core.setLogger(() => undefined);
    core.FS.writeFile('/frames.raw', new Uint8Array(64 * 64 * 4 * 2).map((_, index) => (index * 31) >> 3));
    const stackPointer = core.asm?.Ca?.();
    expect(stackPointer).toBeGreaterThan(0);
    for (let run = 1; run <= 90; run += 1) {
      const exitCode = runFFmpegCommand(core, ['-nostdin', '-y', '-v', 'info', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '64x64', '-r', '30',
        '-i', '/frames.raw', '-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj422p', '-an', '-frames:v', '2', '/out.mov']);
      core.reset();
      expect(exitCode, `run ${run}`).toBe(0);
    }
    expect(core.asm?.Ca?.()).toBe(stackPointer);
    expect(core.FS.stat('/out.mov').size).toBeGreaterThan(1000);
  });
});
