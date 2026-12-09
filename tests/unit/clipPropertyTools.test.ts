import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { executeAITool } from '../../src/services/aiTools';
import { clipPropertyToolDefinitions } from '../../src/services/aiTools/definitions/clipProperties';
import { getRegisteredToolHandlerNames } from '../../src/services/aiTools/handlers';
import { handleDescribeClip, handleSetClipProperties, handleSetKeyframes } from '../../src/services/aiTools/handlers/clipProperties';
import { handleCreateClip } from '../../src/services/aiTools/handlers/createClip';
import { KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES } from '../../src/services/aiTools/editorToolCatalog';
import { getRegisteredToolPolicyNames, getToolPolicy } from '../../src/services/aiTools/policy/registry';
import { MODIFYING_TOOLS } from '../../src/services/aiTools/types';
import { buildHostedAgentFastV2EditorToolCatalog } from '../../src/services/kernelClient/hostedAgent/fastV2EditorToolCatalog';
import { propertyRegistry } from '../../src/services/properties';
import { getHistoryStateView, initHistoryStoreRefs, setHistoryCallbacks, setHistoryDisabledForDebug } from '../../src/stores/historyStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';

const initialTimelineState = useTimelineStore.getState();
const initialMediaState = useMediaStore.getState();
const TOOL_NAMES = ['describeClip', 'setClipProperties', 'setKeyframes', 'createClip'];
const timeline = () => useTimelineStore.getState();
const clipById = (id: string) => timeline().clips.find((clip) => clip.id === id)!;
const keysOf = (id: string, property: string) => (timeline().clipKeyframes.get(id) ?? [])
  .filter((key) => key.property === property).map((key) => [key.time, key.value]);

type Described = { kind: string; properties: Array<{ path: string; value?: unknown; writable: boolean; animatable: boolean; writeWith?: string; keyframes?: number }> };

beforeEach(() => {
  useMediaStore.setState(initialMediaState);
  useTimelineStore.setState({
    ...initialTimelineState,
    clips: [],
    tracks: [
      { id: 'v1', name: 'Video 1', type: 'video', height: 70, muted: false, visible: true, solo: false },
      { id: 'a1', name: 'Audio', type: 'audio', height: 48, muted: false, visible: true, solo: false },
    ],
    playheadPosition: 0,
    clipKeyframes: new Map(),
  });
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  getHistoryStateView().clearHistory();
});

afterEach(() => {
  getHistoryStateView().clearHistory();
  useTimelineStore.setState(initialTimelineState);
  useMediaStore.setState(initialMediaState);
});

describe('clip property tools', () => {
  it('are registered, policed, classified and kept out of the pinned kernel catalog', () => {
    expect(clipPropertyToolDefinitions.map((tool) => tool.function.name)).toEqual(TOOL_NAMES);
    const handlers = new Set(getRegisteredToolHandlerNames());
    const policies = new Set(getRegisteredToolPolicyNames());
    const catalog = new Set(buildHostedAgentFastV2EditorToolCatalog().tools.map((tool) => tool.name));
    for (const name of TOOL_NAMES) {
      expect(handlers.has(name), `${name} handler`).toBe(true);
      expect(policies.has(name), `${name} policy`).toBe(true);
      expect(KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES.has(name), `${name} pin pending`).toBe(true);
      expect(catalog.has(name), `${name} outside the pinned catalog`).toBe(false);
      expect(MODIFYING_TOOLS.has(name), `${name} history`).toBe(name !== 'describeClip');
      expect(getToolPolicy(name)?.readOnly).toBe(name === 'describeClip');
    }
  });

  it('lists light, material and solid settings in the registry only for their clip type', () => {
    const lightId = timeline().addLightClip('v1', 0, 4, true)!;
    const light = clipById(lightId);
    const paths = propertyRegistry.getAllDescriptors(light).map((descriptor) => descriptor.path);
    expect(paths).toEqual(expect.arrayContaining(['light.kind', 'light.color', 'light.intensity', 'light.color.r', 'opacity']));
    expect(paths.some((path) => path.startsWith('material.') || path === 'solid.color')).toBe(false);
    expect(propertyRegistry.getDescriptor('light.intensity', light)?.animatable).toBe(true);
    expect(propertyRegistry.getDescriptor('light.kind', light)?.animatable).toBe(false);

    const imported = { ...light, id: 'imported', source: { type: 'model' as const, modelFileName: 'chair.glb' } };
    expect(propertyRegistry.getDescriptor('material.roughness', imported)?.valueType).toBe('number');
    expect(propertyRegistry.getDescriptor('light.intensity', imported)).toBeUndefined();
    // Primitive meshes render without modelMaterialSettings, so they offer no material properties.
    const meshId = timeline().addMeshClip('v1', 5, 'sphere', 4, true)!;
    expect(propertyRegistry.getAllDescriptors(clipById(meshId)).some((descriptor) => descriptor.path.startsWith('material.'))).toBe(false);
  });

  it('describeClip reports kind, values and where a property is written', async () => {
    const lightId = timeline().addLightClip('v1', 0, 4, true, { kind: 'point', color: '#ff0000', intensity: 2, diameter: 1, castsShadows: true, shadowStrength: 0.5 })!;
    const result = await handleDescribeClip({ clipId: lightId });
    expect(result.success, result.error).toBe(true);
    const data = result.data as Described;
    expect(data.kind).toBe('light');
    const byPath = new Map(data.properties.map((property) => [property.path, property]));
    expect(byPath.get('light.intensity')).toMatchObject({ value: 2, writable: true, animatable: true });
    expect(byPath.get('light.color')).toMatchObject({ value: '#ff0000', writable: true });
    expect(byPath.get('light.color.r')).toMatchObject({ value: 1, animatable: true });
    expect(byPath.get('speed')).toMatchObject({ writable: false, writeWith: 'setClipSpeed' });

    const filtered = await handleDescribeClip({ clipId: lightId, group: 'Light' });
    expect((filtered.data as Described).properties.every((property) => property.path.startsWith('light.'))).toBe(true);
    expect((await handleDescribeClip({ clipId: 'missing' })).error).toContain('Clip not found');
  });

  it('setClipProperties writes several domains at once and refuses everything on one bad path or value', async () => {
    const lightId = timeline().addLightClip('v1', 0, 4, true)!;
    const ok = await handleSetClipProperties({ clipId: lightId, values: { 'light.intensity': 3, 'light.color': '#00ff00', opacity: 0.5 } });
    expect(ok.success, ok.error).toBe(true);
    expect(clipById(lightId).source?.lightSettings).toMatchObject({ intensity: 3, color: '#00ff00' });
    expect(clipById(lightId).transform.opacity).toBe(0.5);

    const unknown = await handleSetClipProperties({ clipId: lightId, values: { 'light.intensity': 7, 'light.intensty': 1 } });
    expect(unknown.success).toBe(false);
    expect(unknown.error).toContain('Nothing was changed');
    expect(unknown.error).toContain('light.intensty: unknown property for this light clip');
    expect(unknown.error).toContain('light.intensity');
    expect(clipById(lightId).source?.lightSettings?.intensity).toBe(3);

    for (const values of [{ 'light.intensity': 1000 }, { 'light.color': 'green' }, { 'light.kind': 'spot' }, { speed: 2 }]) {
      const refused = await handleSetClipProperties({ clipId: lightId, values });
      expect(refused.success, JSON.stringify(values)).toBe(false);
    }
    expect((await handleSetClipProperties({ clipId: lightId, values: { speed: 2 } })).error).toContain('setClipSpeed');
    expect(clipById(lightId).source?.lightSettings).toMatchObject({ intensity: 3, color: '#00ff00', kind: 'point' });
  });

  it('setClipProperties recolours a solid through the store and warns about keyframed values', async () => {
    const solidId = timeline().addSolidClip('v1', 0, '#202020', 4, true)!;
    const recolor = await handleSetClipProperties({ clipId: solidId, values: { 'solid.color': '#ff000080' } });
    expect(recolor.success, recolor.error).toBe(true);
    expect(clipById(solidId).solidColor).toBe('#ff000080');

    await handleSetKeyframes({ clipId: solidId, property: 'opacity', keyframes: [[0, 0], [1, 1]] });
    const warned = await handleSetClipProperties({ clipId: solidId, values: { opacity: 0.3 } });
    expect((warned.data as { warnings?: string[] }).warnings?.[0]).toContain('opacity has 2 keyframes');
  });

  it('setKeyframes replaces the whole animation, checks first and clears with []', async () => {
    const lightId = timeline().addLightClip('v1', 0, 4, true)!;
    const first = await handleSetKeyframes({ clipId: lightId, property: 'light.intensity', keyframes: [{ time: 0, value: 0 }, { time: 2, value: 5 }] });
    expect(first.success, first.error).toBe(true);
    expect(keysOf(lightId, 'light.intensity')).toEqual([[0, 0], [2, 5]]);

    const second = await handleSetKeyframes({ clipId: lightId, property: 'light.intensity', keyframes: [[0, 1], [1, 2, 'ease-out'], [3, 4]] });
    expect(second.success, second.error).toBe(true);
    expect((second.data as { removed: number }).removed).toBe(2);
    expect(keysOf(lightId, 'light.intensity')).toEqual([[0, 1], [1, 2], [3, 4]]);
    expect(timeline().getInterpolatedLightSettings(lightId, 1).intensity).toBeCloseTo(2);
    expect(timeline().getInterpolatedLightSettings(lightId, 3).intensity).toBeCloseTo(4);

    for (const args of [
      { property: 'light.intensity', keyframes: [[0, 1], [0.001, 2]] },
      { property: 'light.intensity', keyframes: [[0, 500]] },
      { property: 'light.kind', keyframes: [[0, 1]] },
      { property: 'light.intensty', keyframes: [[0, 1]] },
    ]) {
      const refused = await handleSetKeyframes({ clipId: lightId, ...args });
      expect(refused.success, JSON.stringify(args)).toBe(false);
    }
    expect(keysOf(lightId, 'light.intensity')).toHaveLength(3);

    const cleared = await handleSetKeyframes({ clipId: lightId, property: 'light.intensity', keyframes: [] });
    expect(cleared.success).toBe(true);
    expect(keysOf(lightId, 'light.intensity')).toEqual([]);
  });

  it('createClip builds camera, light, model, solid and text clips with their properties', async () => {
    const camera = await handleCreateClip({ type: 'camera', startTime: 0, duration: 3, properties: { 'camera.fov': 35 } });
    expect(camera.success, camera.error).toBe(true);
    const cameraId = (camera.data as { clipId: string }).clipId;
    expect(clipById(cameraId).source?.cameraSettings?.fov).toBe(35);

    const light = await handleCreateClip({ type: 'light', startTime: 0, duration: 3, name: 'Key', properties: { 'light.intensity': 4 } });
    expect(light.success, light.error).toBe(true);
    const lightClip = clipById((light.data as { clipId: string }).clipId);
    expect(lightClip).toMatchObject({ name: 'Key' });
    expect(lightClip.trackId).not.toBe(clipById(cameraId).trackId);
    expect(lightClip.source?.lightSettings?.intensity).toBe(4);

    const model = await handleCreateClip({ type: 'model', meshType: 'torus', startTime: 4, duration: 2, properties: { 'rotation.y': 45 } });
    expect(model.success, model.error).toBe(true);
    expect((model.data as { kind: string }).kind).toBe('mesh:torus');
    expect(clipById((model.data as { clipId: string }).clipId).transform.rotation.y).toBe(45);

    const solid = await handleCreateClip({ type: 'solid', startTime: 10, duration: 2, color: '#123456' });
    expect(solid.success, solid.error).toBe(true);
    expect(clipById((solid.data as { clipId: string }).clipId).solidColor).toBe('#123456');

    const text = await handleCreateClip({ type: 'text', text: 'Hallo', startTime: 12, duration: 2 });
    expect(text.success, text.error).toBe(true);
    expect(clipById((text.data as { clipId: string }).clipId).textProperties?.text).toBe('Hallo');

    expect((await handleCreateClip({ type: 'sound' })).error).toContain('type must be one of');
    expect((await handleCreateClip({ type: 'model', meshType: 'teapot' })).error).toContain('meshType');
    expect((await handleCreateClip({ type: 'camera', trackId: 'a1' })).error).toContain('audio track');
  });

  it('createClip through the executor leaves nothing behind when a property is refused', async () => {
    const before = timeline().clips.length;
    const result = await executeAITool('createClip', { type: 'light', startTime: 0, properties: { 'light.intensity': 3, 'light.nope': 1 } }, 'devBridge');
    expect(result.success).toBe(false);
    expect(result.error).toContain('light.nope');
    expect(timeline().clips).toHaveLength(before);
  });
});
