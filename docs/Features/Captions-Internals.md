# Captions internals

For developers and agents. User docs: [Dynamic Captions](./Captions.md). Text rendering: [Text clips internals](./Text-Clips-Internals.md).

## Architecture

A caption clip is a canvas-backed text clip with `captionProperties`. Typography, area-text bounds, transforms, colour, effects, preview and export use the normal text render path; the caption properties control transcript selection, cue grouping, timing, line paging, background and word highlighting.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="Caption flow: the playhead is mapped through clip placement to source time, words of the transcript source are grouped into cues, the frame model pages lines and marks the highlighted word, and the text renderer draws the frame for preview and export">
<rect class="docs-diagram-clip" x="10" y="40" width="160" height="60" rx="6"/>
<text x="90" y="66" text-anchor="middle">playhead</text>
<text x="90" y="86" text-anchor="middle">→ source time</text>
<rect class="docs-diagram-clip" x="200" y="40" width="160" height="60" rx="6"/>
<text x="280" y="66" text-anchor="middle">transcript words</text>
<text x="280" y="86" text-anchor="middle">Auto or pinned</text>
<rect class="docs-diagram-clip--alt" x="390" y="40" width="160" height="60" rx="6"/>
<text x="470" y="66" text-anchor="middle">cues and pages</text>
<text x="470" y="86" text-anchor="middle">frame model</text>
<rect class="docs-diagram-clip" x="580" y="40" width="170" height="60" rx="6"/>
<text x="665" y="66" text-anchor="middle">text renderer</text>
<text x="665" y="86" text-anchor="middle">preview · export</text>
<path d="M170 70 H196 M360 70 H386 M550 70 H576" stroke="currentColor" stroke-width="1.5" fill="none"/>
<text x="380" y="132" text-anchor="middle" class="docs-diagram-muted">generated text is frame-local; nothing is written back into the clip</text>
</svg>
<figcaption>One frame of a caption clip.</figcaption>
</figure>

- **Sources.** `Auto` follows the top-most transcript-bearing video or audio clip at the current timeline frame; a caption can pin one source (`sourceClipId`). `createCaptionClip` in automatic mode needs a transcript-bearing clip at its start time, or, with an explicit duration, anywhere inside that interval; an interval without speech is refused with that reason.
- **Time mapping.** Transcript timestamps stay in media-source time. Preview and export map the playhead through clip placement, trim points, speed, reverse state and transition source mappings before selecting the active word (`captionTimelineTranscript.ts`).
- **Grouping.** Words are grouped by `wordsPerCaption`, split on gaps larger than `gapThreshold`, and stay visible for `holdAfter` without crossing the next cue (`groupCaptionWords`). Cue groups restart at the visible in/out window of every source segment and at the caption clip's own boundaries; words beginning before a cut are not carried into the incoming segment.
- **Line paging.** `maxLines` (1–10) is a strict visible-line limit; the text area grows with it. When a group wraps beyond the limit, the renderer pages the group by the currently spoken word instead of clipping overflow.
- **Rendering.** `renderCaptionTextClipFrame` builds a frame-local text document and draws background, highlight (text colour, word background, underline) and the optional word scale pulse. Interactive preview and export call the same runtime. Typography changes repaint the current transcript frame immediately, also after asynchronous font loading, without showing the stored `Caption preview` placeholder.
- **Known word times.** `setClipTranscript` writes word times (seconds of the source file) onto the clip's source media instead of running speech-to-text, for example from a text-to-speech service. They stay correct after the clip is split, trimmed or moved. The words replace the media's transcript; every clip of that media and every caption following it picks them up. Invalid words (no text, end before start) are refused with the reason; words ending after the media duration are reported. The tutorial pipeline uses it for every voice line (`scripts/tutorial-ms-cut.mjs`).
- **Word corrections.** A correction (preview double-click or transcript list) replaces the text of one word slot; its source start and end stay unchanged. It is written to the media-level transcript and propagated to every split clip of that media. Hybrid transcript artifacts keep their provider runs and record the correction as a manual text patch (`src/services/transcription/artifactPersistence.ts`).
- **Range deletion.** Removing a word or pause (transcript **X**, context menu, or empty preview correction) ripple-deletes the range from video and linked audio, applies automatic de-click fades (`CAPTION_DELETE_DE_CLICK_SECONDS`) and ripples caption clips with it (`captionTimelineEditing.ts`).

## Key files

| File | Role |
|---|---|
| `src/services/captions/captionRuntime.ts` | sources, grouping, frame model |
| `src/services/captions/captionTextRuntime.ts` | paging, highlight, drawing |
| `src/services/captions/captionTimelineTranscript.ts` | source ↔ timeline time |
| `src/services/captions/captionTimelineEditing.ts` | range delete and move |
| `src/services/captions/captionDefaults.ts` | `DEFAULT_CAPTION_PROPERTIES` |
| `src/stores/timeline/captionClipSlice.ts` | caption clip actions |
| `src/components/panels/properties/CaptionTab.tsx` | Captions tab |
| `src/components/panels/properties/TimelineTranscriptEditor.tsx` | transcript list |
| `src/components/preview/CaptionWordPreviewEditor.tsx` | double-click correction |
| `src/services/aiTools/definitions/captions.ts` | AI tool schemas |

## Contracts and invariants

- Durable caption settings live in `CaptionClipProperties`; transcript words stay on the media/clip transcript artifact. Generated caption strings are never written back into durable text clip content.
- Defaults: 5 words, gap 0.8 s, hold 0.2 s, 2 lines, Inter 700 at 64 px, white with a 4 px black outline, centred at 50 % / 84 %, 82 % maximum width; background off (black, 70 %); highlight on (current word, text colour `#ffe45c`, scale off, peak 118 %).
- A correction edits one word per timing slot; it never changes timestamps, trim mapping or synchronisation.
- In the Captions tab, the weight select renders each entry in its weight; all nine weight slots stay listed and weights the family lacks are disabled. The preview text-box editor is off for caption clips (`usePreviewModeState.ts`); bounds are set numerically.
- The caption panel's transcript list has no range move: selection, **X** and **Hide from timeline** act on one item.
- New caption clips run to the end of the transcript-bearing clip under their start.
- The Transcript source select ignores mouse-wheel input on the closed control: the wheel scrolls the panel.
- Preview word editing is active only while playback is stopped and warmed up, and no export, scene navigation, text edit, mask or source monitor mode owns the preview. Blur commits the correction, in the preview and in the transcript list.
- AI tools: `getCaptionProperties`, `createCaptionClip`, `updateCaptionProperties`, `setClipTranscript`.

## Tests

- `tests/unit/captionRuntime.test.ts` – sources, grouping, cut boundaries.
- `tests/unit/captionTextRuntime.test.ts` – line paging, highlight, scale pulse.
- `tests/unit/captionTimelineTranscript.test.ts` – source and timeline time mapping.
- `tests/unit/TimelineTranscriptEditor.test.tsx` – transcript list interactions.
- `tests/unit/aiToolCaptions.test.ts`, `tests/unit/aiToolTimelineTranscript.test.ts`, `tests/unit/aiToolSetClipTranscript.test.ts` – AI tools.
- `tests/unit/transcriptArtifactPersistence.test.ts` – corrections as manual patches on hybrid transcripts.
- `tests/unit/phoneCaptionsModel.test.ts`, `tests/unit/phoneCaptionsHistoryBatch.test.ts` – phone editor captions.

## Debugging

- `getCaptionProperties` returns the stored settings of a caption clip and the transcript-bearing clips it can follow.
- A caption that shows nothing at a frame has no transcript-bearing clip under it (Auto) or a pinned source outside that time.
- Failed corrections and deletions show their reason inline in the preview field or under the transcript list.
