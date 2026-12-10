# Export and delivery

You make the right file for where your film goes next: the show PC, a layer with a transparent background, the web, or single pictures.

## 1. Open Export and set the length

Open the **Export** tab on the right. Press **I** where your film starts and **O** where it ends. Open **Range & Summary** and check that it says **In / Out markers**; with **Full timeline**, the export runs as long as the composition.

<!-- picture pending: kind=editor-shot; shows=the Export tab with Range & Summary set to In / Out markers and the In and Out points on the timeline; callouts=1 Export, 2 In / Out markers; state=Video layout, a 14 s film in a 60 s composition, In at 0 s and Out at 14 s, the Export tab open and scrolled to Range & Summary; caption=1 — Export: the tab beside Properties. 2 — In / Out markers: the export ends at your Out point. -->

## 2. For the show PC

A media server or VJ software plays smoothest from files its graphics card unpacks.

1. Set **Container** to **.mov** and **Method** to **HAP GPU**.
2. Choose **HAP** under **Codec**, or **HAP Q** for cleaner colour. For Resolume, set **Method** to **DXV GPU** instead (not yet tested in Resolume itself).
3. Press **Export**.

HAP files are large. Copy one to the show PC and play it there before the show.

<!-- picture pending: kind=editor-shot; shows=the Output and Video sections of the Export tab set for HAP; callouts=1 Container, 2 Method, 3 Codec; state=Container .mov, Method HAP GPU, Codec HAP, Same as composition on; caption=1 — Container: .mov. 2 — Method: HAP GPU. 3 — Codec: HAP, HAP Alpha or HAP Q. -->

## 3. With a transparent background

For a layer that goes over other pictures, such as a title or a mask, keep the background empty. The choices in short (more in [Transparent video](../Export-Formats.md#transparent-video)):

- **For a media server:** as in step 2, with **HAP Alpha** under **Codec**.
- **For more editing:** **.mov**, **Method** **FFmpeg CPU**, click **Load FFmpeg Runtime**, then **Apple ProRes** under **Codec** and **ProRes 4444** under **Profile**; **Alpha Channel** switches on by itself.
- **For your own player:** **.mp4** with **Stacked Alpha** on: the picture on top, its transparency below.

Keep the tracks below your layer empty, or nothing stays transparent.

<!-- picture pending: kind=editor-shot; shows=the Video section set for ProRes 4444 with Alpha Channel on; callouts=1 Profile, 2 Alpha Channel; state=Container .mov, Method FFmpeg CPU, FFmpeg loaded, Codec ProRes, Profile ProRes 4444, Alpha Channel on; caption=1 — Profile: ProRes 4444 keeps transparency. 2 — Alpha Channel: on. -->

## 4. For the web

1. Leave **Container** on **.mp4**.
2. **Bitrate** starts at 15 Mbps; 8 Mbps is enough for a quick look.
3. Press **Export**. The number beside the button tells you how big the file gets.

Keep the browser tab open until the export is done.

<!-- picture pending: kind=editor-shot; shows=the Export button with the expected size and the Bitrate slider; callouts=1 Bitrate, 2 Export; state=Container .mp4, Bitrate 15 Mbps, a 14 s range, the Export button showing the expected size; caption=1 — Bitrate: quality against file size. 2 — Export: starts it and shows the expected size. -->

## 5. As stills

1. Move the playhead to the frame you want.
2. Set **Container** to **.png**. Under **Image**, set **Mode** to **Current frame**, or **Image sequence** for every frame as its own file.
3. Press **Export**.

PNG keeps transparency. For a quick look, right-click a clip and choose **Export Current Frame** (a JPG without transparency).

<!-- picture pending: kind=editor-shot; shows=the Image section of the Export tab; callouts=1 Container, 2 Mode; state=Container .png, Mode Current frame, the playhead on a frame with a title; caption=1 — Container: .png. 2 — Mode: Current frame or Image sequence. -->

## Change it

| I want to… | Do this |
|---|---|
| play the film from the editor itself on stage | [Stage output](../Stage-Output.md) |
| a looping GIF | **Container** **.gif**: [Formats](../Export-Formats.md#animated-gif) |
| only the sound | **Container** **.wav** or **.mp3** |
| keep my settings for next time | **Save** under **Presets** |
| fix a failed export | [When an export goes wrong](../Export-Problems.md) |

**Go deeper:** [Export](../Export.md) · [Formats](../Export-Formats.md) · [The Export panel](../Export-Panel.md) · [When an export goes wrong](../Export-Problems.md)
