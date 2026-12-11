# Story workflow

Story plans a film with you before anything is generated. It needs a signed-in account. From your prompt and your project's videos it suggests directions, writes a treatment with a scene map, proposes four looks and builds keyframes. At the end you get a generation pack: one prompt and its pictures for every segment. For a short cut from footage you already have, it can also edit the film directly.

<!-- picture pending: kind=editor-shot; shows=the Story run at the Direction step, two direction cards and the step rail on top; callouts=1 Step rail, 2 Choose direction, 3 Start over; state=a test project with one interview video, Story started on the Chat screen with the prompt "a 60-second portrait of the speaker", Directions set to 5; caption=The Story panel. 1 — Step rail. 2 — Choose direction. 3 — Start over. -->

- **Step rail** – where you are: Direction, Sources, Master look, Keyframes, Generation pack.
- **Choose direction** – takes one of the suggested directions.
- **Start over** – begins a new run.

## Try it

1. Import at least one video into the project.
2. Click **Chat** in the bar at the bottom of the editor. The Chat screen opens.
3. Above the prompt, choose **Story**.
4. Describe the film: "A 60-second portrait of the speaker, calm and warm." Send it with the arrow button.
5. Story runs on the Chat screen. Pick a direction and follow the steps.

The **Story** panel (in the **+** menu of any panel, under **AI**) stays empty at the moment: it asks for the Media panel's AI chat, which the editor no longer shows. **Story** in the chat of AI Studio is something else: the agent stops at decisions and offers options. Story uses the project files you select under **Project files** on the Chat screen, or all files of the project when none is selected.

**Tip:** if you already have a script, put it in the prompt or the project. Story keeps your words and builds around them.

## Options

When **Story** is chosen, four rows of switches appear above the Chat button. **Auto** lets Story decide.

**Directions** – how many directions it suggests: **Auto**, **1** or **5**.

**AI media** – whether Story may generate pictures: **Auto**, **On** or **Off**.

**Commons** – whether Story may search Wikimedia Commons for real photos of people, places and objects: **Auto**, **On** or **Off**.

**Scenes** – how scenes are planned: **Auto**, **Root** (one planner for the whole film) or **Agents** (a helper per scene).

## The steps

The step rail at the top of the panel shows where you are: **Direction**, **Sources**, **Master look**, **Keyframes**, **Generation pack**. A timer shows how long the run has taken.

### 1. Direction

Story offers one or more ways to tell your film. **Choose direction** takes one. A direction has a length only when you asked for one; otherwise Story finds it from your material.

Then the treatment appears: the **scene production map**, scene by scene.

- **Voiceover** – the spoken line, numbered 01, 02 and so on, on the left. A picture without words reads "Visual continuation · no new spoken line".
- **Camera & visual direction** – how the picture is shot, beside it at the same height. Tags say how the picture is made: project source, practical footage, generated image, motion graphic, reconstruction, designed visual or Commons reference.
- **Commons / archive** – real photos found on Wikimedia Commons, right under the picture they belong to.
- **No Commons search planned** – this picture gets no search. **Needed · not found on Commons** means a search came back empty.

<!-- picture pending: kind=editor-shot; shows=one scene of the scene production map, voiceover left, camera & visual direction right, a row of Commons thumbnails below; callouts=1 Voiceover, 2 Camera & visual direction, 3 Commons / archive, 4 No Commons search planned; state=a Story run past the Direction step with Commons On; caption=The scene production map. 1 — Voiceover: the spoken line. 2 — Camera: how the picture is shot. 3 — Commons: photos found for this picture. 4 — No Commons search planned. -->

### 2. Sources

Story shows this step only when real photos should be checked by you. **Show source media** opens the found photos; its line says how many are selected and how many are used next. All are ticked at first; untick those that should not shape the film. Each shows its author, licence and a link to its source.

**Create four master looks** imports the ticked photos into the Media panel and goes on. At most 14 of them are used as references for the looks.

**Retry Commons search** runs the planned searches again. **Re-plan assets** plans the needed pictures and their searches anew. When the research found nothing usable, the **Commons research report** shows which searches came back empty and which failed.

### 3. Master look

Four pictures, four different looks for the whole film, not four shots. Click the one you like. **Four new looks** makes four more.

### 4. Keyframes

The key pictures of every scene, in the chosen look. Click those you want again, add a note under **Optional direction for the new version** ("calmer camera, less dramatic light") and press **Regenerate**.

### 5. Generation pack

The film split into segments of at most 30 seconds, each with its prompt and its pictures in order. **Copy prompt** copies one segment's prompt, ready for a video model such as Seedance 2.5 ([Generation models](./AI-Studio-Models.md#videos)).

### A direct edit

For a short film from footage you already have, Story may skip the looks and keyframes. The step rail then reads **Direction**, **Plan**, **Edit**. After you choose a direction it cuts the film straight onto the timeline from the selected videos; other media in the project stays dimmed and unused. When real photos should be checked first, the Sources step appears and its button reads **Implement approved edit**. **Open the edit** shows the result.

## When something stops

If a step fails, Story says what happened and keeps your media. **Return to last review** goes back to the last step you saw; **Start over** begins a new run.

## Limits

- Story needs a signed-in account, at least one video in the project and a prompt.
- Repeating the Commons search runs the same searches again; it cannot look for something the plan does not list.
- Only images come from Commons, up to 40 MB each, with their licence and author.
- Generating looks and keyframes costs credits.

## Technical details

The Story panel is in the **+** menu of any panel, under **AI**. Story runs are saved with the project; docking or closing the panel does not stop the active run. How it is built: [Story workflow: inside](./Story-Internals.md).
