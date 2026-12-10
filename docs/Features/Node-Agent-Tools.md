[Back to Nodes](./Node-Workspace.md)

# Node tools for agents

For developers and agents. User docs: [Nodes and the AI agent](./Node-AI.md).

How the in-app agent finds nodes, reads graphs and builds them: the catalog tools, the operator graph tools and the `ms-nodegraph-v1` stream that Codex Direct writes into its answer. The inventory itself is described in the [Node Catalog](./Node-Catalog.md); how the editor shows agent edits (pinned Nodes panel, folding groups) in [AI nodes: inside](./Node-AI-Internals.md#agent-editing).

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 250" role="img" aria-labelledby="nat-diagram-title">
<title id="nat-diagram-title">Discovery tools read the node catalog. Tool calls and stream records from the chat both pass the tool policy, undo and audit, then edit the graph; failed stream steps return with the next tool result</title>
<defs><marker id="nat-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="20" width="170" height="48" rx="4"/>
<text x="22" y="49">Node Catalog</text>
<rect class="docs-diagram-clip" x="250" y="20" width="200" height="48" rx="4"/>
<text x="262" y="40">searchNodeCatalog</text>
<text x="262" y="58">getNodeDefinitions</text>
<rect class="docs-diagram-clip" x="10" y="110" width="170" height="48" rx="4"/>
<text x="22" y="139">Chat answer text</text>
<rect class="docs-diagram-clip" x="10" y="190" width="170" height="48" rx="4"/>
<text x="22" y="219">Tool calls</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="250" y="110" width="200" height="48" rx="4"/>
<text x="262" y="139">Stream parser</text>
<rect class="docs-diagram-clip" x="250" y="190" width="200" height="48" rx="4"/>
<text x="262" y="210">Policy, undo, audit,</text>
<text x="262" y="228">presentation frame</text>
<rect class="docs-diagram-clip" x="520" y="190" width="190" height="48" rx="4"/>
<text x="532" y="219">Clip graph</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="520" y="110" width="190" height="48" rx="4"/>
<text x="532" y="130">Failed steps → next</text>
<text x="532" y="148">tool result</text>
<path d="M180 44 L248 44" stroke="currentColor" fill="none" marker-end="url(#nat-arrow)"/>
<path d="M180 134 L248 134" stroke="currentColor" fill="none" marker-end="url(#nat-arrow)"/>
<path d="M350 158 L350 188" stroke="currentColor" fill="none" marker-end="url(#nat-arrow)"/>
<path d="M180 214 L248 214" stroke="currentColor" fill="none" marker-end="url(#nat-arrow)"/>
<path d="M450 214 L518 214" stroke="currentColor" fill="none" marker-end="url(#nat-arrow)"/>
<path d="M450 200 L518 150" stroke="currentColor" fill="none" stroke-dasharray="4 3" marker-end="url(#nat-arrow)"/>
</svg>
<figcaption>Both ways into a graph, records streamed in the answer and ordinary tool calls, end in the same editor tools.</figcaption>
</figure>

- **Discovery.** Codex Direct and Fast do not carry the node inventory in every conversation. The first prompt of a new thread says how to fetch it: `searchNodeCatalog({ list: true })` once, then `getNodeDefinitions` for every needed ID in one call. Turns without node work skip about 8k tokens on every model step. The kernel's Fast V2 request keeps its own JSON `editorNodeCatalog` contract ([Kernel Client](./Kernel-Client.md)).
- **Editing.** `createImageNodeGraph` and `editOperatorGraph` edit operator graphs; the effect, keyframe and Flock tools edit the rest. Each call is one atomic, undoable edit through the normal tool policy and audit.
- **Streaming.** Codex Direct can write the same edits as JSON records in an `ms-nodegraph-v1` fenced block. Each record executes at its closing brace while the answer is still arriving. Timeline content uses the sibling format `ms-scene-v1` ([Scene Streams](./Scene-Streams.md)).
- **Presentation.** Every edit, streamed or called, is followed by a browser presentation frame, so connections and moves appear one at a time even when the provider sends several calls together. `executeBatch` presents each action before the next. A compound node added in one edit lets its nodes and cables enter in a short staggered wave without splitting the undo point.

## Key files

| File | Role |
|---|---|
| `src/services/aiTools/definitions/nodeCatalog.ts` | Schemas of the catalog and focus tools |
| `src/services/aiTools/handlers/nodeCatalog.ts` | Search, definitions, text inventory |
| `src/services/aiTools/handlers/focusNodeGraph.ts` | `focusNodeGraph` |
| `src/services/aiTools/definitions/operatorGraph.ts` | Schemas of the operator graph tools |
| `src/services/aiTools/handlers/operatorGraph.ts` | `getOperatorGraph`, `editOperatorGraph` |
| `src/services/nodeGraph/operatorGraphSlice.ts` | Partial graph reads (`nodeIds`, `hops`) |
| `src/services/nodeGraph/nodeGraphStream.ts` | Stream protocol and parser |
| `src/services/nodeGraph/fencedRecordStream.ts` | Record framing shared with scene streams |
| `src/services/flashboard/FlashBoardNodeGraphStream.ts` | Runs stream records |
| `src/services/flashboard/FlashBoardNodeStreamFeedback.ts` | Reports failed steps |
| `src/services/flashboard/FlashBoardNodeGraphPresentation.ts` | Presentation frames |
| `src/components/panels/flashboard/nodeStreamDisplay.ts` | Chat summary line, text throttle |
| `src/services/flashboard/CodexStreamDiagnostics.ts` | `CodexNodeStream` log |
| `src/services/operators/exposedGraphValues.ts` | Exposed Value nodes |

## Contracts and invariants

### Discovery tools

- `searchNodeCatalog({ query?, kind?, context?, inputType?, outputType?, offset?, limit?, list? })` returns compact summaries, a total and `nextOffset`; a page has 12 entries unless `limit` says otherwise. Exact IDs and names rank first, and all search terms must match. `kind` is one of operator, effect, audio-effect, flock, control, color and builtin.
- `list: true` returns the whole inventory as plain text, one line per node (exact ID, input and output types, short purpose), grouped as `## <graph> › <category>`. Fixed anchors are marked, internal stages are left out, and project-local AI Nodes are not part of it.
- `getNodeDefinitions({ ids, detail? })` reads any number of exact IDs. `compact` (the default) writes ports as `id:type` (`!` required, `*` repeated) and parameters as `id:type [min..max] {options} =default`, with a `legend`; `full` returns the JSON contracts. Unknown IDs come back in `missingIds`.
- Effect entries carry an `effect:` prefix; `addEffect` accepts either form. Built-in clip stages have source-dependent contracts, so their empty port and parameter lists do not mean they have no controls.
- Signal filters are discovery aids, not proof that a connection is valid for a particular graph owner. These tools never create or change a graph, and they never return shaders, implementation functions or composition bodies.

### Focusing a graph

`focusNodeGraph({ clipId })` selects an existing clip and pins a Nodes panel to its graph beside Preview, so a separately docked AI Studio stays visible. It reuses an unassigned or matching panel and leaves panels pinned to other clips and detached windows alone. It needs the editor and a docked Preview, and it creates no clip. Any panel returns to selection-following through its source selector (**Active**).

### Reading and editing operator graphs

`getOperatorGraph({ clipId })` lists the clip's effect graph owners and their status; with `effectId` it returns nodes, values and edges. `nodeIds` with `hops` (a whole number from 0) and `direction` (`upstream`, `downstream` or `both`, default both) return a region: boundary cables stay visible and omitted nodes are counted. It reads saved graph state, not GPU telemetry, and works in plan mode. Expanded compounds fold back into one node with their public ports unless an inner node is requested. Results are compact: ports as `id:type` strings and parameters as `id:type [min..max] {options}`, explained by a `legend` field.

`createImageNodeGraph({ clipId, name? })` creates a neutral source-to-output graph on the image-effect runtime. `editOperatorGraph` takes the actions add, set, connect, disconnect, remove, move, slider, expose and group; one call is one atomic edit, also on effect-owned graphs. Incomplete wiring is reported and execution pauses until it is repaired. Native domains keep their owner restrictions.

- **Node IDs** start with a letter and use letters, digits, `_` and `-`. Dots become `-` (`key.split` → `key-split`) for adds and later references alike, and the result lists the mapping in `renamedNodeIds`. Invalid and duplicate IDs are rejected with separate messages.
- **Compounds** (node groups) accept a chosen `nodeId`. They expand while editing, so `connect` resolves the compound ID, or the `@compound-<id>` handle an automatic add returns, together with a public port ID to the inner endpoints; an unknown port is rejected with the list of ports. `remove` with a compound ID deletes all its members, nested groups and cables.
- **Conversions.** Image signals stay strict. When a connection mismatches and exactly one parameterless conversion exists (such as `convert.alpha-to-scalar`), `connect` inserts it in the same undo step and reports `insertedConversion`; otherwise the error names the available conversions.
- **Composite adds.** One `add` carries its wiring and values: `inputs` is `{ targetPort: "node" | "node.port" }` or an ordered list that fills the first free compatible inputs, `params` sets values, and `min`/`max`/`step` with `label` configure a Value slider. A source port may be left out: when several outputs fit exactly (`value` and `weight`, for example), the first declared one is used, and only outputs that fit through a conversion alone make the choice an error. `connect` infers a missing `toPortId` the same way, taking the first free compatible input. Without `position`, a wired node lands right of its sources. The add is one undo step, leaves the graph unchanged if any part fails, and returns `connected` and the node's `openInputs`.

### Codex Direct node stream

Codex Direct runs over `/api/direct-codex/ws` and needs a session: a signed-in user or a guest session from `/api/me` (`functions/api/direct-codex/ws.ts` answers 401 otherwise, and 503 when the relay is not configured).

The block is fenced exactly as `ms-nodegraph-v1` and holds JSON object records:

1. `{"op":"begin","schemaVersion":1,"clipId":"<existing clip ID>"}`. Only after this complete record does the browser select the clip and open Nodes beside Preview. A Nodes panel already visible (a docked group's active tab, a floating panel, a detached window) is switched in place instead. A new clip must exist before the block.
2. `{"op":"tool","seq":1,"ref":"alias","tool":"…","args":{}}` per operation. `seq` counts from 1 per block (numeric strings are accepted), `ref` defaults to `s<seq>`, and args never carry `clipId`: the browser supplies the pinned clip. `{"$ref":"alias","field":"effectId"}` (or `nodeId`) reads a field of an earlier result.
3. `{"op":"end","lastSeq":N}` and the closing fence.

Allowed tools: `addEffect`, `updateEffect`, `removeEffect`, `addKeyframe`, `addFlockNode`, `updateFlockNode`, `removeFlockNodes`, `connectFlockPorts`, `disconnectFlockEdge`, `createImageNodeGraph` and `editOperatorGraph`. `addKeyframe { effectId, param, keys: [{ time, value, easing? }] }` animates one effect parameter or exposed `<nodeId>_value` as one undoable sequence. Inside a block, `editOperatorGraph` may omit `effectId`: it defaults to the graph the block last created or named. Color and parameter-source graphs are not authored through the stream.

- **Order.** Graphs are built in dataflow order, one add per node with its wiring, referencing only nodes that exist. Separate `connect` records are for rewiring, feedback and the final output cable.
- **Execution.** A record runs at its closing brace, without waiting for a newline, the fence or the end of the answer; partial records never run, and prose or other code fences change nothing. Malformed, disallowed or failing records are skipped and later records still run. Cancellation or lost clip ownership stops the rest; completed steps stay visible and undoable. A reload does not replay a stream.
- **Feedback.** The model does not see results of streamed records, so failed steps are attached once to its next editor tool result, with step number, target, error and a request to inspect and repair the graph. If the turn ends with failures the model never saw, or with an edited graph still paused as incomplete, the chat answer gets a visible warning naming the effect and the reason. Steps rejected before execution also appear as failed calls in the chat history and activity log, with the missing argument named (`addEffect needs effectType`).
- **Chat display.** The chat shows a block as one line, `[Node-Stream: N Schritte]`, or `[Node-Stream läuft: N Schritte …]` while it arrives; the stored message and copy keep the raw records. Streamed answer text is applied at most every 100 ms, so rendering a long answer does not hold up edits waiting for a frame.
- The text protocol is optional and no prompt can force a provider to use it; the atomic tools give the same result.

### Exposing Value nodes

A Value node (`values.number`, `values.integer`) can be published to the clip's Effects tab. In the inspector the **Effects tab** switch publishes it and **Exposed name** labels the row; an agent uses `editOperatorGraph` with `action: "expose"`, `nodeId`, `exposed` and an optional `label`, or `exposed: true` on the add. `slider` on an exposed node sets the row's range, and `getOperatorGraph` returns `exposed`.

- Each exposed node becomes the effect parameter `<nodeId>_value` (animatable property `effect.<effectId>.<nodeId>_value`), shown as a keyframeable row in a section named after the node group that directly holds it, with that group's bypass switch. Ungrouped rows go under **Graph values**.
- Turning exposure off in an image graph writes the current base value back into the node and removes that parameter's keyframes, as one undoable edit.
- Audio graphs and values already owned by a built-in effect parameter cannot be exposed.

## Tests

| Test | Covers |
|---|---|
| `agentNodeCatalog.test.ts` | Inventory, compact and full definitions, paging |
| `focusNodeGraph.test.ts` | Panel pinning and reuse |
| `operatorGraphTools.test.ts` | `getOperatorGraph`, `editOperatorGraph` actions |
| `operatorGraphPauseReason.test.ts` | Incomplete-graph reasons |
| `nodeGraphStream.test.ts` | Record framing, aliases, rejection |
| `flashboardNodeStreamDisplay.test.ts`, `flashboardNodeStreamFeedback.test.ts` | Chat line, throttle, failed-step feedback |

All files are in `tests/unit/`. A change to the stream protocol, tool schemas or prompts also needs a live chat run ([AGENTS.md, section 5](../../AGENTS.md)).

## Debugging

- The chat **Work Log** records the number of text deltas, the operations applied before the provider finished, and the time of the first operation and of the provider's completion. An operation before completion proves incremental execution; the visible Nodes panel is the rendering check.
- `Logger.enable('CodexNodeStream')` logs the first 16 chunk sizes and times, without prompt or answer text.
- `getOperatorGraph` with `nodeIds` and `hops` shows a region of a large graph; the incomplete status and its reason explain a paused graph.
- `getNodeWorkspaceDebugState` reports what the Nodes panel shows.
