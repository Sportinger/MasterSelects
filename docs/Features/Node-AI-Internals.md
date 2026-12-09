[Back to Nodes](./Node-Workspace.md)

# How AI nodes and agent edits work inside

For developers and agents. User docs: [Nodes and the AI agent](./Node-AI.md).

## AI nodes

- The inspector can also add AI Nodes. These are project-local custom nodes stored in the clip graph with their prompt, active generated code, public ports, exposed parameter schema, runtime kind, status, and layout.
- With authenticated hosted AI enabled, the AI Node inspector can send the prompt to the cloud provider and stores generated JavaScript on the node.
- Ready AI Nodes run through the preview layer builder as deterministic texture processors when they can read the current source into canvas pixels; unsupported sources fall back to pass-through.
- For audio-capable clips, the `Source` node exposes audio analysis output ports directly.
- Waveform, spectrum, loudness, beat/onset, phase, transcript, frequency-summary, and audio-metadata ports expose an `AI` action in the inspector.
- On audio-only graph owners, it creates a custom node with the selected port's signal type and metadata, then connects that port to the node as a sidechain.
- On visual graph owners, including linked video/audio selections, it creates a renderable texture AI Node in the main visual chain and connects the selected audio port as a named sidechain such as `frequencyBands`, `spectrum`, or `audioMetadata`.
- During preview rendering, ready AI Nodes receive the same bounded audio context that the source node presents in the editor.
- For linked video/audio clips, `context.audio`, `input.audio`, `context.signals`, and `context.graph` resolve analysis refs, source-node port metadata, waveform summaries, audio metadata, clip/link identity, and track/master routing from the linked audio clip while keeping the graph owner on the visual clip.
- Direct source audio-analysis links into renderable AI Nodes also arrive as bounded named inputs, for example `input.frequencyBands` for a connected frequency-band table or `input.audioMetadata` when `audio-metadata` is wired into the node's audio metadata port; the same values are available under `context.signals.connectedInputs`.
- AI Node authoring sends a compact context package with each AI request: the selected clip, source-specific text details when present, a timeline overview, all projected graph nodes and links, the current node's direct connections, saved plan, generated-code state, exposed params, and hidden node memory.
- The inspector uses a single Send action and renders the full node chat, including user prompts and AI replies.
- The authoring agent decides from the prompt whether to chat/plan or call the virtual `activate_code` tool with deterministic `defineNode(...)` code for activation.
- Generated numeric parameters appear in the Parameters section with the same stopwatch keyframe controls used by the rest of the timeline; color parameters are keyframed through RGB channels, while boolean, select, and string parameters are static controls.
- The runtime resolves exposed parameters through the timeline keyframe interpolator and passes them into `context.params` for each preview render.
- Clearing active code clears the exposed parameter schema and removes the node's parameter keyframes.

### Agent editing

- When an agent reads or edits a clip's node graph, the editor activates a Nodes tab in the Preview group and pins it to that clip.
- An existing docked Nodes tab is reused and retargeted, even if it previously showed another clip; if none exists, the editor creates one.
- If Preview was closed, it is restored.
- A maximized panel yields so the graph is visible.
- Detached windows remain untouched. Each subsequent node step activates the tab again, including steps inside `executeBatch`.
- Codex Direct streams graph construction as individual operations: each complete node, cable, parameter change, move or removal is applied while the next instruction is still arriving.
- The parser recognizes the closing brace of each JSON record, including formatted records and split text deltas; it does not wait for a newline, the whole code block or the completed response. Each operation passes the normal tool policy, undo and audit boundary.
- Incomplete records never execute; cancellation or failure stops later edits and leaves completed edits undoable.
- Other tools and legacy batches still present a frame between actions.
- Agent clip selections update the timeline and inspector target without bringing Properties to the foreground. This also applies while building or focusing node graphs and adding effects.
- Clicking a clip manually still opens Properties.
- The node inspector starts collapsed.
- Agent graph edits reveal the affected effect group while work proceeds, for both tool calls and streamed records.
- Nested groups open only when the agent edits one of their inner nodes; finished effects, compound nodes and building blocks it merely adds, uses or wires stay folded.
- A successfully completed chat turn collapses all groups in the clips it worked on.
- Failed, cancelled and planning turns do not apply that final collapse.
- Unrelated clips retain their group state.
