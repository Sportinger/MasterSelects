[Back to Media panel](./Media-Panel.md)

# Bring files in

| I have… | Do this |
|---|---|
| files or a folder | drag them into the Media panel; folders stay folders |
| a clip for the film right now | drag it straight onto the timeline |
| a picture I copied | point at the Media panel and press **Ctrl+V** |
| a link to a video | copy it, point at the Media panel, **Ctrl+V**: [Downloads](./Download-Panel.md#the-download-window) |
| a tablet or phone | tablet: tap **Import**; phone: tap **Media** |
| a camera or screen, live | right-click an empty spot, **Add → Live Input...** |

A file appears at once and gets ready in the background. Importing a missing file again puts it back in its old place.

## What you can open

| Kind | Files |
|---|---|
| Video | MP4, MOV, M4V, WebM, MKV, AVI, WMV, FLV |
| Sound | WAV, MP3, M4A, AAC, FLAC, OGG, OPUS, AIFF, WMA |
| Picture | PNG, JPG, GIF, WebP, BMP, SVG, Canon CR2 |
| Animation | Lottie, Rive |
| 3D | OBJ, FBX, glTF, GLB |
| Gaussian splat | PLY, SPLAT, KSPLAT, SPZ, SOG, LCC |
| Project | Premiere Pro `.prproj` |

Any other file can come in too. A CSV becomes a table, everything else is kept as data.

Media-server movies in HAP and [DXV](./DXV.md) play without any plug-in.

Not every browser can play every video inside these files. **Cannot decode** in the list means the browser cannot read a picture.

## Photos from a Canon camera

A CR2 photo is developed in full size with the white balance of the camera. You cannot change exposure in the RAW itself. Use [colour effects](./Effect-System.md) after that.

## A Premiere project

1. Drop the `.prproj` file into the panel.
2. If it has several sequences, choose the ones you want.

Each sequence becomes a composition. Tracks, cuts, speed, nested sequences, and fixed position, size and opacity come along. Premiere effects do not.

Is the original missing but its proxy there? Right-click the video and choose the proxy under **Media Source**.

## Where are my files kept?

Normally the project only remembers where a file is. Switch on **Copy media to project folder** in **Edit → Settings... → Import** to keep a copy inside the project.

Some browsers cannot remember files, for example Safari. There the copy is made by itself, and a notice tells you its size.

## Technical details

[Media import: inside](./Media-Import-Internals.md)
