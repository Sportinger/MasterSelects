[Back to Features](./README.md)

# Live Notes

Live Notes listens to a piano (or any pitched instrument) while you play and turns what it hears into MIDI notes inside the editor. Map those notes to effect parameters with MIDI learn, and the picture reacts to the music live: a chord brightens the image, the bass note moves a parameter, the loudness drives opacity.

Each analysis listens to one source and becomes its own internal MIDI device, for example **Live Notes 1**. Several analyses run at the same time: one per microphone channel, a browser tab and a timeline track, for example.

**How to use it**

1. Open **View → Panels → Live Notes** (or add the panel from a dock tab's **Audio** group).
2. Click **+ Input**, **+ Tab**, **+ Track** or **+ Master**, then pick the device, channel or track in the new card.
3. Press **Start** in the card header. The keyboard strip shows the notes it hears. A stopped card stays open, so pick the input, channel and outputs before you start; **Stop** ends the analysis.
4. Right-click a parameter name in the Properties panel and point at **Live Notes**: pick an output, for example **Level (loudness)**, and the parameter follows it. For notes choose **Notes: next played note** and play a key. **Learn MIDI** with the card's **Send** buttons still works too.

**Tip:** tick **Gate** on a note mapping in the **MIDI Mapping** panel. The parameter then jumps to the note's velocity while the key sounds and falls back to its minimum when the note ends.

One output can drive several parameters: map it on each of them. Every mapping follows it with its own range, [**Sensitivity**](./MIDI-Controller-Panel.md#sensitivity), **Invert**, **Damp** and **Gate**, so the same level can move eight effects differently.

## Mapping from the right-click menu

Right-click a parameter name in the Properties panel (classic and Resolve effect rows, color, transform and the other number rows) and point at **Live Notes**. The flyout lists every analysis with its MIDI channel, and under it its outputs:

- **Level (loudness)**, **Attack**, **Attack strength**, **Note count**, **Lowest note**, **Highest note**, **Pitch class**
- **Chroma ▸ C … B**
- **Notes: next played note**

With several analyses each one is its own flyout, for example **Live Notes 1 · Ch 16 ▸**. A stopped analysis says **stopped**; its mapping works as soon as it runs.

Clicking an output maps the parameter at once, without MIDI learn:

- The parameter moves over its full range (**Min**/**Max** from the parameter).
- **Damp** is on for the smooth signals (level, attack strength, note count, lowest and highest note, chroma) and off for **Attack** and **Pitch class**, so these jump.
- Choosing the output the parameter already follows keeps your range, Damp and Sensitivity.
- The same menu has the **Sensitivity** slider of the mapping: turn it up when the music is quiet.
- The bound output has a check mark, and the **Live Notes** entry names it.
- An output that is switched off in the card is dimmed and marked **off**. Choosing it switches it on.

**Notes: next played note** starts a MIDI learn that only takes a note from this analysis: the parameter is mapped to the next key it hears. Notes and knobs of other devices keep working while it waits.

Without an analysis the flyout says **No Live Notes running – add one in the Live Notes panel**.

## Sources

**+ Input** – a microphone or audio interface. Pick the device under **Input**. With a multichannel interface, **Channel** picks one input, for example the XLR channel of the piano microphone, or **Mono sum** for all channels together. The browser delivers raw sound: echo cancellation, noise suppression and automatic gain are switched off.

**+ Tab** – the sound of a browser tab, for example a YouTube video. Pressing **Start** opens Chrome's share dialog: pick the tab and tick **Share tab audio**. Only the sound is used. On Linux, Chrome delivers sound only for tabs, not for windows or the entire screen. A tab analysis has to be started with a click each time; the browser does not allow a page to reopen the share dialog by itself.

**+ Track** – the sound of an audio or MIDI track of the timeline, after its volume, effects and pan.

**+ Master** – the editor's master output, everything you hear.

## Options

**Input** – the audio device of an input analysis. **Default input** follows the system setting. Until Chrome has microphone access it lists no other inputs: press **Show all inputs** in the card and allow access once.

**Track** – the timeline track of a track analysis.

**Channel** – which channel of the source is analysed. **Mono sum (all channels)** mixes all channels; **Channel 1** and up pick one. A channel the source does not have falls back to the mono sum. Default: mono sum.

**Deadline** – how long the analysis may wait before it decides on a note. A short deadline reacts sooner but makes more mistakes on fast passages and dense chords; a long one is more accurate and later. 50 ms is a good balance for playing live; use 0–20 ms when the attack has to hit exactly, 80–160 ms when accuracy matters more than speed. The model offers five reaction times (0, 20, 40, 80 and 160 ms); a value in between uses the next shorter one, which the tooltip names. 0 to 200 ms in steps of 10, default 50 ms.

**Sensitivity** – shifts the point at which a note counts as played. Raise it when soft notes are missed, lower it when notes appear that nobody played. −2 to 2, default 0.

**MIDI out** – the MIDI channel this analysis sends on. Mappings recognise a source by its channel, so give each analysis its own. New analyses take the next free channel counting down from 16, because hardware controllers usually sit on channel 1. Channel 1 to 16.

The level meter shows the input level (−60 to 0 dB). Below it you see the notes that sound right now, the source and the measured latency, and a scrolling keyboard strip of the last five seconds: brightness is velocity, a white tick marks an attack.

## Outputs

Each output can be switched off with its checkbox. Live values pause while MIDI learn waits, so that learn catches the control you mean: press the output's button to send it once.

| Output | MIDI | Value |
|---|---|---|
| **Notes** | Note-On/Off | velocity from the note's loudness |
| **Level** | CC 20 | −60 dB = 0, 0 dB = 127 |
| **Attack** | CC 21 / CC 22 | trigger: 127 at each attack, then 0; strength of the attack |
| **Note count** | CC 23 | number of sounding notes, 12 notes = 127 |
| **Lowest / highest** | CC 24 / CC 25 | note number of the lowest and highest sounding note |
| **Pitch class** | CC 26 | strongest pitch class, C = 0 … B = 127 |
| **Chroma** | CC 102–113 | one CC per pitch class C … B, its share of the sound (off by default) |

**Attack** does not wait for the model. It reacts to every sudden rise in loudness within a few milliseconds, so it is the fastest trigger, also for drums and other unpitched sounds.

The analyses also appear under **Settings → MIDI → Internal devices** and in the status line of the **MIDI Mapping** panel.

## Limits

- Live Notes is trained on piano. Other instruments work when their tone is clear; voices, distorted guitars and dense mixes give more wrong notes.
- Notes from A0 to C8 (the 88 piano keys).
- A recording of a full band (for example a tab with a pop song) mainly finds the loudest pitched parts.
- A tab or screen source needs **Share tab audio** in Chrome; on Linux only tabs deliver sound.
- Timeline tracks of a stem mixer cannot be analysed one by one; analyse the master or the parent track.
- Analyses keep their settings in the browser, not in the project. Running analyses stop when the page reloads.

## Technical details

**Model.** JIT-MPE ("just-in-time multi-pitch estimation"), system S, seed 1, by Yoshiyuki Kobayashi (Frieve-A), MIT licence: [github.com/Frieve-A/jit-mpe](https://github.com/Frieve-A/jit-mpe) at commit `08bbd5a`. The streaming step (harmonic encoder, per-note GRU, five delay heads) is exported to ONNX with its state as explicit inputs and outputs (`src/services/livePitch/model/jit-mpe-s1.onnx`, 387 KB, opset 17) by `scripts/export_jit_mpe_onnx.py`. The script checks the export against `model.step` in PyTorch on a long clip (maximum logit difference < 1e-3, no changed decision) and writes the calibration (`jitMpeCalibration.json`: bias per register 21–47, 48–71, 72–91 and a global bias per head; head by deadline from `scheduled_stale_hold`) and a parity fixture. A note sounds when logit + bias ≥ 0 for the head chosen by the deadline.

The front end (two asymmetric windows of 3763 and 15053 samples, FFT 4096 and 16384, 300 log-frequency bands, `log1p(1e4·a)`, silence floor on the variance) is rebuilt in TypeScript (`dsp/jitMpeFrontend.ts`, `dsp/realFft.ts`). The network runs on onnxruntime-web (wasm, one thread) in a worker per analysis. Running the ONNX file instead of rebuilding the network in TypeScript keeps one checked source of truth: the parity test compares both halves with PyTorch.

EffeTune's Note Spectrogram (also by Frieve-A, MIT) uses a related real-time model with other delay heads, outputs and training data, so the paper's calibration does not describe it. Live Notes uses the paper's system S because every step could be checked against the reference.

**Signal path.** Source `MediaStream` → `MediaStreamAudioSourceNode` → AudioWorklet (`capture/liveCaptureCore.ts`: channel pick or mono sum, low-pass and Catmull-Rom resampling to 44.1 kHz, 882-sample blocks, model-free onset detector) → `MessagePort` → worker (`livePitch.worker.ts`: front end, ONNX step, `liveNoteTracker.ts`) → main thread (`livePitchManager.ts`) → `LiveNotesMidiDevice` → `dispatchMIDIInputMessage`, the same path hardware MIDI takes. Tracks are tapped after their fader (`audio/routing/trackTap.ts`), the master through `masterTap`.

**Note derivation.** Hysteresis: a note starts at score ≥ threshold (Sensitivity shifts it), ends after two frames below it or at once below −0.6. A held note retriggers when its own level rises by 1.2 (log units) after at least four frames, so repeated keys give new Note-Ons. Velocity maps the note's level in the front end (fundamental or second harmonic, −54 to −6 dB) to 1–127. Silence releases all notes.

**Latency budget** (deadline 50 ms, head 40 ms):

| Part | Time |
|---|---|
| Collecting one block of 882 samples | 0–20 ms |
| Model look-ahead (head) | 40 ms |
| Computation per block | 2–5 ms |
| Browser input latency | ~10 ms (`baseLatency`, plus driver) |
| MIDI to effect parameter, next frame | < 1 ms + up to one frame |

The card shows head + one block + computation + `baseLatency`. Measured in headless Chrome with a test file (C4, E4, G4, a C major chord, A2, two repeated C5, F♯3, in a loop): all notes found with the right pitch, no extra notes, Note-On a median 45 ms (32–85 ms) after the Attack trigger, 1.6–4.3 ms computation per block with three analyses running at once.

**Saved data.** Analyses are kept in `localStorage` (`masterselects-live-notes`); a note mapping's **Gate** is saved with the project's MIDI mappings.

**Load.** Parameters driven by Live Notes are live values, not project edits (see *Live MIDI values* in [UI Panels](./UI-Panels.md#live-midi-values)): 19 CCs at 50/s on nine analog-signal-lab clips in a 4K comp run at about 47–55 fps (headless, Effects tab open), before about 1–2 fps.

**AI tools.** `listLiveNoteAnalyses`, `createLiveNoteAnalysis`, `updateLiveNoteAnalysis`, `startLiveNoteAnalysis`, `stopLiveNoteAnalysis`. Tab analyses cannot be started by a tool, because the share dialog needs a click.

**Right-click menu.** `src/components/panels/properties/MIDIParameterMappingMenus.tsx` (flyouts), `src/services/livePitch/liveNotesParameterMapping.ts` (outputs, Damp defaults, binding). A note learn carries `noteFilter` on the learn target; the input dispatcher then learns only a note on that channel.

**Tests.** `tests/unit/midiParameterLiveNotesMenu.test.tsx` (right-click menu), `tests/unit/livePitchParity.test.ts` (front end and ONNX against the PyTorch fixture, engine on the fixture clip), `livePitchNoteTracker.test.ts` (note derivation, calibration, deadline heads), `livePitchCapture.test.ts` (resampling, blocks, channels, onsets, self-contained worklet), `livePitchMidiDevice.test.ts` (MIDI output, learn, gate), `livePitchTrackTap.test.ts`.

**Updating the model.** `python scripts/export_jit_mpe_onnx.py --jit-mpe <checkout of jit-mpe> --seed 1` in a Python environment with `torch`, `onnx`, `onnxruntime` and the jit-mpe package; it writes the ONNX file, the calibration and the fixture, and fails when parity breaks.
