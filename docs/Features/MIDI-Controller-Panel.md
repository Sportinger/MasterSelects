# MIDI Controller Panel

The MIDI Controller panel shows your hardware controller as a picture. Every knob, fader and button carries a short label of what it drives, and it moves when you touch the real control: knobs get a value ring, faders fill up, pressed buttons light, and a control glows while its MIDI arrives. Controls with nothing assigned stay empty, so you see at a glance what is free.

The main place for it is the **MIDI Mapping** tab: the picture sits at the top as the **Controller** section, above the mapping cards. In a wide tab (900 px and more) the picture moves to the left and the cards scroll in their own column on the right. The header row **▾ Controller · Akai MIDImix** folds the picture: click anywhere on the row; the tab remembers it. The same picture is also a panel of its own, with the same fold row: **View → Panels → MIDI Controller**, or the **+** menu of any dock tab bar (group **Audio**).

1. If the panel says **MIDI is off**, click **Enable MIDI**. The browser asks once for MIDI access.
2. Pick your controller in the device list at the top. A known device (the Akai MIDImix) gets its own picture; any other controller gets a grid of the controls it sends.
3. Turn a knob: its ring follows. Click a control to see everything it drives. In the MIDI Mapping tab, a click on a control scrolls to its mapping cards and outlines them; pointing at a card outlines its control in the picture.

**Tip:** a knob or fader shows **?** until it has sent its position once. Press **SEND ALL** on the MIDImix and every knob and fader sends its position at once. Mapped parameters jump to those positions too.

## The picture

The Akai MIDImix comes as a clean built-in drawing. Of the printed hardware names only **SEND ALL**, **BANK LEFT** and **BANK RIGHT** remain; everything else is your own labels. Every assigned control has a label right under it, like tape: the clip first, then the parameter, without filler words ("T2 Sync" for *T2 / Sync Instability*, "T1 PAL-Phase" for *T1 / PAL Phase Error*). A control with several targets shows the first one and "+N". Long labels wrap to two lines where there is room and end with "…"; point at a label for the full text. A control without an assignment has no label. A slot-scoped assignment has a purple frame around its label and only shows while its slot is the focused one.

**Your own wording.** Open a control's popover (**Details…** on the selection line in the MIDI Mapping tab) and type in **Label**. Your text replaces the automatic one (dashed frame); clear the field to go back. Own labels belong to the controller and are kept in this browser.

**Your own photo.** Open the **⋯** menu and choose **Choose photo…**. The photo is stretched to the device outline, so crop it to the edges of the device first (a straight, top-down picture works best). It is saved in the project folder, next to the project's media, so it travels with the project. Switch between **Drawing** and **Photo** in the same menu; **Remove photo** deletes it from the project. Without a saved project the photo is kept until you reload.

**Other controllers.** A device without a built-in profile shows a grid: every CC and note it sends gets a cell as soon as it arrives, and every MIDI mapping in the project gets one too. **Forget learned controls** in the **⋯** menu clears the grid. You can also switch the profile by hand in the second list at the top.

Assignments on a channel or number that no control of the picture sends are listed under the picture.

## Pickup: where to move a knob

Slot knobs pick their value up softly ([Slot Grid: Knobs Per Slot](./Slot-Grid.md#knobs-per-slot)): after a slot change a knob or fader does nothing until it reaches the parameter's current value. The picture shows where that is, so you see at once how to set the MIDImix for the slot you just triggered:

- **Knob:** a dashed amber needle and a dot on the ring at the parameter's value, and an amber arc with an arrow from the knob's position to it. Turn the knob along the arc.
- **Fader:** a dashed amber cap at the parameter's value and an arrow beside the fader from its cap to it. Move the fader along the arrow.
- The label stays dimmed until the control has caught the value; then everything looks normal again.
- If the control has not sent its position yet (it still shows **?**), only the target shows. Point at the control: the tooltip says "Move to catch" and the target in percent; with a known position it says which way and how far ("Move down to 25 % to take over (now 100 %)").
- A fader assigned twice (in two slots) shows the target of the slot that is focused now.
- If the parameter sits outside the binding's **Min** to **Max**, the target sits at the end of the travel and the tooltip says so.

## Sensitivity

Every parameter mapping has a **Sensitivity** slider: in its **MIDI Mapping** card, in the control's popover and in the right-click menu of the parameter name. It sets how strongly the signal moves the parameter between **Min** and **Max**, which stay as they are.

- **1×** (middle): the full signal moves the parameter from Min to Max.
- **Above 1×** (up to 10×): a quieter signal or a shorter turn already reaches Max. Use it when Live Notes hears quiet music.
- **Below 1×** (down to 0.1×): the parameter only moves part of the way.

Dragging acts at once; the project saves the value when you let go. Double-click sets 1×. Mapping the parameter to another signal starts at 1× again. Toggle buttons have no sensitivity: they only switch between Min and Max.

## A control's popover

Click a control to open its popover:

- every target it drives, with its kind (Parameter, Transport, Marker, Slot) and, for the MIDImix MUTE row, whether it is the **Solo** layer (hold SOLO and press MUTE);
- for parameters: **Min**, **Max**, **Invert**, **Damp**, [**Sensitivity**](#sensitivity) and, on buttons, the press mode (**Toggle**, **Momentary**, **Set**), the same settings as in the MIDI Mapping panel;
- **Remove** next to each target;
- **Assign…**: the next **Learn MIDI** anywhere in the editor (a parameter in Properties, Play/Pause in Settings, a marker or a slot) binds to this control as if you had touched it. If a learn is already waiting, the button names it and binds it at once. A knob or fader sends a CC, which only parameters accept; transport, marker and slot actions need a button.
- **Re-learn** (custom presets only): touch the real control once to record what it sends. **Factory message** undoes it.

The clicked control stays selected: a cyan ring, and a line under the picture names it. While it is selected, the MIDI menu of every parameter name in Properties offers **Assign to <control>** next to **Learn MIDI**, so you can assign without touching the controller. **×** on that line clears the selection.

## From a parameter's right-click menu

Every number parameter of an effect has this menu, also the ones that can take a node source (`ParameterSourceNumberRow`). While a node drives the value, the menu has no **Learn MIDI**: MIDI would not move it.

The MIDI menu of a parameter name in Properties also has an entry for the controller this panel shows, for example **Akai MIDImix ▸**. It lists **Knobs row 1**, **Knobs row 2**, **Knobs row 3** and **Faders** (strip faders and the master fader); a generic controller lists its knobs. Each control shows what it drives now (**free** when nothing), and clicking one assigns the parameter to it, the same as **Assign…**. Buttons are not listed: a parameter slider takes a knob or a fader. The control the parameter is on has a check mark, and the entry names its code (for example **K1.2**). While the controller is unplugged or MIDI is off, the entry says **not connected**; the assignment works once it is back.

## Custom presets: re-learn the controller map

The picture uses the MIDImix factory map, which is right for a unit as it ships; there is nothing to set up. Only if your unit runs a custom preset, open **⋯ → Re-learn controller map (custom presets)…** and touch each control once when it is highlighted: knobs row by row, then the MUTE row, the REC ARM row, the faders and the side buttons. **Skip** keeps a control as it is, **Back** returns to the previous one, **Done** stops.

- One deliberate touch per step: **SEND ALL** and anything that arrives from several controls at once is ignored.
- If the touched control sends what another control of the map already sends (probably the wrong one), the panel asks: **Use anyway** or **Ignore**.
- While the map differs from the factory map, the toolbar shows a **custom map** badge. **⋯ → Reset to factory map** returns to the factory map. Mappings you already made keep firing meanwhile.

## Assignment plan

**⋯ → Save as PNG** saves the picture with every label, plus a legend of all assignments (control, its MIDI message and the full name of each target). **Print / PDF…** opens the print dialog with the same page; choose "Save as PDF" there for a PDF. Print it and keep it next to the controller.

## Buttons: Toggle, Momentary, Set

A parameter on a button (a note) has a press mode, switchable on its mapping card and in the control's popover:

- **Toggle**: each press switches between **Min** and **Max**; the button light shows which. New button assignments start as Toggle.
- **Momentary**: **Max** while you hold the button, **Min** when you let go.
- **Set**: the press sets the value from how hard it was hit (the MIDImix always sends full) and it stays.

The mode is saved with the project. Assignments made before press modes keep their behaviour: Set, or Momentary where **Gate** was on.

## Button LEDs

The button lights show whether a button's function is on: **lit = on, dark = off**. Buttons without an assignment stay dark. The picture shows the same lights in the device's colours: MUTE yellow, REC ARM red.

- **Parameter** on a button: lit while the parameter sits in the upper half of its range, so a **Toggle** button is lit while it is on, a **Momentary** one while held. **Invert** turns this round.
- **Play/Pause**: lit while playing. **Slot**: lit while that slot plays on a layer. **Stop** and marker jumps have no state and stay dark.

The MIDImix forgets its lights when it is plugged in and after **SEND ALL**, so all lights are sent again on connect and after SEND ALL; a pressed button gets its real light again right away. The lights follow the editor whenever MIDI is on, also with the panel closed. **Button lights show on/off** in the **⋯** menu (on by default) switches them off.

## Technical details

- **Factory map (MIDImix, channel 1).** Knobs per strip, top to bottom: CC 16–18, 20–22, 24–26, 28–30, 46–48, 50–52, 54–56, 58–60. Faders CC 19, 23, 27, 31, 49, 53, 57, 61; master CC 62. MUTE notes 1, 4, 7 … 22; with SOLO held 2, 5, 8 … 23; REC ARM 3, 6, 9 … 24; BANK LEFT 25, BANK RIGHT 26, SOLO 27. SEND ALL has no message of its own: it sends every knob and fader value. The map matches Ardour's `AKAI_MIDIMix_Normal_Mode` and `AKAI_MIDIMix_EQ_Mode` binding maps and published MIDImix code. LEDs are lit with Note On on the button's note: velocity 127 on, 0 off; the MIDImix knows no brightness levels. The BANK buttons are assumed to light yellow.
- **Live view.** Every control listens to its own messages and redraws at most once per screen frame, so a moving knob redraws only its own ring. A value counts from the moment MIDI is on, also while the panel is closed. The glow is an activity level per control: it rises over about 60 ms while messages keep coming, holds, and fades over 0.8 s after the last one. One animation-frame loop writes the glow opacities directly; nothing restarts per message.
- **Press modes.** `press` on the parameter binding (`'toggle' | 'momentary' | 'set'`, notes only); `gate` mirrors Momentary for older builds. The dispatcher asks `midiButtonPress.ts` for each binding's Note-On value: Toggle sends 0 when the parameter is on, else 127.
- **LED sync.** `midiControllerLedSync.ts` runs while MIDI is on (started by `useMIDIRuntime`), works out lit/dark per LED button from the mappings and the editor state, and sends only the notes that changed (`midiControllerLeds.ts`). A burst of 16 or more different knob/fader CCs within 150 ms counts as SEND ALL and resends all lights.
- **Pickup view.** `midiSlotScope.ts` tracks per binding whether it has picked up and notifies `subscribeMIDIPickup` listeners when a knob catches its value, a slot becomes focused (its knobs have to pick up again) or a binding is learned. `midiPickupView.ts` turns the parameter's current value into a knob position 0..1 (the inverse of the CC mapping: Min, Max and Invert applied). Each control with pickup bindings has its own watch: it refreshes at once on a pickup change and about 20 times per second while one of its bindings still waits (parameters can move on their own: keyframes, the slider). Only a control whose target or state changed re-renders; the poll stops once everything has picked up. Bindings without pickup (and notes) never wait.
- **Device filter.** The picture follows the Web MIDI input chosen in the panel. Internal sources (Live Notes) carry no input id and always show.
- **Where things are saved.** The re-learned controller map, the chosen device and profile, learned grid controls, own labels, the folded state of the picture (tab and panel) and display choices are saved in this browser (`localStorage` `masterselects-midi-controller`); they belong to the controller, not to a project. The photo lives in the project folder under `Raw/midi-controller/` with a small `backgrounds.json`. The assignments themselves are the project's MIDI mappings ([Editor window internals: MIDI Control](./UI-Panels-Internals.md#midi-control)).
- **Code.** Profile and positions: `src/services/midi/controller/midiControllerProfiles.ts` (positions measured on a rectified photo, normalised to the device outline). Labels: `midiControllerLabels.ts`. Mapping to controls: `midiControllerAssignments.ts`. Assign without hardware: `midiControllerAssign.ts` (sends the control's message through `dispatchMIDIInputMessage` while a learn waits; the Properties flyout uses `assignParameterToMIDIControl` in `src/components/panels/properties/MIDIParameterMappingMenus.tsx`). Raw input view: `src/services/midi/midiInputMonitor.ts`. Panel: `src/components/panels/midiController/`.
