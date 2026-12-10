# Audio Intelligence

Audio Intelligence listens to the speech in a clip. It finds where someone speaks, breathes, hesitates or pauses, measures pitch and pace, and remembers the quietest stretches of room sound. Silence Cleanup, Fill Tone and the AI chat use what it finds.

<!-- picture pending: kind=editor-shot; shows=Properties > Analysis of an interview clip: the Audio intelligence card with its marker count, the open Analysis settings with the Audio intelligence block, and the overview with the Audio and Markers lanes; callouts=1 Audio intelligence, 2 Re-run, 3 Analysis settings, 4 Markers; state=an interview clip with speech and a transcript, Audio intelligence run once, Analysis settings opened with the gear button; caption=1 — Audio intelligence: starts the analysis and shows its state. 2 — Re-run: runs it again. 3 — Analysis settings: the age of each result. 4 — Markers: breaths, fillers and pauses in the overview. -->

**Use it for:** taking the pauses out of an interview · finding every "um" · filling a gap with the room's own sound.

- **Audio intelligence** – the button in **Properties > Analysis**; a click starts it.
- **Analysis settings** – the gear button; shows which results exist and how old they are, with **Run** or **Re-run**.
- **Markers** – the lane in the overview with breaths, fillers and pauses.

**Tip:** transcribe the clip first. With a transcript, Audio Intelligence also finds fillers, repetitions, false starts and long pauses and times every word exactly.

## Try it

1. Select a clip with speech and open **Properties > Analysis**.
2. Optional: make a transcript there first ([Transcription](./Transcription.md)).
3. Click the **Audio intelligence** button. It shows the progress; another click cancels.
4. When all parts are done, the button shows the number of markers; without a transcript it reads "Partially analyzed". The overview gets an **Audio** lane (loudness and speech) and a **Markers** lane.
5. Select the sound clip, open **Audio Edits** and click **Analyze** under **Silence Cleanup**: it now lists the real speech pauses, and **Remove** takes them out ([Clean up](./Audio-Detail.md#clean-up)).

**Analyze all** at the top of the Analysis tab runs Audio Intelligence together with the other analyses. It also makes a transcript first, with the service you chose; hosted services cost credits ([Transcription](./Transcription.md#which-service)).

## What it finds

**Speech** – where someone speaks and where not, from a speech detector that runs in your browser.

**Word timing** – the times of the transcript's words, checked against the sound. Needs a transcript.

**Speech markers** – single moments in the speech:

- **breath** – an audible breath in a short gap of the speech;
- **filler** – "um", "uh", "er" in English, "äh", "ähm", "hm" in German; needs a transcript;
- **repetition** – a word said twice; needs a transcript;
- **false start** – a word broken off and started again; needs a transcript;
- **long pause** – a second or more without a word; needs a transcript.

**Pitch, pace and energy** – how high the voice is, how fast and how loud it speaks, over time.

**Room tone** – the quietest stretches without speech, ranked, and the noise floor of the room.

## Where it is used

**Silence Cleanup** in **Audio Edits** finds pauses from the detected speech when it exists, otherwise from loudness alone. With detected speech only **Min** counts (default 0.32 s); **Threshold** is not used. Each cut point moves to the nearest zero crossing of the wave, at most 10 milliseconds away, so the cut does not click.

**Fill Tone** fills a marked part with the best room tone it found, instead of guessing a quiet part on the spot.

**The AI chat** can ask for the silent parts and the speech markers of a clip and work with their times, for example to list every filler in an interview. The chat uses credits ([AI chat](./AI-Integration.md), [Sign in, account and plans](./Account-Menus.md)).

## Options

**Audio intelligence** – the button among the analyses; runs all five parts for the selected clip, and a click while it runs cancels. It shows "Not analyzed", the progress, "Partially analyzed" or the number of markers. Greyed out for a clip without sound.

**Analysis settings** – the gear button at the top of the Analysis tab. Its **Audio intelligence** block lists **VAD** (speech), **Alignment** (word timing), **Markers**, **Prosody** (pitch, pace, energy) and **Room tone**, each with "absent" or its age ("present, 5m old"). Opening it starts nothing.

**Run**, **Re-run** – in that block; start the analysis, **Re-run** once results exist. **Cancel** with the progress while it runs.

## Limits

- Fillers, repetitions, false starts, long pauses and word timing need a transcript. Fillers are recognised from English and German word lists.
- The speech detector (about 2 MB) is downloaded once from GitHub and needs an internet connection the first time; after that everything runs on your computer and nothing is uploaded. Audio Intelligence itself needs no sign-in and no credits.
- Silence Cleanup uses only results made from the original file.
- Results belong to the source file. When the sound of the file changes, they count as outdated and are made again on the next run.
- A part that could not be analysed stays empty; it is never shown as "nothing found".

## Technical details

Results are saved with the project as analysis data of the source. Stages, saved data, the speech model, the AI tools and the editing hooks: [Audio Intelligence internals](./Audio-Intelligence-Internals.md). Audio architecture: [Audio architecture](./Audio-Workstation.md).
