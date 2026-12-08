# Collaboration Protocol

[Back to feature index](./README.md)

Several people edit one project at the same time. Your own edit shows at once and never waits for the
network; the others see it a moment later. Nothing is locked, and everyone keeps their own layout.

**To share:** click **Share** in the toolbar, enter your name, create a link and send it. Whoever opens
the link gets their own copy on their device and is connected to yours. Viewing and commenting work
without an account; editing and managing need one. The session runs while one person who may edit has
the project open. Offline edits are kept and sent later.

A shared project can no longer be opened by MasterSelects versions from before sharing.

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
apply only while the value is still the author's.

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

`presence` carries a small JSON state per device (up to 16 KB of text). The sequencer passes it on
and never stores it; `null` means the device left. What the state contains belongs to the editor, not to
this protocol.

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
- Original media must never use a relay line (`PeerLinks.isRelayed`).

### Access and storage

- Roles: `view`, `comment`, `edit`, `manage`. Guests without an account never get more than `comment`.
- A link works for 30 days and 100 people. The room stores only the hash of its secret. Account ids and e-mail addresses are never shown to others.
- Each participant has an own repository; the writer lock stays per device. Sharing adds `shared-v1` to `requiredReaderCapabilities` in `project.msrepo.json`, which makes older editors refuse it. Unshared projects stay unchanged.
- Before `project.msrepo.json` is replaced, a hashed write-once copy goes to `.masterselects/transport/descriptor/`. If an interrupted write leaves the file missing, empty or cut off, the editor opens the project from that copy, restores the file and says so. A copy that is damaged or does not match the commits in the folder is never used. Code: `persistence/descriptorFile.ts`, test: `repositoryDescriptorRepair.test.ts`.
- The always-on room needs `COLLAB_CLOUD_ROOMS=on`.

### Testing

`node scripts/collab-room-dev.mjs 8795` runs the real room locally with test logins (cookie
`collab-test-user`). Start Vite with `MASTERSELECTS_COLLAB_PROXY_TARGET=http://127.0.0.1:8795`.
Tests: `tests/unit/collab*.test.ts`; `collabConvergence` and `collabSharedProject` run random edits with
delays and disconnects and compare content hashes.
