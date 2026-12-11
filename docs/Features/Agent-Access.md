# Agent access

Agent access lets a coding agent that controls your browser read and edit the open project through a fixed interface in the page, on www.masterselects.com just as in development.

## Switch it on

1. Open **Edit > Settings... > General** and tick **Let agents use the editor tools in this browser** under **Agent access**.
2. A marker **Agent access is on** now stays in the middle of the menu bar and counts the agent's calls.
3. Press **Close** on the marker, or untick the switch, when the agent is done. The interface disappears at once.

The agent then works in the open project with the same tools the in-app assistant uses: every change is one undo step, so **Undo** takes it back. An `undo` or `redo` call waits until the step is restored and answers with an error when there was nothing to take back.

**Tip:** let the agent create its own project first (`createLocalProject` in a folder you granted), so its work never lands in a project you already have open.

## Options

**Let agents use the editor tools in this browser** – opens `window.masterselects.agent` for scripts in this page. Only a real click or key press switches it on: a URL, a project, a setting file or a script cannot. It counts for this browser profile and every editor tab in it, and it stays on after a reload until you switch it off. On or off, default off.

**Close** – the button on the marker. It switches agent access off for every tab of the profile. Only **Close** or unticking the switch hides it.

## For agents

The interface exists only while agent access is on. Every method returns a promise of `{ success, data, error, warnings }`; a refused or failed call comes back with `success: false` and a readable `error`, never as an empty result.

```js
const agent = window.masterselects?.agent;
if (!agent) throw new Error('Agent access is off: Edit > Settings... > General > Agent access');

const { data: catalog } = await agent.list();          // tools of this version; list({ schemas: true }) adds parameters
console.log(catalog.appVersion, catalog.tools.length, catalog.blocked.length);
const { data: split } = await agent.schema('splitClip'); // one tool with its parameters

const state = await agent.call('getTimelineState', {});
const track = await agent.call('createTrack', { type: 'video', name: 'Agent track' });
if (!track.success) throw new Error(track.error);
await agent.call('undo', {});                           // takes the new track back

const frame = await agent.captureFrame({ time: 2 });    // frame.data.dataUrl is a PNG of the preview
const frames = await agent.getFramesAtTimes({ times: [0, 1, 2] });
```

| Method | Returns |
|---|---|
| `info()` | version of the app and of the interface, number of open and closed tools |
| `list(options)` | every open tool with its description, and every closed tool with the reason |
| `schema(name)` | one tool with its parameters |
| `call(name, args, options)` | the tool's result; `warnings` names arguments the tool does not know |

### Build and change clips

Four tools work the same way for every clip type: camera, light, model, shape, solid, text and video.

```js
const light = await agent.call('createClip', {
  type: 'light', startTime: 0, duration: 4, properties: { 'light.intensity': 3, 'light.color': '#ffd2a0' },
});
const { data } = await agent.call('describeClip', { clipId: light.data.clipId, group: 'Light' });
await agent.call('setClipProperties', { clipId: light.data.clipId, values: { 'light.kind': 'panel', opacity: 0.8 } });
await agent.call('setKeyframes', { clipId: light.data.clipId, property: 'light.intensity', keyframes: [[0, 0], [1.5, 4, 'ease-out']] });
```

| Tool | What it does |
|---|---|
| `describeClip` | Lists every property of the clip with its unit, range, current value, keyframe count and whether you can set or animate it. |
| `setClipProperties` | Sets several properties in one undo step. One unknown path or wrong value fails the whole call, names similar paths and changes nothing. |
| `setKeyframes` | Replaces the whole animation of one property in one undo step; `[]` removes it. |
| `createClip` | Creates the clip and sets its `properties` in one undo step. If a property is refused, the new clip does not stay. |

A property that another tool owns (speed, colour correction, masks) says which tool to use instead. A value that has keyframes still changes, and the result warns that the keyframes decide it during playback.

Every call answers within two minutes: a tool that takes longer comes back as an error saying it may still be running. Pass `{ timeoutMs }` as the last argument (the third for `call`; up to 30 minutes) for longer work.

The editor tab can stay in the background. The browser pauses drawing there, so `captureFrame` and `getFramesAtTimes` render their frames directly and add `hiddenTab: true` to the result; hidden tabs also run timers more slowly, so captures take a few seconds longer.

The page also sends a `masterselects:agent-access` event with `detail.enabled` whenever the interface appears or goes away.

## What stays closed

| Kind | Examples |
|---|---|
| Credits and hosted AI | AI node prompts, transcription |
| Other services | YouTube search, video downloads |
| Controls of the app itself | clicking or filling any control, account requests, app screenshots |
| Development harnesses | test fixtures and render probes of the development bridge |

`list()` names each closed tool with its reason. Projects open only inside a folder you granted with the folder picker (`grantWorkspaceRoot`); you confirm that grant with a click in the editor.

`listLocalFiles` and `importLocalFiles` read files by path through the [Native Helper](./Native-Helper.md), which limits them to its allowed folders (Desktop, Documents, Downloads, Videos and project folders); `importLocalFiles` also reads from a folder you granted with `grantWorkspaceRoot`. Otherwise they answer with an error; agent access never uses the development bridge's file routes.

## Limits

- While agent access is on, every script in the page can use it, browser extensions included. Switch it on in a browser profile you use for agent work, and close it when the agent is done.
- The interface gives no access to sign-in tokens, cookies or keys. Files by path come only from granted folders or the Native Helper's allowed folders.
- The switch is not a barrier against a script that already runs in the page: such a script can set the stored choice itself. The marker in the menu bar is the safeguard, so close agent access when you see it and did not switch it on.
- A frame captured right after a jump in a long 4K video can be black for a moment while the video layer decodes. Check the picture, or capture again.

## Connect an agent from anywhere (relay)

An agent that does not control this browser, for example one in the cloud, reaches the open tab through the agent relay on masterselects.com. The relay is built but not switched on yet; until it is, **Connect agent** answers that the relay is not available on this server.

1. Switch agent access on, then press **Connect agent** in Preferences > General > Agent access. Only signed-in accounts can connect; guests cannot.
2. Copy the MCP address and the agent key. The key is shown once and lives only in the tab's memory; the relay keeps a fingerprint of it.
3. Give both to the agent, for Claude Code: `claude mcp add --transport http masterselects https://www.masterselects.com/api/agent-relay/mcp --header "Authorization: Bearer msa_…"`.

While an agent is connected, the marker in the menu bar reads **Agent connected**, flashes with every call and names the last tool. **Disconnect** there or in the preferences ends the key at once. It also ends when the tab closes, after 15 minutes without a call, after 8 hours at the latest, and when agent access is switched off.

Over the relay more stays closed than in the page. Three boxes, all off by default and valid for this one connection only, open more:

| Box | Opens |
|---|---|
| Files on this computer (Native Helper) | `listLocalFiles`, `importLocalFiles` |
| Project folders on this computer | `listWorkspaceRoots`, `grantWorkspaceRoot`, `createLocalProject`, `openLocalProject`, `saveLocalProjectAs` |
| Logs and runtime diagnostics | `getLogs`, `getRuntimeDiagnostics`, `clearRuntimeDiagnostics` |

A tool call waits at most 2 minutes by default; an agent can ask for up to 10 minutes with `_meta: { "masterselects/timeoutMs": … }` in `tools/call`. Frames come back as MCP images.

## Technical details

- The door is a transport like the development bridge: `call` runs `executeAITool` with the caller context `agentAccess`. Schemas, policy, transactions, undo and the AI tool audit apply unchanged; each call appears in the audit with `callerContext: 'agentAccess'`.
- The open surface is the development bridge surface minus the closed kinds above. A tool that is sensitive, touches local files or is closed to the chat opens only after review in `OPENED_SPECIAL_TOOLS`; anything new stays closed. `tests/unit/agentAccess.test.ts` lists the reviewed openings.
- Agent access shows existing tools only: the hosted agent's pinned tool catalog does not change.
- The choice is stored in `localStorage` under `masterselects.agentAccess.enabled`. Switching it on requires a trusted browser event (`isTrusted`), so a click dispatched by a script is ignored.
- The interface carries `apiVersion` 1; it changes only when the methods or the result shape change.
- Relay: the tab calls the door with the caller context `agentRelay`, which adds the relay blocks in `getAgentRelayBlock` (`agentAccessPolicy.ts`) to the door's list; grants live in memory only (`agentRelayGrants.ts`). Tab and relay speak `relayProtocol.ts` over one WebSocket (`masterselects-agent-relay.v1`, tab secret as a second subprotocol). The routes under `functions/api/agent-relay/` check origin, account and key form and count wrong keys per address (20 per 10 minutes); the Durable Object `AgentRelay` (`workers/collab-room/src/agentRelay/`) keeps only SHA-256 hashes of key and tab secret, compares them in constant time, limits a session to 120 calls a minute and translates MCP (`mcp.ts`). It logs no key, argument or project name. The MCP route takes only POST with a Bearer key, sets no CORS header and refuses a foreign `Origin`.
- Switching the relay on needs: the class `AgentRelay` exported from the collab-room worker entry with a migration (`new_sqlite_classes`), the Pages binding `AGENT_RELAY`, and `AGENT_RELAY_ENABLED=on`; `AGENT_RELAY_IDLE_MINUTES` and `AGENT_RELAY_MAX_HOURS` change the times. Without them every relay route answers `disabled`. `tests/unit/agentRelayWorker.test.ts` runs the routes and the Durable Object in workerd with the tab's real connector.
- Code: `src/services/aiTools/agentAccess/`, `src/services/aiTools/policy/agentAccessPolicy.ts`, `src/components/common/AgentAccessIndicator.tsx`, `src/components/common/settings/AgentAccessSettings.tsx`. Development transport: [AI Bridge Control](./AI-Bridge-Control.md). Trust boundaries: [Security](./Security.md).
