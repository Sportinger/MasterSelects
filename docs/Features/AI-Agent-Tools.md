[Back to AI chat](./AI-Integration.md)

# What the agent can do

The chat agent edits with the same tools you use. Everything it does lands in the timeline, the Media panel or the nodes, and one **Ctrl+Z** takes back everything it did for one request. If you edit in between, your edit stays a separate step.

## Ask for it in your own words

| You want | Say for example |
|---|---|
| a rough cut | "Keep only the shots where she speaks" |
| cuts on the music | "Cut the clips on the beat of the song" |
| fewer pauses | "Remove the long pauses from the interview" |
| captions | "Add captions to the interview" |
| a title | "Put a lower third with her name at the start" |
| a look | "Give the second clip a warm film look" |
| movement | "Let the logo fly in from the left" |
| order | "Group the camera tracks and name them" |
| a version | "Make a copy of this edit as Version 2" |
| an answer | "What happens at 1:20?" |

Short and specific works best. Say which clip or time you mean, or select the clip first.

## What it can reach

| Area | It can |
|---|---|
| **Timeline** | add, move, trim, split, delete and reorder clips; add tracks and track groups; set transitions |
| **Picture** | change position, scale, rotation and opacity; add effects and masks; set keyframes |
| **Text** | make text clips, titles and captions from the transcript |
| **Sound** | find silence, read the transcript, sync cameras by their sound, cut on the beat |
| **Media panel** | list and import media, duplicate compositions, search YouTube (Native Helper or your own YouTube API key) and download videos (Native Helper) |
| **Nodes** | build and change effect graphs in the Node Workspace; see [Nodes and the AI agent](./Node-AI.md) |
| **Motion** | shapes with fills, strokes and gradients; Flock swarms; stick figure rigs |
| **Look** | grab frames of the preview to check its own work |

## It looks at its result

After it builds or changes a look, the agent captures one preview frame and compares it with your request. For requests about your footage it reviews a contact sheet of each video that matters.

## Where it works on your disk

The chat agent does not open, create or save projects on your disk; you do that yourself, see [Projects and saving](./Project-Persistence.md). If a request needs it, the agent tells you instead of trying. An outside agent connected through [Agent access](./Agent-Access.md) can create and open projects, but only inside folders you granted once with a click and the folder picker.

## Technical details

[AI Editor Tools](./AI-Integration-Internals.md#ai-editor-tools) · [AI Visual Feedback System](./AI-Integration-Internals.md#ai-visual-feedback-system)
