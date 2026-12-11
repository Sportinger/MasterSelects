# Music to MIDI

**Music to MIDI...** listens to a piece of music on your timeline and writes what it hears as MIDI: one MIDI track per instrument, with notes you can edit, re-voice or use to drive pictures. It runs the MuScriptor model on your own computer; nothing is uploaded.

**You need:** the [Native Helper](./Native-Helper.md) running on a desktop computer, a free Hugging Face account and an internet connection to download the model once, and some free disk space. The model is free for non-commercial use only.

<!-- picture pending: kind=editor-shot; shows=the Music to MIDI window with status Ready locally, the Local model section, the Instrument filter with two instruments ticked and the Timeline output section; callouts=1 Variant, 2 Stop, 3 Instrument filter, 4 Transcribe and create MIDI tracks; state=Native Helper running with MuScriptor set up and the Small model downloaded and started, a music clip right-clicked and Music to MIDI... chosen, Acoustic Piano and Drums ticked; caption=1 — Variant: model size. 2 — Stop: frees the memory; stop to change Variant or device. 3 — Instrument filter: limits what is listened for. 4 — Transcribe and create MIDI tracks. -->

**Use it for:** turning a song into editable notes · a drum pattern that drives a picture · playing a melody with another sound.

- **Variant** – the model size: **Small** is right for most computers.
- **Stop** – frees the model's memory; stop before you change the variant.
- **Instrument filter** – tick instruments to listen only for them.
- **Transcribe and create MIDI tracks** – starts the work.

**Tip:** transcribe only the part you need. Trim the clip first; the window works on what the clip plays, with its trim, speed and effects.

## Set it up once

1. Start the [Native Helper](./Native-Helper.md).
2. Right-click a music clip on the timeline (a video clip with sound works too) and choose **Music to MIDI...**. It sits next to **Stem Separation...**.
3. Click **Set up environment**. The Native Helper installs what MuScriptor needs on your computer.
4. Choose a **Variant**, click **Open the selected model page to accept its license** at the bottom and accept the licence on Hugging Face.
5. Paste a Hugging Face read token into **Hugging Face token** and click **Download model**.
6. Click **Start local server**. The status reads **Ready locally**.

The same status, model and device choices are in **Edit → Settings... → General**, under **Music to MIDI — MuScriptor**. **Setup / Models...** there opens the window.

## Transcribe a clip

Right-click the clip, choose **Music to MIDI...**, tick instruments if you like and click **Transcribe and create MIDI tracks**. A bar shows the progress. When it is done, new MIDI tracks appear, named after their instrument ("Acoustic Piano MIDI"), each with one clip that starts where your clip starts. The whole result is one undo step.

If you change the clip while it works (trim, speed, effects, volume keyframes), replace its file or lock its track, nothing is added and the window says "The source clip changed or became locked while transcription was running." Start it again. When the model hears no notes, it says "MuScriptor found no valid notes in this clip."

## Options

**Refresh status** – asks the Native Helper again, for example after you started it. The line beside it shows the state: **Native Helper unavailable**, **Setup required**, **Model download required**, **Installed** or **Ready locally**.

**Variant** – the size of the model. **Small** (103M parameters, default) is the practical choice on a normal computer. **Medium** (307M) is more accurate and slower. **Large** (1.4B) is the most accurate and wants a graphics card. Each variant is downloaded on its own. Locked while the server runs: click **Stop** to change it.

**Compute device** – where the model runs. **Auto** (default) uses an NVIDIA card or an Apple Silicon Mac when there is one, otherwise the processor. **CPU** always works but is slow, **CUDA GPU** forces the NVIDIA card. Other graphics cards are not used. Locked while the server runs.

**Hugging Face token** – a read token from your Hugging Face account. It is used for this one download and never saved.

**Set up environment** – installs MuScriptor's own Python environment through the Native Helper, once. A short log shows what it does.

**Download model** – downloads the chosen variant; **Re-download model** when it is already there.

**Start local server** – loads the model and keeps it ready for the next clips. **Stop** frees the memory.

**Instrument filter** – instruments to listen for: piano, organ, guitars, basses, strings, brass, saxophones, woodwinds, synths, voice, drums and more. No tick means all instruments. **Clear filter** removes every tick.

**Transcribe and create MIDI tracks** – starts the transcription of the right-clicked clip. **Cancel transcription** stops it; the local server stops with it, so click **Start local server** before the next clip.

## Limits

- Music to MIDI writes notes, not sound. To split a song into vocals, drums and bass, use [Stem Separation](./Audio-Stems-Midi.md#split-a-song).
- Every note gets the same loudness: the model hears pitch, timing and instrument, not how hard a note was played.
- On the CPU a long piece takes a while, especially with Medium and Large.
- The model weights are licensed CC BY-NC 4.0: check that your use is non-commercial. The MuScriptor code itself is MIT-licensed.
- It does not run on a phone or tablet, because it needs the Native Helper; the phone editor shows the entry greyed out.

## Technical details

MuScriptor is made by Kyutai and Mirelo. The window sends the clip's sound as a temporary WAV file to the Native Helper, which runs the model in its own Python environment and streams the notes back; the file is deleted afterwards. Runtime, protocol, mapping and licence handling: [MuScriptor internals](./MuScriptor-Internals.md). Editing the result: [Stems, MIDI and synth sounds](./Audio-Stems-Midi.md).
