# AI chat

Tell the editor what you want, and the AI agent does it in your project: it cuts, moves, adds titles and effects, and builds nodes. You see every step on the timeline, and **Ctrl+Z** takes it back.

<figure class="docs-shot">

![The Chat screen: project files with tick boxes, the choice Direkt, Auto and Story, the prompt field with the dictation microphone, and the sequence Main Comp below](./assets/ai/chat-screen.webp)

<figcaption>① Tick the media the AI may use (Auto and Story). ② Choose how it works. ③ Type what you want. ④ Or speak it. ⑤ The sequence it works in (Auto and Story).</figcaption>
</figure>

## Try it

1. Open a project with a few clips on the timeline.
2. Click **Chat** at the bottom of the window. The Chat screen opens.
3. Leave **Direkt** selected (it works in the open sequence), type "Cut the first clip in half and fade out the second" and press **Enter**.
4. Click **Editor** at the top and watch the timeline: the agent does the steps one after another.
5. Don't like it? Click the timeline and press **Ctrl+Z** (in the chat field it only undoes your typing), or ask for a change in the chat.

## Direkt, Auto or Story

| Choice | What happens |
|---|---|
| **Direkt** | the agent does what you type, step by step, in the open project |
| **Auto** | a first edit from the ticked media, on its own: it transcribes, plans the cut, applies it and shows the edit for review; **Render video** makes the video |
| **Story** | it plans first: directions, treatment, looks and keyframes; see [Story Workflow](./Seedance-Preproduction.md) |

## Chat inside the editor

The same chat sits in the editor: **AI Studio → Chat**.

<figure class="docs-shot">

![The chat bar in AI Studio with the open model menu Fast, Medium and Slow, and the buttons Prompt Book, New, Auto and Chat](./assets/ai/chat-panel.webp)

<figcaption>① The model. ② Earlier prompts. ③ Start an empty chat. ④ Auto or Story.</figcaption>
</figure>

Here **Auto** means: the agent does what you type. **Story** means: the agent stops at important creative or spending decisions and offers you options.

## Fast, Medium or Slow

Click the model button in the chat to choose how much the agent thinks. **Escape** closes the menu again.

| Choice | Good for |
|---|---|
| **Fast** | small, clear steps: "split here", "mute track 2" |
| **Medium** | most edits |
| **Slow** | longer jobs and node effects; the default |

All three can do the same things. Each chat costs credits from your account or your guest credits; see [Account and credits](./Account-And-Credits.md).

## Tips

- Select the clip you mean, or name it: "the clip Harbor at 0:05".
- One request at a time works better than five at once.
- The microphone writes what you say into the field. It runs on your computer and costs nothing.
- **New** clears the chat. The **Prompt Book** keeps your earlier prompts, not the answers.
- **Stop** ends a running answer. Steps already done stay; undo them with **Ctrl+Z**.

## What you can do with it

| Idea | How |
|---|---|
| **A rough cut from an interview** | transcribe it, then ask "keep only the answers": [Transcription](./Transcription.md) |
| **Cut a person out** | [Roto and segmentation](./Roto-And-Segmentation.md) |
| **An effect from a description** | "Make the picture look like an old VHS tape": [Nodes and the AI agent](./Node-AI.md) |
| **Pictures, videos and music from text** | [Generate media](./AI-Studio.md) |
| **A depth map of a shot** | [AI Depth Map](./Depth-Estimation.md) |

## Find your way

| I want to… | Page |
|---|---|
| know what the agent can and cannot do | [What the agent can do](./AI-Agent-Tools.md) |
| turn speech into text | [Transcription](./Transcription.md) |
| cut out a person or an object | [Roto and segmentation](./Roto-And-Segmentation.md) |
| generate pictures, videos, music or speech | [Generate media](./AI-Studio.md) · [FlashBoard](./FlashBoard.md) |
| let the agent build effects | [Nodes and the AI agent](./Node-AI.md) |

**For developers:** [AI chat internals](./AI-Integration-Internals.md) · [Roto, transcription and MIDI: inside](./AI-Segmentation-Internals.md) · [Kernel Client](./Kernel-Client.md) · [AI Bridge Control](./AI-Bridge-Control.md)
