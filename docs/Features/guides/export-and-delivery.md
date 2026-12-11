# Export and delivery

You make the right file for where your film goes next: the show PC, a layer with a transparent background, the web, or single pictures.

## 1. Open Export and set the length

Open the **Export** tab on the right. Press **I** where your film starts and **O** where it ends. Open **Range & Summary** and check that it says **In / Out markers**; with **Full timeline**, the export runs as long as the composition.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Export tab with its Range & Summary section open: Range is set to In / Out markers and Timecode reads 0:00.00 to 0:12.00, the span from In to Out](../assets/export/delivery-range.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 823" aria-hidden="true" focusable="false">
<defs><marker id="delivery-range-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M370 720 L286 720" marker-end="url(#delivery-range-arrow)" />
<circle class="docs-shot-number" cx="370" cy="720" r="18" /><text x="370" y="720" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M370 754 L286 754" marker-end="url(#delivery-range-arrow)" />
<circle class="docs-shot-number" cx="370" cy="754" r="18" /><text x="370" y="754" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — In / Out markers: only the part between In and Out is exported. 2 — Timecode: the span that goes into the file.</figcaption>
</figure>

## 2. For the show PC

A media server or VJ software plays smoothest from files its graphics card unpacks.

1. Set **Container** to **.mov** and **Method** to **HAP GPU**.
2. Choose **HAP** under **Codec**, or **HAP Q** for cleaner colour. For Resolume, set **Method** to **DXV GPU** instead (not yet tested in Resolume itself).
3. Press **Export**.

HAP files are large. Copy one to the show PC and play it there before the show.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Export tab set for a media server: Container .mov, Method HAP GPU and Codec HAP](../assets/export/delivery-hap.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 823" aria-hidden="true" focusable="false">
<defs><marker id="delivery-hap-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M291 233 L207 233" marker-end="url(#delivery-hap-arrow)" />
<circle class="docs-shot-number" cx="291" cy="233" r="18" /><text x="291" y="233" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M328 267 L244 267" marker-end="url(#delivery-hap-arrow)" />
<circle class="docs-shot-number" cx="328" cy="267" r="18" /><text x="328" y="267" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M290 361 L206 361" marker-end="url(#delivery-hap-arrow)" />
<circle class="docs-shot-number" cx="290" cy="361" r="18" /><text x="290" y="361" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Container: .mov. 2 — Method: HAP GPU. 3 — Codec: HAP, HAP Alpha or HAP Q.</figcaption>
</figure>

## 3. With a transparent background

For a layer that goes over other pictures, such as a title or a mask, keep the background empty. The choices in short (more in [Transparent video](../Export-Formats.md#transparent-video)):

- **For a media server:** as in step 2, with **HAP Alpha** under **Codec**.
- **For more editing:** **.mov**, **Method** **FFmpeg CPU**, click **Load FFmpeg Runtime**, then **Apple ProRes** under **Codec** and **ProRes 4444** under **Profile**; **Alpha Channel** switches on by itself.
- **For your own player:** **.mp4** with **Stacked Alpha** on: the picture on top, its transparency below.

Keep the tracks below your layer empty, or nothing stays transparent.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Video section of the Export tab with Codec Apple ProRes, Profile ProRes 4444 and Alpha Channel ticked](../assets/export/delivery-prores-alpha.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 807" aria-hidden="true" focusable="false">
<defs><marker id="delivery-prores-alpha-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M356 387 L272 387" marker-end="url(#delivery-prores-alpha-arrow)" />
<circle class="docs-shot-number" cx="356" cy="387" r="18" /><text x="356" y="387" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M23 487 L107 487" marker-end="url(#delivery-prores-alpha-arrow)" />
<circle class="docs-shot-number" cx="23" cy="487" r="18" /><text x="23" y="487" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Profile: ProRes 4444 keeps transparency. 2 — Alpha: Alpha Channel on.</figcaption>
</figure>

## 4. For the web

1. Leave **Container** on **.mp4**.
2. **Bitrate** starts at 15 Mbps; 8 Mbps is enough for a quick look.
3. Press **Export**. The number beside the button tells you how big the file gets.

Keep the browser tab open until the export is done.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Export tab with Container .mp4, the Bitrate slider at 15 Mbps and the Export button showing the expected file size](../assets/export/delivery-web.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 823" aria-hidden="true" focusable="false">
<defs><marker id="delivery-web-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M543 597 L543 513" marker-end="url(#delivery-web-arrow)" />
<circle class="docs-shot-number" cx="543" cy="597" r="18" /><text x="543" y="597" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M295 682 L295 766" marker-end="url(#delivery-web-arrow)" />
<circle class="docs-shot-number" cx="295" cy="682" r="18" /><text x="295" y="682" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Bitrate: quality against file size. 2 — Export: starts it and shows the expected size.</figcaption>
</figure>

## 5. As stills

1. Move the playhead to the frame you want.
2. Set **Container** to **.png**. Under **Image**, set **Mode** to **Current frame**, or **Image sequence** for every frame as its own file.
3. Press **Export**.

PNG keeps transparency. For a quick look, right-click a clip and choose **Export Current Frame** (a JPG without transparency).

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Export tab with Container .png and the Image section with Mode set to Current frame](../assets/export/delivery-still.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 823" aria-hidden="true" focusable="false">
<defs><marker id="delivery-still-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M288 233 L204 233" marker-end="url(#delivery-still-arrow)" />
<circle class="docs-shot-number" cx="288" cy="233" r="18" /><text x="288" y="233" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M355 326 L271 326" marker-end="url(#delivery-still-arrow)" />
<circle class="docs-shot-number" cx="355" cy="326" r="18" /><text x="355" y="326" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Container: .png. 2 — Mode: Current frame or Image sequence.</figcaption>
</figure>

## Change it

| I want to… | Do this |
|---|---|
| play the film from the editor itself on stage | [Stage output](../Stage-Output.md) |
| a looping GIF | **Container** **.gif**: [Formats](../Export-Formats.md#animated-gif) |
| only the sound | **Container** **.wav** or **.mp3** |
| keep my settings for next time | **Save** under **Presets** |
| fix a failed export | [When an export goes wrong](../Export-Problems.md) |

**Go deeper:** [Export](../Export.md) · [Formats](../Export-Formats.md) · [The Export panel](../Export-Panel.md) · [When an export goes wrong](../Export-Problems.md)
