# MuScriptor internals

For developers and agents. User docs: [Music to MIDI](./MuScriptor.md). Overview of the local AI providers: [Roto, transcription and MIDI: inside](./AI-Segmentation-Internals.md#local-music-to-midi).

## Architecture

MuScriptor (Kyutai and Mirelo) is the local multi-instrument transcription provider behind **Music to MIDI...**. It turns the audible, processed range of an audio or video clip into native MIDI clips on General MIDI tracks. It is transcription, not stem separation; the stem workflow stays a separate action beside it.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 160" role="img" aria-labelledby="muscriptor-arch-title">
<title id="muscriptor-arch-title">The browser renders the clip's audible range to a temporary WAV and sends it over the Native Helper WebSocket on port 9876. The Rust helper passes it to a persistent Python sidecar on a loopback port, which streams note and progress events back; the browser commits all MIDI tracks in one edit.</title>
<defs><marker id="muscriptor-arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="currentColor" /></marker></defs>
<rect class="docs-diagram-clip" x="10" y="40" width="160" height="80" rx="6" />
<text x="90" y="72" text-anchor="middle">Browser</text>
<text x="90" y="96" text-anchor="middle" class="docs-diagram-muted">render, WAV, commit</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="290" y="40" width="180" height="80" rx="6" />
<text x="380" y="72" text-anchor="middle">Native Helper</text>
<text x="380" y="96" text-anchor="middle" class="docs-diagram-muted">Rust, port 9876</text>
<rect class="docs-diagram-clip" x="590" y="40" width="160" height="80" rx="6" />
<text x="670" y="72" text-anchor="middle">Python sidecar</text>
<text x="670" y="96" text-anchor="middle" class="docs-diagram-muted">loopback port</text>
<path d="M170 65 L286 65" stroke="currentColor" stroke-width="1.5" marker-end="url(#muscriptor-arch-arrow)" />
<text x="190" y="56" class="docs-diagram-muted">WAV, commands</text>
<path d="M286 100 L174 100" stroke="currentColor" stroke-width="1.5" marker-end="url(#muscriptor-arch-arrow)" />
<text x="190" y="120" class="docs-diagram-muted">notes, progress</text>
<path d="M470 65 L586 65" stroke="currentColor" stroke-width="1.5" marker-end="url(#muscriptor-arch-arrow)" />
<path d="M586 100 L474 100" stroke="currentColor" stroke-width="1.5" marker-end="url(#muscriptor-arch-arrow)" />
</svg>
<figcaption>The browser never runs PyTorch; the helper owns the runtime and the model stays loaded between jobs.</figcaption>
</figure>

- **Device.** `auto` in the sidecar (`muscriptor_server.py`) picks CUDA, then MPS, else CPU.
- **Runtime.** The Rust Native Helper owns an isolated MuScriptor virtual environment, a pinned upstream source revision (`MUSCRIPTOR_REVISION` in `tools/native-helper/src/muscriptor/env.rs`), an immutable Hugging Face commit per model variant, the provider cache, model markers, a temporary staging folder and the sidecar's lifecycle. MatAnyone2 and MuScriptor share provisioning patterns, not Python environments or model caches.
- **Sidecar.** It stays resident between jobs. Setup, download, start, transcription, cancel, stop and uninstall are explicit helper commands. Cancelling a transcription stops the sidecar, because inference cannot be interrupted safely inside every model chunk; the next job needs a new start.
- **Audio preparation** (`src/services/muscriptor/audioPreparation.ts`). The input is what the editor audibly plays: linked audio through the shared audible-audio resolver; trim, constant and variable speed, reverse, gain, channel routing and supported processing rendered through the clip audio-analysis pipeline; the buffer encoded as WAV and staged under the provider temp root (project temp as fallback during helper upgrades); the WAV deleted after success, failure or cancel.
- **Mapping** (`src/services/muscriptor/eventMapping.ts`). The model emits note starts and ends with pitch, time and instrument group (`MUSCRIPTOR_INSTRUMENT_GROUPS`, 35 groups, plus `program_<n>`). Events are validated, note pairs matched, malformed or out-of-range data dropped and notes grouped deterministically by instrument. Known groups map to General MIDI programs; drums use the GM drum channel. MuScriptor reports no performed velocity, so every note gets `NOTE_VELOCITY` (0.8).
- **Commit** (`commitMidiTranscription` in `src/stores/timeline/midiClipSlice.ts`). One MIDI track per instrument (`<Instrument> MIDI`), each with one clip starting at the source clip's start, all in one timeline edit and one undo step.

## Key files

| Area | File |
|---|---|
| Browser service, preparation, mapping | `src/services/muscriptor/` |
| Provider store | `src/stores/muscriptorStore.ts` |
| Setup window | `src/components/common/MuscriptorSetupDialog.tsx` |
| Preferences group | `src/components/common/settings/MuscriptorFeatureSettings.tsx` |
| Context menu entry | `src/components/timeline/ClipAudioAIContextMenuItems.tsx` |
| Helper commands (browser side) | `src/services/nativeHelper/nativeHelperMuscriptorCommands.ts` |
| Timeline commit | `src/stores/timeline/midiClipSlice.ts` |
| Native runtime | `tools/native-helper/src/muscriptor/` |
| Python sidecar | `tools/native-helper/python/muscriptor_server.py` |

## Contracts and invariants

- **No stale commit.** The result carries the source file key and the processed clip-state hash (`createProcessedClipAudioStateHash`). Both are checked again before committing, so replacing the source or changing trim, speed, reverse, effects or audio keyframes during inference commits nothing. A locked track (of the right-clicked clip or of its linked audio clip) or an empty result also commits nothing. Both values stay on the result as provenance.
- **Token.** The Hugging Face token is sent only with `muscriptor_download_model`. It is not stored in Zustand, project data, helper configuration or logs.
- **Licence.** The source code is MIT; the published weights are gated under CC BY-NC 4.0. The user accepts the licence of the chosen variant on Hugging Face before the download; the window and the Preferences group link the model page.
- **Paths.** Every file path that crosses into the sidecar is checked against the helper's allowed roots. The provider's own temp folder is allowed, the wider local application-data folder is not.
- **Timeouts** (`nativeHelperMuscriptorCommands.ts`). Fixed: status 15 s, control 2 min, start 16 min. Reset on activity: setup 10 min, download 5 min and transcription 10 min without progress; valid progress keeps the operation alive, a silent sidecar fails with an actionable timeout.

### Native Helper protocol

| Command | Purpose |
|---|---|
| `muscriptor_status` | runtime, model, GPU, sidecar, temp path and instrument status |
| `muscriptor_setup` | create or update and validate the pinned runtime |
| `muscriptor_download_model` | download one gated variant with a transient token |
| `muscriptor_start` | load a variant on auto, CUDA or CPU (auto may pick MPS) and start the sidecar |
| `muscriptor_transcribe` | transcribe one WAV, with optional instrument constraints |
| `muscriptor_cancel` | cancel the active job |
| `muscriptor_stop` | stop the sidecar and free model memory |
| `muscriptor_uninstall` | remove runtime, models, cache and temp files |

## Tests

| Area | Tests |
|---|---|
| Audio preparation | `tests/unit/muscriptorAudioPreparation.test.ts` |
| Event mapping | `tests/unit/muscriptorEventMapping.test.ts` |
| Service reliability, timeouts | `tests/unit/muscriptorServiceReliability.test.ts` |
| Store | `tests/unit/muscriptorStore.test.ts` |
| Timeline commit | `tests/unit/muscriptorTimelineCommit.test.ts` |
| Helper commands | `tests/unit/nativeHelperMuscriptorCommands.test.ts` |

The Rust side has its own tests in `tools/native-helper` (`cargo test`), among them the token deserialization in `src/protocol/commands.rs`.

## Debugging

- `Logger.enable('Muscriptor')` logs the service's status checks, jobs and failures.
- **"Native Helper unavailable"** in the window: the helper is not running or not reachable on its WebSocket port; **Refresh status** asks again.
- **A finished job adds nothing:** the window says "The source clip changed or became locked while transcription was running." (stale hash, source key or a locked track) or "MuScriptor found no valid notes in this clip." `Logger.enable('MidiClipSlice')` shows the rejected commit at debug level.
- **Setup or download stops with a timeout:** the helper received no progress within the activity window; its log in the window's status section shows the last lines.
