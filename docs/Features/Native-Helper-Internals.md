# Native Helper internals

For developers and agents. User docs: [Native Helper](./Native-Helper.md).

## Architecture

The Native Helper is one Rust binary (`tools/native-helper/`, version 0.3.17, the same version the editor targets in `src/services/nativeHelper/releases.ts`). It listens on `127.0.0.1` only: a WebSocket server for commands and an HTTP server, one port above it, for file transfer and discovery.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 200" role="img" aria-labelledby="native-helper-arch-title">
<title id="native-helper-arch-title">The browser editor talks to the Native Helper over WebSocket port 9876 for commands and HTTP port 9877 for files and token discovery; the helper runs yt-dlp, works on the local file system, runs the MatAnyone2 and MuScriptor Python sidecars and publishes RTMP streams.</title>
<rect class="docs-diagram-clip" x="10" y="60" width="170" height="80" rx="6" />
<text x="95" y="94" text-anchor="middle">MasterSelects</text>
<text x="95" y="114" text-anchor="middle">in the browser</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="300" y="60" width="160" height="80" rx="6" />
<text x="380" y="94" text-anchor="middle">Native Helper</text>
<text x="380" y="114" text-anchor="middle">Rust, 127.0.0.1</text>
<path d="M180 88 L296 88" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M180 116 L296 116" stroke="currentColor" stroke-width="1.5" fill="none" />
<text x="238" y="80" text-anchor="middle" class="docs-diagram-muted">WS 9876</text>
<text x="238" y="134" text-anchor="middle" class="docs-diagram-muted">HTTP 9877</text>
<rect class="docs-diagram-lane" x="560" y="10" width="190" height="36" rx="4" />
<text x="655" y="33" text-anchor="middle">yt-dlp (+ ffmpeg)</text>
<rect class="docs-diagram-lane" x="560" y="56" width="190" height="36" rx="4" />
<text x="655" y="79" text-anchor="middle">local file system</text>
<rect class="docs-diagram-lane" x="560" y="102" width="190" height="36" rx="4" />
<text x="655" y="125" text-anchor="middle">MatAnyone2 / MuScriptor</text>
<rect class="docs-diagram-lane" x="560" y="148" width="190" height="36" rx="4" />
<text x="655" y="171" text-anchor="middle">RTMP server</text>
<path d="M460 90 L556 28" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M460 96 L556 74" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M460 104 L556 120" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M460 112 L556 166" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>Commands over WebSocket, files over HTTP; the helper drives subprocesses and the disk.</figcaption>
</figure>

**Connection.** `NativeHelperClient` (`src/services/nativeHelper/NativeHelperClient.ts`, a singleton) connects at editor start (`src/editorBoot.ts`) when **Enable Native Helper** is on (`turboModeEnabled`, default on; port `nativeHelperPort`, default 9876). Each connect discards cached credentials, reads the current token from `GET /startup-token` and reports connected only after `auth` succeeds or the helper says authentication is off. After a lost connection it retries every 2.5 s.

**What runs through it:**

- **Downloads:** `list_formats`, `download`, `download_youtube` and `search_videos` run `yt-dlp` (bundled next to the helper, else on `PATH`) into the helper's temp folder `masterselects-downloads`; the browser then fetches the file over HTTP. Details: [Media Downloads](./Download-Panel.md#technical-details).
- **Projects:** the file commands and `repository` back the Native Helper project storage, the Firefox path ([Projects and saving](./Project-Persistence.md)). New projects go under `Documents/MasterSelects`, else `~/MasterSelects`, unless `MASTERSELECTS_PROJECT_ROOT` names an absolute path. `pick_folder` shows the system folder picker (`rfd`); where that fails, the editor asks for a typed path. Picked and restored folders are registered as allowed roots (`grant_path`).
- **Local AI:** `mat_anyone_*` and `muscriptor_*` install pinned Python runtimes and keep a sidecar process per provider (`python/matanyone2_server.py`, `python/muscriptor_server.py`) with progress and cancel. MatAnyone2 needs NVIDIA CUDA and has no CPU fallback.
- **Streaming and sharing:** `rtmp_start` / `rtmp_stop` publish the Go Live stream; `lan` serves the local-network line of a shared project.
- **Development only:** `optix` (see [OptiX](#optix-development-only)); the editor reaches it only in dev builds.

The browser side also holds protocol types for native video decode and encode (`open`, `decode`, `prefetch`, `start_encode`) and a `NativeDecoder` class. The shipped helper does not handle them, and it exposes no editor tools to external agents.

### OptiX (development only)

The optional [OptiX worker](../../tools/native-helper/optix/README.md) adds a development-only native preview and still-render comparison for fiber scenes. Authenticated `optix` commands create a connection-owned job, render it with a fixed sibling executable and discard its temporary files. The browser uploads a versioned binary snapshot and reads linear RGBA32F pixels through the authenticated file transport. One native render runs at a time; a stalled worker is stopped after 120 seconds. The persistent preview uses connection-owned `preview-open`, `preview-load`, `preview-frame` and `preview-close` actions: it keeps CUDA and the scene resident, refits unchanged topology and returns bounded centre-first sample batches with depth. Camera packets are exactly 416 bytes; browsers cannot choose worker paths or output names. One preview worker runs globally, serialised with still renders. Preview start and scene loading time out after 30 seconds, frame commands after 10. Switching backend or disconnecting stops the worker. None of this changes the browser's preview or export defaults.

## Key files

| File | Role |
|---|---|
| `tools/native-helper/src/main.rs` | entry point, CLI options, platform setup |
| `tools/native-helper/src/server.rs`, `websocket_server.rs`, `http_server.rs` | servers, auth, command dispatch |
| `tools/native-helper/src/session.rs`, `session/` | per-connection state, file, repository and MatAnyone2 commands |
| `tools/native-helper/src/download/` | formats, downloads, YouTube search |
| `tools/native-helper/src/matanyone/`, `muscriptor/` | local AI environments and sidecars |
| `tools/native-helper/src/rtmp/`, `lan.rs`, `optix*.rs` | streaming, local network, OptiX |
| `tools/native-helper/src/tray.rs`, `updater.rs` | Windows tray, **Start with Windows** (off until ticked), self-update |
| `tools/native-helper/src/protocol/commands.rs` | command and response types, error codes |
| `src/services/nativeHelper/` (editor) | client, command adapters, message handler, release lookup |
| `src/components/common/settings/NativeHelperSettings.tsx` | the settings page |

### WebSocket commands

| Command | Purpose |
|---|---|
| `auth`, `info`, `ping` | sign in, version and capabilities, keepalive |
| `list_formats`, `download`, `download_youtube` | yt-dlp formats and downloads |
| `search_videos` | YouTube search without an API key |
| `get_file`, `locate` | read a file, find a file by name |
| `write_file`, `create_dir`, `list_dir` | write (text or base64), create, list |
| `delete`, `exists`, `rename` | remove, test, move |
| `grant_path`, `pick_folder` | allow a project root, system folder picker |
| `repository` | project repository storage and writer ownership |
| `rtmp_start`, `rtmp_stop` | publish a live stream |
| `lan` | local-network line of a shared project |
| `mat_anyone_*` | MatAnyone2 setup, model, matting, cancel, uninstall |
| `muscriptor_*` | MuScriptor setup, gated model, transcribe, cancel, uninstall |
| `optix` | development-only OptiX rendering |

### HTTP routes

| Route | Purpose | Auth |
|---|---|---|
| `GET /file?path=…` | serve a local file | yes |
| `POST /upload?path=…` | write a local file | yes |
| `GET /project-root` | default project root | no |
| `GET /startup-token` | current token, for local discovery | no |

### Command-line options

```text
masterselects-helper [OPTIONS]
  -p, --port <PORT>              WebSocket port [default: 9876]; HTTP uses port + 1
      --background               minimal output
      --allowed-origins <LIST>   allowed origins (comma-separated); replaces the default list
      --generate-token           print an auth token and exit
      --log-level <LEVEL>        trace/debug/info/warn/error [default: info]
      --console                  console instead of tray (Windows; always console elsewhere)
      --no-auth                  disable authentication (not recommended)
```

Build: `cd tools/native-helper && cargo build --release`. Main crates: `tokio`, `tokio-tungstenite`, `warp`, `clap`, `serde_json`, `rfd`, `ureq`, `tracing`; on Windows `tray-icon`, `winreg`, `windows-sys`.

## Contracts and invariants

- **Local only.** HTTP and WebSocket bind to `127.0.0.1`. Connections must come from an allowed origin: by default the MasterSelects domains, `localhost` and `127.0.0.1` on ports 5173 and 3000 (`default_allowed_origins` in `main.rs`), and Cloudflare Pages previews by pattern (`is_cloudflare_pages_origin`). `--allowed-origins` replaces the default list. A connection without an Origin header is accepted and then needs the token.
- **Token.** Every WebSocket command except `auth` and `ping` needs the auth token. `/startup-token` and `/project-root` are the only unauthenticated HTTP routes.
- **Local network sharing.** When an editor tab opens a room for the local network, the helper opens one UDP port (WebSocket port + 2, 9878 by default) on all IPv4 interfaces. Devices connect by WebRTC with the invitation's credentials and must be admitted by the editor within 8 seconds. About 30 seconds after the tab's connection ends the port closes, if no other room is open. Not switched on yet on masterselects.com.
- **Outgoing connections** only for what is asked: yt-dlp media, YouTube search, pinned provider sources and model weights, the RTMP destination and, on Windows, a release check on GitHub about three seconds after start. Inference stays local.
- **RTMP** accepts only `rtmp://` addresses, taken from **RTMP URL** in the Go Live panel (prefilled with Twitch), so picture, sound and stream key travel unencrypted.
- **Sidecar paths.** Local-AI inputs and outputs must lie inside a project or granted root, or the provider's exact temp root.
- **Gated model tokens** (Hugging Face) go only to the model-download subprocess and are left out of command logs.
- **One OptiX job at a time** (see [OptiX](#optix-development-only)).

## Tests

The Rust crate has unit tests for protocol normalisation, path policy, provider state, token redaction, archive selection, process helpers and inference parsing (`cargo test` in `tools/native-helper`). Browser adapters and provider stores have focused Vitest files in `tests/unit/`.

## Debugging

- Not detected: is it running (`ps aux | grep masterselects-helper`), is the port open (`ss -tlnp | grep 9876`), is only one instance running? Then look for WebSocket errors in the browser console.
- On Windows, `--console` shows the log; `--log-level debug` adds detail.
- Downloads: `yt-dlp --version` (or `<install folder>\yt-dlp.exe --version` on Windows). When YouTube blocks with a bot check, the helper retries with `--cookies-from-browser chrome`, which needs Chrome fully closed.
- Firefox shows "disconnected" after a reload: **Check connection** refreshes the startup token; stalled reconnects time out.
