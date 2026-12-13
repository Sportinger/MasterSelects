/**
 * Restoring a link must not enqueue a byte-for-byte read of the library.
 * Only suppress speculative work for this exact file object. A consumer that needs
 * a verified identity still goes through prepareArtifactSourceVersion.
 */
const linked = new WeakSet<Blob>();

export function deferSourceIdentity(file: Blob): void {
  linked.add(file);
}

export function isSourceIdentityDeferred(file: Blob | undefined): boolean {
  return !!file && linked.has(file);
}
