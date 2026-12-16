# Proxies

A proxy is a light copy of a heavy video. With proxies on, scrubbing and dragging through big camera files stays smooth, and the export still uses the originals.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Media panel while proxies are made: the first video has a finished green P, the second a P badge filling up, and the Proxy button in the timeline toolbar below reads Generating 2/3](assets/media/proxy-generating.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 666" aria-hidden="true" focusable="false">
<defs><marker id="proxy-generating-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M568 644 L485 644" marker-end="url(#proxy-generating-arrow)" />
<circle class="docs-shot-number" cx="568" cy="644" r="18" /><text x="568" y="644" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M374 136 L290 136" marker-end="url(#proxy-generating-arrow)" />
<circle class="docs-shot-number" cx="374" cy="136" r="18" /><text x="374" y="136" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Proxy: on, making the second of three proxies. 2 — P badge: fills up while its proxy is made.</figcaption>
</figure>

**Use it for:** 4K or 6K camera files that stutter · long interviews you scrub through a lot · slow laptops.

1. Open or create a project. Proxies are saved in the project folder.
2. Click **Proxy** in the timeline toolbar. The editor makes the missing proxies one after another; the **P badge** next to each video in the Media panel fills up while its proxy is made.
3. Scrub and edit as usual. Your export always reads the original files.

**Tip:** switch **Proxy** on before you import a batch of camera files. Each new video then gets its proxy as soon as it is imported.

## Options

**Proxy** – the button in the timeline toolbar. On: the preview uses proxy pictures where they exist, and every video in the project without a proxy gets one, one at a time. While it works, the button reads "Generating 2/5": which video of the project it is on and how many videos there are. Off: the editor plays the originals and starts no new proxies; one that is being made still finishes. On or off, default off; the choice is saved with the project. The **View** menu of the timeline has the same switch, with the number of ready proxies, for example "Proxy (3/5)".

**P badge** – the letter next to a video in the Media panel list. A green **P** means its proxy is ready. A **P** that fills up with a percentage means it is being made. **P!** means it failed: right-click the video and try again.

**A badge** – the blue **A** is the same for the sound: the sound proxy, a WAV file for smooth scrubbing, is ready. It fills up while it is made, and **A!** means it failed. The picture proxy works without it.

### The right-click menu

Right-click a video in the Media panel, or a clip on the timeline.

**Media Source** – chooses which file plays (Media panel only):

- **Auto** plays the original when it is there, and a linked file when it is not. The default.
- **Original** always plays the imported file.
- **Linked Proxy** plays a proxy file that came with a [Premiere project](./Media-Import.md#a-premiere-project) or that you linked yourself. It keeps the size of the original in the composition. When you reopen the project, the editor uses your selected proxy if the browser can still read it. Otherwise it tries the original.
- **Link proxy file…** picks such a file from your disk: an MP4, MOV, M4V, MKV or WebM.
- **Use MS Proxies** is the same switch as the **Proxy** button.

A video that plays a linked proxy gets no proxy of its own: the editor does not make a copy of a copy.

**Regenerate → Proxy** – makes this one proxy now, even with **Proxy** off. When the proxy is ready, the entry reads **Proxy (ready)** and makes it again from scratch, scene cuts included. While it runs, the same entry reads **Stop Proxy Generation** with the percentage. It is greyed out while the scene cuts of the same video are being scanned.

**Regenerate → WAV Audio Proxy** – makes only the sound proxy again. Useful when scrub sound is missing or broken.

## How a proxy looks

A proxy keeps every frame of the original up to 30 frames per second: a 25 fps video keeps 25, a 60 fps video gets 30. It is at most 1280 pixels wide, so a UHD clip (3840 × 2160) becomes 1280 × 720. The pictures are JPEG at a quality you rarely notice while you edit, and are never part of the export.

## Scene cuts

When the editor makes a proxy, it also finds the hard cuts in the video: the frames where one shot ends and the next begins. Each cut is a thin dashed black line on the clip in the timeline, exactly on the first frame of the new shot. This also works for 50 and 60 fps footage, although the proxy itself has only 30 frames per second.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Analysis tab in Properties after the scan of a film with eight shots: the Cuts action reads 7, and the Analysis map shows 8 scenes and 7 cuts](assets/media/proxy-scene-cuts.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 625" aria-hidden="true" focusable="false">
<defs><marker id="proxy-scene-cuts-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M502 97 L418 97" marker-end="url(#proxy-scene-cuts-arrow)" />
<circle class="docs-shot-number" cx="502" cy="97" r="18" /><text x="502" y="97" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Cuts: the scan found the seven cuts of the film.</figcaption>
</figure>

**Cut line** – one dashed line per cut, drawn only inside the part of the source the clip uses. The lines get thinner when you zoom out, so they never hide the thumbnails. They move with the clip when you trim it, and also show on a reversed clip. Sound clips get none.

**Cuts** – in the **Analysis** tab of the Properties panel. It shows how many cuts the whole source has, or the progress while it scans. Its button reads **Analyze**, **Reanalyze**, **Retry** or **Cancel**, depending on the state. **Analyze all** runs it together with the other analyses.

**Regenerate → Scene Cuts** – right-click a video or a clip. It scans the source for cuts without touching the proxy. The entry shows how many cuts it found, for example "Scene Cuts (7 found)", or "(error)" after a failed scan. While it scans, it reads **Stop Scene Cuts** with the percentage. It is greyed out while a proxy of the same video is being made.

A short flash that returns to the same picture is not a cut. The scan looks for hard cuts, so dissolves and fades are usually not marked. The lines only mark the cuts; to split the clip there, use the [cut tools](./Timeline-Tools.md#cut-split-and-remove) yourself.

## Limits

- Proxies need an open project. Without one, the editor says "Proxies are stored with the project. Create or open a project first."
- One proxy is made at a time. The others wait in line. While one is being made, **Regenerate → Proxy** on another video does nothing; start it again when the first is done.
- A proxy counts as ready when at least 98 out of 100 of its frames are there. A missing frame shows the original instead.
- A proxy that failed (**P!**) is not tried again by itself. Start it again from **Regenerate → Proxy**.
- **Link proxy file…** needs Chrome or Edge; other browsers cannot open the file picker.
- Without a hardware video decoder for the video (often on Linux), proxies and the cut scan decode on the processor. That takes longer. On Linux a banner says so: "No hardware video decoder for this video in this browser on Linux."
- The sound proxy is a bonus. When it fails, the picture proxy still works and you hear the original.
- When you change or replace a source file, its old scene cuts no longer count. The next proxy, or **Regenerate → Scene Cuts**, scans it again.

## Technical details

Proxies live next to the project, in `<Project> Media/.masterselects-cache/Proxy/<file hash>/` as packed JPEG frames with an index, and the sound in `.masterselects-cache/Audio Proxies/<file hash>.wav` (older projects: `Proxy/` and `Audio Proxies/` at the top of the project folder). Separate imports over 8 MiB get separate proxies, even when both takes start with the same black frames or silence. When you reopen an older project, you may need to regenerate proxies that only identified the start of a file. How generation, storage, the frame cache, scrub audio and the scene-cut detector work: [Proxies: inside](./Proxy-Internals.md).
