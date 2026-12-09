[Back to Docs](./README.md)

# Track groups

Track groups fold tracks into named folders in the track list, like folders in After Effects or group tracks in Ableton. Put all lights, all titles or all background layers into one group, collapse it to a single row, and the timeline stays clean. A group organises the list: the picture still stacks in track order, and collapsed tracks still render and play. A video group can also run its content on its own clock ([Free run](#free-run)).

**Quick start:** click a track header, Shift+click another one, press **Ctrl+G**. Double-click the new group's name to rename it, click the arrow to collapse it.

## Working with groups

- **Group tracks.** Select track headers (click, Ctrl+click adds one, Shift+click selects a range) and press **Ctrl+G**, or right-click a header and choose **Group Tracks**. Without a header selection, Ctrl+G groups the tracks of the selected clips. The group appears where its first track was; its tracks move together into one block.
- **Groups in groups.** Group tracks that already sit in a group and the new group lands inside it. Select group headers and press Ctrl+G (or **Group into New Group** in a group's menu) to wrap whole groups. Each level is indented a little more.
- **Collapse.** The arrow on the group header folds the group to one row. The row shows merged bars where the group's clips are, so you still see where content sits.
- **Move.** Drag a track by its grip onto a group header to put it inside; onto the top edge of a header to place it above the group. A track dropped next to a track in a group joins that group; next to an ungrouped track it leaves its group. Drag a group by its grip to move it with everything inside.
- **Ungroup.** **Ctrl+Shift+G** dissolves the selected group: its tracks and inner groups move up one level and keep their order. With tracks selected, it takes them out of their group. The menus offer the same as **Ungroup** and **Remove from Group**.

Video tracks and audio tracks (audio, MIDI, score) cannot share a group.

## Options

**Arrow** – collapses or expands the group. Display only; it never changes what plays or renders. Expanded by default.

**Name** – double-click to rename; Enter keeps it, Escape cancels. New groups are called "Group 1", "Group 2" and so on.

**Count** – how many tracks and groups sit directly inside.

**Group Color** (right-click the group header) – tints the group header and the left edge of its tracks. Same colours as clip labels; none by default.

**S (solo)** – solos the group. Its tracks count as soloed, as if each had its own solo on. Off by default.

**Eye** (video groups) – hides every track inside. Turn it back on and each track shows or stays hidden as its own eye says. On by default.

**M (mute)** (audio groups) – mutes every track inside, during playback and export. Each track's own mute is kept. Off by default.

**Lock** – locks every track inside against edits: move, trim, split, delete and dropping new clips are refused, as on a locked track. Off by default.

**Repeat (free run)** (video groups) – the group's clips loop on the group's own clock, also while the timeline is paused. Also in the group context menu as **Free Run**. Off by default. See [Free run](#free-run).

A group switch never overwrites the switches of its tracks; the two combine. A track inside a hidden group, or inside a group in a hidden group, is hidden; a track is muted, soloed or locked when it or any of its groups is. Track headers inside a switched group show the inherited state greyed.

## Free run

A free-run group behaves like a free-run composition clip that spans the group's content. Switch it with the repeat button in the group header or **Free Run** in the group context menu; the button is lit while it is on.

- **Range.** The group's content range runs from the first clip start to the last clip end on all tracks inside the group, inner groups included. Reason: the group then loops exactly what it holds, and moving or trimming a clip changes the loop the way it would change a precomposed composition.
- **Clock.** While the playhead is inside that range, every clip on the group's tracks is evaluated at the group clock instead of the playhead: keyframes, effect time (`timelineTimeSeconds` of compute effects), transitions, videos (they play) and composition clips. The clock loops the range forward at 1x on the composition's frame grid, starts when the group enters the picture and restarts after it left it.
- **Outside the range** the group shows nothing, as a clip outside its range would. A hidden group, or one silenced by a solo elsewhere, runs no clock and costs no rendering.
- **Groups in groups.** A free-run group inside a free-run group runs its own clock; the outer group's clock decides whether the inner range is reached. A plain group inside a free-run group simply follows the outer clock.
- **Video only.** Audio groups cannot run free, and audio (also the linked audio of composition clips in the group) stays on the timeline. Reason: looping audio against the timeline is a different feature (mixdown, sync), and the use case is visuals that must keep living.
- **Where it acts.** In the preview of the composition that holds the group. When that composition is nested in another one, its content follows the composition time; use **Free Run** on the composition clip there (Transform tab), or group the composition clip's track in the parent and make that group run free.
- **Export** ignores free run and renders on timeline time, so exports stay deterministic ([Preview: Free Run](./Preview-Frame-Internals.md#free-run)).

## Shortcuts

| Keys | Action |
|---|---|
| Ctrl+G | Group the selected track headers (or the tracks of the selected clips) |
| Ctrl+Shift+G | Dissolve the selected group, or take the selected tracks out of their group |

Both can be changed under **Keyboard Shortcuts** ("Group Tracks", "Ungroup Tracks").

## Limits

- A group is always one unbroken block of tracks; a track dragged next to a track outside the group leaves it.
- Every grouping step is one undo step. Collapsing and expanding are undo steps too.
- The composition-switch animation shows the groups of the composition you leave.
- Group switches act wherever the editor reads tracks: preview, export, audio and MIDI playback, nested compositions and the timeline's own editing. A few side paths (for example some AI tools that check a track's own lock first) still see only the track's own lock and report the edit as refused later.

## Technical details

**Saved projects.** Each composition stores its groups (`trackGroups`: id, name, parent group, collapsed, colour, the four switches and `freeRun`; default values are left out) and each grouped track stores its innermost group (`trackGroupId`). Projects without groups save and load exactly as before. On load the editor repairs broken data: groups without tracks, unknown parents and loops are dropped, and scattered members are pulled back into one block.

**Render order.** The track array order stays the compositing order. Groups add no layer, no blend and no effect of their own.

**AI tools.** `createTrackGroup` (name, trackIds, optional parentGroupId, groupIds, collapsed, labelColor), `setTrackGroupCollapsed`, `moveTracksToGroup` (groupId or null, trackIds and/or groupIds, beforeId/afterId), `ungroupTracks` (groupId, or trackIds), `renameTrackGroup` and `setTrackGroupState` (visible, muted, solo, locked, freeRun for video groups, labelColor). Every result lists the groups. `getTimelineState` returns `trackGroups` (id, name, parentGroupId, section, collapsed, switches, freeRun, labelColor, trackIds, childGroupIds) once a group exists, and each grouped track carries `trackGroupId`.

These tools work through the dev bridge (`/api/ai-tools`, MCP `bridge_call_tool`) and the Direct tool surface. The normal chat does not have them yet:

- The hosted chat agent (kernel, Fast V2) works from a pinned tool catalog with a fixed digest. The group tools are listed as pin-pending (`KERNEL_PIN_PENDING_EDITOR_TOOL_NAMES`), so they stay out of that catalog until the kernel pins a new one.
- The FlashBoard chat offers its provider a capped tool list. The group tools are deferred there and fall behind the cap, like other late additions.

Until then the chat can read groups through `getTimelineState` but cannot create or change them.

**Code.** Tree model and repair: `src/stores/timeline/trackGroups/trackGroupModel.ts`. Combined switches: `trackGroupEffectiveState.ts` in the same folder. Store actions: `src/stores/timeline/trackGroupSlice.ts`. Free run: `src/services/freeRun/freeRunTargets.ts` (group ranges) and `src/services/layerBuilder/freeRunLayerTiming.ts`. Header and lane rows: `src/components/timeline/trackGroups/`. AI tools: `src/services/aiTools/definitions/trackGroups.ts` and `handlers/trackGroups.ts`. Tests: `tests/unit/trackGroupModel.test.ts`, `trackGroupStore.test.ts`, `aiToolTrackGroups.test.ts`, `freeRunTrackGroupStore.test.ts`, `freeRunPreview.test.ts`.
