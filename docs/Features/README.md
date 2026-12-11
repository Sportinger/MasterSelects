[Back to Project](../../README.md)

# MasterSelects Documentation

MasterSelects is a browser-based WebGPU compositor and media editor with timeline editing, nested compositions, AI-assisted workflows, project-local media management, and an optional native helper for the browser gaps that still matter.

What it can do, with a link to the page for each part. The sidebar of the documentation site lists every page by topic.

## Current Highlights

| Capability | Description |
|---|---|
| **Working Together** | [Share a project with a link](./guides/working-together.md) and edit it at the same time, with variants, review links and work offline |
| **Phone Editor** | [The touch editor](./Phone-Editor.md) that opens on phones, with the same timeline, effects and project format |
| **Live Notes And MIDI Control** | [Played notes, drums and tempo](./Live-Notes.md) or the knobs of a [MIDI controller](./MIDI-Controller-Panel.md) drive parameters live |
| **Notebook** | [Write project notes, mark scenes and link passages](Documents.md), with document import, original views and screenplay layout |
| **Time Stack** | [Blend delayed video instances](./effects/time-stack.md) in a compact editable node group with deterministic source sampling |
| **AI Depth Map** | [Local depth estimation](Depth-Estimation.md), live source preview and reusable depth-video baking |
| **WebGPU Rendering** | Shared render path for main preview, independent targets, output windows, and export |
| **Timeline Editing** | Multi-track editing, nested compositions, markers, transitions, shortcuts, and keyframes |
| **Editable Motion Graphics** | FlashBoard can compile animated lower thirds into native text, Motion shapes, and keyframes with temporal review and one-step undo |
| **Node Workspace** | One clip canvas with collapsible Color, Flock, Face Cables and 3D groups |
| **AI Control** | Private hosted-agent kernel with a public atomic-tool execution boundary, plus authenticated bridge and MCP access for external agents |
| **AI Generation Workspaces** | The compact Media generator remains available, while AI Studio adds parallel tabs, Media-drop references, local prompt dictation, fitted result tiles, Source Monitor opening, and timeline drag-out |
| **3D Layers** | Shared-scene 3D layers, camera clips, Gaussian splats, splat effectors, and local browser training |
| **Flock Clips** | Node-graph-defined GPU swarms with instanced animals, neighbor links, curved trails and technical glyphs in the shared 3D scene |
| **Weave** | Woven fabric, yarns, ropes and knots from general curve nodes, drawn as lit fibers in the shared 3D scene |
| **Vector Animation** | Lottie and Rive clips with canvas playback, bounce modes, render resolution overrides, keyframed state/data inputs, and export |
| **Audio** | Timeline-native workstation audio with artifact-backed analysis, spectral editing, local music-to-MIDI, mixer, recording, and export parity |
| **Screen Capture** | Browser-picker screen/window/tab recording with audio mixing, durable recovery, and optional timeline placement; the WebCodecs crop/scale tier is currently disabled |
| **Image Mode** | [Still-image workspace](Image-Mode.md) with a layers panel, canvas edit mode, new-image presets, frame-to-image, and PNG save on the shared composition model |
| **Live Inputs** | Parallel screen, camera/capture-device, and composition-feedback sources as timeline clips |
| **Storyboard And MIDI** | Timeline storyboard scene cards and MIDI tracks/clips with tempo-aware editing and export support |
| **Multicam And Batch Export** | Audio-synced multicam assembly and queued source-media batch export |
| **Project Storage** | Continuous repository saves, durable branching history, immutable artifacts, relink and independent backups |
| **Native Helper** | Firefox storage backend, yt-dlp download flow, and local media-analysis jobs |
| **Security And Debugging** | Token-gated bridges, allowed-root file policy, playback monitors, logger tooling |

---

## Documentation Index

<!-- This index is the sidebar of the documentation site (docs-site/scripts/sync-features.mjs; rules in Documentation-Site.md).
     Each ### section is one sidebar group, in this order; each table row one entry, labelled with its link text.
     #### starts a collapsed subgroup. Directives on their own line under a heading:
       docs-sidebar: collapsed      start this group collapsed (expanded under ####)
       docs-sidebar: effect-groups  one collapsed subgroup per picker group of the app (EFFECT_GROUPS), with the
                                    rows below it (second cell = group id) first and effects/<id>.md pages after them
       docs-sidebar: unpublished    the pages stay in the repo but are not rendered; links to them become plain text
     Rows inside other comments are planned pages: move a row out of its comment when the page exists.
     Pages without a row: Effects-*.md join their effect group (or Effects), Transitions-*.md join Transitions,
     guides/*.md join Guides, every other page lands in a final "More" group. The sync warns for each of them. -->

### Getting Started

| Document | Description |
|---|---|
| [Welcome](../../docs-site/src/content/docs/getting-started/welcome.md) | What MasterSelects is and where to start |
| [Your first edit](./guides/your-first-edit.md) | Create a project, import, put clips on the timeline, trim, split and export |
| [Overview](./README.md) | What the editor can do, with a link to each feature page |
| [The editor at a glance](./guides/editor-at-a-glance.md) | The main areas of the editor and what each one is for |
| [System requirements and browsers](./guides/system-requirements.md) | WebGPU, Chrome/Edge/Firefox preview, Linux, iPad and Android |

### Guides

| Document | Description |
|---|---|
| [Using effects](./Effects.md) | Add, adjust, compare, reorder and animate effects; parameter sources, styles, presets and the node setup |
| [Editing ideas](./guides/editing-ideas.md) | Three things to try on the timeline: sound first, a held moment and cuts on the beat |
| [Build your first node graph](./guides/first-node-graph.md) | Two effects, one control and one cable, step by step |
| [Node ideas](./guides/node-ideas.md) | Three small graphs to rebuild: a look, a pulse on the beat and a walking figure |
| [Working together](./guides/working-together.md) | Share a project with a link, edit it together, work offline, try variants and get feedback |
| [Import media](./guides/import-media.md) | Files, folders, downloads and the Media panel |
| [Put clips on the timeline](./guides/put-clips-on-the-timeline.md) | Drag media in, tracks, and the Source sizing dialog |
| [Trim, split and move clips](./guides/trim-split-move.md) | Edge trims, splits and moves with the mouse or keys |
| [Play, scrub and loop](./guides/play-scrub-loop.md) | Transport, scrubbing, loops and the preview |
| [Animate with keyframes](./guides/animate-with-keyframes.md) | Set, change and ease keyframes |
| [Draw and animate masks](./guides/draw-and-animate-masks.md) | Draw, feather and animate masks |
| [Using transitions](./guides/using-transitions.md) | Add, change and remove transitions |
| [Sound: levels, fades and the mixer](./guides/sound.md) | Volume, fades, mixer and audio effects |
| [Color grading with wheels and scopes](./guides/color-grading.md) | The Color workspace, wheels and scopes |
| [Export and delivery](./guides/export-and-delivery.md) | Export for the show PC, with alpha, for the web, or as stills |
| [Save, back up and move a project](./guides/save-backup-move.md) | Saving, archives, relinking and backups |
| [Edit with the AI chat](./guides/edit-with-ai-chat.md) | Ask the AI agent to edit the timeline |
| [When playback stutters](./guides/when-playback-stutters.md) | Proxies, preview quality and other fixes |

<!-- planned:
| [Titles and surtitles](./guides/titles-and-surtitles.md) | Text clips and timed surtitles from the Notebook libretto |
-->

### Live and Stage

| Document | Description |
|---|---|
| [Slot Grid](./Slot-Grid.md) | Launch compositions live on four layers, with crossfades, MIDI knobs per slot and a slot output for stages |
| [Live Inputs](./Live-Inputs.md) | Cameras, capture cards, shared screens and composition feedback as live clips |
| [Live Notes](./Live-Notes.md) | Detect played notes live (JIT-MPE) from an input, a browser tab, a track or the master, as internal MIDI devices for MIDI learn |
| [MIDI Controller Panel](./MIDI-Controller-Panel.md) | Your MIDI controller as a picture: what every knob, fader and button drives, moving live, with Assign, Calibrate and a printable plan |
| [Stage output: projectors, slices and warp](./Stage-Output.md) | Output windows, Output Manager slices, corner pin and masks |
| [Cues: markers, stop markers and MIDI](./Cues.md) | Markers, stop markers and MIDI keys for running a show |
| [MIDI control and mapping](./MIDI-Control.md) | Map MIDI controllers to the editor |
| [Go Live streaming](./Go-Live.md) | Go Live, Stream Chat and Stream Analytics |

### Effects

<!-- docs-sidebar: also -->

| Document | Description |
|---|---|
| [Using effects](./Effects.md) | Add, adjust, compare, reorder and animate effects (also under Guides) |
| [Effect catalog](./effects/index.md) | Every effect of the app, by picker group, with a picture and a link to its page |
| [How effects are built](./Effect-Nodes.md) | How to open, read and remix an effect's node setup |

<!-- docs-sidebar: effect-groups keying+time -->

| Document | Effect group | Description |
|---|---|---|
| [Overview](./Effects-Color.md) | `color` | Which colour effect to choose, the gallery of the group and the graph shape all colour effects share |
| [Overview](./Effects-Blur.md) | `blur` | Which blur to choose, the gallery of the group and the recipe all blurs share |
| [Overview](./Effects-Stylize.md) | `stylize` | Which light or stylize effect to choose, the gallery of the group and how these effects are built |
| [Overview](./Effects-Distort.md) | `distort` | Which lens or distort effect to use, the read-position idea they share, Shape and Frame Edges, and technical notes |
| [Overview](./Effects-Pixel.md) | `pixel` | Which pixel or mosaic effect to use, the cell-average recipe they share, and technical notes |
| [Overview](./Effects-Analog.md) | `analog` | Which analog or glitch effect to choose, the shared idea of the analog recipes, and group-wide technical notes |
| [Overview](./Effects-Keying-Time.md) | `keying` | Which keying or time effect to choose, how the time effects read the past, and group-wide technical notes |
| [Overview](./Effects-Generate.md) | `generate` | Which generator to use (also Flocking, Weave and Memory Leak), the three ways they build a picture, and technical notes |
| [Overview](./Effects-Print.md) | `print` | Which print look to choose and how they turn tones into ink marks |
| [Overview](./Effects-Lines.md) | `lines` | Which line look to choose and the three ways they draw lines |
| [Overview](./Effects-Textile.md) | `textile` | Which fabric look to choose and how the pattern lets the picture through |
| [Overview](./Effects-Glyph.md) | `text` | Which of the 18 character looks to choose and the controls they share |
| [Overview](./Effects-Tracking.md) | `tracking` | Which overlay to choose and how to track the person they follow |
| [Overview](./Effects-3D-Particles.md) | `scene` | Which 3D or particle effect to choose and how they build objects from the clip |

### Nodes
<!-- docs-sidebar: also -->

| Document | Description |
|---|---|
| [Nodes basics](./Node-Workspace.md) | What the Nodes tab is for, a first example, ideas and the way to every other page |
| [Build your first node graph](./guides/first-node-graph.md) | Two effects, one control and one cable, step by step (also under Guides) |
| [Node ideas](./guides/node-ideas.md) | Three small graphs to rebuild (also under Guides) |
| [The node canvas](./Node-Canvas.md) | Move around, choose the graph, group cards, lay and tidy cables |
| [Adding nodes](./Node-Adding.md) | Nodes, node groups and effects, your own effect, math nodes and effect presets |
| [Previews on the cards](./Node-Previews.md) | What the small pictures, numbers and signal dots show |
| [Controls that drive settings](./Node-Parameter-Sources.md) | Oscillator, noise, markers and other controls that move a setting |
| [Keyframe nodes](./Node-Keyframes.md) | Curves on cards and curves that several settings share |
| [Stick figures and nodes](./Node-Stick-Figures.md) | Walk cycles, reaching, throwing and the Actions lane |
| [The timeline as a graph](./Node-Timeline-View.md) | The whole composition with tracks, lanes and open clips |
| [Face Cables and stabilization](./Node-Tracking.md) | What the graph shows after face tracking, and the source clip of time effects |
| [Nodes for 3D scenes](./Node-3D-Scenes.md) | 3D Scene, Voxel Relief and Gaussian splat nodes |
| [Nodes and the AI agent](./Node-AI.md) | Watch the agent build a graph, and make your own AI Node |

### Transitions
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [Dissolve](./Transitions-Dissolve.md) | Crossfade, Blur, Add and Dark between two shots |
| [Wipe](./Transitions-Wipe.md) | An edge uncovers the next shot: left, right, up, down, center, clock and barn doors |
| [Push](./Transitions-Push.md) | The next shot pushes the last one out, in four directions |
| [Slide](./Transitions-Slide.md) | The next shot slides in over the last one, in four directions |
| [Dip](./Transitions-Dip.md) | Fade out to black, white or a colour and up again |
| [Iris](./Transitions-Iris.md) | The next shot opens from the middle in a growing shape |
| [Light](./Transitions-Light.md) | Flash, light leak, sweep, flare, burn, flicker and bloom over the cut |
| [Motion Blur](./Transitions-Motion-Blur.md) | A smeared swing through the cut: directional blur and whip pan |
| [Glitch](./Transitions-Glitch.md) | Blocks, CRT, RGB split, mosaic, scan lines and the baked Datamosh |
| [Pattern](./Transitions-Pattern.md) | Checkers, dots, blinds, paint, puzzle and shattering glass |
| [Stylize](./Transitions-Stylize.md) | Noise, pinch, swirl and kaleidoscope through the cut |
| [Rotate](./Transitions-Rotate.md) | The picture turns through the cut |
| [Zoom](./Transitions-Zoom.md) | Zoom in, out, with a spin or with blur through the cut |
| [3D](./Transitions-3D.md) | Flip, tumble, roll and spin the picture through the cut |

### Editing
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [Timeline](./Timeline.md) | What the timeline is, the three basic moves, ideas and the way to every other page |
| [Select, move and copy clips](./Timeline-Editing.md) | Selection, moving, trimming, snapping, copy and paste |
| [Timeline tools](./Timeline-Tools.md) | Trim, cut and placement tools, each with a before and after picture |
| [Tracks](./Timeline-Tracks.md) | Headers, order, height, colours, keyframe lanes and the pick whip |
| [Clip types](./Timeline-Clips.md) | What you can put on a track and what is special about it |
| [Freeze, loop and warp](./Timeline-Speed.md) | Hold a frame, repeat a shot or bend its time |
| [Edit sound on the timeline](./Timeline-Audio-Regions.md) | Change the level or add an effect on one piece of a sound clip |
| [Play, zoom and mark](./Timeline-Navigation.md) | Playback keys, zoom, markers, rulers and the compact toolbar |
| [Compositions and transitions](./Timeline-Compositions.md) | Many layers in one clip, and blends between clips |
| [Multicam](./Timeline-Multicam.md) | Sync cameras by sound and cut with the number keys |
| [Track groups](./Track-Groups.md) | Fold tracks into named, nestable groups with shared eye, mute, solo and lock |
| [Preview](./Preview.md) | What the preview shows, first steps, ideas and the way to the other preview pages |
| [Play, scrub and step](./Preview-Playback.md) | Playback keys, ranges, the clock, smooth playback, RAM preview and free run |
| [Move layers in the picture](./Preview-Edit.md) | Edit mode: select, move, scale and snap layers, tools, touch and 3D camera |
| [Overlays, rulers and guides](./Preview-Overlays.md) | Handles, grids, safe areas, rulers and guides, per mode and per preview |
| [More previews and screens](./Preview-Screens.md) | Several previews, Multi Preview, output windows and the Source Monitor |
| [Keyframes](./Keyframes.md) | Animate any value: the keyframe diamond, keys on the timeline, copy and paste, speed ramps |
| [Curves and easing](./Keyframes-Curves.md) | Ease In and Out, Motion Curves, Graph mode with Bezier handles, the Curves panel, rotation path, hold |
| [Keyframes internals](./Keyframes-Internals.md) | Property paths, recording, AI tools, copy and paste rules, speed integration, dense rows, curve editing performance |
| [Masks](./Masks.md) | Cut a clip down to a shape you draw, so the tracks below show |
| [Draw and edit masks](./Masks-Drawing.md) | Pen, rectangle and ellipse, editing points in the Preview |
| [Mask settings](./Masks-Settings.md) | Modes, feather, mask list and animating masks |
| [Track a person or object](./Surface-Tracking-Objects.md) | Click an object, follow it, turn it into an animated mask |
| [Track a surface and link clips](./Surface-Tracking-Surfaces.md) | Surface tracks, projecting and following clips, overlay markers |
| [Text Clips](./Text-Clips.md) | Canvas-backed text rendering, typography controls, and timeline text items |
| [The Text tab](./Text-Clips-Options.md) | Every control of a text clip: font, stroke, area text, reveal and shadow |
| [Dynamic Captions](./Captions.md) | Transcript-driven text clips, cut-aware grouping, strict line paging, highlights, direct word correction, and preview/export parity |
| [Color grading](./Color-Correction.md) | Change the light and colour of a clip, and match cameras |
| [Primaries, exposure and curves](./Color-Controls.md) | The Color tab: wheels, exposure and curves |
| [Nodes, versions and windows](./Color-Nodes.md) | Several corrections, looks, windows and a whole-camera grade |
| [The Color workspace](./Color-Workspace.md) | Clip strip, mini timeline, scopes and colour reference |
| [Shapes and replicators](./Motion-Design.md) | Motion layer schema, property registry, rectangle/ellipse shape editing, GPU renderer, and persistence/export plumbing |
| [The Motion tab](./Motion-Design-Options.md) | Every control of a motion shape: shape, path, appearances, replicator, expressions and modifiers |
| [Adjustment layers](./Motion-Design-Adjustment-Layers.md) | Grade, blur or key everything below one layer |
| [Vector Animation](./Vector-Animation.md) | Lottie/Rive import, runtime playback, bounce modes, state-machine keyframes, Rive data binding, and export behavior |
| [Image Mode](./Image-Mode.md) | Edit still pictures with layers, blend modes and masks, and save a PNG |
| [Notebook](./Documents.md) | Project notes, scene and label marks, linked passages, document import with original views, and screenplay layout and export |
| [Screenplays](./Documents-Screenplay.md) | Write screenplays in the Notebook: elements, production layout, locks, revisions and export |
| [Transition compositions](./Transition-Compositions.md) | Open a transition as a composition and change its layers |
| [Annotations](./Annotations.md) | Timed notes on compositions and source media: Annotations panel, ruler bars with drag/trim/keyboard nudge, clip linking, reader popover, project persistence |

### Media and Projects
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [Media panel](./Media-Panel.md) | What the panel is for, three views, ideas and the way to the other media pages |
| [Bring files in](./Media-Import.md) | Every way to import, the file types, Premiere projects and where files are kept |
| [Supported formats](./Supported-Formats.md) | Which files open, play and export (H.264, H.265, ProRes, MXF, audio, images) |
| [DXV video](./DXV.md) | Open Resolume's DXV movies: all DXV 3 kinds and DXV 2, decoded on the graphics card |
| [Sort and find](./Media-Organize.md) | Views, folders, colours, the letters in the list, Source Monitor and deleting |
| [Missing files](./Media-Missing-Files.md) | Get files back that the browser cannot reach |
| [Composition settings](./Media-Compositions.md) | Create a composition and change its size, frame rate and length |
| [Proxies](./Proxy-System.md) | Smaller copies of your clips for smooth editing, and scene cuts |
| [Media discovery](./Media-Discovery.md) | Open-media catalogs, meme templates, source attribution, and local Native Helper web downloads |
| [Media Downloads](./Download-Panel.md) | yt-dlp-backed downloads, platform mapping, and cookie retry behavior |
| [Screen Capture](./Screen-Capture.md) | Record a screen, window or browser tab with sound straight into your project |
| [Projects and saving](./Project-Persistence.md) | What a project is, your first project, where it lives and the way to the other project pages |
| [Open, copy and send](./Project-Open-Save.md) | Start, open, copy, rename and archive projects, the save status and two tabs |
| [Project overview](./Project-Overview.md) | All your projects at a glance: recent, shared, in the cloud and on this device |
| [Where projects live](./Project-Storage.md) | Folder, browser or temporary storage, Save permanently, iPhone and iPad, installing the app |
| [Undo and versions](./Project-History.md) | Undo and Redo, branches, the History panel, saved versions, Replay and Open previous version |
| [When a project goes wrong](./Project-Problems.md) | Folder access, read-only projects, missing project files and full storage |
| [Gather project files](./Gather-Project-Files.md) | Put a project and every file it uses into one ZIP, or collect them into the project folder |
| [Export](./Export.md) | Your first video file, which file for what, and the way to the other export pages |
| [The Export panel](./Export-Panel.md) | Every control from presets to the Export button, the four methods and batch export |
| [Formats](./Export-Formats.md) | Video, transparent video, GIF, pictures, sound and FCPXML |
| [When an export goes wrong](./Export-Problems.md) | Common problems, very long films and Linux codecs |
| [Native Helper](./Native-Helper.md) | Local HTTP/WebSocket APIs, auth startup token, and helper-backed flows |


### Audio
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [Audio](./Audio.md) | What you can do with sound, first steps, ideas and the way to the other audio pages |
| [Volume, fades and effects](./Audio-Clips.md) | Clip volume, mute, fades, Keep Pitch, the audio effects, EQ and Audio Math |
| [Mixer and recording](./Audio-Mixer.md) | Track strips, the Audio Mixer, sends, master, loudness check and recording |
| [Waveforms, spectrum and repair](./Audio-Detail.md) | Audio Focus, waveform and spectrum views, cleanup tools, edit steps and bake |
| [Stems, MIDI and synth sounds](./Audio-Stems-Midi.md) | Stem separation, music to MIDI and Simple Synth sound effects |
| [Audio Intelligence](./Audio-Intelligence.md) | Find speech, breaths, fillers, pauses and room tone; used by Silence Cleanup, Fill Tone and the AI chat |
| [Tempo and Metronome](./Tempo-And-Metronome.md) | Editable tempo track with BPM/meter flags and ramps, tempo-driven grid and snapping, MIDI content that follows tempo, and a metronome click |
| [Score Tracks](./Score-Tracks.md) | Score tracks with pencil-drawn score clips and a notation editor window that plays the sheet |
| [Music to MIDI](./MuScriptor.md) | Turn music on the timeline into editable MIDI tracks, locally with the Native Helper |
| [Audio effects](./Audio-Effects.md) | The audio effects in one table |
| [MIDI tracks and Piano Roll](./MIDI-Tracks.md) | MIDI tracks, clips and the Piano Roll |

### 3D and Scans
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [3D layers](./3D-Layers.md) | Put clips into space: planes, models, 3D text, camera, lights and Gaussian splats in one scene |
| [Pictures, models and text in 3D](./3D-Objects.md) | Clips on planes, imported models, shapes and 3D text, the handles in the preview, the projector track |
| [Camera and lights](./3D-Camera-Lights.md) | Fly the camera, look from outside in Edit, Camera Shake, Physical Camera, point, panel and environment lights |
| [Gaussian splats](./Gaussian-Splats.md) | 3D scans of soft dots: import, the Gaussian tab, 3D Effector, Splat Exploration, very large scans |
| [3D internals](./3D-Internals.md) | Shared native scene, composition planes and source regions, projector, model import, gizmo, camera navigation, lights, export, key files |
| [Gaussian splats: inside](./Gaussian-Splat-Internals.md) | Splat Exploration graph and operators, splat rendering, streamed LOD packages, effectors, budgets |
| [Flock Clips](./Flock-Clips.md) | Swarms that move by themselves in 3D: pick a starting swarm and change it with sliders or nodes |
| [Build a swarm with nodes](./Flock-Nodes.md) | Every swarm node: particles, forces, selections, values and drawing |
| [Sculptures, liquid and light](./Flock-Sculptures.md) | Folding colour sheets, a picture as pigment, room light and shadows, APIC liquid |
| [Weave](./Weave.md) | Threads in 3D from curve nodes: what you can build and where each part is explained |
| [Knots, knits and fabric](./Weave-Shapes.md) | Weave Pattern, Knot, Celtic Knot, Knit, Knit Sphere and the curve helpers |
| [Moving threads](./Weave-Motion.md) | Clocks, Thread Along, number nodes, Closed Curve Flow, Curve Contact and wind cloth |
| [Rope simulation](./Weave-Ropes.md) | Rod Simulation: tighten knots, drop and unravel threads, knitting studies |
| [Yarn, fibres and light](./Weave-Look.md) | Yarn Profile, Flyaways, Fiber Material, Strand Render, light, shadows and blend modes |
| [Scan labels](./Weave-Scan-Labels.md) | Curve Scan Labels: floating tracking cards with readouts, locks and text cues |
| [Particle wake](./Weave-Particle-Wake.md) | Curve Particle Wake: particles that peel off the yarn in pulses |
| [Weave presets](./Weave-Presets.md) | Four ready node setups, from a knitting study to the yarn jellyfish |
| [Path Tracing](./Path-Tracing.md) | Render the 3D scene with real light: soft shadows, bounced light, reflections and depth of field |
| [Browser 3D Scan](./3D-Scan.md) | Turn photos or a video of an object into a Gaussian splat, right in the browser |
| [Camera Solve](./3D-Scan-Camera-Solve.md) | Track a video's camera, add a 3D camera or stabilize the clip |
| [Surface Tracking](./Surface-Tracking.md) | Follow a wall, a sign or a person in a video and let titles, pictures or masks move with it |
| [3D camera and ground](./Surface-Tracking-3D.md) | Solve camera and ground, 3D scene, imported reconstructions |

### AI
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [AI chat](./AI-Integration.md) | Tell the editor what to do: the Chat screen, the chat in AI Studio, Direkt, Auto and Story, Fast, Medium and Slow |
| [What the agent can do](./AI-Agent-Tools.md) | Requests in your own words, what the agent can reach, how it checks its result and when it asks |
| [Agent access](./Agent-Access.md) | Let a coding agent in your browser read and edit the open project through `window.masterselects.agent` |
| [Transcription](./Transcription.md) | Speech to timed words: the four services, language, credits and working with the transcript |
| [Roto and segmentation](./Roto-And-Segmentation.md) | Cut out a person or object: Browser Roto with SAM 2, tracking and clip masks, and soft mattes with MatAnyone2 |
| [AI chat internals](./AI-Integration-Internals.md) | Hosted kernel chat, editor tools, visual feedback, bridge, scene description, configuration and safety |
| [Roto, transcription and MIDI: inside](./AI-Segmentation-Internals.md) | SAM 2, MatAnyone2, MuScriptor and the transcription providers in detail |
| [AI Studio](./AI-Studio.md) | Parallel AI workspaces with Media-drop references, local dictation, fitted result tiles, Source Monitor opening, and direct timeline drag-out |
| [The AI tray](./FlashBoard.md) | The prompt for pictures, videos, speech and music in the Media panel, opened from Reference in AI Prompt or Generate in Board view |
| [Story workflow](./Seedance-Preproduction.md) | Docked preproduction workflow for directions, treatment, sources, master looks, keyframes, progress, and review |
| [Editable Motion Graphics](./Editable-Motion-Graphics.md) | Native animated lower thirds compiled from chat into editable text, Motion shapes, keyframes, and six-frame temporal review |
| [AI Depth Map](./Depth-Estimation.md) | Local Depth Anything V2 depth estimation for the current frame or live playback, and reusable depth-video baking |
| [Face analysis](./Face-Analysis.md) | Browser-local face detection and anonymous identity grouping with YuNet and SFace, without uploading frames |
| [Generation models](./AI-Studio-Models.md) | Every picture, video, voice and music model with its options and limits |
| [Account, credits and plans](./Account-And-Credits.md) | Sign-in, guest access, credits, plans and claim links |


### Interface and Devices
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [The editor window](./UI-Panels.md) | Menus, panels and the workspace bar at a glance |
| [Layouts and panels](./UI-Layouts.md) | The ready-made layouts, moving and undocking panels, the + menu, saving layouts, the Tools strip |
| [The Properties panel](./Properties-Panel.md) | The tabs for each kind of clip, the Transform tab, solids, cameras and analysis |
| [Menus and settings](./Menus-Settings.md) | File, Edit, View, Output and Info, saving, help and the Settings pages |
| [Sign in, account and plans](./Account-Menus.md) | The Sign in button, credits pill, sign-in steps, account and plans windows |
| [Editor window internals](./UI-Panels-Internals.md) | Dock system, every panel in detail, Properties tabs, layouts and persistence, MIDI control, settings, touch devices |
| [Keyboard Shortcuts](./Keyboard-Shortcuts.md) | The default keys, the presets of other editors, changing keys and the Input Display |
| [Android App](./Android-App.md) | The whole editor as an app for Android phones and tablets, offline, with file import and export |
| [Phone Editor](./Phone-Editor.md) | The touch editor at /m: five strips, fixed centre playhead, swipe, pinch, tap and split; tools a phone cannot use stay greyed out |
| [App updates](./App-Updates.md) | The glowing brand when a new version is live, and the one-click update that saves first |
| [Settings and appearance](./Settings.md) | The settings sections, themes and Input Display |
| [Languages](./Languages.md) | The interface in English or German, what changes with it, and how texts are translated |
| [Names in every language](./Language-Glossary.md) | What panels, buttons and settings are called in English and in German |
| [iPad and touch](./iPad-And-Touch.md) | Touch gestures and working on an iPad |

### Help
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [Troubleshooting](./Troubleshooting.md) | Black preview, offline media, slow H.265, Linux GPU, and how to reach the developer |
| [Glossary](./Glossary.md) | The words the editor and these pages use |

<!-- planned:
| [Privacy and data](./Privacy-And-Data.md) | What stays on your machine and what is collected |
-->

### Developers
<!-- docs-sidebar: collapsed -->

| Document | Description |
|---|---|
| [Effect system](./Effect-System.md) | Effect registry, picker groups, pipelines and runtimes, editable effect graphs, and per-effect implementation notes |
| [Building an effect](./Effect-Building.md) | From a photo, video or description to a finished effect: reuse, robustness, presets, docs page and review rounds |
| [GPU Engine](./GPU-Engine.md) | WebGPU engine, render loop, fallback paths, caches, and export boundary |
| [Linux / Mesa GPU](./Linux-Mesa-GPU.md) | **Read before touching any canvas/GPU code** — Mesa silent-failure modes and the rules/gates that prevent "blank on Linux" regressions |
| [Media Runtime](./Media-Runtime.md) | Shared source/runtime registry, decode sessions, frame-provider reuse, and slot/background playback bindings |
| [Signal IR](./Signal-IR.md) | Contract layer for universal media signals, capability-gated runtime providers, and the Wasm/WIT ABI |
| [Node tools for agents](./Node-Agent-Tools.md) | Catalog discovery, operator graph tools, the ms-nodegraph-v1 stream and exposed Value nodes |
| [Curve graphs: inside](./Node-Curve-Internals.md) | Weave curve nodes, cloth and rod simulation, strand drawing |
| [Operator Graph Compiler](./Operator-Graph-Compiler.md) | Initial local image DAG IR, fused Invert lowering, reuse decisions and current integration boundary |
| [Node Workspace: inside](./Node-Workspace-Internals.md) | Ownership, projection, connections, bypass and write-through of the node graph |
| [Node canvas: drawing](./Node-Canvas-Rendering.md) | Canvas worker, layout, motion, cables and pointer rules |
| [Node previews: inside](./Node-Preview-Internals.md) | Card previews, budgets, tests and timing measures |
| [Node controls: inside](./Node-Sources-Internals.md) | Parameter sources, rig nodes and keyframe node storage |
| [Node timeline graph: inside](./Node-Timeline-Internals.md) | Strips, lanes, references and ownership of the composition graph |
| [Node scenes: inside](./Node-Scene-Internals.md) | Tracking artifacts, bakes, the 3D scene graph and its execution boundary |
| [AI nodes: inside](./Node-AI-Internals.md) | AI Node runtime, authoring context and agent edits |
| [Node groups](./Node-Groups.md) | The bundled node groups and how the effects use them |
| [Node Catalog](./Node-Catalog.md) | Registered building blocks, typed contracts, implementation ownership and reuse boundaries |
| [Inspector Performance](./Inspector-Performance.md) | Worker-prepared image graph controls, bounded drag updates, and shared undo transactions |
| [Timeline internals](./Timeline-Internals.md) | Store, components, canvas drawing, large compositions and playback |
| [Timeline edits: inside](./Timeline-Edit-Internals.md) | Clip types, edit operations, tools, multicam and parenting |
| [Freeze, loop and warp: inside](./Timeline-Retiming-Internals.md) | The contracts of the three retiming modes |
| [Text clips internals](./Text-Clips-Internals.md) | Rendering, layout, fonts, selection editing and tests of text clips |
| [Motion Design internals](./Motion-Design-Internals.md) | Motion data, renderer, AI tools and the rules for adjustment layers |
| [Editable Motion Graphics internals](./Editable-Motion-Graphics-Internals.md) | Hook tools, public operations, motion compiler and terrain graphics |
| [Vector animation internals](./Vector-Animation-Internals.md) | Lottie and Rive import, runtimes, time mapping and persistence |
| [Captions internals](./Captions-Internals.md) | Caption sources, time mapping, grouping, paging and word corrections |
| [Notebook internals](./Documents-Internals.md) | Notebook import, anchors, links, screenplay layout and project storage |
| [Transition compositions internals](./Transition-Compositions-Internals.md) | Mapped-v3 layout, source maps, templates, runtime parity and the Datamosh bake |
| [Color grading internals](./Color-Internals.md) | Grade data, compilation and GPU pipeline |
| [Masks internals](./Masks-Internals.md) | Mask data, rendering path and editing contracts |
| [Surface Tracking internals](./Surface-Tracking-Internals.md) | Tracks, assets, bindings, workers and 3D solve |
| [Image Mode internals](./Image-Mode-Internals.md) | Image documents as still compositions, the Image layout and the Layers panel inside |
| [Keyboard shortcut internals](./Keyboard-Shortcuts-Internals.md) | Shortcut registry, presets and which control owns a key press |
| [Slot Grid internals](./Slot-Grid-Internals.md) | Live layers, slot rigs, crossfades, prepared slots and the slot output inside |
| [Screen Capture internals](./Screen-Capture-Internals.md) | Recording methods, audio mix, recovery and diagnostics of screen capture |
| [Flock internals](./Flock-Internals.md) | Graph model, GPU simulation, precompute, rendering and AI tools of Flock |
| [Weave internals](./Weave-Internals.md) | Graph compiler, clip clock, simulations, GPU fields, rendering, labels, tests and debugging |
| [Path tracing internals](./Path-Tracing-Internals.md) | WebGPU path tracer: BVH, realtime and still passes, denoising, render hosts, OptiX helper |
| [3D Scan internals](./3D-Scan-Internals.md) | Scan sources, OpenCV camera solve, COLMAP, Brush training and checkpoints |
| [Export internals](./Export-Internals.md) | Panel behavior, disk exports, codecs, GIF, audio, image, HAP, FFmpeg and FCPXML paths |
| [Fast and Precise export: inside](./Export-Decoding-Internals.md) | How the browser export reads, renders and encodes frames |
| [Media panel internals](./Media-Internals.md) | Media store, views, compositions, proxies, context menu and drag types |
| [Media import: inside](./Media-Import-Internals.md) | Import pipeline, project copies, saving and relinking |
| [Proxies: inside](./Proxy-Internals.md) | Proxy generation, storage, playback, audio proxies and the scene-cut detector |
| [Preview internals](./Preview-Internals.md) | Render targets, render loop, playback limits, RAM preview, multi preview, edit mode and quality |
| [Exact frames: inside](./Preview-Frame-Internals.md) | Scrub RAM cache, frame-exact paused preview and free run |
| [Timeline Rulers](./Timeline-Rulers.md) | Stacked multi-ruler lanes (time/timecode/frames/bars/tempo) via the **Rulers** checklist, TempoMap-driven bars+beats, and per-composition persistence |
| [Audio architecture](./Audio-Workstation.md) | Audio architecture, timeline detail mode, docked mixer, artifact refs, and analysis efficiency |
| [Audio internals](./Audio-Internals.md) | Effects inspector, Audio Math, live playback, stems, MIDI, synth, audio effects and source loudness |
| [Audio processing: inside](./Audio-Processing-Internals.md) | Waveforms, timeline audio editing, recording, multicam sync, mixdown, export and limitations |
| [Tempo internals](./Tempo-Internals.md) | Tempo map projection, ramps, MIDI remap, grid snapping and the metronome scheduler |
| [Score internals](./Score-Internals.md) | Score clip data model, popup editor, VexFlow rendering and playback |
| [MuScriptor internals](./MuScriptor-Internals.md) | Native Helper runtime, protocol, note mapping, stale checks and licence rules of Music to MIDI |
| [Audio Intelligence internals](./Audio-Intelligence-Internals.md) | Stages, artifacts, Agent Timeline mapping, AI tools and editing hooks |
| [Projects: inside](./Project-Internals.md) | Storage backends, opening and switching, folder access, media links, Save permanently, archives and the save status |
| [Project repository and history](./Project-Repository.md) | Revisions, Undo steps, repository layout, tabs and writers, startup cache, legacy import and load phases |
| [Collaboration Protocol](./Collaboration-Protocol.md) | The rules of working together and how it is built: conflict rules, operations, sequencer, presence, rooms, relay |
| [H.265 / HEVC Decoding](./HEVC-Decoding.md) | Native-first H.265 playback with a local WASM fallback, shared consumers, and diagnostics |
| [ProRes Browser Decode](./ProRes-Browser-Decode.md) | TurboRes WASM decoding of ProRes 422 and 4444 for import, preview, Source Monitor, proxies, audio and export |
| [MXF Browser Decode](./MXF-Browser-Decode.md) | In development (flag `mxfBrowserDecode`): TypeScript MXF demux and metadata, per-essence decode via WebCodecs, TurboRes, or an LGPL libavcodec WASM build |
| [AI tray and AI Studio: inside](./FlashBoard-Internals.md) | The shared generation runtime: jobs, providers, recovery and pricing |
| [Story workflow: inside](./Story-Internals.md) | Kernel routes, Commons research, imports and saved runs of Story |
| [Face analysis: inside](./Face-Analysis-Internals.md) | Face models, grouping, storage and the face analysis tools |
| [Kernel Client](./Kernel-Client.md) | Public Cloudflare routes, Hosted Agent V2 lifecycle, deterministic compile flow, authentication, and recovery behavior |
| [AI Bridge Control](./AI-Bridge-Control.md) | Authenticated session, schema, execution, replay, history, and MCP access to the live in-app AI tool surface |
| [Scene Streams](./Scene-Streams.md) | Named, re-runnable `ms-scene-v1` timeline blocks, live streaming in FlashBoard and `runEditorStream` |
| [Live Credit Burn Meter](./Credit-Burn-Meter.md) | Always-visible authoritative reserve bar, confirmed run spend, settlement motion, replay safety, and reduced-motion behavior |
| [Guest Hosted AI Access](./Guest-Hosted-AI-Access.md) | Anonymous hosted-AI sessions, 400 welcome credits, correct sign-in state, and hashed abuse limits |
| [Security](./Security.md) | Trust boundaries, bridge auth, allowed roots, secret handling, and limitations |
| [Native Helper internals](./Native-Helper-Internals.md) | Ports, token, WebSocket commands, HTTP routes, command-line options and build of the helper |
| [Android app internals](./Android-App-Internals.md) | Bundled editor, bridge, file picker, export writer, review sign-in, build and signing |
| [Debugging](./Debugging.md) | Logger service, runtime monitors, log sync, and AI-facing debug tools |
| [Agent debug tools](./Debugging-Agent-Tools.md) | Dev bridge, export and screenshot probes, project-folder harness, timing and Windows quality tools |
| [Chunk recovery and deploys](./Debugging-Recovery.md) | Chunk-load recovery, root error screen, retained chunks across deploys and the guarded deploy |
| [Playback Debugging](./Playback-Debugging.md) | Focused workflow for preview stalls, drift, and decode/render mismatches |
| [LAN Device Testing](./LAN-Device-Testing.md) | HTTPS dev server for real iPad/phone testing over Wi-Fi — certificate rules (Apple's 398-day limit), device trust setup, and bridge access |
| [Documentation Website](./Documentation-Site.md) | The /docs site: page sync, sidebar, page templates, media rules, build and hosting |

### Unpublished
<!-- docs-sidebar: unpublished -->

Internal runbooks and QA pages. They stay in the repository but the documentation site does not render them.

| Document | Description |
|---|---|
| [Agent Timeline Benchmarking](./Agent-Timeline-Benchmarking.md) | Development-bridge runner that collects local-media Agent Timeline benchmarks |
| [Codex Usage Monitoring](./Codex-Usage-Monitoring.md) | Local Codex session parser for per-turn token usage, stale-run detection, and Git commit attribution |
| [Consumer Contract](./Consumer-Contract.md) | Checkout consent (Terms, Withdrawal Policy, immediate performance), contract confirmation email, online withdrawal form, and the §312k cancellation button |
| [Credit Claims](./Credit-Claims.md) | Operator and admin reward links, the website gift backend without entry point, D1 and security model |
| [Social Operations](./Social-Operations.md) | Private Fassandra console with Stats, Accounts, and Planning plus an aggregate-only server-to-server data boundary |
| [Visitor Notifier](./Visitor-Notifier.md) | Cloudflare visit feed, `/api/visits`, and the Windows tray notifier workflow |
| [Telegram Dev Chat](./Telegram-Dev-Chat.md) | BotFather, Cloudflare secrets, webhook setup, reply workflow, verification, and recovery for the two-way developer chat |
| [Product Analytics](./Product-Analytics.md) | Privacy-controlled semantic events, D1 funnels, effect/slider usage, sessions, and feature engagement |
| [Windows Beta Testing](./Windows-Beta-Testing.md) | Unattended native project dialogs, editing, exact export verification, playback and cleanup |
| [OCR Analysis](./OCR-Analysis.md) | Agent Timeline contracts and a tested local OCR pipeline that is not yet wired into the analysis job |
| [Landing Page](./Landing-Page.md) | Switched-off landing chooser, entry routing, the /chat and /medium layouts and the /about page |
| [Flex EQ Visual QA](./Flex-EQ-Visual-QA.md) | Deterministic dev-server route with seeded flexible-equalizer fixtures for visual checks |
