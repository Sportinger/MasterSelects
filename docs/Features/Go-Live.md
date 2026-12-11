# Go Live streaming

Stream what your preview shows to Twitch, YouTube or any other streaming service, with the sound of your project and a microphone. Set it up and start it in the **Go Live** panel, read the viewers' messages in **Stream Chat**, and watch how the stream holds up in **Stream Analytics**.

What you need depends on the way you send:

- **RTMP** (Twitch, YouTube and most services): either sign in to MasterSelects, so the stream goes through the MasterSelects cloud relay, or run the [Native Helper](./Native-Helper.md) on your computer. Your browser must also be able to encode H.264 video and AAC sound; if it cannot, the panel says so when you press **Go Live**.
- **WHIP direct**: neither sign-in nor helper. The service must offer a WHIP address.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The Go Live panel before a stream, signed out: Transport RTMP, Relay Auto, the Twitch RTMP address and an empty stream key, the quality and sound settings and the greyed Go Live button; at the right Stream Chat waiting for a platform and channel](assets/live-inputs/go-live-panel.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 795" aria-hidden="true" focusable="false">
<defs><marker id="go-live-panel-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M451 482 L535 482" marker-end="url(#go-live-panel-arrow)" />
<circle class="docs-shot-number" cx="451" cy="482" r="18" /><text x="451" y="482" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M974 125 L974 41" marker-end="url(#go-live-panel-arrow)" />
<circle class="docs-shot-number" cx="974" cy="125" r="18" /><text x="974" y="125" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Go Live: where the stream goes, its quality and sound, and the button that starts and ends it. 2 — Stream Chat: the viewers' messages beside your work.</figcaption>
</figure>

## Try it

1. Open the panel: **View → Panels → Go Live**, or **+** in a tab bar, group **Live**.
2. Leave **Transport** on **RTMP**. **RTMP URL** is set for Twitch; for another service, paste its server address.
3. Paste your **Stream key** from your service's dashboard.
4. Press **Go Live**; it stays greyed out until the address and the key are filled in. After **Starting…** the panel reads **live**, and the menu bar shows **LIVE** with the running time.
5. Press **End Stream** to stop.

**Tip:** test with an unlisted or private stream first, and keep the service's own preview open to see what your viewers get.

## Options

All settings are locked while the stream runs.

### Destination

**Transport** – the way the stream leaves the editor. **RTMP** (the default) works with almost every service. **WHIP direct** sends straight from your browser to services that offer WHIP.

**Relay** – for RTMP only: who passes your stream on to the service.

- **Auto — helper when connected** (the default) – uses the Native Helper if it runs, otherwise the cloud relay.
- **Local helper** – only the Native Helper. While it is not running, the panel says *Native Helper not connected — RTMP needs the helper*, and **Go Live** stays greyed out.
- **Cloud** – only the cloud relay. The panel reminds you: *Streaming via cloud relay (sign-in required)*.

**RTMP URL** – the service's server address, for example `rtmp://live.twitch.tv/app` (the default). Through the cloud relay, `rtmps://` works too, on the standard ports only (1935 for `rtmp://`, 443 for `rtmps://`); through the helper, only `rtmp://`.

**Stream key** – the secret key from your service. **Show** and **Hide** reveal it. The key is kept in this browser, so you type it once; anyone who uses this browser profile can stream to your channel.

**WHIP URL** and **Bearer token** – for WHIP direct: the address and, if the service gives you one, the token.

### Quality

**Resolution** – **720p** or **1080p** (the default). The picture is fitted in with black bars if your composition has another shape.

**Frame rate** – **30 fps** (the default) or **60 fps**.

**Video bitrate (kbps)** – how much data per second the picture gets: 500 to 50,000, default 4,500. Ask your service what it allows; more than your upload can carry makes the stream stutter.

**Audio bitrate (kbps)** – 64 to 320, default 160.

### Audio

**Include master audio** – the sound of your project, as you hear it. Default on.

**Microphone** – adds a microphone. Default on. The browser asks for microphone access at the first **Go Live**; if you refuse, the stream does not start, so switch **Microphone** off when you do not need it. **Microphone device** picks which one; **System default** uses your computer's choice.

Two meters, **Program** and **Microphone**, show the levels that go out.

### Recording and status

**Record locally and import into Media** – also records the stream on this computer. When the stream ends, the recording lands in the Media panel as *Stream Recording* with date and time. Default off.

While live, the panel shows **Uptime**, **Dropped** frames, **Encoder queue**, **Bitrate**, the **Relay queue** and the relay in use, and **REC** while it records. The two queues count frames and bytes waiting to go out; numbers that keep growing mean your computer or your upload cannot keep up. Point at **LIVE** in the menu bar for the bitrate and dropped frames; click it to open Go Live.

If something goes wrong, the panel shows the reason in red; **Dismiss** hides it.

### Stream Chat

**View → Panels → Stream Chat**. Choose the **Platform**, **Twitch** or **YouTube**, and type the **Channel**: the Twitch channel name, or the video ID of the YouTube live stream. The chat of that channel appears in the panel, as on the platform's own page.

### Stream Analytics

**View → Panels → Stream Analytics**, from top to bottom:

- **Live** – while you stream: **Uptime**, **Bitrate**, **Dropped** frames and the **Relay** in use.
- **Twitch** – with a **Twitch channel** typed in and while you are signed in, whether the channel is live, its title, category and viewers, refreshed every 30 seconds. The field shares its channel with Stream Chat and switches Stream Chat to Twitch. This needs Twitch to be set up on the MasterSelects server.
- **Graphs** – the bitrate, the dropped frames per second and the audio levels.
- **Sessions** – your past streams with start, length, transport, average bitrate, drops and **Status**, how the stream ended; point at an error to read it. **Clear log** empties the list. It keeps the last 50.

## Limits

- One stream at a time per browser tab. The cloud relay carries up to three streams per account at once.
- The stream shows what the main preview shows. Changing the open composition changes the stream.
- Through the Native Helper, RTMP is not encrypted. Use the cloud relay with `rtmps://` where your service offers it.
- If your browser cannot encode AAC sound, RTMP does not start; use WHIP direct or another browser.

## Technical details

The stream is encoded in the browser with WebCodecs and sent over RTMP (through the Native Helper or the `/api/stream/rtmp` relay) or WHIP. Helper commands: [Native Helper](./Native-Helper.md). Code: `src/services/liveStream/`, `src/stores/streamStore.ts`, `src/components/panels/go-live/`, `stream-chat/`, `stream-analytics/`.
