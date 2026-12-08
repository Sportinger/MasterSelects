import { Logger } from '../../services/logger';

/** Best-effort diagnostics must never turn device loss into an unhandled rejection.
 * Pipeline creation/validation still owns shader failures; this only reports them.
 */
export async function reportShaderCompilation(
  module: GPUShaderModule,
  component: string,
  label: string,
  source?: string,
): Promise<void> {
  const log = Logger.create(component);
  try {
    if (!module.getCompilationInfo) {
      log.warn(`Shader compilation diagnostics unavailable for ${label}`);
      return;
    }
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter(message => message.type === 'error');
    if (errors.length) {
      const lines = source?.split(/\r?\n/);
      log.error(`Shader compilation failed for ${label}`, errors.map(message => {
        const location = `${message.lineNum}:${message.linePos} ${message.message}`;
        return lines ? `${location} | ${lines[message.lineNum - 1]?.trim() ?? ''}` : location;
      }));
    }
  } catch (error) {
    // The diagnostic query itself can reject when its GPU instance disappears.
    // Retain the reason and owning shader without emitting a second runtime error.
    log.warn(`Shader compilation diagnostics unavailable for ${label}`, error);
  }
}

const moduleSources = new WeakMap<object, string>();

/** Names a module by its entry points, so "Shader '' validation error" becomes traceable. */
function shaderName(code: string): string {
  const entries = [...code.matchAll(/@(?:vertex|fragment|compute)\b[^{;]*?\bfn\s+(\w+)/g)].map(match => match[1]);
  let hash = 0;
  for (let i = 0; i < code.length; i++) hash = (hash * 31 + code.charCodeAt(i)) | 0;
  return `wgsl:${entries.slice(0, 3).join('+') || 'module'}:${(hash >>> 0).toString(16)}`;
}

/** Gives every shader module of a device a label and keeps its source for failure reports. */
export function labelShaderModules(device: GPUDevice): void {
  const create = device.createShaderModule?.bind(device);
  if (!create) return;
  device.createShaderModule = descriptor => {
    const module = create(descriptor.label ? descriptor : { ...descriptor, label: shaderName(descriptor.code) });
    moduleSources.set(module, descriptor.code);
    return module;
  };
}

/** The distinct shader modules of a pipeline descriptor that can report compiler messages. */
export function pipelineShaderModules(descriptor: unknown): GPUShaderModule[] {
  const stages = descriptor as Partial<GPURenderPipelineDescriptor & GPUComputePipelineDescriptor> | undefined;
  const modules = [stages?.vertex?.module, stages?.fragment?.module, stages?.compute?.module];
  return [...new Set(modules)].filter((module): module is GPUShaderModule => typeof module?.getCompilationInfo === 'function');
}

/** The first compiler errors of these modules with their source lines, or '' when they compiled. */
export async function describeShaderErrors(modules: readonly GPUShaderModule[]): Promise<string> {
  const errors: string[] = [];
  for (const module of modules) {
    try {
      const info = await module.getCompilationInfo();
      const lines = moduleSources.get(module)?.split(/\r?\n/);
      for (const message of info.messages.filter(item => item.type === 'error').slice(0, 3)) {
        errors.push(`shader ${module.label || '(unlabeled)'} ${message.lineNum}:${message.linePos} `
          + `${message.message.split('\n').slice(0, 4).join(' ').slice(0, 300)} | ${lines?.[message.lineNum - 1]?.trim().slice(0, 120) ?? ''}`);
      }
    } catch (error) {
      errors.push(`shader ${module.label || '(unlabeled)'}: compiler messages unavailable (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  return errors.join(' | ');
}
