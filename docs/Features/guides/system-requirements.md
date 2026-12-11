# System requirements and browsers

Check in two minutes whether your computer, tablet or phone runs MasterSelects, and what to change if it does not.

MasterSelects runs in the browser. Nothing is installed. The preview and the export need **WebGPU**, the browser's way to use the graphics card. Everything else follows from that.

## 1. Open the editor in a current Chrome or Edge

On Windows, macOS and Linux, a current Chrome or Edge is the safe choice. Open **masterselects.com** and start a project.

<!-- picture pending: kind=editor-shot; shows=the editor in Chrome with a clip playing in the Preview and the status in the menu bar without a warning; callouts=1 Preview; state=desktop Chrome, a short clip on the timeline, playing; caption=1 — Preview: your clip plays, so the browser has everything it needs. -->

Does your clip appear in the **Preview**? Then you are ready.

## 2. When the Preview says "This browser has no WebGPU"

The Preview shows **This browser has no WebGPU** and the menu bar reads **No WebGPU**. Reloading or a new driver does not help. The notice names the one step that does:

- **Safari on a Mac** – Safari offers WebGPU from macOS 26 on. On an older macOS, use a current Chrome or Edge.
- **A browser inside an app** (Instagram, Telegram, WhatsApp …) – open the page in your normal browser.
- **Firefox and other browsers** – use a current Chrome or Edge. When Firefox offers WebGPU, the editor runs in it.
- **An older Chrome or Edge** – update it.

**Copy link** copies the address, so you can paste it into the other browser. On iPhone and iPad there is no **Copy link**: see step 3.

<!-- picture pending: kind=editor-shot; shows=the Preview with the notice This browser has no WebGPU, its advice line and the Copy link button; callouts=1 This browser has no WebGPU, 2 Copy link; state=a browser without WebGPU, for example Safari on macOS 15; caption=1 — This browser has no WebGPU: the advice names the browser or update that helps. 2 — Copy link: the address for the other browser. -->

Projects and the timeline still open, so you can save and move your work.

## 3. On a tablet or phone

**iPhone and iPad** – every browser there uses Safari's engine, so another browser app does not help. WebGPU comes with iOS 26 and iPadOS 26: update the system, then open the page again.

**Android** – open **masterselects.com** in Chrome. Testers can also use the [Android app](../Android-App.md).

A tablet gets the full editor with **Preview** and **Timeline**; a phone gets the [phone editor](../Phone-Editor.md).

<!-- picture pending: kind=editor-shot; shows=the full editor on an iPad in landscape with the timeline and the Preview; callouts=1 Preview, 2 Timeline; state=iPad with iPadOS 26, a project open; caption=1 — Preview and 2 — Timeline: on a tablet you work in the same editor as on a computer. -->

Projects on iPhone and iPad live in the browser. Keep a copy with **Keep safe**, see [Projects and saving](../Project-Persistence.md).

## 4. On Linux

Use a current Chrome or Edge. If WebGPU does not start, the editor shows **WebGPU unavailable on Linux** with a hint: turn on Vulkan at `chrome://flags/#enable-vulkan`, then restart Chrome.

<!-- picture pending: kind=editor-shot; shows=the Linux banner WebGPU unavailable on Linux with the chrome://flags hint and its close button; callouts=1 WebGPU unavailable on Linux; state=Chrome on Linux with Vulkan switched off; caption=1 — WebGPU unavailable on Linux: the banner shows only when WebGPU fails to start. -->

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
