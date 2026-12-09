[Back to Bring files in](./Media-Import.md)

# DXV video

DXV is the video codec of the Resolume media server software. MasterSelects opens DXV movies (`.mov`) like any other clip: they show in the Media panel, play on the timeline and in the Source Monitor, and go into every export. It also writes DXV for Resolume.

## Open a DXV file

Drop the `.mov` into the Media panel or onto the timeline. The list shows the codec as **DXV 3** (or **DXV 2** for older files). All four DXV 3 kinds open:

| Kind in Resolume | Picture |
|---|---|
| Normal Quality | colour |
| Normal Quality, with alpha | colour and transparency |
| High Quality | finer colour |
| High Quality, with alpha | finer colour and transparency |

Older DXV 2 files (with or without alpha) open too.

**Tip:** DXV frames are made for the graphics card. Your browser decodes them there when it can, so even large files play smoothly.

## Export a DXV file

1. Open the **Export** panel.
2. Set **Method** to **DXV GPU**. The codec reads **DXV 3 Normal Quality**, the container **.mov**.
3. Click **Export**.

The files are checked against FFmpeg, which reads them exactly; a check in Resolume itself is still to come. Sound goes in as uncompressed PCM when **Audio** is on.

## Limits

- The browser needs no plug-in and no FFmpeg; Resolume itself is not needed either.
- Without a graphics card that reads compressed textures (most phones and tablets), the processor decodes the frames. That works everywhere, but 4K plays slower.
- Transparent DXV clips are shown with their transparency over the tracks below.
- Export writes Normal Quality without transparency. For a transparent clip in a media server, export **HAP Alpha** with **HAP GPU**.
- DXV pictures are stored in 16-pixel steps. A size that is not a multiple of 16 gets a thin black border in the stored picture, which players cut off again.
- A DXV picture needs at least 5 rows; a smaller export stops with a message.

## Technical details

- **Codec core:** `src/services/dxv/core/` reads DXV frames without any editor import: `parseDxvFrame` rebuilds the BC texture data (DXT1 → BC1, DXT5 → BC3 with premultiplied colour, YCG6 → BC4 luma plus BC5 Co/Cg at half size, YG10 → BC5 luma/alpha plus BC5 Co/Cg), `decodeDxvFrame` turns it into RGBA, `DxvGpuDecoder` draws it with WebGPU. Most of it is ported from FFmpeg (`libavcodec/dxv.c`, `lzf.c`, `texturedsp.c`); those files keep FFmpeg's license (LGPL-2.1-or-later, the block decoder MIT), see `THIRD_PARTY_NOTICES.md`.
- **Exactness:** DXT1 and DXT5 frames decode to exactly the RGBA of `ffmpeg -c:v dxv … -pix_fmt rgba`; YCG6 and YG10 decode to exactly FFmpeg's `yuv420p` / `yuva420p` planes. FFmpeg cannot turn those planes into RGB; MasterSelects uses full-range YCoCg (R = Y + Co − Cg, G = Y + Cg, B = Y − Co − Cg) with 9-3-3-1 chroma upsampling, the same on CPU and GPU. DXT5 colour is stored premultiplied and comes out straight, as in FFmpeg.
- **Frame size:** the texture covers the width rounded up to 16 pixels and the height rounded up to 4, as Resolume writes it (FFmpeg reads it so since commit `7587e1224a`; FFmpeg 8.0.1 still misreads widths that are not a multiple of 16).
- **GPU and CPU pictures:** the CPU decode matches FFmpeg exactly. The GPU path lets the graphics card expand the BC blocks, which rounds the in-between colours its own way: up to 3 of 255 levels off (measured on AMD RDNA 3, mean under 0.01), invisible but not bit-exact.
- **Which path ran:** the statistics overlay (full mode) shows **HW Accel** `webgpu-bc` or `cpu-worker` and, on the CPU, **CPU because** with the reason (also "switched off" when `flags.dxvGpuDecode` is false). The provider debug info (`getStats` → `webCodecs`) carries `gpuFrameCount`, `cpuFrameCount` and `fallbackReason`, and the `DxvFrameProvider` log names the path once per file.
- **Playback:** the `dxv` codec provider (`src/services/mediaRuntime/dxv/DxvFrameProvider.ts`) reads samples through the shared texture-codec demux (`TexturePacketSource`, also used by HAP) and decodes in `src/workers/dxvDecodeWorker.ts`. With WebGPU and `texture-compression-bc` the worker uploads the BC blocks as compressed textures, draws into an OffscreenCanvas and returns a GPU-backed `VideoFrame`; otherwise it decodes to RGBA on the CPU. The first GPU frame is read back and compared with the CPU decode; if they differ (some Linux drivers composite nothing), the worker stays on the CPU and logs the reason (`DxvFrameProvider` warning, `gpuFallbackReason` in the provider debug info). Flag: `flags.dxvGpuDecode`.
- **Export:** `DxvDxt1Encoder` (`src/services/dxv/core/encoder.ts`) pads BC1 blocks to the 16 × 16 grid with zero (black) blocks and packs them with `DxvDxt1Packer`, a port of FFmpeg's `dxvenc.c` with the 2025 combo hash table; frames from the same blocks are byte-identical to FFmpeg's. The editor gets the blocks from HAP's `HapGpuBlockEncoder` (CPU fallback `encodeTextureCpu`), packs on `DxvEncodeWorkerPool` workers and writes `DXD3` with compressor name "DXV 3" through `HapMovWriter`. The run itself is `textureExportRunner.ts`, shared with HAP.
- **Tests:** `tests/unit/dxvExport.test.ts` (padding, round trip off the 16-pixel grid, QuickTime sample description) and `tests/unit/dxvCodec.test.ts` (block arithmetic, packing, LZF, YCoCg, damaged data); `tools/dxv-probe/dxvProbe.ts` checks real files against FFmpeg (FFmpeg's FATE samples in `fate-suite.ffmpeg.org/dxv/` and files made with `ffmpeg -c:v dxv`), kept outside the repository. `--write <dir>` writes test movies the way the export does and checks them with ffprobe and FFmpeg.
