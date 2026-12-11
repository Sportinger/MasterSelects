[Back to AI chat](./AI-Integration.md)

# Transcription

Turn what is said in a clip into text with the time of every word. The transcript feeds captions, the search for a sentence and the AI chat.

<figure class="docs-shot">

![The clip menu with Stem Separation, Music to MIDI, Transcribe (Best Quality: Deepgram + OpenAI) and Transcription Settings, and beside it the Transcription settings with four services](./assets/ai/transcribe.webp)

<figcaption>① Start the transcription; the brackets name the service. ② Choose another service. ③ The service in use.</figcaption>
</figure>

## Try it

1. Right-click a clip with speech in the timeline.
2. Choose **Transcribe (…)**. The brackets show which service will do it.
3. Wait: the menu item counts up while it works.
4. Open **Properties → Analysis**. The words appear there, scene by scene, with their speakers.

The same start sits in **Properties → Analysis**: the button **Transcribe (…)** names the service, too.

## Which service

Change it with **Transcription Settings...** right below **Transcribe**, or in **Edit → Settings... → Transcription**.

| Service | Good for | Cost |
|---|---|---|
| **Local Whisper Base** | private work; runs on your computer, slower | free |
| **Hosted OpenAI Whisper** | fast and accurate | 6 credits a minute |
| **Hosted Deepgram** | fast, with word confidence and several speakers | 13 credits a minute |
| **Best Quality** | interviews with several people: Deepgram writes the words, OpenAI tells the speakers apart | Deepgram and OpenAI together |

Local Whisper always stays on your computer, also when you are signed in: no sound leaves the browser and no credits are used. The first run loads the model once.

The hosted services use MasterSelects credits. With none left, **Transcribe** does not start. Started from **Properties → Analysis**, it says why and offers **Get credits** or **Use Local Whisper**; started from the clip menu, the run only shows as failed. The AI chat uses **Best Quality**, unless you chose Local Whisper; then it stays local.

## Language

Set **Language** with the gear in **Properties → Analysis**, or leave it on automatic. It applies when you start from Properties → Analysis; **Transcribe** in the clip menu always detects the language itself. With Deepgram on automatic, a recording that switches between German, English and French keeps each word in its own language. The transcript is never translated.

## Work with the transcript

| To | Do |
|---|---|
| find a sentence or a speaker | type in the search field in **Properties → Analysis** |
| see the words on the timeline | the timeline's **View** button → **Transcript Markers** |
| make captions | [Dynamic Captions](./Captions.md) |
| run it again with another service | right-click the clip, **Re-transcribe (…)** |
| cut by text with the chat | "Cut out every um and uh" ([AI chat](./AI-Integration.md)) |

## Technical details

[Transcription](./AI-Segmentation-Internals.md#transcription) · [Best Quality](./AI-Segmentation-Internals.md#best-quality-deepgram-text--openai-speakers)
