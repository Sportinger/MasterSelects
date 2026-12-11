# Face analysis

Face analysis finds the faces in a video clip and sorts them into people: Person 1, Person 2 and so on. You see who is in the shot, when each person appears, and you can ask the AI chat to keep only one of them. It runs on your computer; no frame leaves it.

<figure class="docs-shot">

<div class="docs-shot-stage">

![Properties, Analysis of the dancer clip after the Faces run: the pill Faces 0, the open analysis settings with Scope Used Ranges and Profile Balanced, and under People the section Needs review (4) with face crops; the Preview shows a yellow box Review face 80% around her face](assets/ai/face-analysis.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 747" aria-hidden="true" focusable="false">
<defs><marker id="face-analysis-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M680 115 L764 115" marker-end="url(#face-analysis-arrow)" />
<circle class="docs-shot-number" cx="680" cy="115" r="18" /><text x="680" y="115" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M777 305 L777 221" marker-end="url(#face-analysis-arrow)" />
<circle class="docs-shot-number" cx="777" cy="305" r="18" /><text x="777" y="305" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M939 210 L855 210" marker-end="url(#face-analysis-arrow)" />
<circle class="docs-shot-number" cx="939" cy="210" r="18" /><text x="939" y="210" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M660 547 L744 547" marker-end="url(#face-analysis-arrow)" />
<circle class="docs-shot-number" cx="660" cy="547" r="18" /><text x="660" y="547" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M247 216 L331 216" marker-end="url(#face-analysis-arrow)" />
<circle class="docs-shot-number" cx="247" cy="216" r="18" /><text x="247" y="216" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>Face analysis. 1 — Faces: the number counts grouped people. 2 — Analyze all. 3 — Analysis settings. 4 — Needs review: faces it is not sure about; drag one onto a person. 5 — Face box in the Preview.</figcaption>
</figure>

- **Faces** – the pill that finds and sorts the faces.
- **Analyze all** – runs the clip's analyses at once, transcription included.
- **Analysis settings** – the gear: scope, profile and the list of people.
- **People** – everyone found, with a crop of their face; drag to correct.
- **Face boxes** – each face framed and labelled in the Preview while the clip is selected.

## Try it

1. Select a video clip on the timeline.
2. Open **Properties → Analysis**.
3. Click the **Faces** pill. The first run downloads the face models, about 39 MB, once.
4. When the pill shows a number, that is how many people it grouped. Faces it is not sure about wait under **Needs review** in **People** and are not counted. Look at the Preview: each face has a box and a label.

**Tip:** open the timeline's **View** menu and tick **Face Ranges**. Each person gets a colour band on the clip where they appear.

## Options

### The Analysis tab

**Faces** – one of the pills at the top of the Analysis tab, next to **Focus & motion**, **Cuts**, **Transcribe**, **Audio intelligence** and **AI Scenes**. Click a pill to analyze. While it runs, a click cancels it; afterwards a click analyzes again, and after an error it retries. One pill never clears the results of another.

**Analyze all** – runs focus and motion, faces, cuts, transcription and audio intelligence together. While it runs the button reads **Analyzing…** and cannot be clicked. Results that are still valid are reused. Transcription uses the provider chosen in the transcript settings, which may be an online service. **AI Scenes** stays separate: it sends pictures to an online service and costs credits.

**Analysis settings** – the gear next to Analyze all opens the settings and the list of people.

**Scope** – which part of the source is analyzed. **Used Ranges** (the default) covers only what the timeline shows of the clip. **Selection** works when the clip is selected, **In-Out** when your In and Out markers overlap it. **Source** covers the whole file, but only for Focus & motion: faces always stay inside the clip's range.

**Profile** – how closely it looks. **Quick** reads one frame per second, **Balanced** (the default) two. **Deep** and **Custom** are built, but not switched on yet on masterselects.com; the tab says so when you choose them.

**Clear analysis** – at the bottom of the settings, removes the results of the clip.

### People

The list shows every person with a crop of their face and all their appearances. Click an appearance to jump to it.

The hint under the list says it: "Drag person to merge; drag an appearance or review face to reassign."

- Two people the analysis split by mistake: drag one person onto the other.
- One appearance on the wrong person: drag its crop onto the right one.
- **Needs review** holds faces that are too small to sort safely, such as a face in the background. Drag one onto a person to assign it.

Corrections are saved in the project and show everywhere the clip is used.

### In the Preview and on the timeline

Select an analyzed clip and the Preview shows each face's box, five small points (eyes, nose, mouth corners) and its label. Small, unsorted faces show in yellow.

**Face Ranges** – in the timeline's **View** menu, or in the right-click menu of an analyzed clip. It shows a coloured band per person on the clip. The switch is for viewing only and changes nothing in the clip.

## Ask the AI chat

The [AI chat](./AI-Integration.md) can start the analysis, read who appears where and correct the people. Ask, for example:

- "Find the faces in this clip."
- "Keep only Person 2." The agent cuts out every part where that person is not on screen, sound included.
- "Person 3 and Person 5 are the same person." It merges them.

## Limits

- The labels are numbers, not names. Analyzing a clip again may number the people differently.
- Faces smaller than about 36 pixels in the analysis picture (640 pixels on its long side) are not sorted into people; they wait under **Needs review**.
- It is slower than the editor's GPU work, especially with many faces at once.
- Faces cannot be analyzed with the Source scope.
- When the download or the analysis fails, the Faces pill shows the error.

## Technical details

Results belong to the imported video, not to one clip: split, cut or copied clips share them. They are saved in the project as `Analysis/<media-id>.json`. Models, storage, tools and performance: [Face analysis: inside](./Face-Analysis-Internals.md).
