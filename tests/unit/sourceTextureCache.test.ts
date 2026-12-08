import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextureManager } from '../../src/engine/texture/TextureManager';

afterEach(() => vi.unstubAllGlobals());

/** Canvas textures without a browser; `collect` does what the garbage collector does once a canvas is gone. */
function setup() {
  const registered: { source: WeakKey; run: () => void; token?: WeakKey }[] = [];
  vi.stubGlobal('FinalizationRegistry', class {
    private readonly callback: (held: unknown) => void;
    constructor(callback: (held: unknown) => void) { this.callback = callback; }
    register(source: WeakKey, held: unknown, token?: WeakKey) { registered.push({ source, token, run: () => this.callback(held) }); }
    unregister(token: WeakKey) { const at = registered.findIndex(item => item.token === token); if (at >= 0) registered.splice(at, 1); return at >= 0; }
  });
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 1, COPY_DST: 2, RENDER_ATTACHMENT: 4 });
  const textures: { destroy: ReturnType<typeof vi.fn> }[] = [];
  const device = {
    limits: { maxTextureDimension2D: 8192 }, queue: { copyExternalImageToTexture() {} },
    createTexture: () => { const texture = { destroy: vi.fn(), createView: () => ({}) }; textures.push(texture); return texture; },
  } as unknown as GPUDevice;
  const canvas = () => { const element = document.createElement('canvas'); element.width = 64; element.height = 36; return element; };
  return { manager: new TextureManager(device), textures, canvas, collect: (source: WeakKey) => { for (const item of registered.filter(one => one.source === source)) item.run(); } };
}

describe('textures of canvases and images', () => {
  it('go with the canvas of a deleted clip, while other clips keep theirs', () => {
    const { manager, textures, canvas, collect } = setup(), deleted = canvas(), kept = canvas();
    manager.createCanvasSourceTexture(deleted); const texture = manager.createCanvasTexture(kept);
    collect(deleted);
    expect(textures.map(one => one.destroy.mock.calls.length)).toEqual([1, 0]);
    expect(manager.createCanvasTexture(kept)).toBe(texture);
  });

  it('are destroyed once, also when the canvas is collected after its texture was replaced or cleared', () => {
    const { manager, textures, canvas, collect } = setup(), element = canvas();
    manager.createCanvasTexture(element); element.width = 128; manager.createCanvasTexture(element);
    expect(textures.map(one => one.destroy.mock.calls.length)).toEqual([1, 0]);
    manager.clearCaches(); collect(element);
    expect(textures.map(one => one.destroy.mock.calls.length)).toEqual([1, 1]);
    expect(manager.getCachedCanvasTexture(element)).toBeUndefined();
  });
});
