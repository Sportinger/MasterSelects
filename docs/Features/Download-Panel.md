# Media Downloads

Bring a video from YouTube, TikTok, Instagram, X, Vimeo or another site straight into your project: paste its link, pick a resolution, and it lands in the Media panel.

**You need:** the [Native Helper](./Native-Helper.md) running on your computer. Downloads run through it.

**Use it for:** reference clips · a music video to cut to · your own uploads you no longer have on disk.

1. Start the Native Helper.
2. Copy a video link, rest the pointer on the Media panel and press **Ctrl+V**.
3. Choose a resolution and press **Download**, or **Enter**.

The video appears in the Media panel, in **Downloads** and a folder named after the site. Drag it to the timeline like any other file.

**Tip:** when you only need the sound, choose **Audio** if the site offers it: you get an MP3.

Only download what you are allowed to use. MasterSelects remembers where a download came from, but it does not check the rights for you.

## Options

### The download window

<!-- picture pending: kind=editor-shot; shows=the download window over the Media panel after pasting a YouTube link: thumbnail with source and duration badges, title and channel, the row of resolutions with 1080p selected, Cancel and "Download 1080p"; callouts=1 Preview, 2 Resolution, 3 Download; state=Native Helper connected, a YouTube link pasted with Ctrl+V while the pointer rests on the Media panel, formats loaded; caption=1 — Preview: the video, its site and its length. 2 — Resolution: the sizes the site offers, 1080p chosen. 3 — Download: starts it and shows the queue. -->

Pasting a link with **Ctrl+V** while the pointer is over the Media panel opens it. A copied picture or file is imported as usual instead, and text that is more than a link is ignored.

**Preview** – the video's picture with the site and the length on it, then the title and the channel. For YouTube they appear at once, before the Native Helper answers.

**Resolution** – the sizes the site offers: height (1080p, 720p …), codec and frame rate. The editor picks the sharpest one up to 1080p, so a 4K video does not fill your disk unasked. Choose a bigger one when you need it. **Audio** downloads only the sound as MP3; it appears when the site offers a separate sound stream and the Native Helper finds FFmpeg on your computer. When the site gives no choices, the window says "The best available format will be downloaded."

**Download** – starts it and opens the queue. The button names the chosen size, for example **Download 1080p**. **Cancel**, **Esc** or a click outside closes the window. A video that is already downloading is not added twice.

When the Native Helper is not running, the window says so in place of the resolutions. Start the helper: the resolutions load by themselves once it connects. When reading them fails, **Retry** asks again.

### Downloads in the Media panel

At the bottom of the Media panel, **Downloads** opens a box to paste into.

**Link box** – "Paste a video URL from YouTube, TikTok, Instagram, X, Vimeo...". Paste one link at a time: only then can you choose its resolution. The choices appear under it as a list with codec and sound details; the sound-only choice reads **Audio only** here.

**yt-dlp ready / No helper** – shows whether the Native Helper is connected.

**Download** – the arrow button queues the link. **Ctrl+Enter** in the box does the same. A link that is still waiting or downloading is not added twice.

### The queue

Each download is a card above the prompt: picture, title, site, chosen size, how long it waited and how long it took, the progress and the speed. The card reads **Queued**, **Downloading**, **Ready** or **Failed**.

- Two downloads run at the same time; the others wait.
- A **Ready** card flies into the Media panel when you point at it or click it, shows you where the file is, and disappears.
- A **Failed** card keeps its error. **Retry download** tries again, **×** removes the card.
- A running download cannot be stopped.

### Discover

The **Discover** panel can also download, for video and sound. Among its sources it has **YouTube**, **Instagram**, **TikTok** and **Other URL**. A YouTube search there runs through the Native Helper; **Resolutions** on a result opens the choice of sizes. Instagram and TikTok searches open on their own websites: copy the post link from there and paste it back. Finished downloads land in the same Downloads folder. More: [Media Discovery](./Media-Discovery.md).

## Which sites

Any site the [yt-dlp](https://github.com/yt-dlp/yt-dlp) tool can read works. A link to a playlist downloads only the one video it points at.

In the Media panel, each site gets its own folder under **Downloads**. In the project folder on disk, YouTube, TikTok, Instagram, X (as `Twitter`), Facebook, Reddit, Vimeo and Twitch get a folder each; everything else, Dailymotion included, goes into `Other`.

## Where the files go

With a project open, the files are saved next to the project:

```text
<Project> Media/
  Downloads/
    YT/  TikTok/  Instagram/  Twitter/  Facebook/  Reddit/  Vimeo/  Twitch/  Other/
```

Older projects keep `Downloads/` at the top of the project folder. The file is named after the video's title, without special characters.

When the site offers no choice of sizes and the same title is already in its folder, the editor imports that file instead of downloading it again. A video with a choice of sizes is always downloaded anew, so you get exactly the size you chose.

Without an open project, the download only lives in this browser session. Save a project to keep it.

## Limits

- Every download needs the Native Helper running on your computer. MasterSelects never fetches videos through its own server: YouTube blocks such servers.
- When YouTube asks to sign in to prove you are not a robot, the Native Helper tries again with your Chrome login. If that fails, close Chrome completely and press **Retry download**.
- Video and sound that come as two streams are joined into an MP4. A size that comes as one file keeps its own type, for example WebM.
- The "already downloaded" check compares titles, not content.

## Technical details

- The queue is `src/stores/mediaDownloadStore.ts` (two running jobs, active duplicates refused, retry). Link and site detection: `src/services/mediaDiscovery/videoUrlDownloads.ts`; default size: `pickDefaultDownloadFormat` in `downloadFormats.ts`. Disk folders and the title check: `RawMediaService` (`src/services/project/domains/RawMediaService.ts`); the `<Project> Media` layout: `src/services/project/core/projectPackage.ts`.
- The Native Helper runs `yt-dlp --no-playlist` (the copy shipped next to it, else the one on the system `PATH`) with the chosen `formatId` and merges split streams to MP4. Its list holds up to six heights from 360p up, skips AV1 and prefers H.264 within a height; the MP3 option needs a sound-only stream and `ffmpeg`. Listing and downloading retry once with `--cookies-from-browser chrome` when YouTube asks for a sign-in (`tools/native-helper/src/download/ytdlp.rs`). The reported progress covers download, merge and handoff.
- In a project stored through the Native Helper, the finished file is copied into the project's media folder like any import; the Media panel still files it under Downloads.
- Downloaded media keeps its source link and site with `rights-unverified` provenance.
- The AI tool `listVideoFormats` lists the same sizes. `downloadAndImportVideo` uses the same Native Helper download but not the queue (no two-at-once limit, no title check): it always places a waiting clip on the first video track, at the requested time or after the last clip, that shows title, picture and progress and becomes a normal clip when the file arrives, or shows the error. AI YouTube search keeps its results for the session in `youtubeStore` and needs the Native Helper or a YouTube Data API key.
- Helper protocol and setup: [Native Helper internals](./Native-Helper-Internals.md).
