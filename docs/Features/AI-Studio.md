# AI Studio

AI Studio is a panel for generating pictures, videos and sound with AI, several at once. Each result appears as a tile; drag it straight onto the timeline. Next to it, a chat tab talks to the AI agent.

<!-- picture pending: kind=editor-shot; shows=AI Studio docked large, the Gen workspace with four finished tiles (two pictures, one video, one sound) and the generation bar at the bottom; callouts=1 Chat and Gen tabs, 2 Tile size, 3 Model, 4 Magic wand, 5 Gen; state=a test project with four finished generations in the Gen workspace, bar docked at the bottom, model Nano Banana 2; caption=AI Studio. 1 — Chat and Gen tabs: the workspaces. 2 — Tile size. 3 — Model. 4 — Magic wand. 5 — Gen: starts the job. -->

- **Chat and Gen tabs** – your workspaces: Chat talks to the agent, Gen generates media.
- **Tile size** – how big the results show.
- **Model** – which AI makes the picture, video or sound.
- **Magic wand** – rewrites your prompt for that model.
- **Gen** – starts the job.

## Try it

1. In the Media panel, click **Studio** in the AI tray at the bottom right. Or open **AI Studio** from the **+** menu of any panel, under **AI**.
2. Click **+** next to the tabs and choose **Gen**.
3. Type "a paper boat on a dark lake, top view" into the prompt and press **Gen**, or **Ctrl+Enter**.
4. A tile shows the waiting time. When it is done, drag it onto the timeline.

Generating costs credits, from your account or your guest credits: [Account, credits and plans](./Account-And-Credits.md).

**Tip:** while one video is still working, type the next prompt. Each job runs on its own.

## Options

### Workspaces

**Chat** and **Gen** tabs – a **Chat** workspace talks to the AI agent, a **Gen** workspace generates media. **+** opens a new one of either kind, so you can keep several ideas apart (**Gen 2**, **Chat 2**). Each keeps its own prompt, model and settings. A tab glows briefly when a new result arrives. Right-click a tab and choose **Remove** to close it; the last one stays.

### The generation bar

**Model** – opens the list of models, filtered by All, Image, Video and Audio. The name of the chosen model sits next to the prompt. What each model can do: [Generation models](./AI-Studio-Models.md).

**Prompt Book** – all prompts of the project with the results they made.

**Aspect ratio, size, length and resolution** – pills that show the current value and appear when the model offers them. A small frame shows the chosen aspect ratio.

**Sound** and **Multi-shot** – appear for models that can make sound or several shots. On or off, default off.

**Magic wand** – the round button at the start of the prompt rewrites your prompt for the chosen model. It needs a sign-in or guest credits.

**Microphone** – speak your prompt. It runs on your computer, costs nothing, and adds the text to what is already there.

**Gen** – starts the job. **Ctrl+Enter** does the same.

The bar floats: drag it to any edge of the panel and it docks there.

### References

Drag pictures, videos or sounds from the Media panel onto AI Studio. They appear as cards above the prompt; point at one to see it at its own shape. The model decides what it does with them: [Generation models](./AI-Studio-Models.md#references).

### Tiles

<!-- picture pending: kind=editor-shot; shows=one running tile and one finished tile side by side, the tile size slider visible; callouts=1 Waiting time, 2 Settings, 3 Prompt, 4 Tile size; state=Gen workspace, one video job still running (Kling, 16:9, 5 s), one finished portrait picture; caption=1 — Waiting time. 2 — Settings: model, shape and length of the job. 3 — Prompt: double-click copies it. 4 — Tile size. -->

A tile shows:

- **Waiting time** – how long the job has run.
- **Settings** – the model, aspect ratio, resolution and length of the job, as small pills over the picture; a progress bar while it works.
- **Prompt** – one line under the picture; double-click it to copy it.

A portrait or landscape result fits whole into its square tile.

- Drag a finished tile onto the timeline.
- Double-click it to open the result in the Source Monitor.
- **Tile size** – the slider that floats in the panel. 150 to 460 pixels, default 260.

Every result is also in the Media panel, under **AI Gen**. Tiles come back with the project: after a reload each one is in the workspace that made it.

### Chat

A Chat workspace is the [AI chat](./AI-Integration.md) with the whole panel for its history.

**Fast**, **Medium** or **Slow** – the first pill: how much the agent thinks. Slow is the default.

**Auto** or **Story** – the button next to send. **Auto** lets the agent edit your project; **Story** makes it stop at important creative or spending decisions and offer you options.

**New** – clears the chat. The **Prompt Book** keeps your earlier prompts, not the answers.

## Limits

- Every job needs an internet connection and credits.
- A tile has no cancel button. Jobs keep running while you work and while AI Studio is hidden.
- A new project opens AI Studio on its Chat tab.

## Technical details

AI Studio, the [AI tray](./FlashBoard.md) and the Story panel share one generation runtime; jobs keep running when AI Studio is hidden. Workspaces, drafts, chats and results are saved with the project. More: [AI tray and AI Studio: inside](./FlashBoard-Internals.md).
