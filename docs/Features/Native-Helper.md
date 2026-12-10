# Native Helper

The Native Helper is a small free program that runs on your own computer next to the browser. It does the few things a web page cannot do by itself: download videos from websites, save projects in Firefox and run some AI tools on your own graphics card.

**You need it for:**

- [downloading videos](./Download-Panel.md) from YouTube, TikTok, Instagram, X, Vimeo and other sites;
- saving [projects](./Project-Persistence.md) to a folder on your disk in Firefox or Safari, which cannot write to folders on their own;
- MatAnyone2 cutouts and [MuScriptor](./MuScriptor.md) music-to-MIDI on your own computer;
- sending a live stream from **Go Live** to Twitch or another RTMP server through your own computer (**Local helper**; Go Live can also send it through the **Cloud**; see [Go Live streaming](./Go-Live.md)).

Everything else in MasterSelects works without it.

1. Open **Edit → Settings...** and choose **Native Helper**.
2. Click **Open releases** and download the helper for your system.
3. Install and start it, then click **Check connection**. The status turns to **Connected**.

**Tip:** on Windows, right-click the helper's icon in the system tray and tick **Start with Windows**. Then you set it up once and forget it.

## Install it

**Windows** – download the newest MSI and run it. It brings yt-dlp, the download tool, along, so you need nothing else for video downloads; sound-only MP3 downloads also need FFmpeg. The helper then waits in the system tray. It looks for a newer version by itself a few seconds after it starts.

**macOS** – download the current build for your Mac (Apple chip or Intel), unpack it and start the `masterselects-helper` program. Keep it running while you use MasterSelects. Downloads need `yt-dlp` installed (for example `brew install yt-dlp`), or placed next to the helper.

**Linux** – download the current build, unpack it and start the `masterselects-helper` program. Keep it running while you use MasterSelects. Downloads need `yt-dlp` installed, or placed next to the helper.

Short steps are also under **How to install on …** at the bottom of the settings page.

## Options

All of them are in **Edit → Settings... → Native Helper**.

<!-- picture pending: kind=editor-shot; shows=the Settings dialog on the Native Helper page with the helper connected: Enable Native Helper on, WebSocket Port 9876, status "Connected  -  v0.3.17", the Session pills (Up to date, Downloads ready, Projects ready, MatAnyone2 ready or MatAnyone2 N/A), Open releases and Check connection; callouts=1 Enable Native Helper, 2 WebSocket Port, 3 Status, 4 Check connection; state=Native Helper running on the same computer, Edit → Settings... open on the Native Helper page; caption=1 — Enable Native Helper: lets the editor connect. 2 — WebSocket Port: where the helper listens. 3 — Status: connected, with the helper's version. 4 — Check connection: looks for it again. -->

**Enable Native Helper** – lets the editor look for the helper and connect to it. Turn it off when you never use it. On or off, default on.

**WebSocket Port** – the number the helper listens on. Change it only when you started the helper with another port. Use a number from 1024 to 65535; default 9876.

**Status** – **Connected** with the helper's version, **Not running** when the editor cannot find it, or **Disabled** when the switch is off.

**Session** – once connected, small labels show what works: **Up to date** or **Update available**, **Downloads ready** or **yt-dlp missing**, **Projects ready**, and whether MatAnyone2 is installed. Without a connection the same place shows the newest published version.

**Open releases** – opens the download page of the helper.

**Check connection** – looks for the helper again. When the connection drops, the editor tries again on its own every few seconds. A helper you start after opening the editor is found with **Check connection**.

## When it does not connect

- Make sure the helper is running, and only once.
- Click **Check connection**.
- Check that **WebSocket Port** matches the helper's port.
- Still nothing: restart the helper. On Windows, start it with `--console` to see what it says.

**Downloads fail:** the label reads **yt-dlp missing**? Reinstall the Windows MSI, or install `yt-dlp` on macOS and Linux. When YouTube asks you to sign in, close Chrome completely and try again: the helper then borrows your Chrome login.

## Limits

- The helper must run on the same computer as the browser. A phone or tablet cannot use it.
- It only talks to MasterSelects on your own computer.
- MatAnyone2 needs an NVIDIA graphics card with CUDA.
- The helper connects to the internet only for what you ask: downloads, YouTube search, the AI models it installs, your live stream and, on Windows, the update check.

## Technical details

The helper is a Rust program that listens on `127.0.0.1`, WebSocket on port 9876 and HTTP on 9877. Commands, security rules, command-line options and source layout: [Native Helper internals](./Native-Helper-Internals.md).
