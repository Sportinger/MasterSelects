# Save, back up and move a project

You check that your project is safe, keep a version before a big change, make a backup file and take the project to another computer.

## 1. See that it is saved

<!-- picture pending: kind=editor-shot; shows=the toolbar save status reading Saved and the window Where this project is saved below it; callouts=1 Save status, 2 Folder on this device; state=a folder project open in Chrome, a few clips on the timeline, the save status clicked; caption=1 — Save status: Saved a moment after each change. 2 — Folder on this device: where your project is. -->

MasterSelects saves by itself, a moment after each change. The **Save status** in the toolbar then reads **Saved**. Click it: **Folder on this device** shows the folder your project lives in.

Does it read **Saved - Temporary storage**? Then it can be lost when the window closes. Click it and choose a place in **Save permanently**: [Where projects live](../Project-Storage.md#save-permanently). **Saved - Browser local** means it lives in this browser only: make a backup file (step 3).

## 2. Keep a version before a big change

<!-- picture pending: kind=editor-shot; shows=the History panel with a version name typed in; callouts=1 Name current version, 2 Save version; state=a project with about ten edits, View > Panels > History open, the field filled with "Before the cut"; caption=1 — Name current version: a name you will recognise. 2 — Save version: keeps this state. -->

Open **View > Panels > History**. Type a name in **Name current version**, such as "Before the cut", and click **Save version**. However much you change afterwards, you can go back to it.

## 3. Make a backup file

<!-- picture pending: kind=editor-shot; shows=the window Export project archive; callouts=1 History, 2 Include verified original media, 3 Export .msproj; state=a project open, File > Export .msproj archive... clicked, History on Current state, media switched on; caption=1 — History: how much of the past comes along. 2 — Include verified original media: the media go in too. 3 — Export .msproj: writes the file. -->

Choose **File > Export .msproj archive...**. Keep **History** on **Current state**, or choose **All history** to keep your saved versions too. Switch on **Include verified original media** if the file should open without your media folders. Click **Export .msproj**. You get one file named after your project. Keep it on another disk.

## 4. Take it to another computer

<!-- picture pending: kind=editor-shot; shows=the window Gather project files with Export as ZIP selected and its overview; callouts=1 Export as ZIP, 2 Show missing files, 3 Export ZIP…; state=a project whose clips come from two folders, File > Gather project files... open; caption=1 — Export as ZIP: the project and every file it uses. 2 — Show missing files: lists what is missing. 3 — Export ZIP…: writes one .msproj file. -->

Choose **File > Gather project files...**, keep **Export as ZIP** and click **Export ZIP…**. It collects every file the project uses, wherever it lies. A missing file stays offline in the ZIP: **Show missing files** lists them, so you can relink them first.

On the other computer, start the editor and choose **Import .msproj** in the **Choose project** dialog. With a project already open: in Chrome or Edge, put the file alone into an empty folder and choose that folder with **File > Open Project...**; in Firefox and Safari, **File > Open Project...** offers **Import .msproj archive…**.

## 5. Bring missing media back

<!-- picture pending: kind=editor-shot; shows=the Media panel with two grey files and the Relink button; callouts=1 Relink, 2 Missing file; state=a project opened on another computer whose media folder is not there yet; caption=1 — Relink: shows how many files are missing. 2 — Missing file: grey, its clips are empty. -->

Moved only the project folder? Then files from other folders are grey: each **Missing file** has empty clips. Click **Relink** at the top of the Media panel and show it the folder with your files: [Missing files](../Media-Missing-Files.md).

## I want to…

| I want to… | Do this |
|---|---|
| save right now | **File > Save now** waits until all is written |
| try something without risk | **File > Duplicate project...** |
| go back to an earlier state | Ctrl+Z, or the History panel |
| keep all media inside the project | **File > Gather project files...**, **Collect into project folder** |
| move a folder project by hand | copy the whole folder, then **Open Project...** on the other computer |

**Go deeper:** [Open, copy and send](../Project-Open-Save.md) · [Where projects live](../Project-Storage.md) · [Undo and versions](../Project-History.md) · [Gather project files](../Gather-Project-Files.md) · [Missing files](../Media-Missing-Files.md)
