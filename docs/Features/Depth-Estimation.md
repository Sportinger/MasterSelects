# AI Depth Map

A depth map is a grey picture of how far things are from the camera: white is near, black is far. The editor estimates it from an ordinary video with an AI model that runs in your browser. Use it to drive effects such as [Slit Scan](./effects/slit-scan.md) or the room depth of [Face Cables](./effects/face-cables.md).

<figure class="docs-shot docs-compare" data-after="Depth map">

![The dancer on the dark stage at 2 s, left as filmed, right the same frame as depth map: the floor white in front and darker toward the back, the dancer light grey, the back wall nearly black](assets/ai/depth-dancer.webp)

<figcaption>Left: original. Right: depth map, Quality Detailed - 518 px. Near is white, far is black.</figcaption>
</figure>

The first time, the model is downloaded, about 99 MB. After that it is stored in the browser. Your video is not uploaded.

## Try it

1. Select a video clip and open **Properties** → **Tracking** → **Depth map**.
2. Click **Download depth model** and wait until it reads **Model ready**.
3. Click **Estimate frame**. The depth picture of the frame under the playhead appears in the panel.
4. Open **Bake depth video**, set **Source start** and **Source end**, and click **Bake to Media**. A grey depth video appears in the **Media** panel.

**Tip:** to look through the whole shot first, click **Live preview** and move the playhead.

## Options

### Depth map

**Download depth model** – fetches the model. Once stored it reads **Load cached depth model**, and **Model ready** when loaded. The status line says whether it runs on **WebGPU** or on the processor (**CPU / WASM**).

**Unload model** – frees the memory the model takes while running; the download stays. **Clear model cache** also removes the download.

**Quality** – **Fast - 280 px** works on a small picture and is quicker; **Detailed - 518 px** shows finer shapes but takes longer. Default **Fast**.

**Range smoothing** – how calmly the grey values follow the shot. Each frame is stretched from its nearest to its farthest part; smoothing keeps that stretch from pumping from frame to frame. A jump back or a big jump in time starts fresh. 0 to 0.95, default 0.75.

**Invert near / far** – makes near black and far white. Off by default.

**Estimate frame** – one depth picture of the current frame; the playhead must lie on the clip. The line below shows how long it took and from which time of the video it is.

**Live preview** – keeps estimating while you move the playhead or play. It follows as fast as the computer allows, not frame by frame. **Stop** ends it, and so does closing the panel or moving the playhead off the clip.

### Bake depth video

**Source start** and **Source end** – the part of the video to bake, in seconds of the original file. They start at the clip's In and Out points and stay inside them. At most 120 seconds; narrow the range on longer clips.

**Bake FPS** – 10, 15 or 30 frames per second. Fewer frames bake faster; 30 follows fast motion. Default 30.

**Bake to Media** – analyses every frame of the range and adds a silent grey video to Media. Its long edge is the **Quality** size, 280 or 518 px. **Stop bake** cancels; videos baked before stay.

The depth video starts at **Source start**. It shows the original picture's depth only: the clip's speed, transform, effects and audio are not in it. Once baked, it is an ordinary video that plays, saves and exports like any other, without the model.

## Slit Scan time maps

[Slit Scan](./effects/slit-scan.md) can let near parts of the picture stay in the present while far parts lag behind. In its **Time field source** section, keep **Field source** on **External image / video**, the default. The depth controls then appear inside the effect, with **Bake and use as time map** in place of **Bake to Media**. It bakes the depth video, sets it as the effect's map, sets **Map alignment** to **Depth source** and picks the right near/far direction, in one step. Choosing an already baked depth video under **Image / video** does the same without baking.

**Map alignment** set to **Depth source** keeps the depth video frame-exact on the clip, also when you trim, reverse or speed it up. **Timeline (free)** places it freely with **Map start (timeline s)**. A depth video baked from another file, or one that does not cover the current time, gives an error instead of a wrong picture.

## Depth in Face Cables

[Face Cables](./effects/face-cables.md) can use the same model. In its **Light & face shadows** section switch on **Native 3D scene**, then **Scene depth** ("Depth for the rest of the image"). The bake then estimates depth for hair, body and background. **Depth contact** ("Collide with scene depth", on by default) lets the cables touch it; shadows on it need a light clip with **Cast shadows**. The depth is stored with the cables, so **Rebake physics** reuses it.

## Limits

- The depth is relative: it says what is nearer, not how many metres. It is not a 3D model.
- The baked video is compressed, so very fine depth steps are lost.
- On devices without WebGPU the model runs on the processor, much slower. One estimate may take at most two minutes before it stops with an error; then try **Fast**.
- Live inputs cannot be analysed.
- Baking needs a browser that can encode H.264 video.

## Technical details

Model: [onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small), revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`, file `onnx/model.onnx` (99,060,839 bytes, FP32), SHA-256 `afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c`. The download is checked against that hash and kept in a dedicated Cache Storage cache; a corrupt file is discarded. Apache-2.0, see [third-party notices](../../THIRD_PARTY_NOTICES.md).

- **Runtime.** `src/services/depthEstimation/`: verified loading (`depthModel.ts`), one HMR-preserved worker with one inference at a time (`depthRuntime.ts`, `depthWorker.ts`, Transformers.js, WebGPU first, WASM fallback, 120 s request timeout), normalization between the 2nd and 98th percentile (`depthMath.ts`) and sequential baking (`bakeDepthVideo.ts`, `bakeDepthMedia.ts`). Input sizes are multiples of 14.
- **Output.** A silent grayscale H.264 MP4. `MediaFile.depthMap` (`depthMapMetadata.ts`) records source media id and fingerprint, source range, fps, polarity, model and revision; the Slit Scan **Depth source** alignment and `bakeSpaceTime.ts` refuse maps whose metadata does not match the source.
- **Slit Scan.** Video maps use shared source decoding and direct GPU upload, at most 640 px on the long edge, without a second source-history atlas.
- **Offline.** The Transformers.js runtime files may load from its versioned CDN distribution, so a cached model alone does not guarantee a cold start offline.
- **Tests.** `tests/unit/`: `depthEstimation`, `depthRuntime`, `depthWorker`, `depthBake`, `bakeDepthMedia`; for Face Cables `cableDepthBake`, `cableDepthContact`, `cableDepthReader`, `cableSceneDepth`.
