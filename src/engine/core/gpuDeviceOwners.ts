/**
 * Long-lived owners of objects that belong to the editor's GPU device.
 *
 * Everything created through `createEngineResources()` is rebuilt with each device.
 * Singletons outside that set (3D scene, splats, glyph atlases, analyzers, thumbnails)
 * outlive the device: after a loss their textures, pipelines and bind group layouts
 * still belong to the dead device, and every frame that uses one of them is invalid
 * ("... is associated with [Device], and cannot be used with [Device]").
 *
 * Each such owner registers a release function here at module level. The engine calls
 * them on every device loss and on every planned device change, so the owner rebuilds
 * on the next device. `tests/unit/gpuDeviceOwners.test.ts` scans the source for
 * module-level GPU state whose owner is neither registered nor keyed by device.
 */
import { Logger } from '../../services/logger';

const log = Logger.create('GpuDeviceOwners');

export type GpuDeviceRelease = (device: GPUDevice | null) => void;

// Parked across hot reloads: the engine singleton and the owners reload independently.
const owners: Map<string, GpuDeviceRelease> = import.meta.hot?.data?.gpuDeviceOwners ?? new Map();
if (import.meta.hot?.dispose) import.meta.hot.dispose(data => { data.gpuDeviceOwners = owners; });

/** `name` identifies the owner; registering it again (hot reload) replaces the old release function. */
export function registerGpuDeviceOwner(name: string, release: GpuDeviceRelease): void {
  owners.set(name, release);
}

/** Drops everything the registered owners hold of `device`. One failing owner never keeps the others stale. */
export function releaseGpuDeviceOwners(device: GPUDevice | null): void {
  for (const [name, release] of owners) {
    try { release(device); } catch (error) { log.error(`${name} could not release its GPU resources after the device changed`, error); }
  }
}

export function registeredGpuDeviceOwners(): readonly string[] {
  return [...owners.keys()];
}
