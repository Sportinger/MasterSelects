import { fetchModelBytes } from '../assets/modelRuntimeCache/io';
import { rememberProjectionPictureSize } from './projectionPicture';
import { Logger } from '../../../services/logger';

const log = Logger.create('ProjectionAsset');
export const PROJECTION_EXTENSION = 'MASTERSELECTS_projection';

export interface ProjectionAssetMeta {
  version: 1;
  /** Light map size in texels and its tiles; texels outside every tile hold one value per face. */
  atlas: [number, number];
  tiles: { x: number; y: number; size: number; sigma: number }[];
  /** Grid of picture regions the bounced light is stored for. */
  cells: [number, number];
  /** Projector raster and the half-size mask of the pixels that reach the glass. */
  image: [number, number];
  mask: [number, number];
  lumens: number;
  /** Lens position and the rectangle the raster fills on the plane z, in metres, y up. */
  projector: [number, number, number];
  rect: { x0: number; x1: number; y0: number; y1: number; z: number };
  vertexCount: number; glassVertexCount: number; probeCount: number; photonCount: number;
  center: [number, number, number];
  maxDim: number;
}
const VIEWS = ['vertices', 'glass', 'photons', 'irradiance', 'transmitted', 'bounce', 'mask'] as const;
export type ProjectionAsset = { meta: ProjectionAssetMeta } & Record<typeof VIEWS[number], Uint8Array<ArrayBuffer>>;

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Baked light paths of a GLB, or null when the file has none. */
export async function parseProjectionAsset(bytes: ArrayBuffer): Promise<ProjectionAsset | null> {
  const view = new DataView(bytes);
  if (bytes.byteLength < 28 || view.getUint32(0, true) !== 0x46546c67) return null;
  const jsonLength = view.getUint32(12, true);
  if (20 + jsonLength > bytes.byteLength) return null;
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)));
  const extension = json.extensions?.[PROJECTION_EXTENSION] as (ProjectionAssetMeta & { views: Record<string, number> }) | undefined;
  if (!extension) return null;
  if (extension.version !== 1) throw new Error(`Unsupported projection data version ${String(extension.version)}`);
  const binary = 28 + jsonLength;
  const parts = await Promise.all(VIEWS.map(async name => {
    const source = json.bufferViews[extension.views[name]];
    return [name, await gunzip(new Uint8Array(bytes, binary + (source.byteOffset ?? 0), source.byteLength))] as const;
  }));
  return { meta: extension, ...Object.fromEntries(parts) as Record<typeof VIEWS[number], Uint8Array<ArrayBuffer>> };
}

/** Projection data per model URL: undefined while loading, null for models without any. */
export class ProjectionAssetCache {
  private readonly entries = new Map<string, ProjectionAsset | null | undefined>();
  private readonly onReady: () => void;
  constructor(onReady: () => void) { this.onReady = onReady; }

  get(url: string): ProjectionAsset | null | undefined {
    if (!this.entries.has(url)) {
      this.entries.set(url, undefined);
      void fetchModelBytes(url)
        .then(file => file ? parseProjectionAsset(file.bytes) : null)
        .catch(error => { log.warn('Projection data could not be read', error); return null; })
        .then(asset => { if (this.entries.has(url)) { this.entries.set(url, asset); if (asset) rememberProjectionPictureSize(asset.meta.image); this.onReady(); } });
    }
    return this.entries.get(url);
  }

  keep(urls: ReadonlySet<string>): void { for (const url of this.entries.keys()) if (!urls.has(url)) this.entries.delete(url); }
  clear(): void { this.entries.clear(); }
}
