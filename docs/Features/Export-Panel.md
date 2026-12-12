[Back to Export](./Export.md)

# The Export panel

Every control, from top to bottom.

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The Export panel from top to bottom: Presets, Output with Name, Container and Method, Video, Audio, the closed Range & Summary and Render Quality sections, and the green Export button with the estimated size](./assets/export/export-panel.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 1674" aria-hidden="true" focusable="false">
<defs><marker id="export-panel-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M74 27 L158 27" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="74" cy="27" r="18" /><text x="74" y="27" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M74 258 L158 258" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="74" cy="258" r="18" /><text x="74" y="258" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M74 546 L158 546" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="74" cy="546" r="18" /><text x="74" y="546" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M74 1048 L158 1048" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="74" cy="1048" r="18" /><text x="74" y="1048" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M74 1406 L158 1406" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="74" cy="1406" r="18" /><text x="74" y="1406" class="docs-shot-number-text">5</text>
<path class="docs-shot-arrow" d="M74 1464 L158 1464" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="74" cy="1464" r="18" /><text x="74" y="1464" class="docs-shot-number-text">6</text>
<path class="docs-shot-arrow" d="M77 1636 L161 1636" marker-end="url(#export-panel-arrow)" />
<circle class="docs-shot-number" cx="77" cy="1636" r="18" /><text x="77" y="1636" class="docs-shot-number-text">7</text>
</svg>
</div>

<figcaption>The Export panel. 1 — Presets. 2 — Output. 3 — Video. 4 — Audio. 5 — Range &amp; Summary. 6 — Render Quality. 7 — Export.</figcaption>
</figure>

## 1. Presets

When the panel is narrow, **Save** and **Update** sit below the preset list so you can read longer names.

Keep settings you need again. **Save** stores the current ones under a name, **Update** overwrites the chosen preset. Presets belong to the project.

## 2. Output

- **Same as composition** takes size and frame rate from the composition you have open. It is on at first.
- **Name** is the file name.
- **Container** is the kind of file: video, image, audio or timeline. See [Formats](./Export-Formats.md).
- **Method** is how a video is made. See [Methods](#methods).
- **Render on** appears while others work on your shared project. One of their computers can do the work: [Working together](./guides/working-together.md#export).

## 3. Video

The switch in the header turns the picture off, for a sound file only. Below it are codec, size, frame rate and, for WebCodecs, bitrate.

- **Bitrate** decides between quality and file size. Particles and fine points need much more than camera footage: in 4K at 60 fps, 60 Mbps or more.
- **VBR** spends more on difficult moments. **CBR** tries to keep the rate steady.
- **Alpha** keeps the background transparent: [Transparent video](./Export-Formats.md#transparent-video).

## 4. Audio

The switch turns the sound off. **Normalize** turns the mix down when it is too loud, so it does not distort. It never makes it louder.

## 5. Range & Summary

**Full timeline** or **In / Out markers**. It also shows length, number of frames and the expected file size.

## 6. Render Quality

It only changes 3D scenes. At first it follows the composition: **Raster** unless the composition is path traced. **Raster** is fast. **Path Traced** looks more real and takes much longer.

| Setting | What it does |
|---|---|
| **Sub-Samples** | smoother edges; with an open camera shutter also motion blur |
| **Samples** | less noise in path tracing |
| **Adaptive** | stops early where the picture is already clean |
| **Time Limit** | the longest time for one frame |
| **AI denoise (OIDN)** | removes the rest of the noise |

More: [Path tracing](./Path-Tracing.md)

## 7. Export

The button shows the expected size. On a phone, swipe it.

While it runs, the preview shows the frame being written.

- **Cancel** throws the run away.
- **Finish File Early** keeps what is done so far as a working file.

If an export cannot start, a red note under the button says why, for example when the browser refuses the save dialog. When neither **Video** nor **Audio** is on, the button stays grey.

## Methods

| Method | Use it for |
|---|---|
| **WebCodecs Fast** | almost everything |
| **HTMLVideo Precise** | a file that Fast cannot handle; slower |
| **FFmpeg CPU** | ProRes, DNxHR and other files for further editing |
| **HAP GPU** | media servers and VJ software |
| **DXV GPU** | Resolume ([DXV](./DXV.md) Normal Quality, with or without alpha; checked against FFmpeg, not yet in Resolume itself) |

FFmpeg loads when you export; **Load FFmpeg Runtime** loads it beforehand. The editor does not react while it encodes.

## Sometimes there is more

- **Batch Export:** drag videos, sounds or images from the Media panel onto the Export panel. They are converted one after another. **All same** gives them the same settings.
- **Storyboard output:** for a timeline with storyboard scenes. **Animatic** shows empty scenes as title cards.
- **Glyph Artifacts:** for a selected clip with a Glyph effect. Saves the characters as text, SVG or a web package.

## Technical details

[Export internals](./Export-Internals.md)
