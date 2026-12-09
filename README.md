# MasterSelects

A browser-based video editor for video, audio, motion graphics, and 3D. Build a
multitrack edit, connect effects in a node graph, edit together with others
through a link, and use the in-app AI agent to work on the timeline. Editing and
rendering run locally with React, TypeScript, WebGPU, and WebCodecs.

[Open the editor](https://www.masterselects.com/) · [Documentation](https://www.masterselects.com/docs/) · [Discord](https://discord.com/invite/K8dApzG3XC) · [Report an issue](https://github.com/Sportinger/MasterSelects/issues)

[![Node graph with connected effects and live previews in MasterSelects](docs/images/node-graph-overview.png)](docs/images/node-graph-overview.png)

*Build effects from connected nodes with live previews. Explore the [Node Workspace](docs/Features/Node-Workspace.md).*

## What you can make

| Workspace | Highlights |
| --- | --- |
| **Video** | Multitrack editing, nested compositions, proxies, multicam, speed changes, color grading, and Premiere Pro sequence import. |
| **Image** | Still images with layers, masks, blend modes, rulers, and guides. |
| **Nodes & effects** | Editable image, color, geometry, and 3D graphs with typed connections, live previews, reusable groups, animated controls, and effect presets. |
| **Audio** | Waveforms, mixing, recording, effects, stem separation, a tempo track with beat grid, and a score editor. |
| **Motion** | Text, shapes, captions, keyframes, masks, tracking, and rigged stick figures. |
| **3D** | Models, lights, cameras, Gaussian splats, particle simulations, woven curves, and optional path tracing. |
| **Live** | Trigger compositions from the Slot Grid, map MIDI controllers to parameters, and let played notes, drums, or tempo drive effects with Live Notes. |
| **Together** | Several people edit one project at the same time, with variants and review links. |
| **AI** | Timeline editing through the in-app agent, plus image, video, and audio generation in AI Studio. |

Explore the [feature guide](docs/Features/README.md),
[Node Workspace](docs/Features/Node-Workspace.md), [Weave](docs/Features/Weave.md),
[Flock](docs/Features/Flock-Clips.md), [Image Mode](docs/Features/Image-Mode.md),
[Live Notes](docs/Features/Live-Notes.md), and [AI Studio](docs/Features/AI-Studio.md).
The [3D Scan workspace](docs/Features/3D-Scan.md) reconstructs scenes from photos
or video and can show a training splat directly on the timeline.

## Work together

Click **Share**, create a link, and send it. Whoever opens it types a name and edits
the same timeline; only the person who shares needs an account. Edits are encrypted
and travel directly between the devices, or through a relay when no direct connection
is possible. Media from another computer plays as a preview, and that computer can
also render the picture or the export. Review links let people watch and comment, and
variants let you try a different cut in a copy. The project lives on the participants'
devices, so someone with an account who can edit must have it open for others to join.
See [Working together](docs/Features/guides/working-together.md).

## Try it

Open [masterselects.com](https://www.masterselects.com/), import a clip, and drag
it onto the timeline. Press **Space** to play, **C** for the Blade tool, **Shift+C**
to split at the playhead, and **Ctrl/Cmd+S** to save. See the
[keyboard shortcuts](docs/Features/Keyboard-Shortcuts.md).

Projects [save continuously](docs/Features/Project-Persistence.md) with branching
history. Save waits for pending content and workspace changes to reach storage;
named versions are separate from Save.

Use Chrome or Edge on desktop to get started. On a phone, the same address opens the
[phone editor](docs/Features/Phone-Editor.md), which uses the same project format. Hosted AI and media generation
use external services and may require credits; local AI features may download
models on first use. MasterSelects is under active development, so keep backups
of important projects. See [Linux GPU troubleshooting](docs/Features/Linux-Mesa-GPU.md)
for platform-specific rendering constraints.

## Run locally

Install the Node.js version in [`.node-version`](.node-version), then run:

```bash
git clone https://github.com/Sportinger/MasterSelects.git
cd MasterSelects
npm ci
npm run dev
```

Open **http://localhost:5173**. Hosted login, credits, and AI services need the
full development stack and separate service configuration. Maintainers with the
private kernel checkout can use `npm run dev:full`; the hosted kernel is maintained
separately from this repository.

External coding agents can connect to the authenticated local editor with
`npm run mcp`. See [AI bridge control](docs/Features/AI-Bridge-Control.md) for setup
and access boundaries. An optional [Native Helper](tools/native-helper/README.md)
adds project folders in Firefox, media downloads, and local AI runtimes. An
[Android app](docs/Features/Android-App.md) packages the editor for invited testers.

## What is where

| Folder | What is in it |
|---|---|
| [`src/`](src) | The editor itself: UI, stores, WebGPU engine, effects and services |
| [`tests/`](tests) | Unit tests (vitest) and browser journeys (`tests/playwright/`) |
| [`docs/`](docs) | Feature docs (`docs/Features/`) and architecture notes |
| [`docs-site/`](docs-site) | The documentation website, built from `docs/` |
| [`functions/`](functions) | Cloudflare Pages Functions: login, credits and the other `/api` routes |
| [`migrations/`](migrations) | SQL migrations of the D1 database |
| [`workers/`](workers) | Separate Cloudflare Workers, such as the collaboration room |
| [`public/`](public) | Files served as they are: icons, logos, instruments, Wasm and worker files |
| [`about/`](about) | The `/about` page |
| [`android/`](android) | The Android app around the editor |
| [`scripts/`](scripts) | Commands for build, test, deploy and maintenance |
| [`tools/`](tools) | Small programs of their own: Native Helper, dev bridge, FFmpeg builds, tray tools |
| [`fixtures/`](fixtures) | Reference media and projects for tests; it stays at the top because outside test tools expect it there |
| [`licenses/`](licenses) | License texts of included third-party code |

The files at the top level are configuration for npm, TypeScript, Vite, vitest,
ESLint and Cloudflare. The `playwright.*.config.ts` files stay there because
Playwright and outside test tools look for them at the top level.

## Contribute

I built MasterSelects because I wanted an editor I could shape around a project.
When a tool is missing, a coding agent can add an effect, control, or workflow;
you can try it in the same project and contribute it for others to use.

Focused pull requests, reproducible bug reports, and documentation improvements
are welcome. For larger features, open an issue first. Read [AGENTS.md](AGENTS.md)
for repository conventions and the [feature guide](docs/Features/README.md) for
architecture and workflows.

## License

MasterSelects is licensed under **AGPL-3.0-only**. Commercial use is permitted
under its terms. Videos and other ordinary media made with the editor do not
inherit its license. See [LICENSE](LICENSE), [LICENSING.md](LICENSING.md), and
[third-party notices](THIRD_PARTY_NOTICES.md).
