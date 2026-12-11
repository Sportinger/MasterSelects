# MIDI control and mapping

Play the editor like an instrument. Knobs and faders on a MIDI controller move settings such as opacity or an effect's strength, and keys start and stop playback, jump to markers and launch slots. You switch MIDI on with **Enable MIDI**, tie a control to a setting with **Learn MIDI**, and see every tie in the **MIDI Mapping** panel.

You need a MIDI controller and a browser with Web MIDI; the browser asks once for MIDI access. If your browser has no Web MIDI, the MIDI settings say so and suggest Chrome or Edge.

<figure class="docs-shot">

<div class="docs-shot-stage">

![Properties of a clip with the right-click menu of its Opacity setting open on Learn MIDI; beside it the MIDI Mapping panel with three cards: a Parameter card for Opacity on a knob, Transport for Play / Pause and a Marker card](assets/ui-panels/midi-learn-mapping.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 672" aria-hidden="true" focusable="false">
<defs><marker id="midi-learn-mapping-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M714 428 L798 428" marker-end="url(#midi-learn-mapping-arrow)" />
<circle class="docs-shot-number" cx="714" cy="428" r="18" /><text x="714" y="428" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M240 23 L156 23" marker-end="url(#midi-learn-mapping-arrow)" />
<circle class="docs-shot-number" cx="240" cy="23" r="18" /><text x="240" y="23" class="docs-shot-number-text">2</text>
</svg>
</div>

<figcaption>1 — Learn MIDI: the next knob, fader or key you touch drives this setting. 2 — MIDI Mapping: every tie in the project, with its range.</figcaption>
</figure>

## Try it

1. Choose **Edit → Settings... → MIDI** and tick **Enable MIDI**. Allow MIDI access when the browser asks. Your controller shows under **Devices**.
2. Select a clip. In the Properties panel, right-click the name of a setting, for example **Opacity**, and choose **Learn MIDI**.
3. Turn a knob on your controller. The setting follows it.

**Enable MIDI** is also in the [MIDI Controller Panel](./MIDI-Controller-Panel.md). The switch is saved with the project, so a project brings back its own state.

## Options

### MIDI settings

**Edit → Settings... → MIDI**.

**Enable MIDI** – switches MIDI on or off. Default off. The line below it says whether it is connected, still waiting for the browser, or blocked; if the browser blocks MIDI for this site, allow it in the site settings of your browser.

**Devices** – the controllers the browser sees, with their maker. **Last Message** shows the last key or knob that arrived, for example *Ch 1 / CC 16 / Val 64*. Use it to check that your controller sends.

**Transport** – **Play / Pause** and **Stop**, each with **Learn** and **Clear**. Press **Learn**, then a key on your controller. Play / Pause starts and pauses playback; Stop stops playback and puts the playhead back at the start.

**Internal devices** – the analyses of [Live Notes](./Live-Notes.md), which act like MIDI controllers inside the editor. Shown only when you have some.

### Learn MIDI on a setting

Right-click the name of a number setting in Properties: opacity, position, scale, rotation, the number settings of effects such as the **Radius** of Gaussian Blur, and many more. A value that a node drives has no **Learn MIDI**.

- **Learn MIDI** – waits for the next knob, fader or key. While it waits, the entry reads **Restart MIDI Learn**, and **Cancel MIDI Learn** stops waiting.
- **Bound:** – once tied, the menu names the control, for example **Bound: Ch 1 / CC 21**. Below it:
  - **Sensitivity** – how far the control drives the setting.
  - **Pickup (soft takeover)** – on knobs and faders: the setting waits until the knob reaches its current value, so it does not jump: [Pickup](./MIDI-Controller-Panel.md#pickup-where-to-move-a-knob).
  - **Only while slot … is focused** – on settings inside a slot: [Knobs per slot](./Slot-Grid.md#knobs-per-slot).
- **Clear MIDI Binding** – removes the tie.
- **Live Notes ▸** – ties the setting to something [Live Notes](./Live-Notes.md#mapping-from-the-right-click-menu) hears, such as the level of the music.
- **Your controller ▸** (for example **Akai MIDImix ▸**) – picks a knob or fader without touching it: [MIDI Controller Panel](./MIDI-Controller-Panel.md#from-a-parameters-right-click-menu).

A knob or fader moves the setting across its range. A key switches it, as set in its card (below). One knob can drive many settings; each keeps its own range.

**How it moves.** While the setting has no keyframes, the knob moves it live: you see it in the preview and in Properties, but the project keeps its saved value, and no undo step is made. A reload, or **Clear MIDI Binding**, brings the saved value back. Export uses the saved value. Once the setting has keyframes, or keyframe recording is on, the knob writes keyframes at the playhead instead. This live way covers effect settings, opacity and position, scale, rotation and anchor; other settings, such as masks, cameras or audio effects, are changed in the project, with undo.

**More things to learn.** Keys on markers: [Cues](./Cues.md#midi-keys-on-a-marker). Slots and layer faders of the Slot Grid: [Slot Grid](./Slot-Grid.md#midi-for-layers), with knobs that belong to one slot under [Knobs per slot](./Slot-Grid.md#knobs-per-slot).

### The MIDI Mapping panel

**View → Panels → MIDI Mapping**, or **+** in a tab bar, group **Audio**. The header says **MIDI On** or **MIDI Off** and how many devices are connected. Above the list sits the picture of your controller: [MIDI Controller Panel](./MIDI-Controller-Panel.md).

One card per tie, marked **Transport**, **Marker**, **Slot** or **Parameter**. A card flashes when its control arrives.

**Click a card** – runs a transport, marker or slot action as if you had pressed the key. Use it to test a cue without the controller.

**Learn** and **Clear** – on every card: tie it to another control, or remove it.

**Edit** – on transport, marker and slot cards. Type the **Channel** (1 to 16) and the **Note** (0 to 127) by hand, or move a marker key to another **Marker**. **Trigger** tests it, **Save** keeps it, **Cancel** drops the change.

**Parameter cards** have a row of their own:

- **Min** and **Max** – the part of the setting's range the control covers; by default the full range. Turn them round with **Invert** (default off).
- **Damp** – smooths jumps, so a jerky fader glides. Default off.
- **Sensitivity** – how far a signal drives the setting, default 1×: [Sensitivity](./MIDI-Controller-Panel.md#sensitivity).
- **Toggle**, **Momentary** or **Set** – on keys only, default **Toggle**: [Buttons](./MIDI-Controller-Panel.md#buttons-toggle-momentary-set).

### One key, one job

A key or knob you learn is taken away from whatever it drove before, so it never fires two different jobs by accident. Only settings share: several settings can follow one knob.

## Limits

- All MIDI ties and the **Enable MIDI** switch are saved with the project. Opening another project brings back its own.
- Marker, slot and transport actions take keys (notes). Knobs and faders send values and drive settings only.

## Technical details

[Editor window internals: MIDI Control](./UI-Panels-Internals.md#midi-control) – live values, scopes, pickup, saving and the input dispatcher. Controller picture internals: [MIDI Controller Panel](./MIDI-Controller-Panel.md#technical-details).
