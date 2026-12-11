# Edit with the AI chat

You type what you want, and the AI agent does it on your timeline: cut, move, add a title, add an effect. It takes about two minutes.

You need a project with a few clips on the timeline, and an account or guest access ([Account, credits and plans](../Account-And-Credits.md)).

## 1. Open the chat

Click the **AI Studio** tab next to **Media**, then its **Chat** tab. The chat history is on top, the prompt field with a microphone below it. Under the prompt field sit the model button, **Prompt Book**, **New**, **Auto** and **Chat**.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![AI Studio with its Chat tab open: an empty chat, the prompt field Ask AI anything with a microphone, and below it the buttons Slow, Prompt Book, New, the path button and Chat](../assets/ai/chat-studio.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 787" aria-hidden="true" focusable="false">
<defs><marker id="chat-studio-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M142 53 L58 53" marker-end="url(#chat-studio-arrow)" />
<circle class="docs-shot-number" cx="142" cy="53" r="18" /><text x="142" y="53" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M150 655 L150 739" marker-end="url(#chat-studio-arrow)" />
<circle class="docs-shot-number" cx="150" cy="655" r="18" /><text x="150" y="655" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M233 655 L233 739" marker-end="url(#chat-studio-arrow)" />
<circle class="docs-shot-number" cx="233" cy="655" r="18" /><text x="233" y="655" class="docs-shot-number-text">3</text>
</svg>
</div>

<figcaption>The chat in AI Studio. 1 — Chat: the tab. 2 — Prompt Book: your earlier prompts. 3 — New: an empty chat.</figcaption>
</figure>

On the Chat screen the chat fills the whole window: click **Chat** in the bar at the bottom of the editor ([AI chat](../AI-Integration.md)).

## 2. Choose a model

Click the model button; it reads **Slow** at first. The **Model** menu opens with **Fast**, **Medium** and **Slow**. Which one suits which job: [Fast, Medium or Slow](../AI-Integration.md#fast-medium-or-slow).

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![AI Studio's chat with the Model menu open above the buttons: Fast, Medium and Slow, Slow active](../assets/ai/chat-model-menu.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 787" aria-hidden="true" focusable="false">
<defs><marker id="chat-model-menu-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M200 639 L116 639" marker-end="url(#chat-model-menu-arrow)" />
<circle class="docs-shot-number" cx="200" cy="639" r="18" /><text x="200" y="639" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Model: the menu with Fast, Medium and Slow.</figcaption>
</figure>

The button left of **Chat** reads **Auto**. Leave it: the agent then does what you type. **Story** plans a whole film instead ([Story workflow](../Seedance-Preproduction.md)).

## 3. Say what you want

Select the clip you mean on the timeline, or name it. Type, for example: "Cut this clip in half and fade out the second part." Press **Enter** or click **Chat**.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The editor: in AI Studio's chat the prompt reads Cut this clip in half and fade out the second part, and the dancer clip on track Video 1 is selected](../assets/ai/chat-prompt.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 636" aria-hidden="true" focusable="false">
<defs><marker id="chat-prompt-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M272 305 L272 389" marker-end="url(#chat-prompt-arrow)" />
<circle class="docs-shot-number" cx="272" cy="305" r="18" /><text x="272" y="305" class="docs-shot-number-text">1</text>
</svg>
</div>

<figcaption>1 — Chat: sends what you typed.</figcaption>
</figure>

## 4. Watch it work

The agent does one step after another. The **Work log** in the chat lists them while it runs, and you see each change on the timeline. While it works, the **Chat** button reads **Stop**.

<!-- picture pending: kind=doc-clip-operation; shows=the chat running: the Work log grows step by step while the clip on the timeline is split and a fade appears; callouts=1 Work log, 2 Stop; state=the request from step 3 running; caption=1 — Work log: every step of the agent. 2 — Stop: ends the answer. -->

## 5. Keep it, change it or undo it

- Almost right? Say what to change in the same chat: "Make the fade shorter."
- Wrong? Click the timeline, then press **Ctrl+Z**. One undo takes back everything the answer did, unless you edited by hand in between. In the chat field, **Ctrl+Z** only undoes your typing.

<!-- picture pending: kind=doc-clip-operation; shows=after the answer, Ctrl+Z is pressed and the split and the fade disappear from the timeline in one step; callouts=1 Ctrl+Z; state=the finished request from step 4; caption=1 — Ctrl+Z: takes back the whole answer. -->

## 6. Start fresh

**New** clears the chat and starts an empty one. Your prompts stay in the **Prompt Book**, one page per day; the answers do not.

| I want to… | Do this |
|---|---|
| ask about the footage | "What happens at 1:20?" |
| let it build an effect | describe the look; see [Nodes and the AI agent](../Node-AI.md) |
| plan a whole film | choose **Story** instead of **Auto** |
| work on a full screen | click **Chat** at the bottom of the window ([AI chat](../AI-Integration.md)) |
| use a prompt again | open **Prompt Book**, find it and click **Copy** |

**Go deeper:** [AI chat](../AI-Integration.md) · [What the agent can do](../AI-Agent-Tools.md) · [The AI tray](../FlashBoard.md) · [AI Studio](../AI-Studio.md)
