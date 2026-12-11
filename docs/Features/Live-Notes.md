[Back to Features](./README.md)

# Live Notes

Live Notes listens to a piano (or any pitched instrument) while you play and turns what it hears into MIDI notes inside the editor. Map those notes to effect parameters with MIDI learn, and the picture reacts to the music live: a chord brightens the image, the bass note moves a parameter, the loudness drives opacity.

It also hears rhythm in any music: kick, snare and hi-hat, the level of bass, mids and highs, the beat with its tempo, and the drum pattern that repeats.

It can also learn parts of your music: play a melody or section once, and Live Notes tells you when it comes back.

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

- **Part A: playing**, **Part A: position** and so on, once you have [taught parts](#taught-parts)
- **Level (loudness)**, **Attack**, **Attack strength**, **Note count**, **Lowest note**, **Highest note**, **Pitch class**
- **Kick**, **Snare**, **Hi-hat**, **Bass**, **Mids**, **Highs**, **Beat**, **Beat phase**, **Bar phase**, **Tempo**, **Pattern (groove)**
- **Chroma ▸ C … B**
- **Notes: next played note**

With several analyses each one is its own flyout, for example **Live Notes 1 · Ch 16 ▸**. A stopped analysis says **stopped**; its mapping works as soon as it runs.

Clicking an output maps the parameter at once, without MIDI learn:

- Position, zoom, rotation and speed start at the value you set and sound moves them up from there; other
  values that can go both ways do the same up to their maximum. Beat phase, Bar phase and plain amounts use
  the full range. Change it with **Min**/**Max**.
- **Damp** is on for the smooth signals (level, attack strength, note count, lowest and highest note, tempo, chroma, position in a part) and off for **Attack**, **Pitch class** and the other rhythm outputs, so these jump.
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
| **Drums** | CC 27 / 28 / 29 | kick, snare, hi-hat: jumps to the strength of the hit, back to 0 after 220 ms |
| **Pattern** | CC 30 | pulses on the steps the last bars have in common |
| **Tempo** | CC 31 | 60 BPM = 1, 130 BPM = 64, 200 BPM = 127; 0 = no beat |
| **Bands** | CC 114 / 115 / 116 | smooth level of bass, mids and highs |
| **Beat** | CC 117 / 118 / 119 | pulse on every beat; ramp 0 to 127 over one beat; ramp 0 to 127 over four beats |

**Attack** does not wait for the model. It reacts to every sudden rise in loudness within a few milliseconds, so it is the fastest trigger, also for drums and other unpitched sounds.

## Rhythm

The strip under the keyboard shows the tempo and the last bar in sixteenths: kick on top, snare in the middle, hi-hat below. The white frame is the step playing now. The word under the BPM says how regular the beats are: **steady**, **fair** or **unsure**; **listening** means no beat yet.

**Drums** react to each hit, also inside a full mix. A hit's strength is compared with the recent hits of the same drum, so quiet and loud recordings give similar values.

**Bands** adjust themselves to the music. A louder passage sets the range at once, a quieter one within about ten seconds.

**Beat** is predicted, so it does not come late. It needs a few seconds of music to find the tempo, runs on through a short break and stops after three seconds of silence. After a tempo change it needs several seconds to follow.

**Pattern** learns the groove: a step pulses when at least three of the last four bars had a hit there. It starts after two bars and keeps playing the groove when a single hit is missing.

New analyses have all rhythm outputs on. Beat, tempo and pattern share one model that uses about a tenth of a CPU core per analysis; switch all three off to save it. The graphics card is not used.

The analyses also appear under **Edit → Settings... → MIDI → Internal devices** and in the status line of the **MIDI Mapping** panel.

## Bass, melody and splitting

**Bass** and **Melody** each follow one line: the note that sounds (it stays until the next one) and its strength, which falls to 0 between notes. They work best when each instrument has its own input. The lowest bass notes, below about D1, are often missed.

**Split instruments** – for a full mix: separates the sound into drums, bass, vocals and the rest on the graphics card while it plays, and reads bass and melody from their own part. The melody comes from the vocals while someone sings, otherwise from the rest. Off, Fast, or Better, later; default Off.

- **Fast** works on the last second of sound, **Better, later** on two seconds and reacts about 25 ms later. Both use a lot of graphics power, which the picture needs too.
- Drums, beat, level and attack always come from the unsplit sound, so they stay fast.
- The card shows the instruments it hears. **Voice** follows the split vocals at once; the others update once per second, so use them for moods, not for hits.

| Output | MIDI | Value |
|---|---|---|
| **Bass / melody** | CC 14 / 15, CC 16 / 17 | note (bass B0 = 1 … C4 = 127, melody C3 = 1 … C7 = 127) / strength |
| **Split parts** | CC 80–83 | level of drums, bass, vocals, rest |
| **Instruments** | CC 85, 86, 87, 89, 90, 9 | how sure piano, guitar, synthesizer, strings, winds, voice sound |

Splitting needs a local server, an NVIDIA graphics card and Linux: run `tools/live-stems-server/setup.sh` once (about 8 GB). `npm run dev:full` then starts it, or `npm run live-stems` on its own. It uses HT-Demucs on a sliding window and CED for the instrument names; pitch comes from SwiftF0. Without the server, bass and melody are read from the unsplit sound.

## Taught parts

Teach Live Notes a part of your piece, and scenes and effects follow it when you play it again.

1. Press **Start**, then **Learn part**.
2. Play the part once, then press **Finish**. **Cancel** drops the recording.
3. Type a name, for example "Storm".
4. Right-click a parameter, point at **Live Notes** and choose **Storm: playing** or **Storm: position**.

The bar is grey while the part does not play and shows how close the music is. It turns blue when the part is recognised and then shows the position.

| Output | MIDI | Value |
|---|---|---|
| **Playing** | CC 40–47 (part 1–8) | 127 while the part plays, otherwise 0 |
| **Position** | CC 48–55 (part 1–8) | 0 to 127 through the part, 0 while it does not play |

- A part is recognised after about two to four seconds, also from the middle. Many wrong notes or a held pedal make it later. It would rather come late than be wrong.
- Tempo may be half to double. Loudness and instrument may change, the register not: an octave higher is another part.
- When other music follows, **Playing** goes off after two to three seconds; after a pause of three seconds too. Played again at once, the part stays on.
- A part needs at least 4 seconds and 6 notes and may last 3 minutes. 10 to 30 seconds with a clear melody work best.
- Two parts that are alike are not told apart until the music differs; the card says so after **Finish**. A phrase that repeats inside a part counts as its first time until the music tells.
- Each analysis has up to eight parts. A part keeps its CCs when you delete another one. A new part takes the first free place, and with it the mappings of the part that was there.
- Slots, markers and transport learn notes only, so a part cannot launch them directly.

## Limits

- Live Notes is trained on piano. Other instruments work when their tone is clear; voices, distorted guitars and dense mixes give more wrong notes.
- Drums can be confused: a bass note under a snare may also read as a kick, and a loud chord with a hi-hat as a snare.
- Toms, shakers and hand drums have no output of their own and may show up as one of the three drums.
- The beat counts four beats to the bar. In a waltz the beat is right, bar phase and pattern are not.
- Music without drums can have a beat too; it may then start later or follow half or double the tempo.
- Notes from A0 to C8 (the 88 piano keys).
- A recording of a full band (for example a tab with a pop song) mainly finds the loudest pitched parts.
- A tab or screen source needs **Share tab audio** in Chrome; on Linux only tabs deliver sound.
- Timeline tracks of a stem mixer cannot be analysed one by one; analyse the master or the parent track.
- Analyses keep their settings in the browser, not in the project. Running analyses stop when the page reloads.

## Technical details

**Model.** JIT-MPE ("just-in-time multi-pitch estimation"), system S, seed 1, by Yoshiyuki Kobayashi (Frieve-A), MIT licence: [github.com/Frieve-A/jit-mpe](https://github.com/Frieve-A/jit-mpe) at commit `08bbd5a`. The streaming step (harmonic encoder, per-note GRU, five delay heads) is exported to ONNX with its state as explicit inputs and outputs (`src/services/livePitch/model/jit-mpe-s1.onnx`, 387 KB, opset 17) by `scripts/export_jit_mpe_onnx.py`. The script checks the export against `model.step` in PyTorch on a long clip (maximum logit difference < 1e-3, no changed decision) and writes the calibration (`jitMpeCalibration.json`: bias per register 21–47, 48–71, 72–91 and a global bias per head; head by deadline from `scheduled_stale_hold`) and a parity fixture. A note sounds when logit + bias ≥ 0 for the head chosen by the deadline.

The front end (two asymmetric windows of 3763 and 15053 samples, FFT 4096 and 16384, 300 log-frequency bands, `log1p(1e4·a)`, silence floor on the variance) is rebuilt in TypeScript (`dsp/jitMpeFrontend.ts`, `dsp/realFft.ts`). The network runs on onnxruntime-web (wasm, one thread) in a worker per analysis. Running the ONNX file instead of rebuilding the network in TypeScript keeps one checked source of truth: the parity test compares both halves with PyTorch.

EffeTune's Note Spectrogram (also by Frieve-A, MIT) uses a related real-time model with other delay heads, outputs and training data, so the paper's calibration does not describe it. Live Notes uses the paper's system S because every step could be checked against the reference.

**Signal path.** Source `MediaStream` → `MediaStreamAudioSourceNode` → AudioWorklet (`capture/liveCaptureCore.ts`: channel pick or mono sum, low-pass and Catmull-Rom resampling to 44.1 kHz, 294-sample blocks, model-free onset detector) → `MessagePort` → worker (`livePitch.worker.ts`: rhythm analysis on every block, then front end and ONNX step on every third one, `liveNoteTracker.ts`) → main thread (`livePitchManager.ts`) → `LiveNotesMidiDevice` → `dispatchMIDIInputMessage`, the same path hardware MIDI takes. Tracks are tapped after their fader (`audio/routing/trackTap.ts`), the master through `masterTap`.

**Note derivation.** Hysteresis: a note starts at score ≥ threshold (Sensitivity shifts it), ends after two frames below it or at once below −0.6. A held note retriggers when its own level rises by 1.2 (log units) after at least four frames, so repeated keys give new Note-Ons. Velocity maps the note's level in the front end (fundamental or second harmonic, −54 to −6 dB) to 1–127. Silence releases all notes.

**Latency budget of notes** (deadline 50 ms, head 40 ms):

| Part | Time |
|---|---|
| Collecting one block of 882 samples | 0–20 ms |
| Model look-ahead (head) | 40 ms |
| Computation per block | 2–5 ms |
| Browser input latency | ~10 ms (`baseLatency`, plus driver) |
| MIDI to effect parameter, next frame | < 1 ms + up to one frame |

The card shows head + one block + computation + `baseLatency`. Measured in headless Chrome with a test file (C4, E4, G4, a C major chord, A2, two repeated C5, F♯3, in a loop): all notes found with the right pitch, no extra notes, Note-On a median 45 ms (32–85 ms) after the Attack trigger, 1.6–4.3 ms computation per block with three analyses running at once.

**Rhythm modules** (`src/services/livePitch/rhythm/`). They do not know each other's internals; `liveRhythmAnalyzer.ts` joins them.

- `rhythmSpectrum.ts`: every 294 samples (6.7 ms) a 512-point spectrum for transients and a 2048-point one, asymmetric, for kick and bass below 517 Hz.
- `percussiveSpectrum.ts`: splits a spectrum into its sustained part (running median per bin) and what is new.
- `drumFeatures.ts`, `drumNet.ts`, `drumHitDetector.ts`: a small network (231-64-24-3) on 21 bands of the last ten frames, independent of loudness, decides 16–30 ms after the start of a drum. `scripts/live-drum-net/train.ts` trains it on generated mixes plus the General MIDI sounds of the editor and writes `drumNetWeights.ts` (here `--mixes 4000 --epochs 14`).
- `bandLevels.ts`: bass 35–200 Hz, mids 300–3000 Hz, highs 4–15 kHz.
- `beatMel.ts`, `beatThisLiveRunner.ts`, `liveBeatEngine.ts`, `liveBeat.worker.ts`: the beat model in its own worker.
- `tempoTracker.ts`, `beatClock.ts`: tempo and position from the model's probabilities. The clock runs on between the answers, so the model's lateness does not delay the beat.
- `rhythmPattern.ts`: the 16-step grid and the learned groove.

**Beat model.** Beat This! Live, small variant, by the Institute of Computational Perception, JKU Linz, MIT licence: [github.com/CPJKU/beat_this_live](https://github.com/CPJKU/beat_this_live) at commit `353065f`, arXiv 2611.34277. Its README notes that some of the training recordings are copyrighted. `scripts/export_beat_this_live_onnx.py` exports a streaming step of four 20 ms frames with a memory of 512 frames (`model/beat-this-live.onnx`, 4.4 MB, weights stored in half precision) and checks it against PyTorch. One step takes about 8 ms on one CPU thread, every 80 ms.

**Measured on generated clips with known hits.** Drums, eight mixes not used for tuning: kick 99 % found, 89 % of the reported kicks right; snare 97 % and 86 %; hi-hat 99 % and 98 %. No hits in five clips without drums. The General MIDI sounds in five of these mixes were also in the training. Beat: locked after 1.7–3.3 s, tempo within about 0.3 BPM, a new tempo followed after about 5 s, the "one" right in 19 of 20 clips.

**Latency of drums**, from the sound to the MIDI value, in headless Chrome with the real worklet and workers on the Track/Master kind of route: kick 47 ms (95 % within 52), snare 48 ms (58), hi-hat 47 ms (53). About 21 ms of that is the `MediaStream` between the two audio contexts. The route of a microphone or interface is not measured yet.

**Taught parts** (`src/services/livePitch/parts/`), on the main thread, no model and no graphics card.

- `partNotes.ts`: records the notes of the note network and saves them as text, about 5 bytes per note. Features are computed on load, so a better matcher can read old parts.
- `partFeatures.ts`: ten times per second the sounding keys, fresh notes stronger than held ones. Pauses are left out.
- `partMatcher.ts`: local alignment (subsequence DTW with a score) per part, any start, half to double tempo. The score is the matched music in seconds; ticks without an attack count 40 %.
- `partRecognizer.ts`: a part starts at a score of 1.0 that is 1.25 times the second best.

Measured with `scripts/live-parts/benchmark.ts` through the real note engine: five generated shows that were not used for tuning, each with six parts, four of them in one key and two of these over the same chords. 270 replays (15 % slower and faster, other velocities, Rhodes, saw synth, strings, from the middle, with pedal, with 8 % wrong and 10 % missing notes): all recognised, none confused, after a median 2.7 s (95 % within 6.8 s; with wrong notes median 5.7 s). 20 takes of music never taught, 15 of them in that key: no false alarm. In the other eleven sets, 4 of 594 replays were missed, all with wrong notes, and none confused. Real instruments in a room are not measured yet.

**Saved data.** Analyses and their taught parts are kept in `localStorage` (`masterselects-live-notes`), written only when a setting changes; open editor tabs take over each other's changes; a note mapping's **Gate** is saved with the project's MIDI mappings.

**Load.** Parameters driven by Live Notes are live values, not project edits (see *Live MIDI values* in [Editor window internals](./UI-Panels-Internals.md#live-midi-values)): 19 CCs at 50/s on nine analog-signal-lab clips in a 4K comp run at about 47–55 fps (headless, Effects tab open), before about 1–2 fps.

**AI tools.** `listLiveNoteAnalyses`, `createLiveNoteAnalysis`, `updateLiveNoteAnalysis`, `startLiveNoteAnalysis`, `stopLiveNoteAnalysis`. Tab analyses cannot be started by a tool, because the share dialog needs a click.

**Right-click menu.** `src/components/panels/properties/MIDIParameterMappingMenus.tsx` (flyouts), `src/services/livePitch/liveNotesParameterMapping.ts` (outputs, Damp defaults, binding). A note learn carries `noteFilter` on the learn target; the input dispatcher then learns only a note on that channel.

**Tests.** `tests/unit/midiParameterLiveNotesMenu.test.tsx` (right-click menu), `tests/unit/livePitchParity.test.ts` (front end and ONNX against the PyTorch fixture, engine on the fixture clip), `livePitchNoteTracker.test.ts` (note derivation, calibration, deadline heads), `livePitchCapture.test.ts` (resampling, blocks, channels, onsets, self-contained worklet), `livePitchMidiDevice.test.ts` (MIDI output, learn, gate), `livePitchTrackTap.test.ts`, `liveRhythmDrums.test.ts` (drum hits and bands on generated loops), `liveRhythmBeat.test.ts` (clock, pattern, assembled analysis), `liveTaughtParts.test.tsx` (saving, teaching, recognising, MIDI and the card), `liveTaughtPartsEngine.test.ts` (parts from sound to decision), `liveBeatModel.test.ts` (beat model against its PyTorch fixture, and from sound to beat).

**Updating the model.** `python scripts/export_jit_mpe_onnx.py --jit-mpe <checkout of jit-mpe> --seed 1` in a Python environment with `torch`, `onnx`, `onnxruntime` and the jit-mpe package; it writes the ONNX file, the calibration and the fixture, and fails when parity breaks.
