[Back to Media panel](./Media-Panel.md)

# Missing files

A file is grey and its clips are empty? The browser cannot reach it. Your edit is safe.

When you open a project, MasterSelects checks the saved locations of files in every composition and in the Media panel. It can check whether an external file is there without reading the whole video.

## Get them back

1. Click **Relink** at the top of the Media panel. The number tells you how many are missing.
2. Click **Search Folder...** and pick the folder with your files. Subfolders are searched too.
3. Click **Apply**.

Files are found by name. Two files with the same name in different folders? If the folder path does not decide, the file stays in the list: click it and pick the right one.

Every missing file also has a **Locate file** button. With several files missing, the file dialog accepts several at once. If files are still missing afterwards, **Search the folder of "name"...** looks for them next to the file you picked.

Chrome does not hand out whole system folders such as Downloads, Documents, Desktop or the home folder, only single files in them or a subfolder. The dialog explains this whenever a folder dialog ends without a folder, and it names chosen files that match no missing media.

**Only one file?** Double-click it and allow access. If it was moved, use **Relink**. Or import it again: it takes its old place, as long as it is the same file.

**Files somewhere in the project folder?** A file that the project does not know a place for is looked for by name in the whole project folder, subfolders too (for example `Material/`), before it counts as missing. Several files of that name? Only the one with the same size is taken.

**Folder access missing?** That is not a missing file: see [Folder access missing](./Project-Problems.md#folder-access-missing).

## Why does this happen?

- The file was moved, renamed or deleted.
- The drive is not connected.
- The browser needs your permission again after a restart.

## Avoid it

Switch on **Copy media to project folder** before you import. The project then brings its own files. See [Projects and saving](./Project-Persistence.md).

## Technical details

[Media relinking](./Media-Import-Internals.md#media-relinking)
