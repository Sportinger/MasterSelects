// In-memory File System Access handles for collect tests: a folder tree with per-handle permissions.
export class MockFile {
  kind = 'file' as const; bytes = new Uint8Array(); permission: PermissionState; removed = false; name: string; parent: MockDirectory;
  remove?: () => Promise<void>;
  constructor(name: string, parent: MockDirectory, permission: PermissionState = 'granted', removable = true) {
    this.name = name; this.parent = parent; this.permission = permission;
    if (removable) this.remove = async () => { this.parent.entries.delete(this.name); this.removed = true; };
  }
  lastModified = 1000;
  async getFile() { return new File([this.bytes.slice()], this.name, { lastModified: this.lastModified }); }
  async isSameEntry(other: unknown) { return other === this; }
  async createWritable() {
    const parts: Uint8Array[] = [];
    const store = (bytes: Uint8Array) => { this.bytes = bytes; };
    return { async write(chunk: Uint8Array) { parts.push(chunk.slice()); }, async close() { store(new Uint8Array(await new Blob(parts).arrayBuffer())); }, async abort() {} };
  }
  async queryPermission() { return this.permission; }
  async requestPermission() { return this.permission === 'prompt' ? 'granted' : this.permission; }
}
export class MockDirectory {
  kind = 'directory' as const; entries = new Map<string, MockFile | MockDirectory>(); name: string; permission: PermissionState; asked = 0;
  constructor(name: string, permission: PermissionState = 'granted') { this.name = name; this.permission = permission; }
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    let entry = this.entries.get(name);
    if (!entry && options?.create) { entry = new MockDirectory(name); this.entries.set(name, entry); }
    if (!(entry instanceof MockDirectory)) throw new DOMException('missing', entry ? 'TypeMismatchError' : 'NotFoundError');
    return entry;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    let entry = this.entries.get(name);
    if (!entry && options?.create) { entry = new MockFile(name, this); this.entries.set(name, entry); }
    if (!(entry instanceof MockFile)) throw new DOMException('missing', entry ? 'TypeMismatchError' : 'NotFoundError');
    return entry;
  }
  async removeEntry(name: string) {
    if (this.permission !== 'granted') throw new DOMException('denied', 'NotAllowedError');
    if (!this.entries.delete(name)) throw new DOMException('missing', 'NotFoundError');
  }
  /** Path of `target` below this folder, like FileSystemDirectoryHandle.resolve(), or null. */
  async resolve(target: unknown): Promise<string[] | null> {
    for (const [name, entry] of this.entries) {
      if (entry === target) return [name];
      const below = entry instanceof MockDirectory ? await entry.resolve(target) : null;
      if (below) return [name, ...below];
    }
    return null;
  }
  async queryPermission() { return this.permission; }
  async requestPermission() { this.asked += 1; return this.permission === 'prompt' ? (this.permission = 'granted') : this.permission; }
}
export const asDir = (directory: MockDirectory) => directory as unknown as FileSystemDirectoryHandle;
