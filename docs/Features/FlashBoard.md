# The AI tray

The AI tray is the prompt for pictures, videos, speech and music at the bottom of the Media panel. What you generate lands in the Media panel, ready for the timeline.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Media panel with three pictures; the context menu of dancer_stage.jpg is open and the pointer rests on Reference in AI Prompt](assets/ai/tray-reference-menu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 787" aria-hidden="true" focusable="false">
<defs><marker id="tray-reference-menu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M356 277 L272 277" marker-end="url(#tray-reference-menu-arrow)" />
<circle class="docs-shot-number" cx="356" cy="277" r="18" /><text x="356" y="277" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Reference in AI Prompt: opens the AI tray with this picture as a reference.</figcaption>
</figure>

- To open it, right-click a picture, video or sound in the Media panel and choose **Reference in AI Prompt**. Or switch the Media panel to **Board view** and click **Generate** in its toolbar.
- The **–** button at its lower right corner closes it again.
- The chat with the AI agent is not in the tray. It sits in [AI Studio](./AI-Studio.md), in its **Chat** tab, and on the Chat screen: [AI chat](./AI-Integration.md).
- A video from a link: paste the link into the Media panel with **Ctrl+V** ([Downloads](./Download-Panel.md)). The tray then shows the download.

**Tip:** drag a picture from the Media panel onto the prompt. The AI uses it as a start frame or a reference.

## Try it: a picture from a sentence

1. Switch the Media panel to **Board view** and click **Generate** in its toolbar. The AI tray opens.
2. Type "a lighthouse at night in heavy rain" into the prompt.
3. Press **Generate**, or **Ctrl+Enter**. The button shows what the picture costs in credits.

A card in the tray shows the waiting time. When the picture is done, it appears in the Media panel in the folder **AI Gen / Images**. Drag it to the timeline.

Generating needs credits: from your account or the welcome credits of a guest ([Account, credits and plans](./Account-And-Credits.md)).

## Options

### Generate

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The open AI tray at the bottom of the Media panel: Kling chosen, the still neon_rain_street.jpg as start frame card on the left, the prompt slow push-in, rain on the window, the pills Model, Prompt Book, 16:9, 5s, 720p, Sound and Multi-shot, and the button Generate - 420 cr](assets/ai/tray-generate-kling.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 347" aria-hidden="true" focusable="false">
<defs><marker id="tray-generate-kling-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M169 246 L169 162" marker-end="url(#tray-generate-kling-arrow)" />
<circle class="docs-shot-number" cx="169" cy="246" r="18" /><text x="169" y="246" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M252 48 L252 132" marker-end="url(#tray-generate-kling-arrow)" />
<circle class="docs-shot-number" cx="252" cy="48" r="18" /><text x="252" y="48" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M62 23 L62 107" marker-end="url(#tray-generate-kling-arrow)" />
<circle class="docs-shot-number" cx="62" cy="23" r="18" /><text x="62" y="23" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M588 107 L504 107" marker-end="url(#tray-generate-kling-arrow)" />
<circle class="docs-shot-number" cx="588" cy="107" r="18" /><text x="588" y="107" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M419 325 L419 241" marker-end="url(#tray-generate-kling-arrow)" />
<circle class="docs-shot-number" cx="419" cy="325" r="18" /><text x="419" y="325" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>Generate. 1 — Model. 2 — Prompt Book. 3 — IN: the start frame. 4 — Magic wand. 5 — Generate: starts the job and shows its price.</figcaption>
</figure>

**Model** – opens the list of models, sorted into Image, Video, Voice and Music. The model decides what else the bar shows: aspect ratio, length, resolution and the kind of references it accepts. Nano Banana 2 is chosen at first. Every model and what it can do: [Generation models](./AI-Studio-Models.md).

**Prompt Book** – the book of your prompts in this project. Each page holds one prompt, the version the Magic wand wrote from it, and the pictures, videos or sounds it made. Double-click a result to open it in the Source Monitor.

**The prompt** – describe what you want to see. For video, say what moves and how the camera moves, not what the start frame already shows.

**Magic wand** – the small wand in the prompt field rewrites your prompt for the chosen model, from your text and your references. A restore button next to it brings back your own text. It needs a sign-in or guest credits.

**IN**, **OUT**, **REF**, **VID** and **AUD** – the reference slots. Drag a picture, video or sound from the Media panel onto the prompt, or right-click it there and choose **Reference in AI Prompt**. **IN** is the first frame of the video, **OUT** the last, **REF** a picture the AI takes ideas from, **VID** a video, **AUD** a sound. Only the slots the model accepts are shown. The small buttons on a card change its role; a double-click opens it in the Source Monitor.

**Aspect ratio, length and resolution** – the pills next to Model show the current value ("16:9", "5s", "720p"); click one to choose another. Lengths are in seconds, and the choices come from the model.

**Sound** – lets a video model make sound with the picture. On or off, default off.

**Multi-shot** – splits one video into up to five shots, each with its own prompt, for models that can do this. The shot lengths must add up to the whole length, at least one second per shot, and the sound stays on. Default off.

**MP4 / MOV** – only for Seedance 2.5: the file type of the video. Default MP4.

**Web search** – only for Seedance 2.5: the model may look things up while it works. Default off.

**Last frame** – only for Seedance 2.5: also imports the last frame of the video as a picture, ready as the start of the next shot. Default off.

**Generate** – starts the job and shows its price. **Ctrl+Enter** does the same. While something is missing, the button is greyed out and a note above the prompt says what: a reference the model needs, a prompt, a sign-in.

### Speech

Choose **ElevenLabs** under Voice, type the text to speak and press **Speak**. The price follows the length of the text.

**Voice** – pick a voice from the list, search it by name, or type its voice ID.

**The model pill** – the first pill after Prompt Book chooses the ElevenLabs model.

**Output** – the file format. Its **Language override** makes the voice speak one language: type its code, such as "en". Off at first.

**Settings** – fine-tunes the voice. The pill lights up when you changed something.

### Music

Choose **Suno** under Music and press **Compose**. Suno often returns more than one song; each lands in the Media panel.

**The model pill** – **V5.5** (the default), **V5**, **V4.5+**, **V4.5** or **V4**.

**Lyrics** – closed at first, so a new song is an instrumental. Open it to write or paste lyrics. Without **Custom controls** the same field is the **Song description**: mood, genre and sound in a few words.

**Custom controls** – on at first. It adds **Style** (genre and sound, such as "cinematic synthwave, ambient piano") and **Negative** (what to avoid). Turn it off for the simple song description.

**Auto vocal**, **Female**, **Male** – the singing voice, when the song has lyrics.

**Style weight** – how closely Suno follows your style. 0 to 1, default 0.65.

**Weirdness** – how far Suno may stray into the unexpected. 0 to 1, default 0.65.

**Length** – only with V5.5 and custom controls. 10 to 360 seconds, default 20.

**Suno Sounds** – a short sound effect instead of a song, as a one-shot or a loop.

## The queue

Every job gets a card above the prompt: the model, the waiting time and, while it works, a progress bar.

- The cross on a running card stops waiting for the job and removes the card.
- A failed job says why, and when its credits come back the card says so ("Refunded 12 credits"). The retry button tries again; the cross removes the card.
- Click a finished card to find its file in the Media panel.

## Where results go

Results land in the Media panel under **AI Gen / Video**, **AI Gen / Images** and **AI Gen / Audio**, as copies in your project. Drag them to the timeline like any other file. Right-click a generated file or its clip and choose **Copy Prompt** to get its prompt back.

Jobs keep running while you work. Close the project during a long video job and it picks the job up again when you open the project.

## Limits

- Every job needs an internet connection and credits.
- What a model accepts differs: some take no references, some need one. The tray shows only what the chosen model can use.
- **Cancel** only stops MasterSelects from waiting. The service may still finish the job, and its credits stay spent.

## Technical details

The tray, AI Studio and the Story panel share one generation runtime and one project record of jobs, prompts and results. How it works, the job states, the services behind each model and the source files: [AI tray and AI Studio: inside](./FlashBoard-Internals.md).
