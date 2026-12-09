# Third-Party Notices

MasterSelects includes the following third-party software. Each component
remains available under its own license terms.

## SAM 2.1 Tiny video segmentation (optional download)

- Original model: <https://github.com/facebookresearch/sam2>
- Copyright: Meta Platforms, Inc. and affiliates
- ONNX conversion: <https://huggingface.co/square-zero-labs/sam2.1-tiny-video-onnx>
- Conversion revision: `3b2984dd865f6e9d2cc6aed0be6a5a5c2eb352ce`
- License: Apache-2.0; original license: <https://github.com/facebookresearch/sam2/blob/main/LICENSE>
- Five model files are downloaded on demand from Hugging Face and verified by
  SHA-256. They are not hosted by MasterSelects. The conversion's learned
  preprocessing and temporal constants are included in
  `src/services/roto/sam21Constants.json`; the editor's AGPL license does not
  replace their Apache-2.0 terms.

## JIT-MPE piano note detection (bundled)

- Project: <https://github.com/Frieve-A/jit-mpe>
- Revision: `08bbd5acbb223962895f847a86c2d47a36179896` (system S, seed 1)
- Copyright: (c) 2026 Yoshiyuki Kobayashi (Frieve-A)
- License: MIT
- License text: <https://github.com/Frieve-A/jit-mpe/blob/08bbd5acbb223962895f847a86c2d47a36179896/LICENSE>
- Bundled: `src/services/livePitch/model/jit-mpe-s1.onnx` (the model's
  streaming step converted to ONNX with `scripts/export_jit_mpe_onnx.py`) and
  `src/services/livePitch/model/jitMpeCalibration.json` (the released
  per-register calibration). The signal front end in
  `src/services/livePitch/dsp/jitMpeFrontend.ts` is a TypeScript port of
  `jit_mpe.frontend`. These parts remain under the MIT terms of the original;
  the copyright and permission notice ships next to the model in
  [src/services/livePitch/model/LICENSE-jit-mpe.txt](src/services/livePitch/model/LICENSE-jit-mpe.txt).

## Retained MasterSelects source notices

This source tree includes material from earlier MasterSelects versions published
under the MIT License. Its copyright and permission notice is retained in
[licenses/MIT-MasterSelects-Legacy.txt](licenses/MIT-MasterSelects-Legacy.txt).
The AGPL license of the current combined editor does not revoke those earlier
permissions or replace licenses applicable to independently identified material.

## Dependency and bundled-component notices

The dependency attribution inventory is available in
[dependency attributions](docs/completed/misc/FOSSA-Attribution.html). Bundled Brush and OpenCV
components have their own notices in [public/wasm/brush/LICENSE](public/wasm/brush/LICENSE)
and [public/wasm/opencv/LICENSE](public/wasm/opencv/LICENSE). Optional model downloads
may have additional terms, including non-commercial restrictions; the editor's
AGPL license does not relicense those models.

## TurboRes

- Project: <https://github.com/Vanilagy/turbores>
- Version: 1.2.2
- Copyright: 2026-present, Vanilagy and contributors
- License: Mozilla Public License 2.0
- License text: <https://www.mozilla.org/MPL/2.0/>

TurboRes is used as an unmodified npm dependency for browser-local Apple ProRes
decoding. Its source code is available from the project link above.


## FFmpeg libavcodec (MXF decoding)

- Project: <https://ffmpeg.org/> (source: <https://github.com/FFmpeg/FFmpeg>, tag `n7.1.1`)
- Components: `libavcodec` and `libavutil`, compiled to WebAssembly
- License: GNU Lesser General Public License 2.1 or later (`--disable-gpl`, no nonfree parts)
- License text: `public/wasm/libavcodec/LICENSE`
- Build and provenance: `public/wasm/libavcodec/SOURCE.md`, `tools/libavcodec-wasm/`

The decoder is shipped as a separate, replaceable `libavcodec.wasm` file and is loaded only
when DNxHD/DNxHR or MPEG-2 Intra essence from an MXF file is decoded.


## FFmpeg libavcodec (DXV codec, ported source)

- Project: <https://ffmpeg.org/> (source: <https://github.com/FFmpeg/FFmpeg>, tag `n8.0.1`,
  plus the DXV width fix of commit `7587e1224a`)
- Ported files: `libavcodec/dxv.c`, `dxvenc.c`, `lzf.c`, `bytestream.h` and the DXT1, DXT4 and
  RGTC1 parts of `texturedsp.c`, translated to TypeScript in `src/services/dxv/core/`
  (`byteReader.ts`, `decompress.ts`, `frame.ts`, `compress.ts`, `textureBlocks.ts`)
- Copyright: Vittorio Giovara, Paul B Mahol, Emma Worley, Luca Barbato, Baptiste Coudurier,
  Aneesh Dogra; `texturedsp.c`: Benjamin Dobell (Glass Echidna), Matthäus G. Chajdas,
  Vittorio Giovara
- License: GNU Lesser General Public License 2.1 or later; `texturedsp.c` (and so
  `textureBlocks.ts`) under the MIT license quoted in its header
- License text: [licenses/LGPL-2.1.txt](licenses/LGPL-2.1.txt)

These files read and write DXV, the texture video codec of the Resolume media server
software; the name only describes the format. They were written from FFmpeg's open source
code and public descriptions only. Each file names its origin and license in its header.

## Depth Anything V2 Small (optional download)

- Original model: <https://huggingface.co/depth-anything/Depth-Anything-V2-Small>
- ONNX conversion: <https://huggingface.co/onnx-community/depth-anything-v2-small>
- Conversion revision: `4472b7362082ad9968fee890ca0f1e5aca36b93d`
- License declared by the original Small model and ONNX conversion: Apache-2.0
- Original project and license: <https://github.com/DepthAnything/Depth-Anything-V2>
- Weights are downloaded directly from Hugging Face on demand, not bundled or
  hosted by MasterSelects. The fixed FP32 artifact is hash-verified before use.
- Inference uses the existing Apache-2.0 Transformers.js and MIT ONNX Runtime
  dependencies. Runtime assets load from the versioned Transformers.js CDN path.

## VexFlow

- Project: <https://github.com/vexflow/vexflow>
- Version: 5.0.0
- Copyright: Mohit Muthanna Cheppudira and the VexFlow contributors
- License: MIT
- License text: <https://github.com/vexflow/vexflow/blob/master/LICENSE>

VexFlow is used as an unmodified npm dependency to render music notation in
the score editor. Its source code is available from the project link above.

## LibRaw WASM (Canon CR2 image decoding)

- Binding: [@colorhythm/libraw-wasm](https://github.com/colorhythm/libraw-wasm), version 1.1.1; MIT.
- Decoder: [LibRaw](https://www.libraw.org/), dual LGPL-2.1 / CDDL-1.0; used under LGPL-2.1.
- The unmodified npm dependency supplies the WebAssembly decoder and retains
  upstream copyright and license texts. Copies are also provided under
  [licenses/libraw](licenses/libraw/) for distributions of the bundled decoder.
- Corresponding source and build scripts: the binding's linked upstream repository
  and its pinned `LibRaw` submodule. This browser decoder does not upload images.

## Lensfun lens calibration data

- Attribution: Lensfun contributors (original database by Tom Niemann).
- Source: [Canon SLR database, revision bbd4332](https://github.com/lensfun/lensfun/blob/bbd4332a9ec566fd9aa548c9e0d8ced238c56261/data/db/slr-canon.xml).
- License: [CC BY-SA 3.0](licenses/lensfun/COPYING.CC_BY-SA_3.0).
- The full-frame Canon EF 24-105mm f/4L IS USM entry was extracted and converted
  from XML to JSON in `src/effects/distort/lens-correction/canonEf24_105.json`.
  This adapted dataset remains licensed under CC BY-SA 3.0.
- No Lensfun library code is bundled. MasterSelects implements coefficient
  interpolation and GPU correction independently from the published models.

## Intel Open Image Denoise weights and oidn-web (path tracing denoise)

- Denoiser runtime: [oidn-web](https://github.com/pissang/oidn-web), version 0.4.0,
  copyright pissang; MIT. It depends on
  [@petamoriken/float16](https://github.com/petamoriken/float16) (MIT). Both are
  unmodified npm dependencies.
- Network weights: `public/oidn/rt_hdr_alb_nrm.tza` and
  `public/oidn/rt_hdr_alb_nrm_small.tza` from
  [Intel Open Image Denoise weights](https://github.com/RenderKit/oidn-weights),
  copyright Intel Corporation; Apache-2.0. The license text ships next to the
  weights in [public/oidn/LICENSE.txt](public/oidn/LICENSE.txt).
- The weights are served from MasterSelects' own asset path and used unmodified;
  denoising runs locally on the user's GPU.
