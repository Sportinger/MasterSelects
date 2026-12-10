[Back to The editor window](./UI-Panels.md)

# Layouts and panels

A layout is an arrangement of panels. Pick a ready-made one in the workspace bar, change it as you like, and save it under your own name.

## The ready-made layouts

| Layout | Made for |
|---|---|
| **Video** | editing: Media, AI Studio and Nodes left, Preview in the middle, Properties, Layers, Export and Coloring right, Timeline below |
| **Audio** | sound: the Timeline on top with a large audio track, the Audio Mixer below |
| **3D** | 3D scenes: four previews (front, side, top, perspective) above the Timeline; adds a camera clip if there is none |
| **Color** | grading: Preview, Color Nodes, clip strip, Color Controls and Scopes: [Color Correction](./Color-Correction.md) |
| **Image** | still pictures: tools at the left, a large canvas, no timeline: [Image Mode](./Image-Mode.md) |
| **Live** | streaming: layer previews, Go Live, the Program preview and Stream Chat |
| **Chat** | the AI chat over the whole window: [AI chat](./AI-Integration.md) |

The buttons in the bar are your favourite layouts. **Layouts** at the right end lists every layout and opens the [Phone editor](./Phone-Editor.md). In a narrow window the row of buttons scrolls sideways.

## Arrange panels

- **Move:** press and hold a tab for half a second (its tooltip says *Hold to drag*), then drag it and drop it on a panel edge, in the middle of a panel, or between other tabs. The Timeline moves by its ⋮⋮ handle. **Esc** cancels. The outer edges of the window make full-height or full-width strips.
- **Resize:** drag the line between two panels.
- **Fill the window:** point at a tab and press **Ü** (the shortcut *Toggle Hovered Tab Fullscreen*; on a keyboard without Ü, choose another key in **Edit → Settings... → Shortcuts**). Press it again to go back.
- **Scroll a long tab row:** drag it with the middle mouse button.

Right-click a tab for more:

| Entry | Does |
|---|---|
| **Undock** | the panel floats freely; **Dock** puts it back |
| **Undock to Window** | the panel opens in its own browser window, for example on a second screen; **Dock back** returns it |
| **Change to** | put another panel in this place |
| **Hide** | close the panel |

## Add a panel

Click the **+** at the end of a tab bar (the Timeline's tab row has none).

<figure class="docs-shot docs-shot--float-right">

![The + menu of the Preview tab bar: Nodes (+1) and the groups Editing, Color, Audio, AI, 3D, Live and Capture & Output; Editing is open and lists Preview (+1), Multi Preview, Timeline (open), Curves (+1), Media (open), Layers (open), Tools, Properties (open), History, Annotations, Notebook, Stats and Transitions](./assets/ui-panels/add-panel-menu.webp)

<figcaption>The <strong>+</strong> menu with Editing open. Blue entries marked <strong>open</strong> are already in the layout and come to the front; <strong>+1</strong> marks panels that can be open more than once, and each click adds one.</figcaption>
</figure>

| Group | Panels |
|---|---|
| **Nodes** | Nodes |
| **Editing** | Preview, Multi Preview, Timeline, Curves, Media, Layers, Tools, Properties, History, Annotations, Notebook, Stats, Transitions |
| **Color** | Color Nodes, Color Controls, Clips, Mini Timeline, Scopes, Keyframes |
| **Audio** | Audio Mixer, MIDI Mapping, MIDI Controller, Live Notes |
| **AI** | Discover, AI Studio, Story, AI Segment |
| **3D** | 3D Scan |
| **Live** | Go Live, Slot Grid, Stream Chat, Stream Analytics |
| **Capture & Output** | Capture, Export |

Preview, Nodes, Color Controls, Curves and Slot Grid can be open several times. Every other panel exists once: choosing it again brings it to the front. **View → Panels** opens and closes most panels too.

## Save your layout

In **View → Layouts**:

| Entry | Does |
|---|---|
| **Save Current Layout** | keeps the arrangement under a new name |
| **Save to Current Layout** | overwrites a layout you saved yourself; the built-in layouts cannot be overwritten, so save a copy under a new name first |
| **Saved Layouts** | the list below: click a name to switch to it; the star next to it shows it in the workspace bar or takes it out |
| **Set Current as Default** | opens this layout from now on |
| **Load Default Layout** | goes back to the default |

A saved layout also remembers the track heights and how many tracks the timeline shows. A layout you save gets no star yet: click its star in the list to put it in the workspace bar. It is always in the **Layouts** list.

## The Tools strip

The **Tools** panel is a thin strip of tool buttons. It follows the place you clicked last: after a click in the Preview it shows **Move** (**V**), **Hand** (**H**), **Zoom** (**Z**), **Text** (**T**), the mask tools (**R**, **E**, **P**) and **AI Segment**; after a click in the Timeline it shows the timeline tools. It is part of the Image layout and can be added to any other.

## Technical details

[Panel System](./UI-Panels-Internals.md#panel-system) · [Available Panels](./UI-Panels-Internals.md#available-panels) · [Dock Layouts](./UI-Panels-Internals.md#dock-layouts) · [Tools Panel](./UI-Panels-Internals.md#tools-panel)
