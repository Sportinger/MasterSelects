[Back to AI chat](./AI-Integration.md)

# Roto and segmentation

Cut a person or an object out of a video. Click on it, the editor follows it through the shot, and you get a mask you can use like any other.

Open **View → Panels → AI → AI Segment**. The panel has two ways: **Browser Roto** runs in the browser, **MatAnyone2** makes a soft matte with the [Native Helper](./Native-Helper.md).

<figure class="docs-shot">

![Browser Roto: a dancer in the preview is covered by a blue mask with two green points, and the AI Segment panel with Include, Exclude, Mask edges and Track range](./assets/ai/roto.webp)

<figcaption>① Each click on the dancer is a green point; the blue area is the mask. ② <b>Include</b> adds what you click. ③ <b>Exclude</b> takes it away. ④ Make the edge wider, narrower or softer. ⑤ How many seconds one tracking run covers.</figcaption>
</figure>

## Try it

1. Select a video clip and open **AI Segment → Browser Roto**.
2. Click **Load SAM 2.1 · 190 MB**. The model is downloaded once and stays in the browser. It needs WebGPU (hardware acceleration on).
3. Click on the person in the preview. The blue mask appears; click again where it misses a part.
4. Click **Track forward**. The playhead runs along and the mask follows.
5. Click **Convert to clip mask**. The mask is now under **Properties → Masks**.

## Correct the mask

| To | Do |
|---|---|
| add a part | **Include**, then click it |
| take a part away | **Exclude**, then click it; or right-click |
| take back the last click | **Undo point** |
| fix a frame where it slips | go to that frame, add a point, track again from there |
| make the edge wider, narrower or softer | **Mask edges**: **Expand / shrink** and **Edge softness** |
| place points exactly | open **Detail preview** and zoom to 200 % or 400 % |
| track backwards from a later frame | **Track backward** |

**Track range** sets how many seconds one run covers: 2 at the start, up to 30.

## Use the result

| Button | You get |
|---|---|
| **Convert to clip mask** | an editable, animated mask on the clip, saved with the project; one undo step |
| **Mask video to Media** | a black-and-white video in the Media panel: white is the object |
| **Cutout to Media** | the object alone on transparency, as a video in the Media panel |

The masks you track stay while the editor is open. Before you reload or close it, convert them or save them to Media.

## Soft edges with MatAnyone2

Browser Roto makes a hard mask: a pixel belongs to the object or it does not. For hair and motion blur, use **MatAnyone2**: paint or click a mask on one frame, and MatAnyone2 makes a matte with soft edges for the rest of the shot. It needs the [Native Helper](./Native-Helper.md) and an NVIDIA graphics card. Click **Import to Timeline**: the matte goes to the Media panel under **AI Gen / Matting** and onto a new video track at the clip's position.

MatAnyone2 may only be used non-commercially; for commercial use ask its authors.

## Technical details

[Browser Roto](./AI-Segmentation-Internals.md#browser-roto-sam-21) · [MatAnyone2 workflow](./AI-Segmentation-Internals.md#matanyone2-workflow-legacy-sam-2-and-paint-selection) · [MatAnyone2 Stage](./AI-Segmentation-Internals.md#matanyone2-stage)
