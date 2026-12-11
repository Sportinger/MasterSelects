# Vector Animation

Lottie and Rive animations play on your timeline like video clips: animated icons, logos, characters and interface graphics from After Effects, LottieFiles or the Rive editor. You can loop them, play them backwards, switch their states with keyframes and feed numbers and colours into a Rive file.

## Try it

1. Drag a `.lottie`, a Lottie `.json` or a `.riv` file into the Media panel. In the import dialog, switch the file filter to all files first: the media filter does not list these types. More: [Bring files in](./Media-Import.md).
2. Drag it from the Media panel onto a video track.
3. Select the clip: **Properties** opens on the **Lottie** (or **Rive**) tab. Tick **Loop** and drag the clip's right edge out as far as you like.
4. Choose **Bounce** under **Mode**: the animation plays forward, then back.

**Tip:** an animation is drawn at its own size. Set a larger **Resolution** before you scale the clip up, so it stays sharp.

## Options

The top of the tab shows the clip's name, the animation's size and its frame rate.

<!-- picture pending: kind=editor-shot; shows=a Rive character clip on the timeline over footage, the Rive tab open in Properties with Mode, End, Fit, State Machine and Data Binding; callouts=1 Loop, 2 Mode, 3 State Machine, 4 Data Binding; state=a .riv file with a state machine and a view model on a video track above harbor_town, clip selected, Properties → Rive; caption=1 — Loop. 2 — Mode: forward, backward or back and forth. 3 — State Machine: states and inputs with keyframes. 4 — Data Binding: numbers, switches and colours of the Rive file. -->


### Playback

**Loop** – repeats the animation. Then you can drag the clip longer than the animation. Off at first.

**Mode** – which way it plays: **Fwd** (forward, the default), **Rev** (backwards), **Bounce** (forward, then back) or **Rev Bounce** (backwards, then forward). Preview and export show exactly the same frames.

**End** – what the clip shows after the last frame when it does not loop: **Hold** keeps the last frame (the default), **Clear** shows nothing, **Loop** starts again.

**Fit** – how the animation fills the clip: **Contain** shows all of it, **Cover** fills the frame and cuts the edges off, **Fill** stretches it. Default Contain.

**Artboard** (Rive) – which artboard of the file plays, when it has several. **Default** is the one the file marks as default. Choosing another artboard resets the animation, state machine, inputs and data binding.

**Animation** – which animation plays, when the file has several.

**Resolution** – the size in pixels the animation is drawn at, from 16 to 8192 per side; a value outside that range falls back to the file's size. It starts at the file's own size. **1:1**, on at first, gives both sides the value you type, so the size becomes square; a file that is not square then sits in that square as **Fit** says, so with Contain it keeps its shape and leaves empty space at the sides. Switch it off to set width and height apart. **Original** goes back to the file's size. A larger size costs more time per frame.

### State Machine

**State Machine**: Rive files, and Lottie files with states, can change their state while they play: a button that is pressed, a character that starts to wave.

**Machine** – which state machine runs. **None** plays the plain animation.

**State** – which state is active now. To change states at certain moments of your film, click the keyframe diamond or **Add State Keyframe at …**: the state switches exactly at each key, with no blend in between. The keys are listed below, each with its time and its state to change and an **×** to remove it. When the file names no states, **State** is a text field; empty means the initial state.

**Inputs** – the switches and numbers of a Rive state machine. Switches and numbers get a keyframe diamond, so a number can rise smoothly over time. Text inputs are fixed for the clip. A **Trigger** is listed but cannot be set from the timeline.

<!-- picture pending: kind=doc-clip-loop; shows=a Rive button changing from idle to hover to pressed at three state keyframes, with the clip's state keys visible on the timeline below; callouts=; state=a .riv file with a state machine of three states, State keyed at 0 s, 1 s and 2 s; caption=Three keys on State switch the button from idle to hover to pressed. -->

### Data Binding

**Data Binding**: Rive files can expose values for you to fill in, such as a score, a name or a colour.

**View Model** – which group of values to edit.

**Instance** – which saved set of values to start from. **Default** uses the file's own.

**Properties** – the values themselves. Numbers, whole numbers, switches and colours have a keyframe diamond; text and choices are fixed for the clip.

### Background

**Background** – a colour behind the animation. Empty means **transparent**, so the layers below show through.

## Limits

- An animation is drawn as a picture, not as vectors: the export has no vector format, and scaling far beyond its **Resolution** makes it soft.
- Fonts, images and sounds of a Rive file come from the file itself or from Rive's servers on the internet.
- Clips of Lottie and Rive files have no thumbnail in the Media panel.
- Events inside a Rive file are noted in the log, but they never open links or start other actions.
- When the file cannot be found after reopening the project, relink it as for any other media: [Missing files](./Media-Missing-Files.md).

## Technical details

Each clip gets its own drawing surface, which the editor shows and exports like any other picture, with effects, masks and nested compositions. Timing comes from the timeline, not from the animation's own clock, so a frame looks the same in the preview and in the export. More: [Vector animation internals](./Vector-Animation-Internals.md).
