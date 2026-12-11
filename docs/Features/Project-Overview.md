# Project overview

All your projects in one list: the ones you opened last on this device, and the shared projects of your account, also those that are not on this device yet. Small pictograms tell at a glance whether a project is in the cloud, on this device, shared, and whether its cloud storage is paid.

<figure class="docs-shot">

<div class="docs-shot-stage">

![The project overview: All, Mine and Shared with me; five projects with pictograms for cloud, this device, sharing and payment; Show 2 more.](assets/project/project-overview.webp)

<svg class="docs-shot-overlay" viewBox="0 0 1017 426" aria-hidden="true" focusable="false">
<defs><marker id="project-overview-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M563 29 L673 29" marker-end="url(#project-overview-arrow)" />
<circle class="docs-shot-number" cx="563" cy="29" r="18" /><text x="563" y="29" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M691 86 L841 86" marker-end="url(#project-overview-arrow)" />
<circle class="docs-shot-number" cx="691" cy="86" r="18" /><text x="691" y="86" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M689 152 L879 152" marker-end="url(#project-overview-arrow)" />
<circle class="docs-shot-number" cx="689" cy="152" r="18" /><text x="689" y="152" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M939 226 L939 260" marker-end="url(#project-overview-arrow)" />
<circle class="docs-shot-number" cx="939" cy="226" r="18" /><text x="939" y="226" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M977 292 L977 326" marker-end="url(#project-overview-arrow)" />
<circle class="docs-shot-number" cx="977" cy="292" r="18" /><text x="977" y="292" class="docs-shot-number-text">5</text>
<path class="docs-shot-arrow" d="M335 401 L445 401" marker-end="url(#project-overview-arrow)" />
<circle class="docs-shot-number" cx="335" cy="401" r="18" /><text x="335" y="401" class="docs-shot-number-text">6</text>
</svg>
</div>

<figcaption>1 — All, Mine, Shared with me: which projects the list shows. 2 — Cloud: here the edit and the originals. 3 — This device: a shared project that is not on it. 4 — Sharing: shared with you. 5 — Payment: cloud storage is not paid. 6 — Show more: the rest of the list.</figcaption>
</figure>

You find the overview in two places, and it is the same list in both: in **Choose project** when the editor starts, and in **Account** below your credits and plan. A click on a project opens it.

## Try it

1. Click the gold credits pill in the top-right corner. **Account** opens with **Projects** below your credits.
2. The five projects you opened last come first. **Show more** lists the rest.
3. Choose **Shared with me** to see only the projects others shared with you.
4. Point at a pictogram: its tooltip says what it means.
5. Click a project. Account closes and the project opens.

**Tip:** a lock on the device pictogram means the browser forgot its folder access after a restart. Nothing is gone: the click that opens the project asks for the access again.

## Options

**All**, **Mine**, **Shared with me** – which projects the list shows. **Mine** holds the projects you made or shared, **Shared with me** the ones someone else shared with you. The buttons appear once you have a project shared with you; the number beside each counts its projects.

**Show more** – the list shows five projects first. Show more lists all of them, Show fewer folds them again. The editor remembers your last 30 projects on this device; File › Open Recent shows the first 12.

## The pictograms

Each project has four places, always in the same order. An empty place means there is nothing to say.

| Place | Pictogram | Means |
|---|---|---|
| Cloud | cloud with a line through it | not in the cloud |
| | cloud | in the cloud: the edit |
| | cloud with a small picture | in the cloud: the edit and the original media |
| | cloud with an arrow, pulsing | originals are going up to the cloud |
| | red cloud with a cross | the cloud copy is read-only or due for deletion |
| This device | laptop | on this device |
| | yellow laptop | a temporary copy the browser may clear |
| | laptop with a lock | on this device, but folder access must be allowed again |
| | screen with a line through it | not on this device |
| Sharing | two people | you shared it |
| | person with an arrow | someone shared it with you |
| Payment | red card | a month of cloud storage is not paid |
| | yellow card | your credits for its cloud storage run out soon |

Under the name stand when you last opened the project and, for cloud projects, their size. A temporary copy also says **Temporary**.

## Passphrase

Shared projects of your account that are not on this device show **Shared project** without a name until you unlock them. Your passphrase is the key: set it once, and every device you sign in on shows the names after you type it there once.

**Passphrase** in the header of the list sets it: type it twice and click **Set passphrase**. On a device that does not know it yet, the button reads **Unlock**. Once unlocked, a small key button changes it.

With the names, the projects open from the list: a click on a shared project that is not on this device gets you a copy of it, the same way an invitation link does.

**Good to know:** MasterSelects keeps your names and room keys only locked with your passphrase and cannot read them. If you forget it, set a new one on a device that is still unlocked. Otherwise the names and room keys in the list are lost; the projects on your devices stay.

## Limits

- Signed out, the overview shows only the projects of this device.
- A shared project that was never opened on this device has no name in the list until you unlock it with your passphrase: the server never learns project names. Without a passphrase it shows **Shared project**; open its invitation link once.
- The name of a shared project reaches your account the next time it is opened on an unlocked device.
- Changing the passphrase keeps your devices unlocked; from then on only the new passphrase unlocks another device.
- Twelve tries an hour at most on one account: after that the passphrase can be tried again in an hour.
- Projects shared in your own network never reach the server and appear only on the devices that have them.
- A project appears in the account's list from the first time it is opened or shared with this version of MasterSelects.

## Technical details

- **Local list:** `ms-recent-projects` in `localStorage` (`src/services/project/recentProjects.ts`), at most 30 entries, each with its `repositoryId`. `ms-project-rooms` maps a repository to its room (`projectRoomNotes.ts`); `editorCollab.start` writes it whenever a shared project connects. `sharedByMe` comes from the room record's `sharedOn`.
- **Account list:** `GET /api/collab/projects` (`functions/api/collab/projects.ts`, `functions/lib/accountRooms.ts`). The door of a room (`functions/api/collab/rooms/[id].ts`) notes every account that comes in, in the D1 table `account_rooms` (migration `0035`); a room the account created gets `created = 1`. The list adds the rooms the account pays cloud storage for, asks the 20 most recent rooms (`X-Collab-Internal: member`, falling back to `role` for rooms from before) whether the account still belongs to them and drops a room that says no; older rooms are listed without a role, so one request stays within the subrequest limit. Cloud storage and open uploads come for all rooms in one query each (`IN` lists of 90). It returns role, member count, cloud tier, size, standing, open uploads and the lock state, never a name. Contract: `src/collab/accountProjects.ts`.
- **Folder access** is read with `queryPermission` for the project folder and its linked media folders (`src/services/collab/accountProjects.ts`); nothing is asked for until the project is opened.
- **Opening from Account:** the dialog closes and sends `masterselects-open-recent-project`; the toolbar opens the project with its usual progress and messages (`useToolbarProjectActions.ts`).
- **Account key:** made in the browser (`createAccountKey`, 32 random bytes, id `kid`), never sent in the clear. The server keeps it wrapped in locks (`account_key_locks`, migration `0036`; format `src/collab/accountKeyFormat.ts`). The passphrase lock derives its key with PBKDF2-SHA-256 and 600,000 rounds in WebCrypto, salt and rounds stored with the lock (`accountKeyCrypto.ts`); PBKDF2 needs no extra module, and the stored parameters let a later lock use more rounds or Argon2id. Further kinds (`passkey` with WebAuthn PRF, `device` for linking a device) fit the same list. A device keeps the account key wrapped under a device key that cannot be read out (AES-GCM, IndexedDB `ms-account-key`, `accountKeyStore.ts`) and opens it into memory when used, together with the rooms it knows. A new passphrase only locks the same key anew: `PUT /api/account/key` with the same `kid` replaces the locks of the kinds sent and keeps the others and every sealed entry. A new key is made only for a first or forgotten passphrase (`replaceAccountKey`, `previousKid` must match): it replaces every lock and sealed entry, and a device that holds the old key moves the entries over in the same request. `GET /api/account/key?locks=1` hands the locks out at most 12 times an hour per account; the server never learns whether a passphrase was right.
- **Sealed entries:** per room the name, room key, who shared it and where the copy lives, sealed with AES-GCM under the account key and bound to the room id (`sealForRoom`). Stored in `account_rooms.sealed` through `PUT /api/collab/projects/<room>` (members only, current key only) and listed with the projects. A shared project that connects seals its entry (`services/account/sharedRooms.ts`); unchanged entries are not sent again.
- **Opening from the account:** a row with a room key opens the join dialog with a link built from it; the room admits the account as a member, so no invitation is needed.
- **Code:** `src/components/common/projectOverview/` (`ProjectOverview.tsx`, `projectOverviewModel.ts`). Tests: `tests/unit/projectOverviewModel.test.ts`, `tests/unit/accountProjectsRoute.test.ts`, `tests/unit/accountKeyCrypto.test.ts`, `tests/unit/accountKeyRoute.test.ts`, `tests/unit/editorProjectSelectionOverlay.test.tsx`.
