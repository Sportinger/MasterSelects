/**
 * Textures made from a page element (image or canvas), kept as long as that element is alive. The cache does not
 * keep the element alive itself: otherwise every deleted clip that was shown once would hold its pixels and its
 * texture until the project closes. Whoever draws a layer holds its element, so a texture never goes mid-use.
 */
export class SourceTextureCache<Source extends object, Entry extends { readonly texture: GPUTexture }> {
  private entries = new WeakMap<Source, Entry>();
  private readonly live = new Set<Entry>();
  private readonly onRelease: (entry: Entry) => void;
  private readonly collected = new FinalizationRegistry<Entry>(entry => this.release(entry));

  constructor(onRelease: (entry: Entry) => void = () => {}) { this.onRelease = onRelease; }

  get size(): number { return this.live.size; }
  get(source: Source): Entry | undefined { return this.entries.get(source); }
  set(source: Source, entry: Entry): void {
    this.delete(source);
    this.entries.set(source, entry);
    this.live.add(entry);
    this.collected.register(source, entry, entry);
  }
  /** Destroys the texture of this source. */
  delete(source: Source): void {
    const entry = this.entries.get(source);
    if (!entry) return;
    this.entries.delete(source);
    this.release(entry);
  }
  clear(): void {
    this.entries = new WeakMap();
    for (const entry of [...this.live]) this.release(entry);
  }
  private release(entry: Entry): void {
    if (!this.live.delete(entry)) return;
    this.collected.unregister(entry);
    entry.texture.destroy();
    this.onRelease(entry);
  }
}
