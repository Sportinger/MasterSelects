import { Logger } from '../../../services/logger';
import type { SplatGraphBranch } from '../../../types/splatGraph';
import { invertMat4 } from '../../native3d/pathtrace/runtime/ptFrameUniforms';
import { createIdentityIndexBuffer, createSplatDataBindGroup } from '../core/splatRenderer/sceneUpload';
import type { SplatSceneGpuResources } from '../core/splatRenderer/sceneResources';
import { lodShWords, readLodChunk, type LodPackage } from './lodPackage';
import { displaceLodPoint, localCamera, lodLeafDistance, selectLodLevels } from './lodSelection';

const log = Logger.create('SplatLod');

/** Pool page size in splats; chunks occupy whole pages, which need not be contiguous. */
export const LOD_PAGE = 4096;
/** Default splat budget, as in SuperSplat's streamed LOD viewer. */
export const DEFAULT_LOD_BUDGET = 4_000_000;
const MAX_PARALLEL_LOADS = 3;

interface Resident { pages: number[]; count: number; ready: boolean; lastUsed: number }

/** The default view: the composition preview. Edit views and other preview targets pass their own key. */
export const DEFAULT_LOD_VIEW = 'main';

/**
 * What one view draws: its own level choice per leaf, draw list and load wishes. Views share the chunk
 * pool, so a chunk one view loaded serves every view, but no view draws another view's level choice.
 */
interface LodView {
  lastFrameKey: string;
  shown: Int8Array;
  queue: { leaf: number; level: number }[];
  indexBuffer: GPUBuffer | null;
  indexCapacity: number;
  drawCount: number;
  listDirty: boolean;
}

/**
 * A streamed LOD scene: a fixed GPU pool of pages holding the leaf chunks of the levels in use, plus
 * the list of pool slots currently drawn. The coarsest level of every leaf is loaded first and stays
 * resident, so a leaf always has something to show; finer levels stream in near the camera, replace the
 * coarser one only once they are uploaded, and are evicted (least recently used) when the pool runs
 * full. Drawing goes through the graph compute with `indices` as its source list.
 */
export class SplatLodScene {
  readonly scene: SplatSceneGpuResources;
  private readonly capacityPages: number;
  private readonly freePages: number[] = [];
  private readonly resident = new Map<number, Resident>();
  private readonly views = new Map<string, LodView>();
  /** Coarsest level per leaf once resident: the start of every new view. */
  private readonly baseShown: Int8Array;
  private readonly centers: [number, number, number][];
  private readonly radii: number[];
  private loading = 0;
  private frame = 0;
  private list?: Uint32Array;
  private warned = new Set<string>();
  private disposed = false;

  private readonly device: GPUDevice;
  private readonly key: string;
  private readonly pkg: LodPackage;
  private readonly budget: number;
  private readonly onChunk: () => void;

  constructor(device: GPUDevice, layout: GPUBindGroupLayout, key: string, pkg: LodPackage, budget: number, onChunk: () => void) {
    this.device = device; this.key = key; this.pkg = pkg; this.budget = budget; this.onChunk = onChunk;
    const coarsest = pkg.counts[pkg.levels - 1] ?? 0;
    const maxSplats = Math.floor(device.limits.maxStorageBufferBindingSize / 56);
    const wanted = Math.ceil((budget * 1.25 + coarsest) / LOD_PAGE) + pkg.leaves.length;
    this.capacityPages = Math.min(wanted, Math.floor(maxSplats / LOD_PAGE));
    if (this.capacityPages < wanted) this.warn('pool', `LOD pool clamped to ${this.capacityPages * LOD_PAGE} splats by the GPU storage limit.`);
    const capacity = this.capacityPages * LOD_PAGE;
    for (let page = this.capacityPages - 1; page >= 0; page -= 1) this.freePages.push(page);
    const splatBuffer = device.createBuffer({ label: `splat-lod-data-${key}`, size: capacity * 56, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const words = lodShWords(pkg);
    const shBuffer = words > 0 ? device.createBuffer({ label: `splat-lod-sh-${key}`, size: capacity * words * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }) : null;
    const identityIndexBuffer = createIdentityIndexBuffer(device, capacity, key);
    this.scene = { splatBuffer, splatCount: capacity, shBuffer, shCoeffsPerChannel: shBuffer ? pkg.shCoeffsPerChannel : 0, identityIndexBuffer,
      bindGroup: createSplatDataBindGroup(device, layout, splatBuffer, identityIndexBuffer, `splat-lod-bind-group-${key}`),
      workerSorter: null, workerSortedBindGroup: null, activeWorkerSortedBindGroup: null };
    this.baseShown = new Int8Array(pkg.leaves.length).fill(-1);
    this.centers = pkg.leaves.map(leaf => [0, 1, 2].map(a => (leaf.min[a] + leaf.max[a]) / 2) as [number, number, number]);
    this.radii = pkg.leaves.map(leaf => Math.hypot(leaf.max[0] - leaf.min[0], leaf.max[1] - leaf.min[1], leaf.max[2] - leaf.min[2]) / 2);
  }

  /** Load the coarsest level of every leaf; resolves once the whole scene is drawable. */
  async loadBase(): Promise<void> {
    const level = this.pkg.levels - 1;
    await Promise.all(this.pkg.leaves.map(async (_, leaf) => {
      await this.load(leaf, level);
      if (this.resident.get(this.chunkKey(leaf, level))?.ready) this.baseShown[leaf] = level;
    }));
    for (const view of this.views.values()) { view.shown.set(this.baseShown); view.listDirty = true; }
  }

  private view(viewKey: string): LodView {
    let view = this.views.get(viewKey);
    if (!view) {
      view = { lastFrameKey: '', shown: Int8Array.from(this.baseShown), queue: [], indexBuffer: null, indexCapacity: 0, drawCount: 0, listDirty: true };
      this.views.set(viewKey, view);
    }
    return view;
  }

  /** Forget a closed view: its draw list buffer and its load wishes. Chunks stay in the shared pool. */
  releaseView(viewKey: string): void {
    if (viewKey === DEFAULT_LOD_VIEW) return;
    const view = this.views.get(viewKey); if (!view) return;
    this.views.delete(viewKey);
    this.retire(view.indexBuffer);
  }

  get viewCount(): number { return this.views.size; }

  /** Choose levels for this view's camera, start missing loads and return the slots it draws this frame. */
  prepare(viewMatrix: Float32Array, worldMatrix: Float32Array, branch: SplatGraphBranch | undefined, time: number, budgetOverride: number,
    viewKey = DEFAULT_LOD_VIEW) {
    const view = this.view(viewKey);
    const operations = branch?.operations ?? [];
    const budget = budgetOverride > 0 ? budgetOverride : this.budget;
    const frameKey = JSON.stringify([Array.from(viewMatrix), Array.from(worldMatrix), operations, time, budget]);
    if (frameKey !== view.lastFrameKey) {
      view.lastFrameKey = frameKey; this.frame += 1;
      const camera = localCamera(viewMatrix, invertMat4(worldMatrix));
      const views = this.pkg.leaves.map((leaf, i) => ({
        distance: lodLeafDistance(displaceLodPoint(this.centers[i], operations, time), this.radii[i], camera),
        counts: leaf.lods.map(range => range?.count ?? 0),
      }));
      const choice = selectLodLevels(views, this.pkg.levels, budget);
      if (choice.overBudget) this.warn('budget', `Splat LOD budget ${budget} is below the coarsest level (${choice.splats} splats); drawing the coarsest level.`);
      const order = views.map((view, leaf) => ({ leaf, distance: view.distance })).toSorted((a, b) => a.distance - b.distance);
      view.queue = [];
      for (const { leaf } of order) this.want(view, leaf, this.availableLevel(leaf, choice.levels[leaf]));
      this.pump();
    }
    if (view.listDirty) this.writeList(view, viewKey);
    return { indices: view.indexBuffer!, count: view.drawCount };
  }

  /** True while chunks for the last selection of any view are still streaming in. */
  get pending(): boolean { return this.loading > 0 || [...this.views.values()].some(view => view.queue.length > 0); }

  /** Resolves once every chunk requested by the last selection is resident (or failed). */
  async whenIdle(timeoutMs = 30000): Promise<boolean> {
    const until = performance.now() + timeoutMs;
    while (this.pending && !this.disposed) {
      if (performance.now() > until) return false;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return true;
  }

  /** Stop streaming and free the draw list; the pool buffers are released with `scene`. */
  dispose(): void {
    this.disposed = true;
    for (const view of this.views.values()) view.indexBuffer?.destroy();
    this.views.clear();
  }

  /** A draw list buffer a recorded pass may still read: destroy it once submitted work is done. */
  private retire(buffer: GPUBuffer | null) {
    if (!buffer) return;
    void this.device.queue.onSubmittedWorkDone().then(() => buffer.destroy(), () => buffer.destroy());
  }

  private chunkKey(leaf: number, level: number) { return leaf * 32 + level; }

  /** The wanted level, or the next coarser level that exists for this leaf. */
  private availableLevel(leaf: number, level: number) {
    for (let l = level; l < this.pkg.levels; l += 1) if (this.pkg.leaves[leaf].lods[l]) return l;
    return this.pkg.levels - 1;
  }

  private want(view: LodView, leaf: number, level: number) {
    const shownLevels = view.shown;
    const entry = this.resident.get(this.chunkKey(leaf, level));
    if (entry?.ready) {
      entry.lastUsed = this.frame;
      if (shownLevels[leaf] !== level) { shownLevels[leaf] = level; view.listDirty = true; }
      const shown = this.resident.get(this.chunkKey(leaf, shownLevels[leaf])); if (shown) shown.lastUsed = this.frame;
      return;
    }
    const range = this.pkg.leaves[leaf].lods[level];
    if (level > shownLevels[leaf] && range && this.freePages.length < Math.ceil(range.count / LOD_PAGE)) {
      // Pool pressure: a leaf moving away drops to the nearest coarser level already resident, so its finer
      // chunk can be evicted to make room (otherwise shown finer chunks could block every load).
      for (let l = level + 1; l < this.pkg.levels; l += 1) {
        if (!this.resident.get(this.chunkKey(leaf, l))?.ready) continue;
        shownLevels[leaf] = l; view.listDirty = true; this.resident.get(this.chunkKey(leaf, l))!.lastUsed = this.frame;
        break;
      }
    } else {
      const shown = this.resident.get(this.chunkKey(leaf, shownLevels[leaf])); if (shown) shown.lastUsed = this.frame;
    }
    if (!entry) view.queue.push({ leaf, level });
  }

  /** Start queued loads, nearest leaves of each view first and views in turn, keeping a few reads in flight. */
  private pump() {
    let progressed = true;
    while (progressed && this.loading < MAX_PARALLEL_LOADS && !this.disposed) {
      progressed = false;
      for (const view of this.views.values()) {
        if (this.loading >= MAX_PARALLEL_LOADS) break;
        const next = view.queue.shift(); if (!next) continue;
        progressed = true;
        if (this.resident.has(this.chunkKey(next.leaf, next.level))) continue;
        const started = this.load(next.leaf, next.level);
        if (!this.resident.has(this.chunkKey(next.leaf, next.level))) { view.queue = []; continue; } // pool full: retry on the next selection
        void started.then(() => { this.onChunk(); this.pump(); });
      }
    }
  }

  private async load(leaf: number, level: number): Promise<void> {
    const range = this.pkg.leaves[leaf].lods[level]; const key = this.chunkKey(leaf, level);
    if (!range || this.resident.has(key)) return;
    const pages = this.allocate(Math.ceil(range.count / LOD_PAGE));
    if (!pages) { this.warn('full', 'Splat LOD pool is full; finer levels wait until coarser chunks can be evicted.'); return; }
    const entry: Resident = { pages, count: range.count, ready: false, lastUsed: this.frame };
    this.resident.set(key, entry); this.loading += 1;
    try {
      const chunk = await readLodChunk(this.pkg, level, range);
      if (this.disposed) return;
      const words = lodShWords(this.pkg);
      pages.forEach((page, i) => {
        const from = i * LOD_PAGE; const n = Math.min(LOD_PAGE, range.count - from);
        this.device.queue.writeBuffer(this.scene.splatBuffer, page * LOD_PAGE * 56, chunk.data.buffer, from * 56, n * 56);
        if (chunk.sh && this.scene.shBuffer) this.device.queue.writeBuffer(this.scene.shBuffer, page * LOD_PAGE * words * 4, chunk.sh.buffer, from * words * 4, n * words * 4);
      });
      entry.ready = true; // every view re-selects on its next draw, also while paused
      for (const view of this.views.values()) view.lastFrameKey = '';
    } catch (error) {
      this.resident.delete(key); this.freePages.push(...pages);
      this.warn(`read-${key}`, `Failed to stream splat LOD chunk (leaf ${leaf}, level ${level}): ${error instanceof Error ? error.message : String(error)}`);
    } finally { this.loading -= 1; }
  }

  /** Free pages, evicting least recently used chunks that are neither shown nor the pinned base level. */
  private allocate(count: number): number[] | null {
    if (this.freePages.length < count) {
      const evictable = [...this.resident.entries()]
        .filter(([key, entry]) => entry.ready && key % 32 !== this.pkg.levels - 1 && !this.shownInAnyView(Math.floor(key / 32), key % 32)
          && entry.lastUsed < this.frame)
        .toSorted((a, b) => a[1].lastUsed - b[1].lastUsed);
      for (const [key, entry] of evictable) {
        if (this.freePages.length >= count) break;
        this.resident.delete(key); this.freePages.push(...entry.pages);
      }
    }
    return this.freePages.length >= count ? this.freePages.splice(this.freePages.length - count, count) : null;
  }

  /** A chunk any view draws is never evicted, so one view's loads cannot pull another view's picture away. */
  private shownInAnyView(leaf: number, level: number): boolean {
    for (const view of this.views.values()) if (view.shown[leaf] === level) return true;
    return false;
  }

  private writeList(view: LodView, viewKey: string) {
    const list = this.list ??= new Uint32Array(this.capacityPages * LOD_PAGE); // scratch, shared by all views
    let count = 0;
    view.shown.forEach((level, leaf) => {
      const entry = level >= 0 ? this.resident.get(this.chunkKey(leaf, level)) : undefined;
      if (!entry?.ready) return;
      entry.pages.forEach((page, i) => {
        const n = Math.min(LOD_PAGE, entry.count - i * LOD_PAGE);
        for (let j = 0; j < n; j += 1) list[count++] = page * LOD_PAGE + j;
      });
    });
    // Each view has its own list buffer: two views encoded before one submit must not read the later write.
    const needed = Math.max(LOD_PAGE, Math.ceil(count / LOD_PAGE) * LOD_PAGE);
    if (!view.indexBuffer || view.indexCapacity < needed) {
      this.retire(view.indexBuffer);
      view.indexBuffer = this.device.createBuffer({ label: `splat-lod-active-${this.key}-${viewKey}`, size: needed * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      view.indexCapacity = needed;
    }
    if (count) this.device.queue.writeBuffer(view.indexBuffer, 0, list.buffer, 0, count * 4);
    view.drawCount = count; view.listDirty = false;
    const perLevel = Array.from({ length: this.pkg.levels }, (_, level) => view.shown.reduce((n, l) => n + (l === level ? 1 : 0), 0));
    log.debug('LOD draw list', { scene: this.key, view: viewKey, splats: count, leavesPerLevel: perLevel, resident: this.resident.size, freePages: this.freePages.length });
  }

  private warn(id: string, message: string) {
    if (this.warned.has(id)) return; this.warned.add(id); log.warn(message, { scene: this.key });
  }
}
