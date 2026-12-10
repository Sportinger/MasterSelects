# Screen Capture

Screen Capture records your screen, one window or a browser tab straight into your project, with its sound and your voice if you like. Use it for tutorials, to grab a software demo for a projection, or to record a video call. Pick a source, check the **Preview**, set the **Recording settings**, then **Record**; with **Place on timeline** the recording lands on your timeline.

You need an open project and a browser that can share your screen.

<!-- picture pending: kind=editor-shot; shows=the Capture panel while a browser tab is previewed, before recording; callouts=1 Browser tab, 2 Preview, 3 Recording settings, 4 Place on timeline, 5 Record; state=a project open, Capture panel opened from View > Panels, a browser tab with a playing video chosen in the picker, Source audio on, Microphone off, Place on timeline on; caption=1 — Browser tab: the kind of source. 2 — Preview: what will be recorded. 3 — Recording settings: frame rate, quality and sound. 4 — Place on timeline: put the recording on the timeline. 5 — Record: starts the recording. -->

## Try it

1. Open a project. A recording is copied into the project, so the panel needs one; **Create project** makes one right there.
2. Choose **View → Panels → Capture**.
3. Click **Browser tab**, **Window** or **Screen**. Your browser's sharing picker opens; pick what to record. The panel shows a preview.
4. Press **Record**. **Pause** and **Resume** as you like.
5. Press **Stop & import**. The recording lands in the **Recordings** folder of the Media panel.

**Tip:** for a video with sound, pick **Browser tab**. Tabs share their sound most reliably; many windows and whole screens give none.

## Options

### Choose source

**Screen** (the whole display), **Window** (one application) and **Browser tab** tell the browser what you want to share. The browser's picker makes the final choice; you can still pick something else there. After every reload the browser asks again. **Release source** ends the preview without recording.

### Recording settings

**Frame rate** – **30 fps** or **60 fps**. 30 is enough for slides and software, 60 for smooth movement such as a game or a scrolling page. Default 30 fps.

**Quality** – how many bits the recording gets: **Balanced · 6 Mbps**, **Quality · 12 Mbps** or **High · 20 Mbps**. Balanced keeps text sharp on most screens; choose High for fine detail or fast motion. A minute weighs about 45 MB at Balanced and about 145 MB at High. Default Balanced.

**Output scale** – greyed out. Scaling and cropping a recording are built, but not switched on yet on masterselects.com; recordings keep the source's size.

**Microphone device** – which microphone to use, **System default** or one by name. Shown while **Microphone** is on.

**Include cursor** – records the mouse pointer. Greyed out when the source cannot leave it out. On by default.

**Microphone** – mixes your voice into the recording. Off by default.

**Source audio** – records the tab's or the system's sound. It disappears when the chosen source gives no sound; the panel then says so, and the microphone still works. On by default.

**Mute tab locally** – for a browser tab with sound: you stop hearing the tab while it is recorded. It is not echo cancellation: a microphone near your speakers still picks the sound up. Off by default.

**Place on timeline** – puts the finished recording on the timeline, on a track above your current edit. Undo removes the clip and keeps the recording in the Media panel. Off by default.

Once a source is chosen, the cursor, sound and microphone settings lock; while recording, all settings lock. Changes apply to the next source. All settings stay in this browser.

### While recording

**Duration**, **Estimated size** and **Dropped frames** run along while you record. Meters show the level of **Source** sound and the **Mic**. **Pause** holds the recording, **Resume** carries on, and the paused time is left out of the file. **Stop & import** ends it. Stopping the share in the browser's own bar ends and imports it too.

While a recording runs, a pulsing **REC** sits in the top toolbar, left of the credits. It stops pulsing while paused. Click it to bring back the Capture panel.

Before you start, the panel warns when the browser may not have enough storage for a long recording.

### Unfinished recordings

If the tab closes or reloads during a recording, **Unfinished recordings** lists it the next time you open the panel, with its start time. **Restore** imports what was saved into **Recordings**; it appears only when something usable was saved. **Dismiss** deletes it. A restored recording may be a little shorter than the session: its last seconds can be missing. A recording is never imported twice.

## Limits

- The browser always asks for permission, and only after a click.
- Protected video (DRM), windows of programs that run as administrator and some system windows record as black.
- On Linux with Wayland, the desktop's sharing dialog is used and the frame rate can be lower.
- Recordings are WebM or MP4, whichever your browser makes, at the size of the source.

## Technical details

Recordings go into the project's RAW folder and the root **Recordings** folder of the Media panel. The length of the clip comes from the finished file, so linked video and sound keep the whole recording. Recording methods, recovery and diagnostics: [Screen Capture internals](./Screen-Capture-Internals.md).

Related: [Live Inputs](./Live-Inputs.md) put a live screen or camera on the timeline without recording · [Media Panel](./Media-Panel.md)
