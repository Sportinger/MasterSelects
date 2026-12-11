# When a project goes wrong

Find what the editor says, try the first answer. Your work stays in the tab until you close it. For the basics, start at [Projects and saving](./Project-Persistence.md).

<!-- picture pending: kind=editor-shot; shows=the toolbar while folder access is paused: the note Folder access was paused by the browser, the Re-allow button and the save status Access paused; callouts=1 Re-allow, 2 Access paused; state=a folder project open in Chrome, folder permission revoked in the site settings while the tab stays open, then the tab focused again; caption=1 — Re-allow: asks the browser for the folder again. 2 — Access paused: your edits wait in the tab. -->

| What happens | What helps |
|---|---|
| **Resume “name”** after a browser restart | click it and allow access |
| a recent project opens a folder dialog | [pick its folder](#the-browser-forgot-the-folder) |
| **Access paused** | [click Re-allow](#access-paused) |
| **Folder access missing** | [click Allow folder access](#folder-access-missing) |
| **Read-only** | [Continue here](#read-only-after-a-move), or **Take over editing** |
| **Project files missing** | [save it as a new project](#project-files-missing) |
| **Storage full** | [free space](#storage-full) |
| **Save failed** | click the status to try again |
| clips are grey, media are missing | [Missing files](./Media-Missing-Files.md) |
| the editor fails every time the project opens | [Open previous version](./Project-History.md#when-a-project-crashes-on-open) |

## Folder access after a restart

Chrome and Edge allow a folder only for one browser session, unless you chose "Allow on every visit". After a restart the project is still on disk, but the browser has to ask again. The **Choose project** dialog then shows **Resume “name”** first. One click allows the project folder and the folders of its media, and the project opens as you left it.

To stop the question for good, choose "Allow on every visit" in the browser prompt, or [install MasterSelects as an app](./Project-Storage.md#install-as-an-app).

## The browser forgot the folder

When the disk runs full, the browser may clear what MasterSelects stored (**File > Clear All Cache & Reload** does the same on purpose), including where your project folders are. The folders themselves stay on disk. A click on a recent project then says *Confirm the folder of “name” in the folder dialog* and opens the folder dialog. It usually opens at the project, so press **Select**. The folder that contains the project folder works too.

Another folder is refused with a message, and the entry stays in the list. Cancelling shows no error. A project folder you moved or renamed on disk is found the same way.

## Access paused

The browser can take back folder access while a project is open, for example after the tab sat in the background. The toolbar then says *Folder access was paused by the browser*, and the status reads **Access paused**. Your edits are kept in the tab and saved in order once access is back.

Click **Re-allow**, the status or Ctrl+S, and accept the browser prompt. If the browser says no, nothing is lost: the edits still wait.

## Folder access missing

Media you linked from a folder outside the project (for example a footage drive) need that folder's access again after a reload or in a new browser session. The toolbar then says *Folder access missing*. The media are not lost and need no relinking.

Click **Allow folder access** and accept the browser prompt once per folder. Every file of that folder opens, and the cloud upload of a shared project goes on by itself.

## Read-only after a move

A project that opens from another folder than last time opens **Read-only**, because it might be a copy. If you moved it yourself, choose **Continue here**. It works when the old folder is gone or holds another project. If the old folder still holds the project, or sits on a drive that is not connected, the project stays read-only: open it there, or use **Duplicate project...**. When the browser has no access to the old folder, the message asks you to allow it and try again.

Read-only for another reason? Another tab with an older or newer editor is editing it: [Two tabs](./Project-Open-Save.md#two-tabs).

## Project files missing

The project folder was deleted or moved while the project was open, or the browser storage was cleared. You cannot save there. The status reads **Project files missing**. Click it: *Save project as* opens, and **Save As** makes a new project from what you see, with the composition, playhead and panels that were open.

The history before the loss does not come along. Media that were copied into the lost folder are gone with it and need [relinking](./Media-Missing-Files.md). Media linked from elsewhere stay connected.

## Storage full

The status reads **Storage full** when the disk or the browser storage has no room left. Your latest changes are not saved, but they are still in the tab. Free space on the disk, or delete browser projects you no longer need, then click the status to save again. **Save As** puts the project somewhere else.

A browser-storage project warns earlier, with **Saved - storage almost full**, when less than about 1 GB is left.

## Before you clear the browser

Clearing site data deletes projects that live in browser storage. Save them to a folder or download them as `.msproj` files first: [Where projects live](./Project-Storage.md). A folder project only loses its stored access; you pick the folder again.

## Technical details

Folder permissions, recovery and error codes: [Projects: inside](./Project-Internals.md#folder-access).
