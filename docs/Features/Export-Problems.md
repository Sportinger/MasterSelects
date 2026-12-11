[Back to Export](./Export.md)

# When an export goes wrong

Find your problem, try the first answer.

| What happens | What helps |
|---|---|
| "The file changed" or cannot be read | [import or relink it](./Media-Missing-Files.md) |
| one clip will not export | choose **HTMLVideo Precise** |
| black bars | tick **Same as composition** |
| black at the end | the export uses the whole composition length: set **I** and **O**; **In / Out markers** is on at first |
| it looks soft or blocky | raise the **Bitrate** |
| the file is bigger than the bitrate says | at very low bitrates the browser uses more: 1 Mbps in 1080p gave about 2.6 Mbps |
| not enough storage | [save straight to a file](#very-long-or-big-films) |
| FFmpeg runs out of memory | a shorter range, or a smaller codec or profile |
| H.265 is grey | [Linux](#linux-h265-and-aac), or choose H.264 |
| no sound in QuickTime | [Linux](#linux-h265-and-aac) |

## It stopped in the middle

With WebCodecs Fast or HTMLVideo Precise, nothing is lost. The file is closed after the last good frame and kept. The message tells you the time where it stops.

1. Set the In point to that time.
2. Export the rest.
3. Join the two files on the timeline.

## Keep the tab open

The export runs in your browser tab. Closing or reloading it ends the export. Only one export runs per tab.

The second export of the same range starts faster: the finished sound is used again if you have not changed it.

## Very long or big films

Big files are written to disk while they encode. Chrome lets a website use only part of the free disk space for that. A bigger film asks where to save it (Chrome and Edge; MP4 and WebM) and goes straight into that file.

Use a normal window. A private window allows much less.

## Linux: H.265 and AAC

Chrome on Linux cannot write AAC sound and usually no H.265. A banner tells you when this matters.

| You want | Do this |
|---|---|
| an MP4 | it gets Opus sound; QuickTime and some editors cannot open that |
| AAC sound | choose **.mov** with FFmpeg |
| a small modern file | VP9 or AV1 instead of H.265 |
| exactly H.265 with AAC | use Chrome on Windows or macOS |

## Technical details

[Long exports go to disk](./Export-Internals.md#long-exports-go-to-disk) · [Linux banners](./Export-Internals.md#linux-h265-and-aac) · [Fast and Precise: inside](./Export-Decoding-Internals.md)
