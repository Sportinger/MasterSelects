import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { executeAITool } from '../../src/services/aiTools';
import { AI_TOOLS } from '../../src/services/aiTools/definitions';
import { trackGroupToolDefinitions } from '../../src/services/aiTools/definitions/trackGroups';
import { getRegisteredToolHandlerNames } from '../../src/services/aiTools/handlers';
import { getRegisteredToolPolicyNames, getToolPolicy } from '../../src/services/aiTools/policy/registry';
import { MODIFYING_TOOLS } from '../../src/services/aiTools/types';
import { isKernelEditorToolName, KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES } from '../../src/services/aiTools/editorToolCatalog';
import { buildHostedAgentFastV2EditorToolCatalog } from '../../src/services/kernelClient/hostedAgent/fastV2EditorToolCatalog';
import { getHistoryStateView, initHistoryStoreRefs, setHistoryCallbacks, setHistoryDisabledForDebug } from '../../src/stores/historyStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockTrack } from '../helpers/mockData';

const TRACK_GROUP_TOOLS = [
  'createTrackGroup',
  'setTrackGroupCollapsed',
  'moveTracksToGroup',
  'ungroupTracks',
  'renameTrackGroup',
  'setTrackGroupState',
] as const;

const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();
const store = () => useTimelineStore.getState();
const trackOrder = () => store().tracks.map(track => track.id);

type GroupView = { id: string; name: string; parentGroupId: string | null; collapsed: boolean; trackIds: string[]; childGroupIds: string[]; section: string };

async function call(tool: string, args: Record<string, unknown>) {
  return executeAITool(tool, args, 'devBridge');
}

async function groupsOf(result: Awaited<ReturnType<typeof call>>): Promise<GroupView[]> {
  expect(result.success, JSON.stringify(result)).toBe(true);
  return (result.data as { trackGroups: GroupView[] }).trackGroups;
}

beforeEach(() => {
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  useTimelineStore.setState({
    tracks: [
      ...Array.from({ length: 6 }, (_, index) => createMockTrack({ id: `v${index + 1}`, name: `Light ${index + 1}` })),
      createMockTrack({ id: 'a1', type: 'audio', name: 'Music' }),
    ],
    trackGroups: [],
    clips: [],
    clipKeyframes: new Map(),
    selectedClipIds: new Set(),
    selectedTrackIds: new Set(),
    selectedTrackGroupIds: new Set(),
    isExporting: false,
  });
  getHistoryStateView().clearHistory();
});

afterEach(() => {
  getHistoryStateView().clearHistory();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

describe('track group AI tools', () => {
  it('are registered with handlers and policies, mutate, and stay out of the pinned kernel catalog', () => {
    expect(trackGroupToolDefinitions.map(tool => tool.function.name)).toEqual([...TRACK_GROUP_TOOLS]);
    const definitions = new Set(AI_TOOLS.map(tool => tool.function.name));
    const handlers = new Set(getRegisteredToolHandlerNames());
    const policies = new Set(getRegisteredToolPolicyNames());
    const kernelCatalog = new Set(buildHostedAgentFastV2EditorToolCatalog().tools.map(tool => tool.name));
    for (const name of TRACK_GROUP_TOOLS) {
      expect(definitions.has(name), `${name} definition`).toBe(true);
      expect(handlers.has(name), `${name} handler`).toBe(true);
      expect(policies.has(name), `${name} policy`).toBe(true);
      expect(MODIFYING_TOOLS.has(name), `${name} modifying`).toBe(true);
      expect(getToolPolicy(name)?.allowedCallers).toContain('devBridge');
      expect(KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES.has(name), `${name} pin pending`).toBe(true);
      expect(isKernelEditorToolName(name)).toBe(false);
      expect(kernelCatalog.has(name), `${name} not pinned`).toBe(false);
    }
  });

  it('creates nested groups, collapses, renames and reports them in getTimelineState', async () => {
    const lights = (await groupsOf(await call('createTrackGroup', { name: 'Lights', trackIds: ['v1', 'v2', 'v3', 'v4'] })))[0];
    const spotsResult = await call('createTrackGroup', { name: 'Spots', trackIds: ['v3', 'v4'], parentGroupId: lights.id, labelColor: 'orange' });
    const spots = (await groupsOf(spotsResult)).find(group => group.name === 'Spots')!;
    expect(spots.parentGroupId).toBe(lights.id);

    await groupsOf(await call('setTrackGroupCollapsed', { groupId: lights.id, collapsed: true }));
    const renamed = await groupsOf(await call('renameTrackGroup', { groupId: spots.id, name: 'Spotlights' }));
    expect(renamed.find(group => group.id === spots.id)?.name).toBe('Spotlights');

    const state = await call('getTimelineState', {});
    expect(state.success).toBe(true);
    const data = state.data as { trackGroups: GroupView[]; videoTracks: Array<{ id: string; trackGroupId?: string }> };
    expect(data.trackGroups).toEqual([
      expect.objectContaining({ id: lights.id, name: 'Lights', parentGroupId: null, collapsed: true, section: 'video', trackIds: ['v1', 'v2'], childGroupIds: [spots.id] }),
      expect.objectContaining({ id: spots.id, name: 'Spotlights', parentGroupId: lights.id, labelColor: 'orange', trackIds: ['v3', 'v4'] }),
    ]);
    expect(data.videoTracks.find(track => track.id === 'v3')?.trackGroupId).toBe(spots.id);
    expect(data.videoTracks.find(track => track.id === 'v5')).not.toHaveProperty('trackGroupId');
  });

  it('moves tracks into and out of groups and dissolves groups', async () => {
    const [group] = await groupsOf(await call('createTrackGroup', { name: 'G', trackIds: ['v1', 'v2'] }));
    await groupsOf(await call('moveTracksToGroup', { groupId: group.id, trackIds: ['v6'], afterId: 'v1' }));
    expect(trackOrder().slice(0, 3)).toEqual(['v1', 'v6', 'v2']);
    expect(store().tracks.find(track => track.id === 'v6')?.trackGroupId).toBe(group.id);

    await groupsOf(await call('moveTracksToGroup', { groupId: null, trackIds: ['v1'] }));
    expect(store().tracks.find(track => track.id === 'v1')?.trackGroupId).toBeUndefined();

    await groupsOf(await call('ungroupTracks', { trackIds: ['v6'] }));
    expect(store().tracks.find(track => track.id === 'v6')?.trackGroupId).toBeUndefined();

    expect(await groupsOf(await call('ungroupTracks', { groupId: group.id }))).toEqual([]);
    expect(store().tracks.every(track => track.trackGroupId === undefined)).toBe(true);
  });

  it('sets group switches without changing the tracks\' own switches', async () => {
    const [group] = await groupsOf(await call('createTrackGroup', { trackIds: ['v1', 'v2'] }));
    const result = await groupsOf(await call('setTrackGroupState', { groupId: group.id, visible: false, locked: true }));
    expect(result[0]).toMatchObject({ visible: false, locked: true, solo: false });
    expect(store().tracks.filter(track => track.id === 'v1' || track.id === 'v2').map(track => track.visible)).toEqual([true, true]);
  });

  it('rejects mixed sections, unknown groups and empty requests with clear errors', async () => {
    expect(await call('createTrackGroup', { trackIds: ['v1', 'a1'] })).toMatchObject({ success: false, error: expect.stringContaining('cannot share a group') });
    expect(await call('setTrackGroupCollapsed', { groupId: 'nope', collapsed: true })).toMatchObject({ success: false, error: expect.stringContaining('nope') });
    expect(await call('ungroupTracks', {})).toMatchObject({ success: false });
    expect(await call('setTrackGroupState', { groupId: 'nope', solo: true })).toMatchObject({ success: false });
    expect(store().trackGroups).toEqual([]);
  });

  it('is one undo step per tool call', async () => {
    const [group] = await groupsOf(await call('createTrackGroup', { name: 'Lights', trackIds: ['v2', 'v5'] }));
    expect(trackOrder().slice(0, 3)).toEqual(['v1', 'v2', 'v5']);
    expect(getHistoryStateView().undoStack).toHaveLength(1);

    expect(getHistoryStateView().undo()).toMatchObject({ operation: 'undo' });
    expect(store().trackGroups).toEqual([]);
    expect(trackOrder()).toEqual(['v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'a1']);

    expect(getHistoryStateView().redo()).toMatchObject({ operation: 'redo' });
    expect(store().trackGroups.map(item => item.id)).toEqual([group.id]);
    expect(trackOrder().slice(0, 3)).toEqual(['v1', 'v2', 'v5']);
  });
});
