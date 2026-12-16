# Collaboration Protocol

[Back to feature index](./README.md)

The exact rules of working together, and how it is built. How to use it, step by step with pictures:
[Working together](./guides/working-together.md).

Your own edit shows at once and never waits for the network; the others see it a moment later. Nothing is locked, and
everyone keeps their own layout. A shared project can no longer be opened by MasterSelects versions from before sharing.

## When two people change the same thing

The order in which edits reach the sequencer decides. Every device applies the same rules to the same order.

| Situation | Result |
|---|---|
| Different fields of one clip | Both stay |
| The same field | The later value wins; the other author is told |
| Both add an effect to one clip | Both effects stay |
| A clip moves while one before it is ripple-deleted | The move follows the ripple |
| Both ripple-delete the same clip | The gap closes once |
| They ripple-delete different clips | Both gaps close |
| A clip is added behind a ripple delete | It shifts with the rest |
| Each trims one end of a clip | Both trims apply |
| A clip is split while someone moves it | It is split at its new place |
| Both move the same clip | The later place wins |
| A clip lands where another just arrived | Rejected, the author is told (MIDI tracks allow overlaps) |
| An edit reaches a deleted clip | Not applied, the author is told |
| A clip is deleted with a change its deleter never saw | Deleted, the author of the change is told |
| One deletes a track, one adds a clip to it | The second edit is rejected, its author is told |

Each row has a test in `tests/unit/collabConflictRules.test.ts`.

**Undo is personal.** It takes back your own last step and keeps newer changes of others. If others
built on your step, undo leaves it and says so.
A late result of your own step (the media of a paste loading, a waveform) belongs to that step, so
undo still takes the whole step back (`src/services/collab/UndoStack.ts`, test in
`tests/unit/collabSharedProject.test.ts`).

If someone replaces your value at the same moment, a note says so. **Use mine** puts your value back.

## Working offline and edits that were not applied

[How to use it](./guides/working-together.md#work-offline). Edits made offline are made again on the shared state, in the
order you made them. An edit that no longer fits stays under **Not applied** in the History panel, on your device, until
you deal with it.

## Variants

[How to use them](./guides/working-together.md#try-something-in-a-variant). The rules of **Take over**:

- It is one undo step. Linked clips, and clips that have to make room, come along.
- If you only changed the look of a clip, it stays where the original has it now, and the other way round.
- If a clip of the original is in the way, nothing is taken over and the panel names that clip.
- Settings of the composition itself (size, frame rate, markers, master audio) are not taken over.

## Seeing each other

[How to use it](./guides/working-together.md#see-where-the-others-are). Selections, pointers and playheads appear in every
panel you both have open. In the timeline and the preview you see them only while you are both in the same composition
or variant. Clips and values move on your screen while the other person still drags them.

## Watching and commenting

[How to use it](./guides/working-together.md#get-feedback-with-a-review-link). The Share dialog shows who is watching.
Comments also work in a project that is not shared.

- A comment belongs to the moment of the clip it was made on. It moves along when you move, trim, split or slow down
  that clip. If the moment is no longer in the cut, the comment stays in the list as "Clip removed".
- People with the comment role change only their own comments. People who edit can also resolve and delete those of others.
- The live picture needs a direct line between the two devices. It never goes through the relay. Comments do.

## Assistants

Others see the assistant of a person like a person: with an own circle and colour, and marks on the clips it edits.
Several can work at once. Assistants in one window share its open composition.

This part is built, but not switched on yet on masterselects.com.

The chat has a switch for what the assistant edits. **Live** changes the open composition, as one undo step per
request. **Suggest** makes a variant, and the History panel then offers its clips to take over one by one. If you go
back to the original while the assistant works, its edits are refused, so the original stays as it is.

## Several tabs

Open the same project in two tabs or windows and edit in both. This needs no account, network or Share
button. Layout, selection and playhead stay separate per tab. If one tab closes, the other goes on.
**Save permanently** asks you to close the other tabs first.

Tabs with different editor versions (right after an update) do not edit together: the later one is read-only
until you press **Take over editing**. The other tabs then become read-only. Reload old tabs to edit together again.

## Working in a network without internet

This part is built, but not switched on yet on masterselects.com.

On a stage or on location, one computer can share a project with the devices in the same network. Nobody needs an
account or internet.

1. Start the [Native Helper](./Native-Helper.md) on the main computer and open the project there.
2. Choose **Share**, then **In this network only**, and create a link.
3. Open the link on the other devices, or scan its code with a phone or tablet.

The project can be reached while it is open on the main computer. **Close to network** in the Share dialog ends that
for all devices until you open it again. Everyone keeps editing their own copy when that
computer or the network fails, and the copies come together again afterwards. If the main computer gets another
address, open a new link in the already open project.

Open the link once on each device while it still has internet. The device then keeps the editor (about 160 MB) and
can start without internet. Online it always loads the current version. AI models and other downloads are not kept.

If a device cannot reach the main computer, allow the Native Helper in its firewall (UDP port 9878). Guest networks
often block connections between devices.

## Media

[How to use it](./guides/working-together.md#videos-sound-and-3d-models). Every device ends up with the originals, which
travel only over a direct connection; previews bridge the time until then. Before an export the editor says which originals
are missing. Files without a preview version, such as 3D models, also come
through the relay up to 100 MB. A project kept in the cloud can also keep its media there, sealed, so they come while
nobody else is online ([Media in the cloud](#media-in-the-cloud)); originals from there never over mobile data.

With a picture from another computer, moving pictures are small; as soon as you stop, the exact full picture follows. The
other person's playhead and view stay as they are. After **Stop** the person has to be allowed again. Your own other
devices need no question. Animatics and FFmpeg exports always run on your own device.

## Running a show together

This part is built, but not switched on yet on masterselects.com.

On the computer at the projector, open the list of people and tick **This computer shows the output**. Everyone who
may edit then has three buttons in the top bar:

- **Go** plays the output from your own playhead.
- **Show frame** shows the frame at your playhead and stays there.
- **Pause** stops the output.

Until you press one, your playhead is yours: you can prepare the next scene while the show runs. Edits reach the
output at once. The output computer ignores the keyboard, and after a reload it goes on where the show is by then. The
top bar warns if it plays previews instead of originals. All of this also works in a local network without internet.

Sound, colour and edit can work at the same time: everybody opens their own workspace in the bar at the bottom, and
layouts stay private.

## Replay

In the History panel, choose **Replay** to watch how the open composition grew, edit by edit, with the name of who
made each one. It shows the clips on the timeline, not the picture. Alone, **Restore** takes the project back to that
edit. With others in the project it is off, because it would take back their work.

## Technical details

Code: `src/collab/` (pure protocol, no browser objects), `src/services/collab/` (editor and network),
`workers/collab-room/` (Cloudflare), `functions/api/collab/rooms/[id].ts` (access). Types:
`src/collab/protocol.ts` and `src/collab/room/roomProtocol.ts`. Messages are only ever extended;
an incompatible change raises `COLLAB_PROTOCOL_VERSION`, a change of the rules `COLLAB_RULES_VERSION`.

### Operations

An operation is derived from a finished editor transaction, so every edit (human, agent or tool) takes
the same path. Its steps: `set`, `insert`, `remove`, `move`, `create`, `delete`, `blobs`, `place`
(a clip's time, resolved against its neighbours) and `ripple`. A step carries the value its author saw,
which is how replaced values are noticed. Undo and redo are ordinary operations with `guard` steps that
apply only while the value is still the author's. Their deletions come first: a guarded list removal keeps
the entry while its object exists, so undoing a paste that made a new track removes the track and its list
entry together (`tests/unit/collabSharedProject.test.ts`). A background result of the same device that arrives
before the sequencer confirms the own step stays part of that step, and showing shared media on another device
keeps the clips' waveform and analysis references (`tests/unit/timelineClipReloadRuntime.test.ts`), so it does not
change other people's clips.

While a drag is open, the touched objects keep their local value and catch up when it ends. Changes
also wait during an export.

### Sequencer

The sequencer orders operations and checks membership, role and size. It never reads the payload, so
the same protocol carries encrypted content.

1. The device sends `hello` with its position and gets `welcome`.
2. It sends operations with a gapless `deviceSequence`; resending is therefore safe. `resend` asks for a gap.
3. Everyone receives `operations` in one order. Unconfirmed own operations sit in a durable outbox.
4. A device that is new or too far behind starts from a `snapshot`.

Payloads may hold 8 MB of text. An author whose operation is turned down gets `refused` or a notice.

### Presence

`presence` carries a small JSON state per device (up to 14,000 characters; the sequencer accepts 32K once sealed). The sequencer passes it on
and never stores it; `null` means the device left. A device sends
`{ tabs: { [tab]: PresenceState } }` (`src/stores/presenceStore.ts`), including the playhead, the view and
the unfinished edit as an operation. That preview is only shown: it never enters the project, and own
edits leave out values they picked up from it.

### Shared text

Behind the part `text` (`COLLAB_FEATURES`, unannounced, off by default) several people type in the same text at once.
The fields are entries of `SHARED_TEXT_FIELDS` (`src/collab/text/sharedText.ts`), not copies of the code: the text of
a text clip (`textProperties.text`) and of a 3D text clip (`text3DProperties.text`).

- **Rules per room.** A room shared while the part is on runs rules version 2 (`COLLAB_TEXT_RULES_VERSION`); the version
  is kept in the room record. Joining tries the version a new room would get here, then the other one.
  Editors without rules 2 are turned away with "needs another MasterSelects version" and lose nothing.
- **Moving a room to rules 2.** A room with rules 1 keeps "the later value wins" until someone with the part on and at
  least the edit role connects: that editor sends `raise-rules` on each connection (`services/collab/text/textRules.ts`),
  and again when the server's parts arrive later (an editor starts with the parts it remembered, which can still lack
  `text` on the first load after the part was turned on: `onPartsChange`).
  Away from the production site (a preview, a dev server) an editor asks only for rooms shared on its own origin
  (`sharedOn` in the room record), so a production invitation opened there by mistake moves no real project.
  The sequencer stores the new rules (in the cloud: in the Durable Object's room state, with the stored project) and
  turns every connection away with `rules`. Each editor then stores the new rules in its room record and starts again
  (a reload): the one that asked, and hidden tabs, at once; a person at work gets a **Reload** note, and the share
  chip says "Reload needed" (connection state `reload`; "No access" stays for a real lock-out). Own edits wait
  in the stored outbox and are sent with the new rules; an edit made under rules 1 means the same under rules 2.
  Editors that know only rules 1 stay turned away with the "newer version" note. Rules never go down. A viewer cannot
  move a room; a locked cloud room (unpaid storage) and a room ordered by an older device or server ignore the request; there the text fields say that the
  text typed last wins (`LaterTextWinsHint`), so nobody relies on merging unknowingly.
- **Step.** Typing travels as a `text` step: a Yjs update (Yjs 13.6.33, MIT, about 26 KB gzip, loaded only for such
  rooms) for one field and one epoch, encrypted like every operation. The Yjs state is stored next to the plain text
  (`textCrdt`), so a project still opens as plain text everywhere. Updates merge in any order and twice;
  the sequencer order only decides between a text step and a plain replacement of the text.
- **Epochs.** A text that was replaced as a whole (undo of a style edit, an older device, a paste) starts a new epoch
  seeded from the ordered text. Typing for an older epoch is not applied and its author is told.
- **Size.** When the state grows past 32 KB and 8 times its text, the next step starts a new epoch from the text and keeps
  the old state for 30 days, so typing still on its way (offline, slow line) is typed in again. After that it is lost
  with a log entry. Measured: about 8 to 18 bytes of state per character of text when people type for real.
- **Fields.** `useSharedTextDraft` (`src/components/collab/sharedText/`) keeps what a field shows apart from the stored
  text. Others' typing is laid under own unsent input (`rebaseText`), never over it; in a shared field every input is
  committed at once. The own caret follows its Yjs position (`ownTextCaretIn`), elsewhere a diff of the old and new text.
  A running IME composition is not touched; it is laid onto the newest text when it ends. Used by the Text tab, the
  preview text editor, the 3D text tab and the hook rows.
- **Undo.** Each person's typing is taken back by its own `Y.UndoManager`, others' typing stays. Undo reaches it in the
  order of the own work: the UndoStack holds a typing mark per uninterrupted run in one field. Ctrl+Z (and the
  browser's `historyUndo`) inside a shared field takes back the own typing of that field (`SharedProject.undoTyping`)
  and moves its mark to redo, so the project's Undo does not take it back twice. An edit with typing and other values
  (the Text tab sends both) sends its typing first: sending can hand in the room's answer to earlier typing, and the
  text session must then find the new typing among the own operations, or it would drop it as not placed and its
  undo with it. The project's Undo still reaches the typing first, and the other values do not end the run of typing.
- **Carets.** Presence carries `text` (Yjs relative positions, `shareTextCaret`, set on every selection change of a
  focused shared field). `useRemoteTextCarets` resolves the others' carets in the text shown here; `SharedTextCarets`
  draws them over a textarea or input (measured with a hidden copy of the field), the preview draws them with its own
  text layout (`textPreviewRemoteMarks.ts`). Assistants have no caret; the quiet mode hides them. A caret's name tag
  stands above the field's top edge over the caret's column (opening to the left in the right half), so it covers no
  letters in any line and takes no pointer events; while the caret is drawn, the person's frame around the field
  leaves the name out.
- **Preview.** A text clip's preview draws from its raster (`source.textCanvas`). Others' typing and Undo reach the
  editor through the projection (`editorProjection.ts`), which draws the raster again when the text properties of a
  text clip change, as the own edit does in `updateTextProperties`.

Tests: `collabText.test.ts` (merging, network faults, offline, epochs, size, undo, carets), `collabTextEditor.test.ts`
(the editor path with the real transaction coordinator, also 3D text), `collabTextField.test.tsx` (two people in the
same field: draft, caret after others' typing, Ctrl+Z per person, IME, long paste, joining mid-typing),
`collabTextRules.test.ts` and `collabRoom.test.ts` (moving a room of rules 1 on devices and in the cloud, the preview
lock), `collabTextOff.test.tsx` (with the part off the fields keep the 50 ms pause and the browser's undo, alone and in
a rules-1 room, and Yjs stays out of the main bundle). Two real browsers: `scripts/check-shared-typing.mjs`.

### Tabs of one browser

The writing tab speaks for the device. The others mirror its confirmed state and waiting list over a
`BroadcastChannel` (`src/collab/tabs/`). A Web Lock decides who writes next; that tab continues from the
stored head and adds what the files lack. An unshared project is ordered in memory while a second tab is
open; its files get no sharing marks. If the writing tab does not answer, the project opens read-only.
When a tab of another version takes over, the following tabs leave first, then the writing tab releases the files.
A following tab that loses its writer and cannot get the files for 4 s becomes read-only (`FollowerEvents.lost`).
Only one tab computes the waveform of a source; the others read the saved one (`oneTabPerSource`).

### Media lines

- Tabs of one browser hand each other the file itself (`media/tabFiles.ts`). Without sharing nothing else is used, also no service worker.
- Media use WebRTC lines of their own, so they never delay edits. Any device of the room can answer.
- A preview is an MP4 whose layout is fixed in advance: one slot of 1.5 MB per 2 seconds (`src/collab/media/streamFile.ts`). Only the filled part of a slot travels. `public/collab-media-sw.js` lets media elements read it and touches no other request.
- Originals of all media come in the background (`bringOriginals`), small ones first, without a size limit (`DIRECT_FILE`), and not while a picture from another computer is shown. On mobile data, or on a phone that does not tell its kind of connection, files above 10 MB (`MOBILE_FILE`) wait for one tap per project. Free space is checked first. A copy for a folder goes through browser storage, so it briefly needs double space.
- A received original is linked on this device only (`link`). A normal relink would reset the waveform and scene cuts for everybody.
- The cache `collab-media-kept` holds received pictures and what was offered by whom. After a reload without the other person, pictures and completely received previews are shown again, and the item says whose file it is. The reconnect dialog only asks for files that were linked on this device (`ownMissing`).
- Received pieces stay in the cache `collab-media-pieces` and are passed on. Originals go to `collab-originals` in browser storage; an interrupted copy continues.
- For a project in a folder, a file above 256 MB comes in parts (`originalDownload.ts`). Each part is removed once it is written to `Shared media`, so the copy needs the size of the file plus one part, not twice the size. If writing there fails, or the tab closes meanwhile, the file is loaded again; after a failure it stays in browser storage (`browserOnly` in the kept offer).
- A numbered 3D sequence (`sequenceFrames.ts`) is offered only by a device that has every frame. The offer lists them in `frames`, and `original` asks name the `frame`. It lies in a folder of its own in `Shared media`. The relay limit of 100 MB counts for all frames together. Editors up to 3.6.1 do not send sequences; the entry then says **Not sent**. A second tab of the same browser does not load a sequence itself. Test: `collabSequences.test.ts`.
- The status card that shows project loading, also on the phone, names shared media on its way in both directions: file, speed and, for originals, percent; opened, it lists each file with preview or original, size, person and direct line or relay. `TransferMeter` measures at the media line and is the only source, also for the percentage in the Media panel. Other tabs get the list from the tab that holds the line. Previews come piece by piece and have no total. Test: `collabTransfers.test.tsx`.
- 3D models and other files without a preview version only travel as originals: by themselves over a direct line and up to 100 MB through the relay (`mayUseRelay`), never numbered sequences. If one cannot come, a message says why and what helps, and the item in the Media panel keeps the reason or the loading progress. Test: `collabMediaNotes.test.tsx`.
- A file that exists only on another device so far does not stop the search for the other media, on opening or in the relink dialog. Test: `repositoryFilesMissing.test.ts`.
- `isStandIn(file)` marks previews. Nothing may hash, copy, analyse or export them as the original.
- Analyses and transcripts are fetched by artifact id and checked by hash. Files of the project's media folders are excluded.

### Rooms and handover

A room knows members and invitations, passes on connection data and decides which device orders. In
mode `device` a participant's editor runs the sequencer; in mode `room` the Durable Object does.

When the ordering device disappears, the room waits 5 s and gives the order to the device that knows
most of it. If the old one comes back first, it goes on at once. Each takeover opens a new term. The
list of terms (`OrderLineage`) shows where two histories part; a device on a lost branch takes the new
state and sends its own missing operations again. Direct lines survive a loss of the room.

### Connection and relay

Edits travel over encrypted WebRTC lines, directly where the networks allow it, otherwise through a
TURN relay that is free for users. The **People in this project** dialog says when the relay is in use.

- The worker hands out credentials for 4 hours. The key exists only as the worker secrets `TURN_KEY_ID` and `TURN_KEY_TOKEN`; without them there is no relay.
- `RELAY_ROOM_LIMIT_MB` (default 2000) limits a room per month. At the limit relay lines end and everyone in the room is told.
- Devices report their relay traffic; `GET /api/admin/collab-relay` lists it per month and room. The numbers rely on these reports, Cloudflare's own analytics are exact.
- Original media must not use a relay line, except files up to 100 MB without a preview version; they count towards the room's limit. The device that has the file checks this for every request (`PeerLinks.usesRelay`, `mayUseRelay`). At the limit the media item says "Relay limit".

### Local network

The helper lets a device stay only after the editor admitted it (`admit`). Until then it has 8 seconds and takes none of
the 64 places. Every connection name a browser chooses works once per helper run, so a recorded first packet opens
nothing, and a recorded packet repeated from another address cannot move a connection. There is no time window: devices
without internet may have a wrong clock. Someone who has or had a link can still start connections; they end after
8 seconds.

- The room runs as the same `Room` class in the writing tab of the main computer (`lan/lanRoom.ts`). Members and
  invitations are kept in the project journal `collab/lan-room`. The helper (`tools/native-helper/src/lan.rs`) only
  passes text between that tab and the devices.
- Devices reach the helper by WebRTC without signalling. The helper is an ICE lite endpoint with a fixed identity,
  and the link carries its addresses, port, certificate fingerprint and ICE password. The device checks the
  fingerprint; the room checks the invitation and the device's own secret.
- Edits, media and pictures then go directly between the browsers. Browsers hide their address behind an mDNS name
  that many networks do not resolve, so the room puts in the address the helper saw.
- A device asks the line itself (`ping`, answered by the helper): ICE also answers for lines that no longer exist.
- `collab-media-sw.js` opens the kept editor (`lan/offlineEditor.ts`) only when the server cannot be reached.

### Encryption

- `RoomSeal` (XChaCha20-Poly1305) encrypts everything that passes through a room on the server: edits, project state,
  presence and WebRTC connection data. The last one keeps the server from placing itself between two devices.
- The key of a shared project is created on the sharing device. It travels only in the invitation link behind `#`,
  which browsers do not send, and is stored with each member's copy of the project.
- The server still sees who takes part, their names and roles, when they edit, and how large edits are. Every text is
  bound to its sender and place, so it cannot be moved, but the server can withhold something.
- Invitation links look like `/editor?join#join=…`. If the part behind `#` is missing or cut off, the editor and the review
  page say so. A key that does not fit is reported after about 5 seconds.
- Where `guests` is off, joining through an editor link needs an account, except in the own network. Without one the dialog offers the sign-in
  at once. The link stays in this browser for up to an hour, so joining continues after the sign-in, also in the tab that
  the sign-in mail opens. Joining or closing the dialog removes it.
- A browser without WebGPU can join and edit the timeline, but its preview stays black; the dialog says so beforehand.
- Joining has two steps: name, then the size of the project and where to keep the copy. The numbers come from the media list in the shared state, which the device receives before it stores anything: files, megabytes that come at once (images estimated) and the most that previews need if everything is played once. Files that are not sent are not counted. Closing the dialog in the second step sends `withdraw`: the room ends the membership if this connection's invitation created it and the person is not connected elsewhere. Closing the whole tab does not.
- Whoever joins chooses where the own copy is kept: in this browser, or, where the browser can pick folders, in a folder. A folder copy survives cleared browser data: originals received from others go to `Shared media` in the project folder, and the room record holds the guest's secret, so the same guest comes back. A file in `Shared media` with the size and fingerprint of a missing original is linked again before others are asked. A browser copy says after joining that clearing the website data removes it.
- **Move to a folder** under People moves a copy from browser storage into a folder and keeps the room, the device and everything not sent yet (`moveProjectToFolder.ts`). The tab is read-only while the files are copied. The browser copy goes only after the folder is open for editing and verified. Received originals follow into `Shared media`; their browser files stay, because another project can use them.
- Save As, Duplicate, Save permanently and folder backups of a shared project are independent projects without the room; these dialogs say so.
- A failed attempt names the missing part: the server or nobody with the project (after 20 seconds), or the line to the
  other computer (after 60 seconds).
- The server admits only editors that encrypt (subprotocol `masterselects-collab-2`). A project shared in a room from
  before encryption does not connect any more; it says so and stays usable alone.
- Removing someone ends their access to the room. The key stays the same; to lock out a removed person who could also
  read the server's data, share a duplicate of the project.
- Media goes directly between devices or through the relay, encrypted by WebRTC.

### Access and storage

- Roles: `view`, `comment`, `edit`, `manage`. Guests without an account get `comment` at most, or `edit` where the server switches on `guests`. They never manage the room and never order the edits: while nobody with an account has the project open, a guest keeps editing alone and the edits are sent later. When a guest signs in in the same browser, the account takes over the place.
- Removing someone or lowering their role also ends all open links that would give the access back.
- A link works for 30 days and 100 people. The room stores only the hash of its secret. Account ids and e-mail addresses are never shown to others.
- An editor keeps fields it does not know (written by a newer version) when it edits the same clip, track, composition or media item (`foreignFields.ts`). Editors up to 3.5.5 remove them with such an edit. A clip split or copied in the older editor can lose them on the new clip.
- Each participant has an own repository; the writer lock stays per device. Sharing adds `shared-v1` to `requiredReaderCapabilities` in `project.msrepo.json`, which makes older editors refuse it. Unshared projects stay unchanged. The refusal (`OUTDATED_READER_MESSAGE` in `src/services/project/repository/outdatedReader.ts`) is an expected state, not a crash: it usually means a tab still runs an older build, for example one the browser restored from its cache. Startup logs it as a warning, the phone shows the sentence, the project chooser shows it, and the update check runs at once so the workspace bar (desktop) or the top bar (phone) offers the reload into the live build.
- Before `project.msrepo.json` is replaced, a hashed write-once copy goes to `.masterselects/transport/descriptor/`. If an interrupted write leaves the file missing, empty or cut off, the editor opens the project from that copy, restores the file and says so. A copy that is damaged or does not match the commits in the folder is never used. Code: `persistence/descriptorFile.ts`, test: `repositoryDescriptorRepair.test.ts`.
- Sharing needs `COLLAB_SHARING=on`; without it the Share button is hidden and invitations are refused.
- The door notes every account that comes into a room in `account_rooms` (migration `0035`), so the [project overview](./Project-Overview.md) can list an account's shared projects. The list asks the room again (`X-Collab-Internal: member`: role and member count) and drops rooms the account left. No names are stored.
- The always-on room needs `COLLAB_CLOUD_ROOMS=on`.
- Cloud storage of a shared project (part `cloud`, stage 1): see [Cloud storage](#cloud-storage).
- `COLLAB_FEATURES` switches on further parts, comma separated: `review`, `guests`, `variants`, `assistants` (needs `variants`), `picture`, `network`, `show`, `chat`, `cloud`, `cloud-media` (`src/collab/features.ts`). What is off is listed as "In the works" in the Share dialog, cannot be started, and is not answered when another device asks for it. Without `review` and `guests` the server turns away everyone without an account. Content others made with such a part is still taken over, so that all copies stay equal. Devices keep the last answer for networks without internet. Test: `collabFeatures.test.ts`.
- Where sharing is on, a card tells each person once that it exists (`SharingAnnouncement.tsx`). It waits for an open project without dialogs, tour, playback or export, and stops moving while something plays. Closing it, or ten seconds on screen, counts as seen: in this browser and, with an account, in KV (`announcement:sharing:<user>`) for all devices.

### Cloud storage

Part `cloud` of `COLLAB_FEATURES`. Unlike other parts it is not listed under
"In the works" while off (`UNANNOUNCED_FEATURES`), until prices and deadlines are confirmed. A shared project can be kept in the cloud, so it can be opened while nobody else is online: stage 1 the edit,
stage 2 also the original media. Built: measurement, monthly charge, the switch in the dialog and the room's part
(`functions/lib/cloudStorage.ts`, table `cloud_projects`, migration `0030`). On in the preview and in production.

- **Price:** 60 credits per GB (2^30 bytes) and month, at least 20 per project and month (40 until 2026-12-10). All
  amounts and deadlines are settings (`CLOUD_STORAGE_TERMS`). A new price counts from the next charge, monthly or for
  growth; growth compares the bytes already paid, so a month paid before is not charged again.
- **Originals only with a plan** (Roman, 2026-12-10): the tier `originals` is switched on, and originals go up, only
  while the paying person has a running paid plan (`subscriptions`: not `free`, active or trialing, or a cancelled plan
  until the end of its paid period, also when the Stripe webhook already wrote it as `free`; past due does not count) or the entitlement `cloud_originals` (`functions/lib/cloudPlan.ts`). Otherwise the
  cloud route answers 402 `plan_required` ("Keeping the originals in the cloud needs a plan."), the media route refuses
  original uploads the same way, and the uploader says it instead of "In the cloud". The project and its previews need
  no plan. One setting, `CLOUD_PLAN_NEEDED_FOR`, says which tier needs a plan (`'originals'`, `'media'` for all media,
  `null` for none). When the plan ends, nothing is removed or locked: originals already up stay readable and charged,
  only new ones are refused, and the view says so (`planEndedNote`). The daily run names these rooms in
  `originalsWithoutPlan` and logs them. The view tells the dialog `planNeededFor` and `hasPlan` (the payer's plan,
  while off the viewing person's).
- **Switching on:** in "People in this project", for managing people with an account. The section shows the size,
  credits a month, what switching on costs for the rest of this month, the own credits and how many months they last;
  the button works only after "I accept these costs". The request carries the monthly amount seen, and the server
  refuses it (`cost_changed`, with the new costs) when the project costs more now, or without enough credits. After it
  the server tells the room (`cloud-on`) and the dialog moves the room into the cloud (`mode: room`); without the
  server's flag `COLLAB_CLOUD_ROOMS` a room accepts that only once it is paid. Switching off tells the room
  (`cloud-off`), moves it back to the devices and refunds nothing of the month paid.
- **Who pays:** the person who switched it on. They can offer the payment to another managing person, who sees the
  same costs and accepts explicitly; until then the person before pays, and the new one pays from the next month on.
  Route: `functions/api/collab/rooms/[id]/cloud.ts` (GET costs, POST `enable`, `disable`, `offer`, `accept`); the
  room answers the server's own questions (`X-Collab-Internal`: `size`, `role`, `cloud-on`, `cloud-off`) only through
  the binding, the door does not pass the header on.
- **Measurement:** the daily job asks each room for its stored bytes and keeps the highest level of the day and of the
  day before. A room that does not answer keeps its last size and is named in the result and the log.
- **Charge:** once a month in advance, after the higher of those two levels, through `spendCredits` with source
  `cloud-storage` and source id `<room>:<YYYY-MM>`, so a month is charged once. Without enough credits the room gets
  `unpaid_since` and is charged on a later day once credits are back. Months the job missed are not charged afterwards.
- **Growing within a paid month** (migration `0033`, `topUpCloudProject`): the room remembers the size its month is
  paid for (`paid_bytes`, valid only for `paid_bytes_month`; a month charged without noting it starts from the size
  measured then, so nothing is charged twice). When the daily run measures more, it charges the difference for the rest of the month,
  prorated by days like switching on, with source id `<room>:<YYYY-MM>:grew:<YYYY-MM-DD>`, so at most once a room and
  day. Without enough credits the room is unpaid from then on, like a month that could not be paid; "Pay now" then
  charges the open difference. Before originals are switched on the dialog says what they will add this month.
- **Daily trigger:** `scheduled` of the room worker (`workers/collab-room/src/cloudStorageCron.ts`), Cron Trigger
  03:17 UTC. The one room worker serves the production and the preview Pages project, whose `cloud_projects` and
  credits live in different D1 databases, so it runs each on its own: `DB` with `COLLAB_FEATURES` (production) and
  `PREVIEW_DB` with `PREVIEW_COLLAB_FEATURES` (preview). A database whose part `cloud` is off is not read at all, and
  the log says so; a switched-on one without its binding is an error in the log; one failing database does not stop
  the other, and the trigger run is marked failed. The rooms themselves share one Durable Object namespace.
- **Run by hand (admin):** `GET /api/admin/cloud-storage` lists the operator report of this deployment's database,
  `POST` (admin session and CSRF) runs the same daily job at once and returns its result. Test:
  `cloudStorageAdminRoute.test.ts`.
- **Unpaid (Roman, 9.12.: warned step by step, the operator too):** `cloudStorageStanding` reports `warning` (credits
  last fewer than 14 days), `grace` (30 days after the first failed charge), `read-only` (60 days more) and
  `deletion-due`. The operator gets a separate report with each run (`operatorDeletionReport`: room id, size, unpaid
  since, deletion date; no names or content). Paying again charges the current month only; months that stayed unpaid
  are not charged afterwards, and the dialog says so. The paying person can pay at once ("Pay now",
  `chargeCloudProjectNow`, POST action `pay`), which lifts a lock immediately.
- **Older databases:** measuring and charging need only `0030`. Without `0032` the run skips enforcement, without
  `0033` it counts no media and notes no paid size; each says so in the log, and the run does not fail.
- **Enforcement** (`functions/lib/cloudEnforcement.ts`, migration `0032`; after the daily charge): each step has its own
  part in `CLOUD_ENFORCE` (room worker: `CLOUD_ENFORCE` for production, `PREVIEW_CLOUD_ENFORCE` for the preview; the
  Pages project the same value, so the dialog names only dates that are enforced). All parts are off; `delete` stays
  off until the large tests have passed.
  - `lock`: after the grace period the room is read-only (`cloud-lock`, `locked_at`): it serves its state, refuses
    every edit with `locked` (the author reads why) and stores nothing new; it cannot be moved into the cloud, but
    managing people can take it back to the devices. A payment, or switching `lock` off, unlocks it.
  - `notify`: before a deletion the operator gets a Telegram message from the worker (secrets
    `OPERATOR_TELEGRAM_TOKEN`, `OPERATOR_TELEGRAM_CHAT_ID`; `telegramChannel`). Only HTTP 200 with `ok` and a message id
    counts; then `recordOperatorNotified`. Without the secrets or without confirmation the room stays in `held`.
  - `delete`: only rooms in `deletable`, at least 24 h after the confirmed message, not held by the operator
    (`POST /api/admin/cloud-storage` with `{"action":"hold","roomId":…}`, or `release`), at most 20 per run. The room
    drops the project content and goes back to the devices (`cloud-delete`); members, invitations and the devices'
    copies stay. The operator is told afterwards.
  - `mail`: each notice once per room, kind and due day (`cloud_notices`), to the paying person only: the server does
    not know the other members' addresses. Texts: `functions/lib/cloudStorageMailTexts.ts`; they mention read-only and
    deletion only while those parts are on. Needs `RESEND_API_KEY` and `AUTH_EMAIL_FROM` on the worker.
- **Switching off:** the room goes back to the devices by itself (`cloud-off`), with or without a browser. It keeps
  the project and only notes when a device reports having all of it (`discardIfSynced`, `synced`); it never drops it
  itself. The daily run removes it by the same rule as a deletion (operator told and confirmed, 24 h later, not held):
  from the next run once a device has everything, otherwise `LEFT_CONTENT_DAYS` (30) after switching off
  (`left_content_at`, `has-content`). Without `notify` and `delete` it stays, unbilled. The dialog says which applies.
- **Size limit:** the cloud room takes at most 32 MB of project text (`CLOUD_ROOM_STATE_PARTS`, 128 parts of 256K
  characters; about 14,000 clips with ten keyframes each). The dialog checks the size before anything is uploaded and
  offers no switch for a larger project; the room refuses a larger state with `cloud-too-large` before storing any of
  it, and the devices go on as before. The room stores each incoming part right away and adopts the state once all
  parts are there (`storeIncomingChunk`, `adoptSnapshot`), and it sends a state to a joining device four parts at a
  time (`pace`), so neither direction holds the whole state in memory.
- **Measured (9.12., real Durable Object in Miniflare, unsealed, without the limit):** moving in raises the room's
  memory by 6 to 9 MB at any size (before: about three times the state); a device joining from the cloud adds 29 MB at
  45 MB of state and 91 MB at 112 MB (before: 82 and 181 MB). Moving in takes 2 to 6 s at 45 MB, joining 3 s; every
  state arrived unchanged. Not provable locally: the 128 MB limit of a Cloudflare Durable Object and how its SQLite
  cache counts towards it, and the speed of a real network; workerd enforces no limit, so the numbers are the process
  memory of the local room.
- **Not built yet:** notices in the editor outside the dialog and edit refusals, "Everything to this device".
- Tests: `cloudEnforcement.test.ts` (lock and payment, deletion only after a confirmed message, hold, left content, mail once, Telegram confirmation), `cloudStorageBilling.test.ts` (real migrations in SQLite, real `spendCredits`, test clock),
  `cloudStorageRoute.test.ts`, `collabCloudStorage.test.tsx`, `collabRoom.test.ts`, `collabRoomWorker.test.ts`
  (size from the real Durable Object).

### Media in the cloud

Part `cloud-media` of `COLLAB_FEATURES`, needs `cloud`; unannounced like it. The `project` tier keeps only project data. The media route refuses all object access for this tier and connected editors skip automatic peer media transfers in cloud mode. The `edit` and `originals` tiers also keep the
media of its devices there, in an R2 bucket per Pages project (binding `COLLAB_MEDIA`: `masterselects-collab-media-preview` and
`masterselects-collab-media`, both in the EU jurisdiction; without the binding the route answers 404 and nothing goes
up). On for every room in the preview and in production. The optional secret `CLOUD_MEDIA_ACCOUNTS` (comma-separated
account ids, `cloudMediaFor`) limits it to rooms paid by one of these accounts; production does not set it. With the
secret set, every other room sees nothing of it in the dialog and the route answers 404 as if the part were off. Editors remember such a 404 for 5 minutes per room,
so a project without media in the cloud sends no request for every file it misses. The cloud
acts like one more device of the room: `askAll` asks the devices first and the cloud after them (`cloudSource.ts`).

- **What goes up:** for every shared file its info (the offer), the preview pieces of video and sound, pictures, and
  the analyses (`artifact-manifest:` entities); with originals switched on also the originals. Uploads go on while the
  person edits; only "Pause uploading" stops them (Roman, 2026-12-10). While the editor plays or exports, each piece
  waits a short breath (`BREATHE_MS`), and the window says "Slower while playing or exporting."; a tab in the
  background says that the browser holds it back. Mobile data still stops them ("Waits for a connection without
  mobile data."), and only the leading tab of a browser uploads. The dialog shows the file, the progress in MB and the
  time left; every refusal says why (`CLOUD_MEDIA_REFUSALS`). Uploader: `src/services/collab/media/cloudUpload.ts`.
- **No file left out silently:** the transfers window lists every file of the project, not only those this device can
  read, and says for each original that is not in the cloud why: waiting, going up, paused, "Not readable on this
  device" (no folder access or a changed file; the window then offers "Allow folder access", which resumes the folder
  access and wakes the upload), "The original is on another device; it goes up from there", sequences that stay on
  the devices, or the cloud's sentence when it refused this one file (`credits_short`, `room_full`, …). Only what holds
  for every file stops a pass: a refusal for the whole room (`not_in_cloud`, `originals_off`, `read_only`, `role`,
  `account_required`) or no connection. Everything else stays with its row and the other files go on
  (`fileOnlyProblem` in `cloudOriginals.ts`). Where the project keeps originals, the window counts them ("57 of 139
  originals in the cloud", `originalsLine` in the summary).
  The window and the "Copied into project" notice sit above the workspace bar at the bottom: both measure what is
  below them (`useBottomSpace`, CSS variables `--workspace-bar-space` and `--load-progress-space`).
- **A preview that cannot be made** stops only its file: the file says "Preview could not be made", the window says
  "A preview of <file> could not be made at 0:46. The other files continue.", and the raw error goes to the log
  (`CloudUpload`). The info of that file is up, so its original still goes up; the other files, the analyses and the
  originals go on, and the pass ends "In the cloud, 1 with a problem". Later passes try the piece again, at most three
  times per tab. Only an answer of the cloud with a reason is "refused"; any other stop is "failed" with a sentence
  without internals. When R2 itself asks to retry a write (its internal error 10001, also 10043 and 10058), the route
  answers 503 `failed` and logs a warning instead of a server error report (`functions/lib/r2Transient.ts`): it cannot
  repeat the write, whose body is already read, and the next pass sends the piece again. The source frames under a preview (`SourceFrameReader`) fall back to the last frame the decoder
  presents when the packet index lists frames it never gives out (packets past the edit list, a last frame dropped
  on flush), and log that once.
- **Seeing and pausing transfers:** a line beside "Saved" in the toolbar says how far this device is ("Uploading to
  cloud: 3 of 12 files", "In the cloud", "Cloud upload paused", or "Cloud upload refused" with the sentence); a click
  opens the transfers window in the status card at the bottom. It lists every file of this device with its stage
  (previews x of y, "No preview needed" for files without previews such as 3D models, original MB of MB with the time
  left, waiting, in the cloud, or why it stays on the devices: without originals in the cloud a file without previews
  says "Stays on the devices") and has "Pause uploading" and "Pause downloading". Files with a problem and running
  files come first; from seven files on, those in the cloud are one line ("14 in the cloud"). The window opens large
  by itself when something really goes up or fails, folds itself after 4 s (animated; none with
  `prefers-reduced-motion`) to one line with the progress ("Uploading 3 of 20 · 41 %") and a bar, and unfolds on a
  click, which it keeps for the rest of the pass. It does not fold while a problem is shown or the keyboard focus is
  inside; folded, its rows are `inert`. Opened from the toolbar it opens large. It stays closed for the rest of a pass
  once closed and stays while the person edits or plays. One
  readable state serves all of them: `readCloudUploadSummary()` / `useCloudUploadSummary()` in
  `src/services/collab/media/cloudUploadSummary.ts` (state, files, filesDone, line, why, updatedAt, bytesDone,
  bytesTotal, percent, problems), fed per file by the uploader through `cloudUploadFiles.ts`.
- **Pausing downloads:** "Pause downloading" (also in the transfers of shared media) holds the originals coming to
  this device, from the cloud or from other devices (`downloadPause.ts`). It is no abort: the next byte range waits,
  what arrived stays in browser storage, and the copy goes on at the same place. The pause is kept per project and
  outlives a reload; a held file says "Paused" in the Media panel, and an export that needs such an original says to
  continue the downloads first. Previews for playback are never paused.
- **What a project uses:** the cloud view (`GET …/cloud`) carries `usage` for the sharing dialog
  (`functions/lib/cloudUsage.ts`): storage by kind (the project itself, previews with pictures, analyses and infos,
  originals with parts still going up), the credits charged for this room in this and the last month (ledger source
  `cloud-storage`, source ids `<room>:<month>` and `<room>:<month>:grew:<day>`, whoever paid), and the traffic of
  its media per month: bytes that went up and bytes read out through the media route. Traffic is counted in one row
  per room and month (`cloud_media_traffic`, migration 0034), never per request and without who moved it; it costs
  no credits (`trafficCharged: false`). A database without 0034 counts nothing and shows zero traffic.
- **Sealed:** the server never sees names or content. Object names are HMACs under a key from the room key, each
  object is sealed with XChaCha20-Poly1305 and bound to its name and place; a file key per version sits in the info,
  which is sealed with the room key (`src/collab/media/cloudSeal.ts`). Originals are sealed in blocks of 1 MiB, so any
  range can be read and checked on its own (`cloudOriginalRead.ts`). Sealing a part (64 MB) and opening the windows
  read back run in one worker (`src/workers/cloudSeal.worker.ts`, client `cloudSealWorker.ts`, the pure block code in
  `src/collab/media/cloudBlocks.ts`), so uploads and downloads do not hold up playback or input. The worker also sends
  each sealed part itself (`putPartOffThread`): handing the 64 MB back to the main thread for its `fetch` held the
  editor for 5–10 s per part in a measurement on 3.8.2-rc (Chrome, long animation frames in `Worker.onmessage`). Where no worker
  starts, the main thread does it in slices of at most 8 ms with a turn for the browser between them, and logs that
  (`CloudSeal`).
- **Originals:** only managing people switch them on, after "I hold the rights to this material and accept these
  costs" (POST action `originals`, tier `originals`). They go up as R2 multipart uploads in parts of 64 sealed blocks
  (`PART_BYTES` in `src/collab/media/cloudFormat.ts`, the one place for the part size). The server keeps the parts in
  D1 (`cloud_media_parts`), so an interrupted upload goes on with the parts not yet there, from any device. Aborted
  uploads are removed by R2 after 7 days. Others read an original from the cloud only once all of it is there, and
  never over mobile data the device reports (`knownMobileData`: type cellular or save-data); the media note then says
  "Waiting for Wi-Fi". A phone or tablet that does not report its connection (Safari on iPhone and iPad) is asked
  instead: large originals show "Tap to load", whose sentence says it may use mobile data. Uploads from such a device
  still wait (`onMobileData`). A device alone in the room fetches originals
  too (`bringOriginals` asks while `cloudKeepsMedia()`), and its note says "loading from the cloud"; without media in
  the cloud it does not look, since nobody could send them (`collabCloudAlone.test.ts`).
- **Route:** `functions/api/collab/rooms/[id]/media.ts`. GET lists the objects and what this person may upload, GET
  `?name` reads an object (with `Range`), PUT stores an object up to 64 MiB or a part, POST `start`, `complete`,
  `abort` for originals. Members only; uploads need an account and the role edit or manage. Refusals:
  `not_in_cloud`, `originals_off`, `read_only`, `room_full`, `credits_short` (402), `too_large` (413), `role`.
- **Size and price:** the measured size is the project plus all media (`measureCloudBytes`, ledger
  `cloud_media_objects`), at most `CLOUD_MEDIA_MAX_GB` (1000) a room, at the same price per GB. A room that grows
  within a paid month pays the rest of the month (see Cloud storage).
- **Removal** (`functions/lib/cloudMediaEnforcement.ts`, in the daily enforcement, same parts `notify` and `delete`):
  originals go first, when the room is due for deletion, when originals were switched off (`originals_off_at`), or
  when the project left the cloud. The rest goes at least 30 days after the originals (`MEDIA_REST_DAYS`), and only
  once the room itself is removed. Each step only after a confirmed message to the operator (room id, size, step),
  24 h later, never while held, at most 20 deletions a run. An unpaid room is deleted only after its originals and
  those 30 days, and the operator hears of it again the day before. The worker has the bindings `MEDIA` and
  `PREVIEW_MEDIA`; without one the run keeps everything of that database and says so.
- **Not proven yet (phase 2, real R2):** the body limit of Pages Functions with a 64-MiB part, two networks, an upload
  aborted at 40 %, no plain text in the bucket, and the removal order against real objects.
- Tests: `cloudMediaRoute.test.ts` (Miniflare with real R2 and D1), `collabCloudMedia.test.ts` (sealing, upload,
  resume, reading from the cloud, mobile data), `cloudMediaEnforcement.test.ts`, `cloudStorageBilling.test.ts`
  (growth), `collabCloudStorage.test.tsx` (the dialog).

### Variants and the list of open edits

A variant is an ordinary composition with a `variant` field: the original's id and, per clip, a print of its content
and its place at the moment of copying (`src/collab/variants/compositionVariant.ts`). Copies keep their clip ids,
which pairs the clips. The comparison is three-way, with content and timing apart; `original` holds the source clip's
state where an older project stores it differently from a fresh copy. Taking over writes entities through the
transaction coordinator (`contentEdit.ts`), so it is a normal operation for everyone else.

The list of open edits is personal and not project content: `editReviewStore` keeps up to 300 entries per room in
the browser's local storage. More than three messages at once collapse into one that opens the list.

### Chat

Needs `chat` in `COLLAB_FEATURES`. Messages are not part of the project. They travel as `signal` messages through the room
to single devices, sealed with the room key, and only to editors whose presence says `chat` (`src/services/collab/chat.ts`).
The audience is fixed when a message is written, so people who join later do not see it. The sender repeats a message until
each device of the audience confirms it, also after a reload. Every device keeps the last 200 messages per room in
`localStorage` and forgets rooms after 30 days without chat; all tabs of a browser share that list. Private messages reach only the devices
of both people, but the room key is shared: whoever runs the room and also has a link could read them. Review pages have no chat.

The **Dev** tab of the chat window is not part of this. It shows the conversation of Info, Chat with dev, over the same client
and the same server route ([Telegram Dev Chat](./Telegram-Dev-Chat.md)), and is not end-to-end encrypted.

### Comments and the live picture

Each comment is one object `comments/<member>/<id>`, outside the references of the project root, so older editors
ignore it. Operations with the scope `comment` may only touch objects under the author's own id; every replica checks
this (`readPayload`). The anchor is clip, media and source time (`src/collab/comments/reviewComments.ts`); the place
in the cut is computed on reading. Unfinished drawings travel in the presence state.

`/review` (`src/review/`) takes part with an in-memory `CollabClient` and never becomes the ordering device. The
picture is WebRTC from `programTap` (opened in `programPicture.ts`, carried by `pictureLinks.ts`), opened on request, up to 1920 pixels on the long side and
30 fps, without TURN servers. Measured on one computer with software rendering: 93 to 444 ms from the edit to the
changed picture. Two real networks, Safari and Firefox are not measured.

### Assistants in a shared project

Tool calls use the same transactions and operations as people. The operation source (`agent`, `agent-request:<id>`)
tells them apart; the presence state carries `agents` per tab. `aiTools/agentSuggestion.ts` opens the variant before a
chat request and refuses edits to its original. A page reload during a request ends this protection.

### Picture from another computer

`RemotePicture` (`src/services/collab/stage/`) asks the other devices in turn when the open composition has had missing
media for 4 seconds. Roles `edit` and `manage` only; a device that lacks the originals itself, or a phone, refuses.
One computer renders for at most two people.

`renderConsent.ts` asks the person first, for pictures and exports. The request waits up to 45 seconds. Allow is kept in
this browser per room and member; for a guest it counts for one start. Not now silences picture requests for 10 minutes
and export requests for 30 seconds. The question appears in the tab that holds the line to the room. Test:
`collabRenderConsent.test.tsx`.

- The host opens `/editor/stage` in a hidden frame: a second editor without interface, a follower tab of the same
  project with its own playhead. It announces nobody, saves no settings and plays no sound on the host.
- Picture and sound travel as WebRTC on their own signals (`stage-host`, `stage-view`), without TURN servers. Every
  picture carries its timeline frame number as 40 black and white blocks below it (`frameStrip.ts`), with a check
  value of the composition. The number names the picture the decoders delivered, not the place the playhead wants
  (`videoLag.ts`); pixels are read from the GPU in the task that drew them.
- While playing, the remote playhead follows these numbers. Standing still, the exact picture follows over a data
  channel, first WebP, then PNG.

Measured on one computer with a GPU and burnt-in frame numbers: 40 of 40 samples correct while playing, the exact
PNG 300 to 450 ms after a jump and identical to the host preview, first picture after about 8 seconds (4 of them
waiting for the preview). Two real networks, Safari and Firefox are not measured.

`collabStore.pictureFrom` asks one chosen device at once, also when the media is here.

### Export on another computer

`sharedExport.ts` uses the media line (`MediaExchange`) with the asks `export`, `export-state`, `export-part` and
`export-stop`. The start and the file need a direct connection. The host waits until it has the sequence the asking
device had, then opens a fresh stage page, which exports there; edits that arrive meanwhile wait, as in every export.
One job at a time; it ends when the asking device leaves, and the file is kept for 10 minutes at most. One export is
never split: encoders of different GPUs write different codec parameters, and feedback effects need a continuous run.

### Show output

Cues travel in the presence state (`cue`, `output`), so they need no operation and leave no history. The highest
number counts; cues of people who may not edit are ignored. `showOutput.ts` keeps the running place in
`sessionStorage`.

### Background work

A preview from another device changes only this device: it is written as source `background`, makes no Undo step, and
keeps the verified identity and the analysis results of the original.

### Testing

`node scripts/check-tab-handover.mjs --old <dist> --new <dist>` opens one to three tabs mixed from two builds and lets
each take over. Run it against the live version whenever `TAB_PROTOCOL` or the writer handover changes.
Its `busy` cases keep one tab from taking edits (a real export, rare timers, switching compositions, leaving for
another project, a blocked page) while the other one edits or closes.

`node scripts/check-tabs-random.mjs --dist <dist> --seeds 1,2,3 --edits 1000` finds unknown ways to lose edits: two or
three tabs edit, switch, export, hang, reload and close at random, and all tabs, a new tab and the reopened project must
show the same clips. `--undo` adds undo and redo, then only equality is checked. `--dev <origin>` can also hold the lock
of a verified kernel operation. `collabEditorRandom` does the same without a browser (`SEEDS=1000` for a long run).

`node scripts/check-shared-editing.mjs --mode solo|tabs|shared --minutes 10` lets people edit wildly in real browsers
(`--offline` takes one of them off the network in between, `--agents` adds assistants, `--lan <helper>` uses a LAN room). It
compares the projects, looks for clips on top of each other, and prints memory per process every minute. It loads
the computer heavily; run it on a test host, with `--gpu` where there is a display with a graphics card.

`node scripts/check-two-networks.mjs --url <preview> --accounts <file> --other <debugging port>` checks a deployment
between two real networks: direct line, relay, lost room, offline edits, media, incomplete links and a removed person.

If the editor cannot show an edit of someone else, it tries again, then shows the whole project anew, and finally says
"New edits cannot be shown here". The edit is kept in all three cases. Test: `collabReshow.test.ts`.

`node scripts/collab-room-dev.mjs 8795` runs the real room locally with test logins (cookie
`collab-test-user`). Start Vite with `MASTERSELECTS_COLLAB_PROXY_TARGET=http://127.0.0.1:8795`.
Tests: `tests/unit/collab*.test.ts`; `collabConvergence` and `collabSharedProject` run random edits with
delays and disconnects and compare content hashes.
