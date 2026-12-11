// Setup module for docs clips and pictures ({ "module": "scripts/doc-clips/setup/bake-depth.mjs", "args": { … }, "as": "depth" }):
// bakes a depth video of an imported media file the way Properties → Depth does (the depth model is downloaded
// once, about 99 MB, then cached) and adds it to the Media panel. Runs in the page (no imports; docShot.importApp).
//   args: { "file": "<media file name>", "from": 1.5, "to": 2.5, "fps": 10 | 15 | 30, "edge": 518,
//           "smoothing": 0.75, "invert": false, "name": "<media name of the result>" }
// Returns { id, name } of the depth media ("$depth.id" in later steps).
export default async function (docShot, args) {
  const { depthRuntime } = await docShot.importApp('/src/services/depthEstimation/depthRuntime.ts');
  const { bakeDepthMedia } = await docShot.importApp('/src/services/depthEstimation/bakeDepthMedia.ts');
  const source = docShot.stores.media.getState().files.find((file) => file.name === args.file);
  if (!source) throw new Error(`bake-depth: no media "${args.file}" (media: ${docShot.stores.media.getState().files.map((file) => file.name).join(', ')})`);
  const abort = new AbortController();
  const progress = () => {};
  await depthRuntime.prepare(abort.signal, progress);
  const from = args.from ?? 0, to = args.to ?? Math.min(source.duration ?? 2, from + 2);
  const name = args.name ?? `${source.name.replace(/\.[^.]+$/, '')} - Depth.mp4`;
  const media = await bakeDepthMedia(source, name, { url: source.url, file: source.file, from, to, fps: args.fps ?? 10, edge: args.edge ?? 518,
    smoothing: args.smoothing ?? 0.75, invert: args.invert ?? false, signal: abort.signal, progress }, () => true);
  return { id: media.id, name: media.name };
}
