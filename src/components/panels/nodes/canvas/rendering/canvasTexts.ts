// Words the node canvas paints. The painter also runs in a worker, which has no chosen language,
// so the main thread translates them (buildCanvasScene) and sends them along with every scene.

export interface CanvasTexts {
  bypass: string;
  values: string;
  waitingForPreview: string;
  textureTint: string;
  solidColor: string;
}

export const ENGLISH_CANVAS_TEXTS: CanvasTexts = {
  bypass: 'Byp', values: 'Values', waitingForPreview: 'Waiting for preview', textureTint: 'Texture × tint', solidColor: 'Solid color',
};

let current: CanvasTexts = ENGLISH_CANVAS_TEXTS;

/** The texts of the last scene; English until a scene has arrived. */
export const canvasTexts = (): CanvasTexts => current;

export function setCanvasTexts(texts: CanvasTexts | undefined) {
  if (texts) current = texts;
}
