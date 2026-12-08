/**
 * Keeps a decoded video frame alive until the GPU has read it.
 *
 * A hardware decoder writes into a small pool of surfaces, and closing a VideoFrame
 * returns its surface to that pool. WebGPU work that reads the frame is only queued at
 * that moment. Chrome on Windows does not make the decoder wait for it: the next picture
 * was decoded into the surface first, and HEVC exports contained a later frame or a mix
 * of two (measured on an NVIDIA T4: 10 of 20 exports, none with the surface held).
 * Frame owners may therefore close a frame right after submitting; the clone held here
 * is closed when the queue has finished that work.
 */
/** An import that is never submitted must not keep a decoder surface for good. */
const UNSUBMITTED_RELEASE_MS = 1000;

export interface VideoFrameGpuHold {
  /** For `importExternalTexture`: read by a later `submit`. */
  untilSubmitted(source: unknown): void;
  /** For a queue operation that was just issued and reads the source itself. */
  untilQueueDone(source: unknown): void;
}

function cloneFrame(source: unknown): VideoFrame | null {
  if (typeof VideoFrame === 'undefined' || !(source instanceof VideoFrame)) return null;
  // A closed frame cannot be cloned; the import itself reports that.
  try { return source.clone(); } catch { return null; }
}

/** Wraps `queue.submit`; install once per device. */
export function installVideoFrameGpuHold(queue: GPUQueue): VideoFrameGpuHold {
  let imported: VideoFrame[] = [];
  let reading: VideoFrame[] = [];
  let scheduled = false;
  let unsubmittedTimer: ReturnType<typeof setTimeout> | undefined;

  const releaseWhenDone = (): void => {
    if (scheduled || reading.length === 0) return;
    scheduled = true;
    // After the running task: one frame can be read by several submits.
    queueMicrotask(() => {
      scheduled = false;
      const frames = reading;
      reading = [];
      const release = () => { for (const frame of frames) frame.close(); };
      queue.onSubmittedWorkDone().then(release, release);
    });
  };
  const readImported = (): void => {
    clearTimeout(unsubmittedTimer);
    unsubmittedTimer = undefined;
    if (imported.length === 0) return;
    reading.push(...imported);
    imported = [];
    releaseWhenDone();
  };

  const submitNative = queue.submit.bind(queue);
  queue.submit = (commandBuffers) => {
    submitNative(commandBuffers);
    readImported();
  };

  return {
    untilSubmitted(source) {
      const frame = cloneFrame(source);
      if (!frame) return;
      imported.push(frame);
      unsubmittedTimer ??= setTimeout(readImported, UNSUBMITTED_RELEASE_MS);
    },
    untilQueueDone(source) {
      const frame = cloneFrame(source);
      if (!frame) return;
      reading.push(frame);
      releaseWhenDone();
    },
  };
}
