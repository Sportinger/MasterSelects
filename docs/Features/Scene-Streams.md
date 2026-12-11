# Scene Streams

For developers and agents. User docs: [What the agent can do](./AI-Agent-Tools.md).

A scene stream (`ms-scene-v1`) is a named, re-runnable block of editor tool records that builds a piece of a timeline: tracks, solid and Blank clips, text, Motion Design shapes, stick figures with action clips, keyframes, effects, masks, markers and MIDI clips. It is the timeline counterpart of the [node stream](./Node-Agent-Tools.md#codex-direct-node-stream) (`ms-nodegraph-v1`) and uses the same parser.

## Architecture

```text
agent text ──► fencedRecordStream (parse records, resolve $ref)
                 │
                 ├─ live: FlashBoard Codex Direct, record by record as deltas arrive
                 └─ complete: runEditorStream (validate all, then run)
                         │
                         ▼
               sceneStreamExecutor ── diff the timeline around each record
                         │             (which tracks, clips, markers it made)
                         ▼
               sceneDocuments ── project document "Scene: <name>"
                                 (stream text + registry of created ids)
```

### Format

````text
```ms-scene-v1
{"op":"begin","schemaVersion":1,"scene":"Intro"}
{"op":"tool","seq":1,"ref":"fx","tool":"createTrack","args":{"type":"video","name":"Intro FX"}}
{"op":"tool","seq":2,"ref":"hero","tool":"createRig","args":{"trackId":{"$ref":"fx","field":"trackId"},"start":0,"duration":4,"params":{"scale":0.8}}}
{"op":"tool","seq":3,"tool":"addActionClip","args":{"figure":{"$ref":"hero","field":"figure"},"action":"walk","start":0.2,"duration":2}}
{"op":"tool","seq":4,"tool":"addKeyframe","args":{"clipId":{"$ref":"hero","field":"clipId"},"keys":{"opacity":[[0,0],[0.4,1,"ease-out"]]}}}
{"op":"end","lastSeq":4}
```
````

- `begin` names the scene. Optional `compositionId` pins it to a composition; by default a re-run uses the scene's previous composition, else the active one. `replace: false` keeps the previous run's entities.
- `seq` counts from 1 per block. `ref` names the record's result (default `s<seq>`). `{"$ref":"<alias>","field":"<result field>"}` inserts an earlier scalar result (`trackId`, `clipId`, `effectId`, `figure`, `nodeId`, `markerId`, …). Unlike the node stream, args carry `clipId`/`trackId` explicitly.
- Several scene blocks and `ms-nodegraph-v1` blocks may follow each other; records run in text order.

### Where streams run

- **FlashBoard Codex Direct (live).** Text deltas from the model feed the node and scene parsers as they arrive. A record executes at its closing brace while the model is still writing, through the same audited tool boundary, policy and undo as tool calls. Failed or skipped records are reported to the model with its next tool result and, if never repaired, as a visible chat warning (`⚠ Szene-Stream: … fehlgeschlagen`). The chat shows a scene block as one line, `[Szene „Intro“: 4 Schritte]` (`[… läuft: …]` while it is still being written); the stored message keeps the records. The per-turn reference carries only a short pointer; the full contract is one `getStreamProtocol` call away.
- **`runEditorStream` (dev bridge, chat, console).** The text arrives complete with the tool call, so it is validated first: nothing runs when any record is malformed or not allowed, and all problems are listed at once. Then the records of all `ms-scene-v1` and `ms-nodegraph-v1` blocks run in text order as one undo step (each record and the scene bookkeeping enter the tool's transaction explicitly); a failed record is reported and later records continue, references to it fail. `{ scene: "<name>" }` re-runs a stored scene; `dryRun: true` only validates. Agents outside FlashBoard send complete tool calls, so this path is not token streaming.

After every executed record the editor presents a frame, so a streamed scene visibly builds up.

## Key files

| File | Role |
|---|---|
| `src/services/nodeGraph/fencedRecordStream.ts` | shared fenced-record parser, `$ref` resolution |
| `src/services/scenes/sceneStream.ts` | format, allowed tools, protocol, canonical text |
| `src/services/scenes/sceneStreamExecutor.ts` | execution, entity registry, replacement |
| `src/services/scenes/sceneDocuments.ts` | storage in project documents |
| `src/services/aiTools/handlers/editorStream.ts` | `runEditorStream`, `getStreamProtocol`, `listScenes` |
| `src/services/flashboard/FlashBoardDirectCodexTransport.ts` | live delta streaming |
| `src/components/panels/flashboard/nodeStreamDisplay.ts` | one-line chat summary of a block |
| `src/services/flashboard/FlashBoardNodeStreamFeedback.ts` | warning about failed records |

## Contracts and invariants

- **Allowed tools.** `SCENE_STREAM_TOOLS` in `sceneStream.ts`: creation and editing tools for tracks, clips, text and captions, Motion Design, clip edits, keyframes, effects, masks, stick figure rigs, Flock clips and the node-graph stream tools. No clip, track, mask or project deletes: removal stays inside a clip (`removeKeyframe`, `removeEffect`) or its node graph (the node-stream tools). No project, media-import or playback tools. `getStreamProtocol {"format":"ms-scene-v1"}` returns the full contract with the list.
- **Scene names** start with a letter or digit and have at most 80 characters of letters, digits, spaces and `_ . : -`.
- **Ownership.** The executor diffs the timeline around every record and records which tracks, clips and markers each record created, so every tool works without per-tool knowledge. Only these entities are owned.
- **Re-runs replace.** Running a scene again first removes everything its previous run created (a track only when nothing else is left on it), then executes the records again, as one undo step. A scene is edited by changing its text and re-running it; nothing accumulates. Edits a scene makes to clips it did not create are not reverted by a re-run.
- **Storage.** Each scene is a project document titled `Scene: <name>` with two code blocks: the canonical stream text and the registry of created ids (`msSceneRegistry`). Scenes save, load and travel with the project like any document. `listScenes` lists them.
- **Tools added for scenes:**
  - `createSolidClip { trackId?, start?, duration?, color?, blank?, name? }` – solid or transparent Blank clip (host for generator effects).
  - `createTrack { type: "midi", instrument? }` – MIDI track with a Simple Synth preset (`sfx-punch`, `sfx-whoosh`, `pluck`, …).
  - `createMidiClip { trackId?, start?, duration?, notes: [{ time, pitch, duration?, velocity? }] }` – note times are clip seconds.
  - `createRig { …, params }` – any visible Stick Figure parameter, validated by name, type and options.
  - `addKeyframe { clipId, effectId?, keys: { "<property>": [[time, value, easing?], …] } }` – several properties of one clip in one atomic step; with `effectId`, bare names address that effect's parameters.

## Tests

- `tests/unit/sceneStream.test.ts` – allowed tools, interleaved scene and node blocks, validation before running, canonical text, build and replace on a re-run, failed records, execution at each closing brace, the one-line chat summary and Stick Figure parameters.
- `tests/unit/nodeGraphStream.test.ts` – the node stream on the shared fenced-record parser.
- `tests/unit/flashboardNodeStreamDisplay.test.ts` – how the chat collapses stream blocks.

## Debugging

- `runEditorStream` with `dryRun: true` lists every malformed or disallowed record without running anything.
- `listScenes` shows the stored scenes; open the `Scene: <name>` document to read the canonical text and the registry of created ids.
- After a FlashBoard turn the chat warning names failed records; the tool results of the turn carry the per-record errors.
