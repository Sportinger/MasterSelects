# Dynamic Captions

A caption clip shows what is said in your film as subtitles, a few words at a time, with the word being spoken lit up. The words come from the transcript of your clips, so they always stay in time, even after you cut, trim or speed up the footage. You style them like a text clip.

## Try it

1. Transcribe the clip with speech: right-click it → **Transcribe (…)**. Local Whisper on your computer is free; the online services cost credits. See [Transcription](./Transcription.md).
2. Right-click an empty spot on a video track above it → **Add Caption Clip**.
3. The new caption clip runs to the end of the transcribed clip below it. Drag its edge to cover more.
4. Play: the words appear at the bottom, the spoken one in yellow.

**Tip:** the caption clip follows the transcribed clip that is highest on the timeline at each moment. So one caption clip can run over a whole interview with many cuts.

## Fix a word

Pause playback and **double-click** a caption word in the preview. Type the right word and press **Enter**, or click elsewhere; **Escape** cancels. Leave the field empty and press **Enter**, and the word is cut out of the video and its sound.

The correction goes into the transcript itself: every piece of the same clip shows it, and the word keeps its time.

<!-- picture pending: kind=doc-clip-operation; shows=double-clicking the word "there" in a paused caption, typing "their", pressing Enter, the caption repainting; callouts=; state=paused on a caption with a misheard word; caption=Double-click a word in the preview, type, Enter. -->

## Options

Select the caption clip and open **Properties → Captions**.

<!-- picture pending: kind=editor-shot; shows=an interview shot with a two-line caption at the bottom, the current word in yellow; a caption clip on the top video track; the Caption tab open with the Transcript list; callouts=1 Transcript, 2 Caption layout, 3 Caption background, 4 Word highlight; state=interview clip transcribed, caption clip added over its full length, playhead in the middle of a sentence, Properties → Captions; caption=1 — Transcript: every word, click to jump there. 2 — Caption layout: how many words and lines. 3 — Caption background: a box behind the words. 4 — Word highlight: how the spoken word stands out. -->

### Transcript

The list of every word the caption shows, with pauses between them. The menu beside **Transcript** chooses the clip the words come from: **Auto** follows the top clip with a transcript; pick a clip by name to stay with that one.

- Click a word to jump to it.
- **Double-click** a word to correct it; **Enter** or a click elsewhere saves. An empty word and **Enter** cuts the word out.
- **X** beside a word or pause cuts it out of the video and its linked sound. The clips after it move up, and a short fade keeps the cut from clicking. Right-click offers **Hide from timeline**, which does the same. Both work on one word or pause at a time.

### Caption layout

**Words** – how many words one caption shows at most, 1 to 20. Default 5.

**Gap** – a pause longer than this starts a new caption, 0 to 5 seconds. Default 0.8 s.

**Hold** – how long a caption stays after its last word, 0 to 3 seconds, but never into the next one. Default 0.2 s.

**Lines** – the most lines visible at once, 1 to 10. Default 2. When the words need more lines, the caption pages on as they are spoken instead of cutting words off: with 1, it stays one line and moves on to the next line of words as they are said.

**Case** – **Original** as transcribed, **UPPERCASE**, **lowercase** or **Capitalize**.

### Text

The font, size, colour, outline and the text box, as in the [Text tab](./Text-Clips-Options.md). The weight list shows each weight in the font itself; weights the font does not have cannot be picked. A caption starts in Inter Bold, 64 pixels, white with a black outline, near the bottom of the picture. The text box (**Position** and **Size** under Area Text) places the caption and decides where lines wrap; for captions it is set with numbers, not dragged in the preview.

### Caption background

**Enabled** puts a box behind the words, off at first. Then **Color** (black), its **Opacity** (default 70 %), the room around the words with **Pad X** and **Pad Y** (0 to 200 pixels, default 26 and 14), and the **Radius** of the corners (0 to 200, default 16).

### Word highlight

**Enabled** lights up words as they are spoken, on at first.

**Timing** – **Current** lights only the word being spoken, **Spoken** every word said so far, **Whole** the full caption.

**Style** – **Color** changes the word's colour (yellow at first), **Background** puts a box behind it with its own **Opacity** (default 95 %), **Underline** draws a line under it with its own **Width** (1 to 30 pixels, default 6).

**Scale** – makes the lit word grow a little; **Peak** sets how much, 100 to 300 %, default 118 %. Off at first.

<figure class="docs-shot">

![The same caption I was there before the three times over the dancer; the word there is lit up: in yellow, on a box behind it, and with a line under it](assets/text/caption-highlight-styles.webp)

<figcaption>Color, Background and Underline on the same word.</figcaption>
</figure>

## Limits

- Captions need a transcript; a clip without one shows nothing.
- A caption never carries words over a cut: after each cut it starts fresh.
- A correction keeps one word in one place. To change the timing, edit the clips.
- Captions are drawn into the picture. There is no separate subtitle file in the export.
- On a phone, captions are made under **Captions**: [Phone editor](./Phone-Editor.md).

## Technical details

Captions are ordinary text clips whose text is built for every frame from the transcript, so preview and export draw them the same way. More: [Captions internals](./Captions-Internals.md).
