# Generation models

The AI models you can choose in the [AI tray](./FlashBoard.md) and in [AI Studio](./AI-Studio.md), and what each one is good for. They all run on MasterSelects Cloud; you need no account with the services behind them.

The **Model** button groups them: Image, Video, Voice and Music in the AI tray; All, Image, Video and Audio in AI Studio. Nano Banana 2 is chosen at first. The chosen model decides which pills appear next to the prompt and which references it takes.

**Prices:** the Generate button shows what the job costs in credits before you start. The full list in credits and euros: **Account → Get more credits → All prices** ([Plans](./Account-Menus.md#plans)).

## Pictures

| Model | Good for | References |
|---|---|---|
| **Nano Banana 2**, **2.1** | everyday pictures, quick | up to 10 pictures |
| **Nano Banana 3** | the newest Nano Banana, up to 8K | up to 14 pictures |
| **Nano Banana 2 Lite** | cheap drafts | up to 10 pictures |
| **Nano Banana Pro** | finer detail | up to 8 pictures |
| **GPT Image 2.5 Flare** | fast everyday pictures | none |
| **GPT Image 2.5 Sunburst** | more precise pictures | none |
| **GPT Image 2.5 Flare Edit**, **Sunburst Edit** | changing a picture | 1 to 16 pictures, needed |
| **GPT Image 2.6 Economy** | cheap pictures from text | none |
| **GPT Image 2.6 Economy Edit** | changing a picture, cheaply | up to 16 pictures, needed |
| **GPT Image 2** | pictures from text | none |
| **GPT Image 2 Edit** | changing a picture | up to 16 pictures, needed |
| **Flux 2 Pro** | pictures from text | none |
| **Flux 2 Pro Edit** | changing a picture | up to 8 pictures, needed |
| **Flux 3 Klein** | fast pictures from text | none |
| **Flux 3 Klein Edit** | changing a picture | up to 10 pictures, needed |
| **Seedream 5.5** | pictures from text, up to 3K | none |
| **Seedream 5.5 Edit** | changing a picture | up to 10 pictures, needed |
| **Seedream 5 Lite** | pictures from text | none |
| **Seedream 5 Lite Edit** | changing a picture | up to 14 pictures, needed |
| **Flux Kontext Pro**, **Max** | one picture, changed by a sentence | 1 picture |

**GPT Image 2.5** – picks **1K**, **2K** or **4K** and a **Background**: **Auto background**, **Opaque** or **Transparent**. The background choice works only at 1K; at 2K and 4K it stays on Auto. For a transparent picture, describe one object without a backdrop or shadow; when editing, ask for the object to be cut out and the background kept transparent. The wide ratios 27:16, 16:27, 9:8 and 8:9 work only at 1K; the menus show only what fits together. A prompt holds up to 20,000 characters.

**Size** – Nano Banana, GPT Image 2 and Flux 3 Klein pick **1K**, **2K** or **4K** (Nano Banana 3 also **8K**), Flux 2 Pro **1K** or **2K**, Seedream 5.5 **1K**, **1.5K**, **2K** or **3K**. GPT Image 2 has fewer ratios at 2K and 4K; the menus show only what fits together.

### Picture tools

These take one picture and need no prompt.

- **Recraft Remove Background** – cuts the subject free on a transparent background.
- **Recraft Crisp Upscale** – a larger, sharper copy.
- **Topaz Image Upscale** – enlarges **2x** or **4x**.

## Videos

| Model | Length | Quality | References |
|---|---|---|---|
| **Kling** | 3–15 s | 720p, 1080p, 4K | IN, OUT, pictures, video; up to 3 |
| **Seedance 2.5** | 4–30 s | 480p, 720p, 1080p, 4K | IN and OUT, or a mix (see below) |
| **Seedance 2.5 Flash** | 4–30 s | 480p, 720p | IN and OUT, or a smaller mix |
| **Seedance 2.0** | 4–15 s | 480p, 720p, 1080p, 4K | IN and OUT only |
| **Seedance 2.0 Fast** | 4–15 s | 480p, 720p | IN and OUT only |
| **Seedance 2.0 Mini** | 4–15 s | 480p, 720p | IN and OUT only, cheapest |
| **Veo 3.1 Lite** | 8 s | 720p, 1080p, 4K | IN, OUT, a picture, up to 3 |

- **Kling** is the only model with **Multi-shot**: up to five shots in one video, each with its own prompt.
- **Seedance 2.5** works in one of two ways: exact first and last frames (IN, OUT), or a mix of references (up to 30 pictures, 10 videos and 10 sounds; **Flash** up to 10 pictures, 5 videos and 5 sounds). Not both at once. Both offer **MP4 / MOV**, **Web search** and **Last frame**.
- **Sound** is offered by Kling and Seedance: the video comes with its own sound.
- **Veo 3.1 Lite** comes in 16:9 and 9:16 and costs the same for every length.
- **Runway** is no longer offered: the service behind it stopped it. A project that had Runway chosen opens with Veo 3.1 Lite; trying an old Runway job again says that Runway is gone.
- **Topaz Video Upscale** takes one video and enlarges it **2x** or **4x**. No prompt needed.

## References

A reference is a picture, video or sound from the Media panel that the model uses. Drag it onto the prompt, or right-click it in the Media panel and choose **Reference in AI Prompt**.

- **IN** – the first frame of the video.
- **OUT** – the last frame.
- **REF** – a picture the model takes ideas from: a face, a costume, a style.
- **VID** – a video, for motion or to be changed.
- **AUD** – a sound (Seedance 2.5 and 2.5 Flash).

When a model needs a reference and none is there, the Generate button stays grey and a note says what is missing.

## Voice and music

- **ElevenLabs** – text to speech. Pick a voice and type the text; the price follows the length of the text. Its own pills choose the ElevenLabs model, the file format and the voice settings.
- **Suno** – songs from a description, or from lyrics and a style. Models **V6** (the default), **V6 Mini** and **V6 Wild**. A custom song can set its length, 10 to 360 seconds. Suno usually returns two songs. Projects that used an older Suno model switch to V6.
- **Suno Sounds** – a short sound effect, as a **one-shot** or a **loop**.

How to use them: [The AI tray: Speech and Music](./FlashBoard.md#speech).

## Limits

- What a model can do may change at the service; the menus show what MasterSelects offers today.
- Results are copied into your project, so they stay when the service's links expire.

## Technical details

The list comes from the model catalog in `src/services/flashboard/FlashBoardModelCatalog.ts`, built from the shared model tables in `src/services/kieAi/` (`imageModels.ts`, `seedanceModels.ts`, `chatModels.ts`). Prices: the Kie.ai rates in `src/services/kieAi/pricing.ts` (checked 2026-12-11) times 6, rounded up, computed by `hostedCosts.ts` for both the bill and the price shown. Retired models and their successors: `retiredModels.ts`. Request checks, services and pricing rules: [AI tray and AI Studio: inside](./FlashBoard-Internals.md).
