# Media discovery

**Discover** is a panel for finding pictures, videos and sounds you may use: open-licence media from Wikimedia Commons and Openverse, and meme templates. For video and sound it can also download from YouTube, Instagram, TikTok and other sites, through the Native Helper on your computer.

<figure class="docs-shot docs-shot--float-right">

<div class="docs-shot-stage">

![The Discover panel with Image chosen and the search harbour; below the filters and the four sources the first result from Wikimedia Commons, with its author, the licence CC BY-SA 3.0 and an Add to Media button](assets/ai/discover-harbour.webp)

<svg class="docs-shot-overlay" viewBox="0 0 590 985" aria-hidden="true" focusable="false">
<defs><marker id="discover-harbour-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#ffd54a" /></marker></defs>
<path class="docs-shot-arrow" d="M51 74 L135 74" marker-end="url(#discover-harbour-arrow)" />
<circle class="docs-shot-number" cx="51" cy="74" r="18" /><text x="51" y="74" class="docs-shot-number-text">1</text>
<path class="docs-shot-arrow" d="M66 166 L150 166" marker-end="url(#discover-harbour-arrow)" />
<circle class="docs-shot-number" cx="66" cy="166" r="18" /><text x="66" y="166" class="docs-shot-number-text">2</text>
<path class="docs-shot-arrow" d="M25 231 L109 231" marker-end="url(#discover-harbour-arrow)" />
<circle class="docs-shot-number" cx="25" cy="231" r="18" /><text x="25" y="231" class="docs-shot-number-text">3</text>
<path class="docs-shot-arrow" d="M388 325 L304 325" marker-end="url(#discover-harbour-arrow)" />
<circle class="docs-shot-number" cx="388" cy="325" r="18" /><text x="388" y="325" class="docs-shot-number-text">4</text>
<path class="docs-shot-arrow" d="M22 896 L106 896" marker-end="url(#discover-harbour-arrow)" />
<circle class="docs-shot-number" cx="22" cy="896" r="18" /><text x="22" y="896" class="docs-shot-number-text">5</text>
</svg>
</div>

<figcaption>Discover. 1 — Image: the media type. 2 — Search. 3 — Content filters. 4 — Sources. 5 — Add to Media: on each card.</figcaption>
</figure>

- **Image**, **Video**, **Audio** – what you are looking for.
- **Search** – a word, or for video and sound a link.
- **Content filters** – memes, green screen, music and more.
- **Sources** – which catalogs and sites are searched.
- **Add to Media** – imports a result into your project.

**What you need:** an internet connection. Web downloads also need the [Native Helper](./Native-Helper.md) running on your computer.

## Try it

1. Open **Discover** from the **+** menu of any panel, under **AI**.
2. Choose **Image**, type "harbour" and press **Search**.
3. Click **Add to Media** on a card. The picture lands in the Media panel, with its source and licence.

**Tip:** check the licence line on each card before you publish. Commons and Openverse results are openly licensed; meme templates are marked as not verified.

## Options

**Image**, **Video**, **Audio** – the media type, on the left. Each has its own content filters and sources.

**Search** – type a word and press **Search**. For video and sound you can also paste a link here.

**Content filters** – narrow the results:

- **Image:** All, Memes, GIFs, Stickers, Reactions.
- **Video:** All, Memes, Reactions, Green Screen, Overlays.
- **Audio:** All, Memes, Reactions, Sound FX, Music, Viral.

**Sources** – switch catalogs on or off. A source that has nothing of the chosen kind stays visible but greyed out, and its tooltip says why. At least one source stays on.

- **Wikimedia Commons** – pictures, videos and sounds with open licences; author and licence come along.
- **Openverse** – pictures and sounds from public collections, open licences only.
- **Memegen.link** and **Imgflip** – meme picture templates. Their image rights are not verified.

**Cards** – each result shows a preview, title, author and licence. **Add to Media** imports it into the Media panel as a copy in your project; a link opens the source page, and meme templates also link to their story on Know Your Meme.

**Search open media too** – appears when the meme catalogs find nothing. It adds Commons and Openverse to the search.

### Web downloads

For **Video** and **Audio**, the Sources row also has **YouTube** (on at first), **Instagram**, **TikTok** and **Other URL**.

- **YouTube** – searches on your computer through the Native Helper. Click **Resolutions** on a result to choose the quality, then download.
- **Instagram** and **TikTok** – open their search in a new tab, where you are signed in. Copy the post's link and paste it into the search field.
- **Other URL** – paste a link from any site your Native Helper can read, such as X, Vimeo, Reddit or Twitch.

Without the Native Helper the panel says so and offers **Open Native Helper**. Downloads run in a queue; a failed one offers **Retry** and **Dismiss**. Finished files land in the Media panel's **Downloads** folder. More on the download queue: [Downloads](./Download-Panel.md).

## Limits

- Videos come only from Wikimedia Commons, sounds from Commons and Openverse.
- Downloaded web videos are marked as rights not verified. Make sure you may use them before you publish.
- Downloads never pass through the MasterSelects server; they run on your computer.
- A slow or failed catalog does not hide the results of the others; it shows its own error.

## Technical details

Each imported file keeps its source link, provider, author, licence, retrieval time and rights status in the project. Catalog files are fetched from their source and imported through the normal media import; web downloads use the user's own `yt-dlp` through the Native Helper. Code: `src/components/panels/media-discovery/`, `src/services/mediaDiscovery/`, test `tests/unit/mediaDiscovery.test.ts`. Related: [Downloads](./Download-Panel.md), [Native Helper](./Native-Helper.md), [Projects and saving](./Project-Persistence.md).
