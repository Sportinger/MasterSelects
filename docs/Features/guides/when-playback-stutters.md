# When playback stutters

Make the preview play smoothly again in a few clicks. None of these steps lowers the quality of your export; switch bypassed effects back on before you export.

Playback stutters when the computer cannot draw each picture in time: big camera files, H.265 video, many layers or heavy effects. Try the steps in order and stop when it plays smoothly.

## 1. Lower the preview resolution

Under the picture, at the left of the Preview's button row, click **Full** (the **Preview quality** menu) and choose **Half** or **Quarter**. The preview gets softer and much lighter to draw. Your export keeps its full size.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Preview panel with the quality choice under the picture set to Half](../assets/help/stutter-quality.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 462" aria-hidden="true" focusable="false">
<defs><marker id="stutter-quality-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M97 305 L97 389" marker-end="url(#stutter-quality-arrow)" />
<circle class="docs-shot-number" cx="97" cy="305" r="18" /><text x="97" y="305" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Preview quality: Half draws a quarter of the pixels; the export keeps its full size.</figcaption>
</figure>

The same choice is in **Edit → Settings... → General**, under **Preview Resolution**.

## 2. Make proxies for big camera files

A proxy is a small copy of a video that the editor plays instead of the original. Click **Proxy** in the timeline toolbar. The editor makes a proxy for each video, one after another; the **P badge** next to a video in the Media panel list fills up while it works.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Media panel while proxies are made: the first video has a finished green P, the second a P badge filling up, and the Proxy button in the timeline toolbar below reads Generating 2/3](../assets/media/proxy-generating.webp)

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

This helps most with 4K and H.265 footage. The export always uses the originals. Details: [Proxies](../Proxy-System.md).

## 3. Switch heavy effects off while you edit

Select the clip and open its effects in Properties. Click the checkmark in an effect's header (**Bypass effect**). The effect keeps its settings and stops drawing. Click it again before you export.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Effects tab in Properties with a Gaussian Blur card whose header checkmark is switched off: the card is dimmed and the icon is a dashed circle](../assets/help/stutter-bypass.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 473" aria-hidden="true" focusable="false">
<defs><marker id="stutter-bypass-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M378 421 L462 421" marker-end="url(#stutter-bypass-arrow)" />
<circle class="docs-shot-number" cx="378" cy="421" r="18" /><text x="378" y="421" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Bypass effect: the effect stops drawing and keeps all its settings.</figcaption>
</figure>

## 4. Use the strong graphics card

A laptop with two graphics chips can run the editor on the weaker one. Open **Edit → Settings... → General** and check that **GPU Power Preference** reads **High Performance (Discrete GPU)**, the default. If you change it, reload the page afterwards.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The General settings scrolled to Performance, with GPU Power Preference set to High Performance (Discrete GPU) and the hint Requires page reload to take effect](../assets/help/stutter-gpu-preference.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 1144" aria-hidden="true" focusable="false">
<defs><marker id="stutter-gpu-preference-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M156 159 L240 159" marker-end="url(#stutter-gpu-preference-arrow)" />
<circle class="docs-shot-number" cx="156" cy="159" r="18" /><text x="156" y="159" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — GPU Power Preference: the choice takes effect after a reload.</figcaption>
</figure>

| I want to… | Do this |
|---|---|
| play 4K smoothly | choose **Half** in the Preview's quality menu |
| edit camera files without waiting | switch **Proxy** on |
| keep an effect but see the cut | **Bypass effect** in its header |
| scrub back and forth faster | raise **RAM budget** in **Edit → Settings... → General**, group **Performance — Timeline RAM cache** |
| use the strong graphics card | **GPU Power Preference** → **High Performance (Discrete GPU)**, then reload |
| play H.265 on Linux | see [H.265 is slow](../Troubleshooting.md#h265-is-slow) |

Go deeper: [Play, scrub and step](../Preview-Playback.md) · [Proxies](../Proxy-System.md) · [Using effects](../Effects.md) · [Troubleshooting](../Troubleshooting.md)
