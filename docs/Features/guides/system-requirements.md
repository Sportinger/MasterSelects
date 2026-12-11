# System requirements and browsers

Check in two minutes whether your computer, tablet or phone runs MasterSelects, and what to change if it does not.

MasterSelects runs in the browser. Nothing is installed. The preview and the export need **WebGPU**, the browser's way to use the graphics card. Everything else follows from that.

## 1. Open the editor in a current Chrome or Edge

On Windows, macOS and Linux, a current Chrome or Edge is the safe choice. Open **masterselects.com** and start a project.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Preview panel in Chrome showing a clip of a dancer: the browser draws the picture with WebGPU](../assets/help/requirements-ready.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 462" aria-hidden="true" focusable="false">
<defs><marker id="requirements-ready-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M205 187 L289 187" marker-end="url(#requirements-ready-arrow)" />
<circle class="docs-shot-number" cx="205" cy="187" r="18" /><text x="205" y="187" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Preview: your clip shows, so the browser has everything it needs.</figcaption>
</figure>

Does your clip appear in the **Preview**? Then you are ready.

## 2. When the Preview says "This browser has no WebGPU"

The Preview shows **This browser has no WebGPU** and the menu bar reads **No WebGPU**. Reloading or a new driver does not help. The notice names the one step that does:

- **Safari on a Mac** – Safari offers WebGPU from macOS 26 on. On an older macOS, use a current Chrome or Edge.
- **A browser inside an app** (Instagram, Telegram, WhatsApp …) – open the page in your normal browser.
- **Firefox and other browsers** – use a current Chrome or Edge. When Firefox offers WebGPU, the editor runs in it.
- **An older Chrome or Edge** – update it.

**Copy link** copies the address, so you can paste it into the other browser. On iPhone and iPad there is no **Copy link**: see step 3.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Preview with the notice This browser has no WebGPU, its advice to open the page in a current Chrome or Edge, and the Copy link button](../assets/help/requirements-no-webgpu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 606" aria-hidden="true" focusable="false">
<defs><marker id="requirements-no-webgpu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M61 261 L145 261" marker-end="url(#requirements-no-webgpu-arrow)" />
<circle class="docs-shot-number" cx="61" cy="261" r="18" /><text x="61" y="261" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M515 410 L431 410" marker-end="url(#requirements-no-webgpu-arrow)" />
<circle class="docs-shot-number" cx="515" cy="410" r="18" /><text x="515" y="410" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — This browser has no WebGPU: the advice names the browser or update that helps. 2 — Copy link: the address for the other browser.</figcaption>
</figure>

Projects and the timeline still open, so you can save and move your work.

## 3. On a tablet or phone

**iPhone and iPad** – every browser there uses Safari's engine, so another browser app does not help. WebGPU comes with iOS 26 and iPadOS 26: update the system, then open the page again.

**Android** – open **masterselects.com** in Chrome. Testers can also use the [Android app](../Android-App.md).

A tablet gets the full editor with **Preview** and **Timeline**; a phone gets the [phone editor](../Phone-Editor.md).

<!-- picture pending: kind=editor-shot; shows=the full editor on an iPad in landscape with the timeline and the Preview; callouts=1 Preview, 2 Timeline; state=iPad with iPadOS 26, a project open; caption=1 — Preview and 2 — Timeline: on a tablet you work in the same editor as on a computer. -->

Projects on iPhone and iPad live in the browser. Keep a copy with **Keep safe**, see [Projects and saving](../Project-Persistence.md).

## 4. On Linux

Use a current Chrome or Edge. If WebGPU does not start, the editor shows **WebGPU unavailable on Linux** with a hint: turn on Vulkan at `chrome://flags/#enable-vulkan`, then restart Chrome.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The banner WebGPU unavailable on Linux with the hint to enable Vulkan at chrome://flags and its close button](../assets/help/requirements-linux-banner.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 134" aria-hidden="true" focusable="false">
<defs><marker id="requirements-linux-banner-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M133 112 L133 28" marker-end="url(#requirements-linux-banner-arrow)" />
<circle class="docs-shot-number" cx="133" cy="112" r="18" /><text x="133" y="112" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — WebGPU unavailable on Linux: the banner shows only when WebGPU fails to start.</figcaption>
</figure>

H.265 videos play on Linux too, but more slowly: see [Troubleshooting](../Troubleshooting.md#h265-is-slow).

| I want to… | Do this |
|---|---|
| know if my browser works | open the editor and look at the Preview |
| use Safari on a Mac | update to macOS 26, or use Chrome or Edge |
| edit on an iPad | update to iPadOS 26 |
| use a link from Instagram | open it in your normal browser |
| fix WebGPU on Linux | turn on Vulkan in `chrome://flags` |
| save projects to a folder in Firefox or Safari | keep the [Native Helper](../Native-Helper.md) running on this computer |

Go deeper: [Troubleshooting](../Troubleshooting.md) · [Phone editor](../Phone-Editor.md) · [Native Helper](../Native-Helper.md) · [Projects and saving](../Project-Persistence.md)
