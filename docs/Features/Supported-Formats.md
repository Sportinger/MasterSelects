# Supported formats

Which files you can bring in, which of them play, and what you can export. To bring files in, see [Import media](./guides/import-media.md).

<!-- picture pending: kind=editor-shot; shows=the Media panel in Classic view with an H.264 MP4, an H.265 MOV, a ProRes 4444 MOV and a HAP MOV, the Codec column visible; callouts=1 Codec, 2 ProRes 4444; state=a project with these four test files imported in Chrome on Windows, Classic list view, columns Codec and Resolution shown; caption=1 — Codec: what is inside the file. 2 — ProRes 4444: plays with its transparency. -->

The ending of a file says little. An `.mov` or `.mp4` is a container: what counts is the codec inside it. The **Codec** column of the Media panel's list view shows it.

## Video

| Codec | Plays | Export |
|---|---|---|
| H.264 | in every browser (8-bit) | `.mp4` |
| H.265 (HEVC) | everywhere, in `.mp4` and `.mov` | `.mp4`, where the browser can write it |
| VP8, VP9, AV1 | where the browser can play them | VP9, AV1: `.webm`, `.mp4` |
| ProRes 422 (Proxy, LT, HQ), 4444, 4444 XQ | checked in Chrome and Edge; Firefox and Safari not checked | `.mov` |
| HAP, HAP Alpha, HAP Q, HAP Q Alpha | everywhere, in `.mov` | `.mov` (not HAP Q Alpha) |
| [DXV](./DXV.md) 3 and 2 | everywhere, in `.mov` | `.mov` (DXV 3) |
| DNxHD, DNxHR | no | DNxHR: `.mov`, `.mxf` |
| Motion JPEG, Ut Video | no | `.mov`, `.mkv`, `.avi` |
| FFV1 | no | `.mkv`, `.avi` |
| ProRes RAW | no | no |

**H.265** plays through the browser when it can. Otherwise MasterSelects decodes it itself, which takes more computer power. On Linux a short notice says so the first time MasterSelects has to decode H.265 itself.

**ProRes 4444** and HAP Alpha keep their transparency.

**MKV, AVI, WMV and FLV** come in like any video, but they play only when your browser can play them by itself. For a file that does not play, convert it to H.264 in an `.mp4`, or to ProRes.

**MXF** files do not play yet on masterselects.com. An `.mxf` comes in as a data file, not as a playable clip.

Which file to export for which purpose: [Export formats](./Export-Formats.md).

## Sound

You can bring in WAV, MP3, M4A, AAC, FLAC, OGG, Opus, AIFF and WMA, and the sound inside your videos. When the browser cannot read a sound itself, as with WMA, ALAC or AC-3, MasterSelects converts it once in the background.

Inside an exported video the sound goes along in the codec its container allows: AAC in `.mp4` (Opus where the browser cannot write AAC) and `.mov`, Opus in `.webm`, FLAC in `.mkv`, uncompressed PCM in `.avi`, `.mxf`, HAP and DXV. Sound alone: [Export formats](./Export-Formats.md#sound-only).

## Pictures

PNG, JPG, WebP, GIF, BMP, SVG and Canon RAW (`.cr2`) come in everywhere: [Bring files in](./Media-Import.md#photos-from-a-canon-camera). AVIF, HEIC and TIFF come in when your browser can read them. HEIC photos from an iPhone that read **Cannot decode**: convert them to JPG or PNG.

Pictures, image sequences and GIFs to export: [Export formats](./Export-Formats.md#pictures).

## Other files

3D models, Gaussian splats, Lottie and Rive animations, Premiere projects and tables come in too. Any other file is kept as data. The full list of file endings: [Bring files in](./Media-Import.md#what-you-can-open).

## Limits

- What VP8, VP9 and AV1 play depends on your browser and computer. H.264 with 10 bit or 4:2:2 colour may not play.
- Which video codecs you can export depends on your browser, the size and the frame rate. A codec your browser cannot write is grey and reads **(not supported)**.
- DXV is read up to 16384 × 16384 pixels.
- Sounds the browser cannot read are converted up to 512 MB per file.
- Numbered picture sequences come in as single pictures, not as one clip.

## Technical details

[H.265 decoding](./HEVC-Decoding.md) · [ProRes in the browser](./ProRes-Browser-Decode.md) · [MXF in the browser](./MXF-Browser-Decode.md) · [DXV](./DXV.md) · [Media import: inside](./Media-Import-Internals.md)
