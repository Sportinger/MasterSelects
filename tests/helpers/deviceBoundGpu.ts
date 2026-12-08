/**
 * Fake GPU devices that know which device every object belongs to. Like Dawn, they
 * object when a call on one device receives an object of another one, anywhere in
 * the arguments. Pixels are not simulated.
 */
const ownerOf = new WeakMap<object, string>();

export function installGpuConstants(): void {
  const flags = new Proxy({}, { get: () => 1 });
  Object.assign(globalThis, { GPUTextureUsage: flags, GPUBufferUsage: flags, GPUShaderStage: flags, GPUMapMode: flags, GPUColorWrite: { ALL: 15 } });
}

export function createDeviceBoundGpu(name: string, foreign: string[], limits: Partial<GPUSupportedLimits> = {}): GPUDevice {
  const check = (call: string, value: unknown, seen = new Set<unknown>()): void => {
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer || seen.has(value)) return;
    seen.add(value);
    const owner = ownerOf.get(value);
    if (owner) {
      if (owner !== name) foreign.push(`${call} on ${name} got ${(value as { label?: string }).label ?? 'an object'} of ${owner}`);
      return;
    }
    const proto = Object.getPrototypeOf(value);
    if (Array.isArray(value)) value.forEach(item => check(call, item, seen));
    else if (proto === Object.prototype || proto === null) Object.values(value).forEach(item => check(call, item, seen));
  };
  const make = (kind: string, descriptor: Record<string, unknown> = {}): object => {
    const size = descriptor.size as number | number[] | { width: number; height?: number } | undefined;
    const label = `${kind} "${descriptor.label ?? ''}"`;
    const fields: Record<string, unknown> = { label, format: descriptor.format, size,
      width: Array.isArray(size) ? size[0] : (size as { width?: number })?.width,
      height: Array.isArray(size) ? size[1] ?? 1 : (size as { height?: number })?.height ?? 1,
      mapState: 'unmapped' };
    const target = new Proxy(fields, {
      get(_, key) {
        if (typeof key === 'symbol' || key === 'then' || key === 'toJSON') return undefined;
        if (key in fields) return fields[key];
        return fields[key] = (...args: unknown[]) => {
          check(`${kind}.${key}`, args);
          if (key === 'getMappedRange') return new ArrayBuffer(typeof size === 'number' ? size : 256);
          if (key === 'getCompilationInfo') return Promise.resolve({ messages: [] });
          if (key === 'mapAsync') return Promise.resolve();
          return /^(create|begin|get|finish)/.test(key) ? make(`${kind}.${key}`, { ...(args[0] as object), label: (args[0] as { label?: string })?.label ?? descriptor.label }) : undefined;
        };
      },
    });
    ownerOf.set(target, name);
    return target;
  };
  const queue = {
    writeBuffer: (...args: unknown[]) => check('queue.writeBuffer', args),
    writeTexture: (...args: unknown[]) => check('queue.writeTexture', args),
    copyExternalImageToTexture: (...args: unknown[]) => check('queue.copyExternalImageToTexture', args),
    submit: (...args: unknown[]) => check('queue.submit', args),
    onSubmittedWorkDone: () => Promise.resolve(),
  };
  const device: Record<string, unknown> = { queue, lost: new Promise(() => {}), pushErrorScope() {}, popErrorScope: async () => null, features: new Set<string>(),
    limits: { maxTextureDimension2D: 8192, maxStorageBufferBindingSize: 2 ** 27, maxBufferSize: 2 ** 28,
      maxStorageBuffersPerShaderStage: 10, minUniformBufferOffsetAlignment: 256, minStorageBufferOffsetAlignment: 256,
      maxComputeWorkgroupsPerDimension: 65535, maxComputeInvocationsPerWorkgroup: 256, maxTextureArrayLayers: 256, ...limits } };
  for (const call of ['createTexture', 'createBuffer', 'createSampler', 'createBindGroup', 'createBindGroupLayout', 'createPipelineLayout',
    'createShaderModule', 'createRenderPipeline', 'createComputePipeline', 'createCommandEncoder', 'createRenderBundleEncoder', 'createQuerySet', 'importExternalTexture']) {
    device[call] = (descriptor?: Record<string, unknown>) => { check(call, descriptor); return make(call, descriptor); };
  }
  for (const call of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
    device[call] = async (descriptor: Record<string, unknown>) => { check(call, descriptor); return make(call, descriptor); };
  }
  return device as unknown as GPUDevice;
}
