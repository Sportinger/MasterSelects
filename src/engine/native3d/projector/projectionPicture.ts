// Picture format of the projector in the loaded light bake. A projector track composes its clips in this format.
let size: readonly [number, number] = [1200, 1920];
let revision = 0;

export function rememberProjectionPictureSize(next: readonly [number, number]): void {
  if (next[0] === size[0] && next[1] === size[1]) return;
  size = [next[0], next[1]];
  revision += 1;
}
export const getProjectionPictureSize = (): readonly [number, number] => size;
/** Changes when a bake with another picture format was loaded: cached layers are out of date then. */
export const getProjectionPictureRevision = (): number => revision;
