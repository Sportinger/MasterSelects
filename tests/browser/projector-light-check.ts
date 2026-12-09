// Draws a model with baked light paths through ProjectorLightPass and measures the GPU time.
// ?model=<glb url>&image=<picture url>&eye=x,y,z&pitch=deg&yaw=deg&fov=deg&gauze=0.15 (metres, y up; fov vertical)
import { ProjectorLightPass } from '../../src/engine/native3d/passes/ProjectorLightPass';
import { parseProjectionAsset } from '../../src/engine/native3d/projector/projectionAsset';
import { SCENE_COLOR_FORMAT, SCENE_DEPTH_FORMAT } from '../../src/engine/native3d/sceneRenderer/constants';
import { multiplyMat4 } from '../../src/engine/scene/SceneTransformUtils';
import type { SceneCamera, SceneLayer3DData } from '../../src/engine/scene/types';

const query = new URLSearchParams(location.search), say = (text: string) => { document.getElementById('log')!.textContent += `${text}\n`; console.log(text); };
const number = (key: string, fallback: number) => Number(query.get(key) ?? fallback);
try {
  const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))!;
  say(`GPU ${adapter.info.vendor} ${adapter.info.architecture} ${adapter.info.description}`);
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  device.addEventListener('uncapturederror', event => say(`GPU ERROR ${(event as GPUUncapturedErrorEvent).error.message}`));
  const url = query.get('model')!, meta = (await parseProjectionAsset(await (await fetch(url)).arrayBuffer()))!.meta;
  const bitmap = await createImageBitmap(await (await fetch(query.get('image')!)).blob());
  const picture = device.createTexture({ size: [bitmap.width, bitmap.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
  device.queue.copyExternalImageToTexture({ source: bitmap }, { texture: picture }, [bitmap.width, bitmap.height]);
  const width = 1280, height = 720, f = 1 / Math.tan(number('fov', 40) * Math.PI / 360), near = 0.1, far = 100;
  const eye = (query.get('eye') ?? '0,1.2,14.2').split(',').map(Number), yaw = number('yaw', 0) * Math.PI / 180, pitch = number('pitch', 0) * Math.PI / 180;
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const move = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...eye.map(value => -value), 1]);
  const turnY = new Float32Array([cy, 0, sy, 0, 0, 1, 0, 0, -sy, 0, cy, 0, 0, 0, 0, 1]), turnX = new Float32Array([1, 0, 0, 0, 0, cp, -sp, 0, 0, sp, cp, 0, 0, 0, 0, 1]);
  const size = meta.maxDim, camera = { viewport: { width, height }, viewMatrix: multiplyMat4(turnX, multiplyMat4(turnY, move)),
    projectionMatrix: new Float32Array([f * height / width, 0, 0, 0, 0, f, 0, 0, 0, 0, far / (near - far), -1, 0, 0, near * far / (near - far), 0]) } as unknown as SceneCamera;
  const params = Object.fromEntries(['gauze', 'roomLight', 'exposure', 'contrast', 'size', 'offsetX', 'offsetY', 'lumens'].flatMap(key => query.has(key) ? [[key, number(key, 0)]] : []));
  const layers = [
    { kind: 'projector', layerId: 'p', opacity: 1, sourceWidth: bitmap.width, sourceHeight: bitmap.height, projectorParams: { ...params, fit: query.get('fit') ?? 'cover' } },
    { kind: 'model', layerId: 'm', opacity: 1, modelUrl: url, worldMatrix: new Float32Array([size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0, ...meta.center, 1]) },
  ] as unknown as SceneLayer3DData[];
  let ready = () => {}; const loaded = new Promise<void>(resolve => { ready = resolve; });
  const pass = new ProjectorLightPass(() => ready());
  if (!pass.collect(layers).length) await loaded;
  const color = device.createTexture({ size: [width, height], format: SCENE_COLOR_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const depth = device.createTexture({ size: [width, height], format: SCENE_DEPTH_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const frame = () => {
    const encoder = device.createCommandEncoder(), temporary: GPUBuffer[] = [];
    encoder.beginRenderPass({ colorAttachments: [{ view: color.createView(), loadOp: 'clear', storeOp: 'store' }],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }).end();
    pass.render(device, encoder, color.createView(), depth.createView(), pass.collect(layers), camera, 'check', () => picture.createView(), temporary);
    device.queue.submit([encoder.finish()]);
  };
  frame(); await device.queue.onSubmittedWorkDone();
  const start = performance.now();
  for (let i = 0; i < 20; i++) frame();
  await device.queue.onSubmittedWorkDone();
  say(`${((performance.now() - start) / 20).toFixed(1)} ms per frame, ${meta.photonCount} light paths, ${meta.vertexCount} vertices`);
  // Read the pixels back: headless browsers do not present WebGPU canvases.
  const read = device.createBuffer({ size: width * height * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture: color }, { buffer: read, bytesPerRow: width * 8 }, [width, height]); device.queue.submit([encoder.finish()]);
  await read.mapAsync(GPUMapMode.READ);
  const half = new Uint16Array(read.getMappedRange()), pixels = new ImageData(width, height);
  const decode = (v: number) => { const e = (v >> 10) & 31, m = v & 1023; return (v & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
  for (let i = 0; i < half.length; i++) pixels.data[i] = i % 4 === 3 ? 255 : decode(half[i]) * 255;
  (document.getElementById('view') as HTMLCanvasElement).getContext('2d')!.putImageData(pixels, 0, 0);
  say('DONE');
} catch (error) { say(`FAILED ${error instanceof Error ? error.stack : String(error)}`); }
