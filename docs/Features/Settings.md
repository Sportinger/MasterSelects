[Back to Menus and settings](./Menus-Settings.md)

# Settings and appearance

Every setting of the editor in one dialog: how it looks, how fast it plays, which keys it uses and which devices it talks to. Open it with **Edit → Settings...**. Your settings stay in this browser; they are not part of the project.

## Try it

1. Choose **Edit → Settings...**. The **Preferences** dialog opens on **General**.
2. Click **Appearance** in the list at the left and pick the **Light** theme. The editor changes at once.
3. Drag **Interface text size** to 110 % for larger text.
4. Click **Dark** to go back, and **OK** to close.

**Good to know:** every change applies and is kept at once. **Cancel**, the × and **Esc** only throw away a YouTube key you typed under **Integrations**; everything else stays as you set it. The right-click menu of a video or audio clip has **Transcription Settings...**, which opens the dialog on that page.

## General

**Language of the interface** – English, Deutsch, or **Automatic (language of the browser)**. A change saves the project and reloads the editor; texts without a translation stay English. English by default. More: [Languages](./Languages.md).

**Copy media to project folder** – copies every file you import into the project's Raw folder, so the project carries its media along and can be moved as a whole. Off by default: the project links to your files where they are.

**Copy media that cannot stay linked** – some files cannot be found again after a reload, for example in Safari or when a file was picked without folder access. With this on, such files are copied into the project. On by default; off means you pick them again after every reload. The note below shows how much of the browser's storage is in use.

**Share product usage and error reports** – sends which actions you use and what went wrong, so errors can be fixed. Your projects, media and prompts are never sent. On by default; switched off and greyed when your browser sends a privacy signal (Do Not Track or Global Privacy Control). It sits in the **Privacy** group.

**Zoom Anchor** – where the timeline zooms to when you scroll with Ctrl or Alt: **Mouse Pointer** (default) or **Playhead**.

**Deselect selected clips on repeat click** – a second click on a selected clip deselects it. Off by default: the clip stays selected.

**Show shortcuts and mouse clicks** and **Size** – the Input Display, see [below](#input-display).

**Output — Default Resolution** – **Width** and **Height** of new compositions, 1 to 7680 by 1 to 4320 pixels, or one click on **1080p**, **1440p**, **4K** or **9:16**. Default 1920 × 1080. Compositions you already have keep their size; change that in the Media panel.

**Active Composition FPS** – the frame rate of the composition that is open now: 23.976 up to 60. Greyed out when no composition is open.

**Preview Resolution** – **Full (100%)** (default), **Half (50%)** or **Quarter (25%)**. A smaller preview plays more smoothly; the export always uses full size.

**RAM budget** – how much memory the timeline may use to keep video frames for fast scrubbing, in steps of 0.25 GB. Default 0.5 GB; at most a quarter of the memory the browser reports and never more than 4 GB. Chrome reports at most 8 GB, so there the top is 2 GB; Safari and Firefox report nothing, so 1 GB. 0 switches the memory cache off. The line below shows how much is in use.

**GPU Power Preference** – **High Performance (Discrete GPU)** (default) or **Low Power (Integrated GPU)** on a laptop with two graphics chips. Takes effect after reloading the page.

**Replay View** – how the AI chat replays its work on the timeline: **Concise** (default), **Full** or **Off**.

**Animation Budget** – how long the replay may take, in ms, sec, min or hours. Default 3 s; 0 skips the animation but keeps the checks. Greyed while Replay View is Off.

**Compression** – how many steps the replay shows together: **Grouped** (default), **None** or **Aggressive**. Greyed while Replay View is Off or the budget is 0.

**Enable MatAnyone2** – the AI cut-out of people in video, which runs on your computer through the [Native Helper](./Native-Helper.md). Off by default; once on, it shows its status and buttons to set it up, start it and download the model (141 MB).

**Music to MIDI — MuScriptor** – turns music into MIDI notes on your computer through the Native Helper. **Model** **Small · 103M** (default), **Medium · 307M** or **Large · 1.4B**; **Device** **Auto** (default), **CPU** or **CUDA GPU**. **Setup / Models...** installs it, **Start server** runs it. For non-commercial use only.

**Let agents use the editor tools in this browser** – lets a coding agent that controls your browser work in the open project. Off by default; it switches on only by your own click, and a marker stays on screen while it is on. Read first: [Agent access](./Agent-Access.md).

## Import

**Copy media to project folder** and **Copy media that cannot stay linked** – the same two switches as under General.

**Connect source folder...** – connects a folder with your media, so the project stores paths relative to it and finds the files again on another computer. Needs an open project that is not run through the Native Helper. On an iPhone or iPad it needs iOS or iPadOS 18.4, and you connect the folder again through the Files app after Safari clears its storage. More: [Bring files in](./Media-Import.md).

## MIDI

**Enable MIDI** – lets the editor listen to MIDI keyboards and controllers. Off by default. Needs a browser with Web MIDI, such as Chrome or Edge; the browser asks for permission once. Below it are your connected **Devices** and the last message received.

**Play / Pause** and **Stop** – press **Learn**, then a key on your controller, to start and stop playback with it. **Clear** removes the key. Keys for markers are set in a marker's right-click menu. A whole controller on screen: [MIDI Controller Panel](./MIDI-Controller-Panel.md).

## Shortcuts

The set of keys you work with, your own changes and your own sets: [Keyboard Shortcuts](./Keyboard-Shortcuts.md).

## Appearance

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The settings dialog on the Appearance page: Text and Readability with Interface text size at 100 %, Interface font and High readability colors, the Touch group, the theme cards Dark, Light, Midnight, System, Crazy You and Custom with Custom selected, and under Customize the Color and Brightness sliders](assets/settings/settings-appearance.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 619" aria-hidden="true" focusable="false">
<defs><marker id="settings-appearance-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M27 60 L187 60" marker-end="url(#settings-appearance-arrow)" />
<circle class="docs-shot-number" cx="27" cy="60" r="18" /><text x="27" y="60" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M27 191 L187 191" marker-end="url(#settings-appearance-arrow)" />
<circle class="docs-shot-number" cx="27" cy="191" r="18" /><text x="27" y="191" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M528 428 L528 422" marker-end="url(#settings-appearance-arrow)" />
<circle class="docs-shot-number" cx="528" cy="428" r="18" /><text x="528" y="428" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M27 455 L187 455" marker-end="url(#settings-appearance-arrow)" />
<circle class="docs-shot-number" cx="27" cy="455" r="18" /><text x="27" y="455" class="docs-shot-number-text">4</text>
</svg>
</div>

<figcaption>1 — Interface text size. 2 — Theme: the colour set of the editor. 3 — Custom: your own colour. 4 — Color: the hue of the Custom theme.</figcaption>
</figure>

**Interface Zoom** – zooming the whole page with Ctrl and the scroll wheel is switched off in the editor, so it does not happen by accident. To zoom anyway, hold Ctrl and scroll inside the box on this page.

**Interface text size** – 90 to 125 %, default 100 %. Makes the text of panels and menus larger or smaller, not the picture.

**Interface font** – **System** (default), **Segoe UI**, **Arial**, **Verdana** or **Monospace**.

**High readability colors** – stronger contrast for text and borders. With **Custom**, text turns dark when you raise **Brightness** above 50 and light when you lower it to 50 or less. Off by default.

**Goo touch feedback** – a glassy droplet under each finger on a touch screen, useful when you record your screen. Off by default. More about touch: [iPad and touch](./iPad-And-Touch.md).

**Theme** – the colours of the editor: **Dark** (default), **Light**, **Midnight** (pure black), **System** (follows light or dark mode of your computer), **Crazy You** (new random colours each time it is applied, also after a reload) or **Custom**.

**Custom** – your own colour. While it is picked, **Color** sets the hue, 0 to 360 (default 210, a blue), **Brightness** goes from dark to light, 0 to 100 (default 15).

**Wooden audio mixer theme** and **Wooden media panel theme** – give the Audio Mixer and the Media panel a studio look of wood, leather and brass. Both off by default.

## Audio

**Output device** – where the sound plays, and **Recording input** – the microphone for recording. Both **System default** unless you pick a device. Device names stay hidden until you allow the microphone: **Unlock device names** asks for it, **Refresh** reads the list again.

**Latency mode** – **Interactive** (default, the shortest delay), **Balanced** or **Playback** (most stable on a busy computer). The lines below show what the browser supports and the delay it reports.

## Transcription

Which service turns speech into text: **Local Whisper Base** (runs in your browser, private, slower), **Hosted OpenAI Whisper**, **Hosted Deepgram**, or **Best Quality — Deepgram Text + OpenAI Speakers** (default). The hosted ones need you to be signed in and use your MasterSelects credits; signed out, they are greyed, and with Best Quality still chosen, transcription waits with a message until you sign in or pick Local Whisper Base. More: [Transcription](./Transcription.md).

## Native Helper

**Enable Native Helper** – lets the editor talk to the small helper program on your computer, which is needed for downloads, projects in Firefox and the AI bridge. On by default; the status says whether it is running. **WebSocket Port** is where it listens, default 9876, any port from 1024 to 65535. The page also shows how to install it. More: [Native Helper](./Native-Helper.md).

## Integrations

**YouTube Data API v3 Key** – your own key for YouTube search, kept encrypted in this browser. **Get API Key** leads to Google's page for it. Saved only when you press **OK**.

## Input Display

**Show shortcuts and mouse clicks** in **General → Input Display** shows the keys you press, your clicks, drags and scrolling in a card at the bottom left of the window, for tutorials and screen recordings. Off by default. **Size** scales the card from 75 to 200 % (default 100 %); while you drag it, a sample card shows the size. How it looks: [Input Display](./Keyboard-Shortcuts.md#input-display).

## Limits

- Settings belong to this browser. Another browser, another computer or a private window starts with the defaults.
- There is no shortcut that opens the dialog. **Esc** closes it; while a shortcut is being recorded, **Esc** first cancels only the recording.

## Technical details

- Settings are stored in the browser's local storage, the YouTube key encrypted in its database.
- **For developers:** [Settings dialog](./UI-Panels-Internals.md#settings-dialog)
