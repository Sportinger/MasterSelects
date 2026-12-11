[Back to Export](./Export.md)

# Formats

Which file for which purpose. The **α** in the lists marks what can keep a transparent background.

<figure class="docs-shot">

![Six purposes with their file: web mp4, editing mov, stage HAP mov, loop gif, still png, sound wav.](./assets/export/formats.svg)

<figcaption>Start with the purpose, not with the codec.</figcaption>
</figure>

## Video

| Container | Method | Good for |
|---|---|---|
| **.mp4** | WebCodecs | web, phone, sending to friends |
| **.webm** | WebCodecs | websites; VP9 or AV1 |
| **.mov** | FFmpeg | ProRes, DNxHR, Motion JPEG, UT Video: more editing, colour work |
| **.mov** | HAP GPU | media servers, VJ software: HAP, HAP Alpha, HAP Q |
| **.mov** | DXV GPU | Resolume: [DXV](./DXV.md) 3, with or without alpha; not yet checked in Resolume |
| **.mkv**, **.avi** | FFmpeg | lossless archive: FFV1, UT Video; or Motion JPEG |
| **.mxf** | FFmpeg | broadcast: DNxHR |
| **.gif** | either | short loops without sound |

**Which codec in an MP4?** H.264 plays everywhere. H.265 and AV1 make smaller files, but not every device plays them. A codec your browser cannot write is grey.

## Transparent video

Three common ways to keep the background empty:

| I need it for… | Choose |
|---|---|
| editing | **.mov**, FFmpeg, ProRes 4444, **Alpha Channel** |
| a media server | **.mov**, HAP GPU, **HAP Alpha** |
| my own player or game engine | **.mp4** with **Stacked Alpha** |

<figure class="docs-shot">

![A frame twice as high: the picture on top, its transparency in black and white below.](./assets/export/stacked-alpha.svg)

<figcaption>Stacked Alpha: picture on top, transparency below. White is solid, black is empty.</figcaption>
</figure>

A normal player shows a Stacked Alpha file as two pictures. Your player has to put them together.

## Animated GIF

A GIF has at most 256 colours and no sound. Keep it short and small.

- **Fewer colours** make a smaller file. **Palette:** one for the whole GIF, or a new one for each frame.
- **Loop:** forever, once or a number of times.
- **Transparent:** a pixel is either visible or not; there are no soft edges. **Alpha Threshold** decides where that line is.
- **FFmpeg** gives smoother colour with **Dither** and handles longer GIFs than the browser.

## Pictures

| I want… | Choose |
|---|---|
| this frame | **.png**, **.jpg**, **.webp** or **.bmp** with **Current frame** |
| every frame as its own file | **Image sequence**; you choose a folder, or get a ZIP |
| this frame, quickly | right-click a clip, **Export Current Frame** (JPG, black background) |

Choose PNG or WebP to keep transparency.

## Sound only

Choose **.wav** for full quality or **.mp3** for a small file. A third choice, **.aac** or **.ogg** depending on your browser, is grey when the browser cannot write it.

## To another editor

**.fcpxml** hands your cut to another editing program. It holds the cuts and the sound positions, not the media.

Text clips and compositions are left out, and all video tracks become one.

## Technical details

[Export internals](./Export-Internals.md#output-codec-support)
