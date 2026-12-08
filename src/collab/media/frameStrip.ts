/**
 * The frame number of a streamed picture, painted as black and white blocks below it. Video codecs and browsers keep
 * no data per picture, but these blocks survive any quality; the check part rejects what was misread.
 */
const FRAME_BITS = 24, CHECK_BITS = 16;
export const STRIP_BLOCKS = FRAME_BITS + CHECK_BITS;
export const STRIP_HEIGHT = 16;

function check(frame: number, compositionId: string): number {
  let hash = 2166136261;
  for (const char of `${compositionId}:${frame}`) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  return (hash ^ hash >>> 16) & 0xffff;
}
/** White blocks, first to last. */
export function stripBits(frame: number, compositionId: string): boolean[] {
  const sum = check(frame, compositionId);
  return Array.from({ length: STRIP_BLOCKS }, (_, index) => index < FRAME_BITS ? (frame >> index & 1) === 1 : (sum >> index - FRAME_BITS & 1) === 1);
}
export function drawStrip(context: CanvasRenderingContext2D, frame: number, compositionId: string, y: number, width: number): void {
  const block = width / STRIP_BLOCKS;
  context.fillStyle = '#000'; context.fillRect(0, y, width, STRIP_HEIGHT); context.fillStyle = '#fff';
  stripBits(frame, compositionId).forEach((white, index) => { if (white) context.fillRect(index * block, y, block, STRIP_HEIGHT); });
}
/** `pixels`: one RGBA pixel per block. Null when the picture shows another composition or cannot be read. */
export function readStrip(pixels: Uint8ClampedArray, compositionId: string): number | null {
  let frame = 0, sum = 0;
  for (let index = 0; index < STRIP_BLOCKS; index++) if (pixels[index * 4 + 1]! > 127) { if (index < FRAME_BITS) frame |= 1 << index; else sum |= 1 << index - FRAME_BITS; }
  return sum === check(frame, compositionId) ? frame : null;
}
