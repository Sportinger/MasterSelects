# Export

Export turns your timeline into a file: a video, a GIF, a picture or a sound.

<figure class="docs-shot">

![The editor with the Export tab open: name summer, container .mp4, bitrate 15 Mbps, the Out marker at 14 seconds on the timeline and the green Export button with about 25 MB](./assets/export/export-main.webp)

<figcaption>① The Export tab. ② Name. ③ Container. ④ Bitrate. ⑤ The Out marker ends the export at 14 seconds. ⑥ Export, with the expected size.</figcaption>
</figure>

## Try it: a video for the web

1. Open the **Export** tab on the right.
2. Give it a **Name**. Leave **.mp4** and everything else as it is.
3. Press the green **Export** button.

Your browser saves the file. Keep the tab open until it is done.

**Black at the end?** The export runs as long as the composition, one minute at first, even when your film is shorter. Press **I** at the start and **O** at the end. **Range & Summary** uses **In / Out markers** from the start. Or make the composition shorter: [Composition settings](./Media-Compositions.md#change-it).

## What you can make

| I want… | Choose |
|---|---|
| a video for the web or a phone | **.mp4** |
| a file for more editing | **.mov** with FFmpeg and ProRes |
| a video for a media server | **.mov** with HAP GPU |
| [a video with a transparent background](./Export-Formats.md#transparent-video) | ProRes 4444, HAP Alpha or Stacked Alpha |
| [a looping GIF](./Export-Formats.md#animated-gif) | **.gif** |
| [one picture, or every frame](./Export-Formats.md#pictures) | **.png** |
| [only the sound](./Export-Formats.md#sound-only) | **.wav** or **.mp3** |
| [my cut in another program](./Export-Formats.md#to-another-editor) | **.fcpxml** |

All of them: [Formats](./Export-Formats.md)

## Good or small?

<figure class="docs-shot docs-compare" data-before="25 Mbps" data-after="1 Mbps">

![The same enlarged hillside from two exports: sharp houses and leaves at 25 Mbps on the left, smeared leaves and a blurred dome at 1 Mbps on the right](./assets/export/bitrate.webp)

<figcaption>The same frame, enlarged. Two seconds weigh 6.2 MB at 25 Mbps and 0.7 MB at 1 Mbps.</figcaption>
</figure>

**Bitrate** decides. The number beside the Export button tells you how big the file gets.

## Find your way

| I want to… | Page |
|---|---|
| know what a control does | [The Export panel](./Export-Panel.md) |
| choose a file type | [Formats](./Export-Formats.md) |
| fix a failed export | [When an export goes wrong](./Export-Problems.md) |
| convert many files at once | [Batch Export](./Export-Panel.md#sometimes-there-is-more) |
| save the project itself | [Projects and saving](./Project-Persistence.md) |

**For developers:** [Export internals](./Export-Internals.md) · [Fast and Precise export: inside](./Export-Decoding-Internals.md)
