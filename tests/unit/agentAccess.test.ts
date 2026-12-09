import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeHelperClient } from '../../src/services/nativeHelper';
import { AI_TOOLS } from '../../src/services/aiTools/definitions';
import { checkToolAccess, getToolPolicy } from '../../src/services/aiTools/policy';
import { getAgentAccessBlock } from '../../src/services/aiTools/policy/agentAccessPolicy';
import { listAIToolAuditEntries } from '../../src/services/aiTools/audit';
import {
  AGENT_ACCESS_STORAGE_KEY,
  disableAgentAccess,
  enableAgentAccess,
  isAgentAccessEnabled,
} from '../../src/services/aiTools/agentAccess/agentAccessState';
import {
  agentAccessApi,
  describeAgentAccessSurface,
  startAgentAccess,
  type AgentAccessApi,
} from '../../src/services/aiTools/agentAccess/pageAgentApi';
import { buildHostedAgentFastV2EditorToolCatalog } from '../../src/services/kernelClient/hostedAgent/fastV2EditorToolCatalog';
import { HOSTED_AGENT_FAST_V2_EDITOR_TOOL_CATALOG_DIGEST } from '../../src/services/kernelClient/hostedAgent/fastV2StartContract';
import { APP_VERSION } from '../../src/version';
import { getHistoryStateView, initHistoryStoreRefs, setHistoryCallbacks, setHistoryDisabledForDebug } from '../../src/stores/historyStore';
import { useMediaStore } from '../../src/stores/mediaStore';
import { useTimelineStore } from '../../src/stores/timeline';
import { createMockTrack } from '../helpers/mockData';

const trusted = { isTrusted: true };
const initialTimeline = useTimelineStore.getState();
const initialMedia = useMediaStore.getState();

type Host = { masterselects?: { agent?: AgentAccessApi }; dispatchEvent?: (event: Event) => boolean };

/** Tools outside plain editing that the door opens after review. Opening another one must be decided here too. */
const REVIEWED_SPECIAL_OPENINGS = [
  'getStats', 'getStatsHistory', 'getLogs', 'getRuntimeDiagnostics', 'clearRuntimeDiagnostics',
  'getPlaybackTrace', 'samplePlaybackFramePacing', 'purgePlaybackPath', 'monitorManualPause',
  'getCaptureState', 'getAudioDiagnostics', 'getNodeWorkspaceDebugState', 'captureStrandMap', 'sampleFlockParticles',
  'listWorkspaceRoots', 'grantWorkspaceRoot', 'createLocalProject', 'openLocalProject', 'saveProject', 'saveLocalProjectAs',
  'listLocalFiles', 'importLocalFiles',
].toSorted();

beforeEach(() => {
  disableAgentAccess();
  setHistoryDisabledForDebug(false);
  setHistoryCallbacks({ flushPendingCapture: () => undefined, suppressCaptures: () => undefined });
  initHistoryStoreRefs({
    timeline: { getState: useTimelineStore.getState, setState: useTimelineStore.setState },
    media: { getState: useMediaStore.getState, setState: useMediaStore.setState },
    dock: { getState: () => ({ layout: null }), setState: () => undefined },
  });
  useTimelineStore.setState({
    tracks: [createMockTrack({ id: 'v1', name: 'Video 1' })],
    clips: [],
    clipKeyframes: new Map(),
    selectedClipIds: new Set(),
    isExporting: false,
  });
  getHistoryStateView().clearHistory();
});

afterEach(() => {
  disableAgentAccess();
  getHistoryStateView().clearHistory();
  useTimelineStore.setState(initialTimeline);
  useMediaStore.setState(initialMedia);
});

describe('agent access policy', () => {
  const blockedNames = () => describeAgentAccessSurface().blocked.map((entry) => entry.name);

  it('keeps tools that spend credits, contact other services, read files by path or drive the app shut', () => {
    const expected = {
      'paid-service': ['sendAINodePrompt', 'startClipTranscription', 'startMediaTranscription'],
      'external-request': ['searchVideos', 'listVideoFormats', 'downloadAndImportVideo'],
      'app-control': ['clickAppControl', 'fillAppControl', 'profileAppInteraction', 'probeSameOriginRequest', 'captureAppScreenshot'],
    };
    const blocked = new Map(describeAgentAccessSurface().blocked.map((entry) => [entry.name, entry.category]));
    for (const [category, names] of Object.entries(expected)) {
      for (const name of names) {
        expect(blocked.get(name), name).toBe(category);
        expect(checkToolAccess(name, 'agentAccess').allowed, name).toBe(false);
      }
    }
  });

  it('keeps development harnesses and hosted-assistant tools shut', () => {
    const blocked = new Map(describeAgentAccessSurface().blocked.map((entry) => [entry.name, entry.category]));
    expect(blocked.get('runWorkerFirstExportGoldenFixture')).toBe('development');
    // Dispatched tools without a published schema stay shut as well.
    expect(getAgentAccessBlock('reloadApp', getToolPolicy('reloadApp')!)?.category).toBe('no-schema');
    expect(checkToolAccess('debugExport', 'agentAccess').allowed).toBe(false);
    expect(getAgentAccessBlock('startMediaGeneration', getToolPolicy('startMediaGeneration')!)?.category).toBe('hosted-assistant');
    expect(checkToolAccess('executeKernelEditorTool', 'agentAccess').allowed).toBe(false);
    expect(blockedNames().length).toBeGreaterThan(40);
  });

  it('opens the editing tools of the dev bridge, including frame capture', () => {
    for (const name of ['getTimelineState', 'getClipDetails', 'createTrack', 'splitClip', 'addKeyframe',
      'createTextClip', 'deleteClip', 'executeBatch', 'undo', 'redo', 'captureFrame', 'getFramesAtTimes']) {
      expect(checkToolAccess(name, 'agentAccess'), name).toEqual({ allowed: true });
    }
  });

  it('opens nothing that the dev bridge does not, and every opened special tool was reviewed', () => {
    const { tools } = describeAgentAccessSurface();
    const opened = tools.map((tool) => tool.function.name);
    const special = opened.filter((name) => {
      const policy = getToolPolicy(name)!;
      expect(policy.allowedCallers, name).toContain('devBridge');
      return policy.sensitiveDataAccess || policy.localFileAccess || !policy.allowedCallers.includes('chat');
    });
    expect(special.toSorted()).toEqual(REVIEWED_SPECIAL_OPENINGS);
    expect(opened.length + blockedNames().length).toBe(AI_TOOLS.length);
  });

  it('fails closed for a tool without a schema or one closed to the dev bridge', () => {
    const devOnly = { ...getToolPolicy('getTimelineState')!, allowedCallers: ['internal' as const] };
    expect(getAgentAccessBlock('getTimelineState', devOnly)?.category).toBe('hosted-assistant');
    expect(getAgentAccessBlock('notARealTool', getToolPolicy('getTimelineState')!)?.category).toBe('no-schema');
    expect(checkToolAccess('notARealTool', 'agentAccess').allowed).toBe(false);
  });

  it('leaves the hosted agent catalog and its pinned digest unchanged', () => {
    expect(buildHostedAgentFastV2EditorToolCatalog().digest).toBe(HOSTED_AGENT_FAST_V2_EDITOR_TOOL_CATALOG_DIGEST);
  });
});

describe('agent access switch', () => {
  it('is off by default and only a trusted user gesture switches it on', () => {
    expect(isAgentAccessEnabled()).toBe(false);
    expect(enableAgentAccess({ isTrusted: false })).toBe(false);
    expect(enableAgentAccess(undefined as never)).toBe(false);
    expect(isAgentAccessEnabled()).toBe(false);
    expect(localStorage.getItem(AGENT_ACCESS_STORAGE_KEY)).toBeNull();

    expect(enableAgentAccess(trusted)).toBe(true);
    expect(isAgentAccessEnabled()).toBe(true);
    expect(localStorage.getItem(AGENT_ACCESS_STORAGE_KEY)).toBe('1');

    disableAgentAccess();
    expect(isAgentAccessEnabled()).toBe(false);
    expect(localStorage.getItem(AGENT_ACCESS_STORAGE_KEY)).toBeNull();
  });

  it('follows another tab of the same profile', () => {
    localStorage.setItem(AGENT_ACCESS_STORAGE_KEY, '1');
    window.dispatchEvent(new StorageEvent('storage', { key: AGENT_ACCESS_STORAGE_KEY, newValue: '1' }));
    expect(isAgentAccessEnabled()).toBe(true);
    localStorage.removeItem(AGENT_ACCESS_STORAGE_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: AGENT_ACCESS_STORAGE_KEY, newValue: null }));
    expect(isAgentAccessEnabled()).toBe(false);
  });

  it('installs window.masterselects.agent only while it is on', () => {
    const host: Host = {};
    const stop = startAgentAccess(host as typeof globalThis);
    expect(host.masterselects).toBeUndefined();

    enableAgentAccess(trusted);
    expect(host.masterselects?.agent).toBe(agentAccessApi);
    expect(Object.isFrozen(host.masterselects?.agent)).toBe(true);

    disableAgentAccess();
    expect(host.masterselects).toBeUndefined();
    stop();
  });
});

describe('agent access calls', () => {
  it('answers with an error while switched off', async () => {
    const result = await agentAccessApi.call('getTimelineState', {});
    expect(result.success).toBe(false);
    expect(result.error).toContain('switched off');
    expect((await agentAccessApi.list()).success).toBe(false);
  });

  it('lists the tools of the running version with blocked tools and reasons', async () => {
    enableAgentAccess(trusted);
    const result = await agentAccessApi.list();
    expect(result.success).toBe(true);
    const data = result.data as { appVersion: string; apiVersion: number; tools: Array<{ name: string; parameters?: unknown }>; blocked: Array<{ name: string; reason: string }> };
    expect(data.appVersion).toBe(APP_VERSION);
    expect(data.apiVersion).toBe(1);
    expect(data.tools.some((tool) => tool.name === 'captureFrame')).toBe(true);
    expect(data.tools.every((tool) => tool.parameters === undefined)).toBe(true);
    expect(data.tools.some((tool) => tool.name === 'sendAINodePrompt')).toBe(false);
    expect(data.blocked.find((tool) => tool.name === 'sendAINodePrompt')?.reason).toContain('credits');

    const withSchemas = await agentAccessApi.list({ schemas: true });
    expect((withSchemas.data as typeof data).tools.every((tool) => tool.parameters !== undefined)).toBe(true);
  });

  it('describes one tool and explains unknown and closed ones', async () => {
    enableAgentAccess(trusted);
    const split = await agentAccessApi.schema('splitClip');
    expect(split.success).toBe(true);
    expect(split.data).toMatchObject({ name: 'splitClip', readOnly: false, appVersion: APP_VERSION });
    expect((split.data as { parameters: { properties: object } }).parameters.properties).toHaveProperty('clipId');

    const closed = await agentAccessApi.schema('clickAppControl');
    expect(closed).toMatchObject({ success: false });
    expect(closed.error).toContain('closed for agent access');

    const unknown = await agentAccessApi.schema('splitClipp');
    expect(unknown.success).toBe(false);
    expect(unknown.error).toContain('Unknown tool');
    expect(unknown.error).toContain('splitClip');
  });

  it('runs a reading call, records it in the audit under agentAccess, and reports refusals', async () => {
    enableAgentAccess(trusted);
    const state = await agentAccessApi.call('getTimelineState', {});
    expect(state.success).toBe(true);

    const refused = await agentAccessApi.call('sendAINodePrompt', { nodeId: 'n1', prompt: 'hello' });
    expect(refused.success).toBe(false);
    expect(refused.error).toContain('closed for agent access');

    const nested = await agentAccessApi.call('executeBatch', { actions: [{ tool: 'probeSameOriginRequest', args: { path: '/api/me' } }] });
    expect(nested.success).toBe(false);
    expect(nested.error).toContain('probeSameOriginRequest');

    const audit = await listAIToolAuditEntries({ callerContext: 'agentAccess', limit: 20 });
    expect(audit.find((entry) => entry.tool === 'getTimelineState')?.status).toBe('succeeded');
    expect(audit.find((entry) => entry.tool === 'sendAINodePrompt')?.status).toBe('denied');
  });

  it('makes a change that one undo takes back', async () => {
    enableAgentAccess(trusted);
    const created = await agentAccessApi.call('createTrack', { type: 'video', name: 'From agent' });
    expect(created.success, JSON.stringify(created)).toBe(true);
    expect(useTimelineStore.getState().tracks.some((track) => track.name === 'From agent')).toBe(true);
    expect(getHistoryStateView().undoStack).toHaveLength(1);

    expect((await agentAccessApi.call('undo', {})).success).toBe(true);
    expect(useTimelineStore.getState().tracks.some((track) => track.name === 'From agent')).toBe(false);

    const nothingLeft = await agentAccessApi.call('undo', {});
    expect(nothingLeft.success).toBe(false);
    expect(nothingLeft.error).toContain('Nothing was undone');
  });

  it('never fails silently on bad input', async () => {
    enableAgentAccess(trusted);
    const typo = await agentAccessApi.call('getTimelineState', { verbose: true });
    expect(typo.success).toBe(true);
    expect(typo.warnings?.[0]).toContain('"verbose"');

    expect(await agentAccessApi.call('getTimelineState', [] as never)).toMatchObject({ success: false });
    expect(await agentAccessApi.call('', {})).toMatchObject({ success: false });
    const unknown = await agentAccessApi.call('getTimelineStat', {});
    expect(unknown.success).toBe(false);
    expect(unknown.error).toContain('getTimelineState');
  });

  it('reads local files only through the Native Helper, never the dev bridge', async () => {
    enableAgentAccess(trusted);
    const listed = await agentAccessApi.call('listLocalFiles', { directory: '/home/someone/Videos' });
    expect(listed.success).toBe(false);
    expect(JSON.stringify(listed)).toContain('only through the Native Helper');

    vi.spyOn(NativeHelperClient, 'isConnected').mockReturnValue(true);
    const listDir = vi.spyOn(NativeHelperClient, 'listDir').mockResolvedValue([
      { name: 'take1.mp4', kind: 'file', size: 10, modified: 0 },
    ] as Awaited<ReturnType<typeof NativeHelperClient.listDir>>);
    try {
      const viaHelper = await agentAccessApi.call('listLocalFiles', { directory: '/home/someone/Videos' });
      expect(viaHelper.success, JSON.stringify(viaHelper)).toBe(true);
      expect(listDir).toHaveBeenCalledWith('/home/someone/Videos');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('opens projects by path only inside folders the user granted', async () => {
    enableAgentAccess(trusted);
    const result = await agentAccessApi.call('openLocalProject', { directory: '/home/someone/Documents/Show' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('grantWorkspaceRoot');
  });
});
