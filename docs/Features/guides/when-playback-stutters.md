# When playback stutters

Make the preview play smoothly again in a few clicks. None of these steps lowers the quality of your export; switch bypassed effects back on before you export.

Playback stutters when the computer cannot draw each picture in time: big camera files, H.265 video, many layers or heavy effects. Try the steps in order and stop when it plays smoothly.

## 1. Lower the preview resolution

In the Preview, open the quality menu **Full** in the row of buttons next to the playback controls and choose **Half** or **Quarter**. The preview gets softer and much lighter to draw. Your export keeps its full size.

<!-- picture pending: kind=editor-shot; shows=the open quality menu in the Preview's button row with Full, Half and Quarter; callouts=1 Full, 2 Half, 3 Quarter; state=a 4K clip in the Preview, the quality menu open; caption=1 — Full, 2 — Half, 3 — Quarter: Half draws a quarter of the pixels. -->

The same choice is in **Edit → Settings... → General**, under **Preview Resolution**.

## 2. Make proxies for big camera files

A proxy is a small copy of a video that the editor plays instead of the original. Click **Proxy** in the timeline toolbar. The editor makes a proxy for each video, one after another; the **P badge** next to a video in the Media panel list fills up while it works.

<!-- picture pending: kind=editor-shot; shows=the timeline toolbar with Proxy switched on and reading Generating 2/5, and the Media panel with a P badge filling up; callouts=1 Proxy, 2 P badge; state=a project with five camera clips, proxies being made; caption=1 — Proxy: on, making the second of five proxies. 2 — P badge: fills up while its proxy is made. -->

This helps most with 4K and H.265 footage. The export always uses the originals. Details: [Proxies](../Proxy-System.md).

## 3. Switch heavy effects off while you edit

Select the clip and open its effects in Properties. Click the checkmark in an effect's header (**Bypass effect**). The effect keeps its settings and stops drawing. Click it again before you export.

<!-- picture pending: kind=editor-shot; shows=an effect card in Properties with its header checkmark bypassed and the header dimmed; callouts=1 Bypass effect; state=a clip with a heavy blur effect selected; caption=1 — Bypass effect: the effect stops drawing and keeps all its settings. -->

## 4. Use the strong graphics card

A laptop with two graphics chips can run the editor on the weaker one. Open **Edit → Settings... → General** and check that **GPU Power Preference** reads **High Performance (Discrete GPU)**, the default. If you change it, reload the page afterwards.

<!-- picture pending: kind=editor-shot; shows=the General settings with the Performance group and GPU Power Preference set to High Performance (Discrete GPU), with the hint Requires page reload; callouts=1 GPU Power Preference; state=Settings open on General, scrolled to Performance; caption=1 — GPU Power Preference: the choice takes effect after a reload. -->

| I want to… | Do this |
|---|---|
| play 4K smoothly | choose **Half** in the Preview's quality menu |
| edit camera files without waiting | switch **Proxy** on |
| keep an effect but see the cut | **Bypass effect** in its header |
| scrub back and forth faster | raise **RAM budget** in **Edit → Settings... → General**, group **Performance — Timeline RAM cache** |
| use the strong graphics card | **GPU Power Preference** → **High Performance (Discrete GPU)**, then reload |
| play H.265 on Linux | see [H.265 is slow](../Troubleshooting.md#h265-is-slow) |

Go deeper: [Play, scrub and step](../Preview-Playback.md) · [Proxies](../Proxy-System.md) · [Using effects](../Effects.md) · [Troubleshooting](../Troubleshooting.md)
