# Troubleshooting

Find what you see, try the first answer. Your edit is saved in the project; most problems are about the browser, the graphics card or a file, not about your work.

| What you see | Where to look |
|---|---|
| a black Preview with a message | [The Preview stays black](#the-preview-stays-black) |
| part of the picture is missing | [A feature is missing from the picture](#a-feature-is-missing-from-the-picture) |
| grey files, empty clips | [Media is offline](#media-is-offline) |
| H.265 clips play slowly | [H.265 is slow](#h265-is-slow) |
| a banner about Linux and WebGPU | [Linux and the graphics card](#linux-and-the-graphics-card) |
| playback stutters | [When playback stutters](./guides/when-playback-stutters.md) |
| an export stops or fails | [When an export goes wrong](./Export-Problems.md) |
| a project does not open or save | [When a project goes wrong](./Project-Problems.md) |
| "Something went wrong" over the whole page | [The editor stopped](#the-editor-stopped) |

## The Preview stays black

Read the message in the Preview. Each one has its own fix.

**This browser has no WebGPU** – the browser lacks what the Preview needs. The notice names the browser or system update that helps; **Copy link** copies the address for another browser. See [System requirements and browsers](./guides/system-requirements.md).

**WebGPU is not working** – the browser has WebGPU, but the graphics card did not start, and the menu bar reads **✕ WebGPU failed**. The text under the title says why. Click **Reload editor**: it saves your project first and then reloads. If it stays, check that hardware acceleration is on in the browser settings and update the graphics driver.

When the text says the GPU stopped responding, the graphics card worked and then stopped. Click **Reload editor**; if the message comes back, restart the browser. When it says the driver reset the GPU several times in a row, update the driver or remove the effect you added last.

**No message, one clip is black** – its file may be offline: see the next section.

## A feature is missing from the picture

A small notice over the Preview reads **Not supported by this graphics driver** or **Graphics card limit** and lists the features concerned. Only those are missing; the rest of the picture works. Try another browser or update the graphics driver.

## Media is offline

A file is grey and its clips are empty: the browser cannot reach the file any more, for example after you moved or renamed it. Your edit is safe. Point the editor to the file again: [Missing files](./Media-Missing-Files.md).

## H.265 is slow

On Linux, Chrome usually decodes H.265 (HEVC) on the processor, not on the graphics card. A notice names the clip: "H.265 (HEVC) decoding is not available in this browser on Linux." The clip plays, but more slowly, and the export takes longer.

- Make a [proxy](./Proxy-System.md) for the clip, or convert it to H.264.
- Or edit in Chrome on Windows or macOS, which decode H.265 on the graphics card where the card supports it.

On Linux, exporting **to** H.265 is not possible in the browser: [When an export goes wrong](./Export-Problems.md#linux-h265-and-aac).

## Linux and the graphics card

When WebGPU does not start on Linux, a banner reads **WebGPU unavailable on Linux**. Turn on Vulkan at `chrome://flags/#enable-vulkan`, set it to **Enabled** and restart Chrome; also check hardware acceleration and the graphics driver. The banner disappears once WebGPU works. Close it with its × and it stays away.

If Firefox shows **This browser has no WebGPU**, use a current Chrome or Edge.

## The editor stopped

The page shows **Something went wrong** with the error line.

- **Reload** opens your project again from its last save.
- If it fails again, **Open previous version** opens the project as it was one step earlier. Nothing newer is deleted.
- **Copy details** copies the error for a message to the developer (below). It holds no project data.

## Reach the developer

<figure class="docs-shot docs-shot--detail">

<div class="docs-shot-stage">

![The Info menu open with its Help submenu: Chat with dev, Leave note and Write issue](assets/help/help-menu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 610 369" aria-hidden="true" focusable="false">
<defs><marker id="help-menu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M587 241 L503 241" marker-end="url(#help-menu-arrow)" />
<circle class="docs-shot-number" cx="587" cy="241" r="18" /><text x="587" y="241" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M565 285 L481 285" marker-end="url(#help-menu-arrow)" />
<circle class="docs-shot-number" cx="565" cy="285" r="18" /><text x="565" y="285" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M564 333 L480 333" marker-end="url(#help-menu-arrow)" />
<circle class="docs-shot-number" cx="564" cy="333" r="18" /><text x="564" y="333" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>1 — Chat with dev, 2 — Leave note, 3 — Write issue: all under Info → Help.</figcaption>
</figure>

Open **Info → Help** in the menu bar. You do not need to sign in.

**Chat with dev** – write a message, and the developer answers in the same window. When a reply arrives, the menu reads **Info +1**. The conversation stays on this device; **New conversation** starts another one. Up to 2,000 characters per message.

**Leave note** – a one-way message, for an idea or a quick report. Up to 2,000 characters.

**Write issue** – opens the issue form of the MasterSelects project on GitHub. You need a GitHub account.

**Info → Social** leads to the **Discord** and **Reddit** communities.

In the [phone editor](./Phone-Editor.md), the **Help** part of its settings has **Leave a note** and **Report an issue**.

Paste **Copy details** from an error screen into your message, and say which browser and system you use.

## Technical details

- Graphics card and recovery: [GPU engine](./GPU-Engine.md#initialization-failures-and-device-recovery).
- Linux: [Linux / Mesa GPU](./Linux-Mesa-GPU.md).
- H.265 decoding: [H.265 / HEVC decoding](./HEVC-Decoding.md).
- Logs and diagnostics: [Debugging and logging](./Debugging.md).
- A chat without sign-in is deleted 90 days after its last message. The developer side: [Telegram dev chat](./Telegram-Dev-Chat.md).
