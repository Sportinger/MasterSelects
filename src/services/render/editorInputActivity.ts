// When the editor last handled live controller input (MIDI). The render loop reads it: a heavy
// paused render does not start between handling that input and the next frame's paint, so the
// controls the input moved (MIDI Controller panel) paint first and the render shows its values.

let lastInputAt = Number.NEGATIVE_INFINITY;

export function markEditorInputActivity(now: number = performance.now()): void {
  lastInputAt = now;
}

export function getLastEditorInputActivity(): number {
  return lastInputAt;
}
