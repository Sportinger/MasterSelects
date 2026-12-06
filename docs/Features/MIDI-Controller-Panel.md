# MIDI Controller Panel

The MIDI Controller panel shows your hardware controller as a picture. Every knob, fader and button carries a short label of what it drives, and it moves when you touch the real control: knobs get a value ring, faders fill up, pressed buttons light, and a control flashes when its MIDI arrives. Controls with nothing assigned stay empty, so you see at a glance what is free.

Open it from **View → Panels → MIDI Controller**, or from the **+** menu of any dock tab bar (group **Audio**).

1. If the panel says **MIDI is off**, click **Enable MIDI**. The browser asks once for MIDI access.
2. Pick your controller in the device list at the top. A known device (the Akai MIDImix) gets its own picture; any other controller gets a grid of the controls it sends.
3. Turn a knob: its ring follows. Click a control to see everything it drives.

**Tip:** a knob or fader shows **?** until it has sent its position once. Press **SEND ALL** on the MIDImix and every knob and fader sends its position at once. Mapped parameters jump to those positions too.

## The picture

The Akai MIDImix comes as a clean built-in drawing. The labels sit where tape would go: under each knob row, between the MUTE and REC ARM rows and at the foot of each fader. Each label names the parameter first and the clip second ("Blur Amount" over "Stage Wide"); in a small panel the text gets shorter instead of smaller. A control with several targets shows the first one and "+N". A slot-scoped assignment has a purple frame around its label.

**Your own photo.** Open the **⋯** menu and choose **Choose photo…**. The photo is stretched to the device outline, so crop it to the edges of the device first (a straight, top-down picture works best). It is saved in the project folder, next to the project's media, so it travels with the project. Switch between **Drawing** and **Photo** in the same menu; **Remove photo** deletes it from the project. Without a saved project the photo is kept until you reload.

**Other controllers.** A device without a built-in profile shows a grid: every CC and note it sends gets a cell as soon as it arrives, and every MIDI mapping in the project gets one too. **Forget learned controls** in the **⋯** menu clears the grid. You can also switch the profile by hand in the second list at the top.

Assignments on a channel or number that no control of the picture sends are listed under the picture.

## A control's popover

Click a control to open its popover:

- every target it drives, with its kind (Parameter, Transport, Marker, Slot) and, for the MIDImix MUTE row, whether it is the **Solo** layer (hold SOLO and press MUTE);
- for parameters: **Min**, **Max**, **Invert**, **Damp** and, on buttons, **Gate**, the same settings as in the MIDI Mapping panel;
- **Remove** next to each target;
- **Assign…**: the next **Learn MIDI** anywhere in the editor (a parameter in Properties, Play/Pause in Settings, a marker or a slot) binds to this control as if you had touched it. If a learn is already waiting, the button names it and binds it at once. A knob or fader sends a CC, which only parameters accept; transport, marker and slot actions need a button.
- **Calibrate**: touch the real control once to record what it sends. **Factory message** undoes it.

The clicked control stays selected: a cyan ring, and a line under the picture names it. While it is selected, the MIDI menu of every parameter name in Properties offers **Assign to <control>** next to **Learn MIDI**, so you can assign without touching the controller. **×** on that line clears the selection.

## Calibrate

The MIDImix map in the panel is the factory map. If your unit runs a custom preset, click **Calibrate** in the toolbar and touch each control when it is highlighted: knobs row by row, then the MUTE row, the REC ARM row, the faders and the side buttons. **Skip** keeps a control as it is, **Back** returns to the previous one, **Done** stops. A control that sends its factory message keeps no override; **Reset calibration** in the **⋯** menu returns to the factory map. Mappings you already made keep firing while you calibrate.

## Assignment plan

**⋯ → Save as PNG** saves the picture with every label, plus a legend of all assignments (control, its MIDI message and the full name of each target). **Print / PDF…** opens the print dialog with the same page; choose "Save as PDF" there for a PDF. Print it and keep it next to the controller.

## Button LEDs

With **Light assigned buttons** on (**⋯** menu, on by default), the MIDImix lights every MUTE, REC ARM and BANK button that has an assignment and darkens the others. The panel sends the lights while it is open.

## Technical details

- **Factory map (MIDImix, channel 1).** Knobs per strip, top to bottom: CC 16–18, 20–22, 24–26, 28–30, 46–48, 50–52, 54–56, 58–60. Faders CC 19, 23, 27, 31, 49, 53, 57, 61; master CC 62. MUTE notes 1, 4, 7 … 22; with SOLO held 2, 5, 8 … 23; REC ARM 3, 6, 9 … 24; BANK LEFT 25, BANK RIGHT 26, SOLO 27. SEND ALL has no message of its own: it sends every knob and fader value. The map matches Ardour's `AKAI_MIDIMix_Normal_Mode` and `AKAI_MIDIMix_EQ_Mode` binding maps and published MIDImix code. LEDs are lit with Note On (velocity 127 on, 0 off) on the button's note.
- **Live view.** Every control listens to its own messages and redraws at most once per screen frame, so a moving knob redraws only its own ring. A value counts from the moment MIDI is on, also while the panel is closed.
- **Device filter.** The picture follows the Web MIDI input chosen in the panel. Internal sources (Live Notes) carry no input id and always show.
- **Where things are saved.** Calibration, the chosen device and profile, learned grid controls and display choices are saved in this browser (`localStorage` `masterselects-midi-controller`); they belong to the controller, not to a project. The photo lives in the project folder under `Raw/midi-controller/` with a small `backgrounds.json`. The assignments themselves are the project's MIDI mappings ([UI Panels: MIDI Control](./UI-Panels.md#midi-control)).
- **Code.** Profile and positions: `src/services/midi/controller/midiControllerProfiles.ts` (positions measured on a rectified photo, normalised to the device outline). Labels: `midiControllerLabels.ts`. Mapping to controls: `midiControllerAssignments.ts`. Assign without hardware: `midiControllerAssign.ts` (sends the control's message through `dispatchMIDIInputMessage` while a learn waits). Raw input view: `src/services/midi/midiInputMonitor.ts`. Panel: `src/components/panels/midiController/`.
