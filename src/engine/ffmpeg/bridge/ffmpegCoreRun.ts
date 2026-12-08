// Running commands on one FFmpeg core again and again without wearing it out.
//
// FFmpeg ends every command through exit(), which leaves the wasm call by a JS exception. The
// function epilogues never run, so the wasm stack pointer stays 224 bytes lower each time. The
// stack of @ffmpeg/core 0.12 is only 64 KB: MJPEG (52 KB deep) ran into the static data below it
// after about 60 commands, ProRes after about 146, as "memory access out of bounds" or "index out
// of bounds". A segmented export runs one command per segment.

import { Logger } from '../../../services/logger';

const log = Logger.create('FFmpegBridge');

/** Minified wasm exports of @ffmpeg/core 0.12.6: stackSave and stackRestore. */
interface FFmpegCoreStackExports {
  Ca?: () => number;
  Da?: (pointer: number) => void;
}

export interface FFmpegRunnableCore {
  exec?: (...args: string[]) => number;
  callMain?: (args: string[]) => number;
  HEAPU8?: Uint8Array;
  /** Raw wasm exports. */
  asm?: FFmpegCoreStackExports;
}

/** The core trapped, aborted or was replaced during a command: it must not run another one. */
export class FFmpegCoreCrashError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'FFmpegCoreCrashError';
    if (cause !== undefined) Object.assign(this, { cause });
  }
}

/** Exit code the core reports when the command aborted instead of finishing (set by reset()). */
const ABORTED_EXIT_CODE = -1;

let reportedMissingStack = false;

function readStackPointer(core: FFmpegRunnableCore): number | null {
  const pointer = typeof core.asm?.Ca === 'function' && typeof core.asm.Da === 'function' ? core.asm.Ca() : null;
  if (typeof pointer === 'number' && pointer > 0 && pointer % 16 === 0 && pointer < (core.HEAPU8?.byteLength ?? 0)) return pointer;
  if (core.asm && !reportedMissingStack) {
    reportedMissingStack = true;
    log.warn('This FFmpeg core exposes no stack pointer; it wears out after about 60 commands and is then reloaded');
  }
  return null;
}

/** Runs one command and puts the stack pointer back. Throws FFmpegCoreCrashError when the core is unusable afterwards. */
export function runFFmpegCommand(core: FFmpegRunnableCore, args: string[]): number {
  const stackPointer = readStackPointer(core);
  let exitCode: number;
  try {
    if (typeof core.exec === 'function') exitCode = core.exec(...args);
    else if (typeof core.callMain === 'function') exitCode = core.callMain(args);
    else throw new Error('Loaded FFmpeg core has no executable entry point.');
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError)) throw error;
    throw new FFmpegCoreCrashError(`FFmpeg crashed (${error.message})`, error);
  }
  if (exitCode === ABORTED_EXIT_CODE) throw new FFmpegCoreCrashError('FFmpeg aborted');
  if (stackPointer !== null) core.asm?.Da?.(stackPointer);
  return exitCode;
}
