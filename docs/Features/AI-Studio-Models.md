# Generation models

The AI models you can choose in the [AI tray](./FlashBoard.md) and in [AI Studio](./AI-Studio.md), and what each one is good for. They all run on MasterSelects Cloud; you need no account with the services behind them.

The **Model** button groups them: Image, Video, Voice and Music in the AI tray; All, Image, Video and Audio in AI Studio. Nano Banana 2 is chosen at first. The chosen model decides which pills appear next to the prompt and which references it takes.

**Prices:** the Generate button shows what the job costs in credits before you start. The full list in credits and euros: **Account → Get more credits → All prices** ([Plans](./Account-Menus.md#plans)).

## Pictures

| Model | Good for | References |
|---|---|---|
| **Nano Banana 2** | everyday pictures, quick | up to 14 pictures |
| **Nano Banana Pro** | finer detail | up to 14 pictures |
| **GPT Image 2.5 Flare** | fast everyday pictures | none |
| **GPT Image 2.5 Sunburst** | more precise pictures | none |
| **GPT Image 2.5 Flare Edit**, **Sunburst Edit** | changing a picture | 1 to 16 pictures, needed |
| **GPT Image 2** | pictures from text | none |
| **GPT Image 2 Edit** | changing a picture | up to 16 pictures, needed |
| **Flux 2 Pro** | pictures from text | none |
| **Flux 2 Pro Edit** | changing a picture | up to 8 pictures, needed |
| **Seedream 5 Lite** | pictures from text | none |
| **Seedream 5 Lite Edit** | changing a picture | up to 14 pictures, needed |
| **Flux Kontext Pro**, **Max** | one picture, changed by a sentence | 1 picture |

**GPT Image 2.5** – picks **1K**, **2K** or **4K** and a **Background**: **Auto background**, **Opaque** or **Transparent**. For a transparent picture, describe one object without a backdrop or shadow; when editing, ask for the object to be cut out and the background kept transparent. The wide ratios 27:16, 16:27, 9:8 and 8:9 work only at 1K; the menus show only what fits together. A prompt holds up to 20,000 characters.

**Nano Banana** and **Flux 2 Pro** – also pick **1K**, **2K** or **4K**.

### Picture tools

These take one picture and need no prompt.

- **Recraft Remove Background** – cuts the subject free on a transparent background.
- **Recraft Crisp Upscale** – a larger, sharper copy.
- **Topaz Image Upscale** – enlarges **2x** or **4x**.

## Videos

| Model | Length | Quality | References |
|---|---|---|---|
| **Kling** | 3–15 s | 720p, 1080p, 4K | IN, OUT, pictures, video; up to 3 |
| **Seedance 2.5** | 4–30 s | 480p, 720p | IN and OUT, or a mix (see below) |
| **Seedance 2.0** | 4–15 s | 480p, 720p, 1080p | IN and OUT only |
| **Seedance 2.0 Fast** | 4–15 s | 480p, 720p | IN and OUT only |
| **Veo 3.1** | no choice | model Fast, Quality, Lite | IN, OUT, a picture, up to 3 |
| **Runway** | 5 or 10 s | 720p, 1080p | IN or one picture |

- **Kling** is the only model with **Multi-shot**: up to five shots in one video, each with its own prompt.
- **Seedance 2.5** works in one of two ways: exact first and last frames (IN, OUT), or a mix of references (up to 30 pictures, 10 videos and 10 sounds). Not both at once. It also offers **MP4 / MOV**, **Web search** and **Last frame**.
- **Sound** is offered by Kling and Seedance: the video comes with its own sound.
- **Veo 3.1** and **Runway** come in 16:9 and 9:16 (Runway also 1:1, 4:3 and 3:4).
- **Topaz Video Upscale** takes one video and enlarges it **2x** or **4x**. No prompt needed.

## References

A reference is a picture, video or sound from the Media panel that the model uses. Drag it onto the prompt, or right-click it in the Media panel and choose **Reference in AI Prompt**.

- **IN** – the first frame of the video.
- **OUT** – the last frame.
- **REF** – a picture the model takes ideas from: a face, a costume, a style.
- **VID** – a video, for motion or to be changed.
- **AUD** – a sound (Seedance 2.5).

When a model needs a reference and none is there, the Generate button stays grey and a note says what is missing.

## Voice and music

- **ElevenLabs** – text to speech. Pick a voice and type the text; the price follows the length of the text. Its own pills choose the ElevenLabs model, the file format and the voice settings.
- **Suno** – songs from a description, or from lyrics and a style. Models **V5.5** (the default), **V5**, **V4.5+**, **V4.5** and **V4**. V5.5 can set the length of a custom song, 10 to 360 seconds. Suno usually returns more than one song.
- **Suno Sounds** – a short sound effect, as a **one-shot** or a **loop**.

How to use them: [The AI tray: Speech and Music](./FlashBoard.md#speech).

## Limits

- What a model can do may change at the service; the menus show what MasterSelects offers today.
- Results are copied into your project, so they stay when the service's links expire.

## Technical details

The list comes from the model catalog in `src/services/flashboard/FlashBoardModelCatalog.ts`; prices from `FlashBoardPricing.ts`. Request checks, services and pricing rules: [AI tray and AI Studio: inside](./FlashBoard-Internals.md).
