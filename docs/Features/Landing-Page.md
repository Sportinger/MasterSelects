# Landing Page

For developers and agents. User docs: [Phone Editor](./Phone-Editor.md) for the phone entry; the landing chooser itself is switched off.

The public creation-mode chooser (**EASY**, **MEDIUM** and **HARD** cards) is switched off in development and production by `LANDING_PAGE_ENABLED = false`. Its entry paths open the editor instead. Two of its three modes stay reachable directly: the full-size **Chat** layout at `/chat` and the guided **Medium** layout at `/medium`; HARD is the normal editor at `/editor`. A separate static product page lives at `/about/`.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 160" role="img" aria-label="Entry paths resolve to an experience: root and landing paths go to the editor while the chooser is off; /chat, /medium, /editor and /m open their layouts; /about is a separate static page">
<rect x="10" y="20" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="95" y="40" text-anchor="middle">/, /landing</text>
<text x="95" y="56" text-anchor="middle" class="docs-diagram-muted">/landing-preview</text>
<rect x="10" y="96" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="95" y="116" text-anchor="middle">/chat, /medium</text>
<text x="95" y="132" text-anchor="middle" class="docs-diagram-muted">/editor, /m</text>
<rect x="250" y="56" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="335" y="76" text-anchor="middle">entryExperience</text>
<text x="335" y="92" text-anchor="middle" class="docs-diagram-muted">resolve + canonicalize</text>
<rect x="490" y="20" width="180" height="44" rx="6" class="docs-diagram-box"/>
<text x="580" y="46" text-anchor="middle">/editor</text>
<rect x="490" y="96" width="180" height="44" rx="6" class="docs-diagram-box"/>
<text x="580" y="116" text-anchor="middle">Chat, Medium, editor</text>
<text x="580" y="132" text-anchor="middle" class="docs-diagram-muted">or phone editor</text>
<line x1="180" y1="42" x2="246" y2="70" class="docs-diagram-line"/>
<line x1="180" y1="118" x2="246" y2="86" class="docs-diagram-line"/>
<line x1="420" y1="70" x2="486" y2="42" class="docs-diagram-line"/>
<line x1="420" y1="86" x2="486" y2="118" class="docs-diagram-line"/>
</svg>

`src/routing/entryExperience.ts` resolves the path to an experience and canonicalizes the landing entries. The dock-layout model is the implementation: routing only selects the experience, and Chat and Medium are protected factory layouts of the normal dock.

| URL (dev server) | Behaviour |
|---|---|
| `http://localhost:5173/` | Canonicalizes to `/editor` and opens the last active layout |
| `http://landing.localhost:5173/` | Canonicalizes to the editor |
| `http://localhost:5173/landing` | Canonicalizes to `/editor` |
| `http://localhost:5173/chat` | The full-size **Chat** layout |
| `http://localhost:5173/medium` | The guided **Medium** layout |
| `http://localhost:5173/editor` | The normal editor workspace |

A phone that opens `/` or `/editor` goes to the [Phone Editor](./Phone-Editor.md) at `/m`. `/landing-preview` behaves like `/landing`.

**Product page.** `/about/` is ordinary HTML and CSS that works without JavaScript or WebGPU. Vite builds `about/index.html` as a second entry, without the editor runtime. It describes video, audio, motion, 3D and live work, building tools with coding agents while working on a project, community contributions, bridge diagnostics and touch and iPad support (phone workflows are still being refined), and links to the public AGPL editor source, the documentation and the editor. **Info → About MasterSelects** opens it separately, so the current project stays open; the docs homepage links to it too.

## Key files

| File | Role |
|---|---|
| `src/routing/entryExperience.ts` | Paths, `LANDING_PAGE_ENABLED`, canonical paths |
| `src/routing/phoneEntry.ts` | Phone detection and `/m` |
| `src/marketing/CreationModeLandingPage.tsx` | The switched-off chooser |
| `src/marketing/LandingPanel.tsx` | The Chat surface and its Open transition |
| `src/marketing/runLandingBackgroundCreation.ts` | The chat background job |
| `src/marketing/landingChatFailure.ts` | Failure sentences and log |
| `src/stores/dockStore/layoutDefaults.ts`, `mediumLayoutDefaults.ts` | Factory layouts |
| `about/index.html` | The product page |
| `functions/_middleware.ts` | 404 for unknown pages |

## Contracts and invariants

**Routing.**

- While `LANDING_PAGE_ENABLED` is `false`, `/`, `/landing`, `/landing-preview` and `landing.localhost` canonicalize to `/editor`. Closing the legal dialog also returns to `/editor`, and direct editor, chat and medium entries add no landing return entry to the browser history.
- The chooser and its layouts stay in the source for a possible return.
- Hosted Pages requests outside the supported paths return `404` instead of loading the editor fallback. Supported are the root, `/about/`, the landing, chat, editor, medium, phone, review, credit-claim and legal paths, and `/docs`; unknown children of `/about` also return 404.
- `public/robots.txt` points to `public/sitemap.xml`, which lists the editor, the product page and the documentation. There is no user-agent-specific description and no AI-only page. The editor shell's description, social metadata, JSON-LD and no-JavaScript fallback describe the same product as `/about/`; technical readers are sent to the bridge documentation. Chrome's AI playback decides itself how it summarizes a page, so a particular spoken summary is not guaranteed.

**Chat layout (`factory-start`).**

- **Chat** is a protected factory layout and a default favorite. It is one full-size, layout-only panel without tab strip or editor toolbar, hidden from the generic panel pickers.
- `/chat` never opens the first-run Welcome overlay and is never replaced by an automatic mobile layout. Project choices stay inside Chat; `/editor` uses the editor's own project chooser.
- Its controls: a responsive AI chat pill; **Mail**, **Project** and **Open** at the top right; project-file previews; a finished-video preview when an output exists. Files can be dropped anywhere for import.
- **Project** shows a new project, **Open project** and recent project files inside Chat instead of opening the native folder picker; a second click closes them and restores the last project. Each browser tab keeps its own project and chat session, also across a reload.
- A project-file preview has a small remove action. Media go through the shared media deletion path, which asks for confirmation while timeline clips still use the source; documents and text entries use their own stores.
- Enter submits, Shift+Enter adds a line. The pill has browser-local Whisper dictation; dictated text is appended to the draft and transcribed on the device.
- Submitting starts a resumable background job: it prepares one source video when there is one, runs a FlashBoard AI chat turn and renders the current timeline. Hosted AI chat can need a sign-in and credits.
- While the job runs, the pill shows its real phases (snapshot reads, transcript collection, footage preparation, planning, inspection, edits with current and total count, verification, commit or rollback, rendering) and keeps the last three finished phases as a short trail.
- A failed job names its reason in one sentence under the pill: *Sign in to use AI chat.* with a **Sign in** button for visitors without a session; the plan sentence with a **Prices** button without hosted credits; otherwise *The AI task could not be completed:* and the reason, with provider JSON reduced to its message. The editor chat uses the same sign-in sentence for guests.
- Account access belongs to the route shell, so the login, pricing, account, redeem and auth-return dialogs work the same on `/chat` and `/editor`, through one shared overlay host above the entry transitions.
- Desktop centres the content; narrow screens keep it centred with safe-area padding.

**Open and back (transition).**

- **Open** loads the factory **Video** layout in place with the 400 ms dock transition in sequence mode, and moves a `/chat` URL to `/editor`. With reduced motion it switches at once.
- First the chat pill contracts along the x-axis and fades within 120 ms. Then Media, Preview, the right-side tools, Timeline and the toolbar enter as a compact overlapping sequence; Media, Preview and Timeline may animate their live surfaces, other parts use transition clones.
- The light Chat surface stays fixed underneath the whole sequence. Loading **Chat** from the favorites runs it in reverse: the editor panes leave stage by stage, the toolbar becomes an overlay and exits upward, and splitter lines fade out.
- Split handles stay transparent while the light surface shows, so the final grid is not drawn early. Chat is detected from its actual root panel, so project hydration cannot leave the toolbar visible. Startup dialogs wait until the transition ends.

**Medium layout (`factory-medium-edit`).** An AI panel on the left and the normal Assets, Viewer and Timeline panels on the right; it reuses the editor's panels instead of a second editor. The route applies a clean presentation: compact global toolbar, reduced dock chrome, simplified tabs and no internal AI workspace selector. Its AI chat starts after project startup so edits stay in the visible workspace, and the factory layout is restored after project hydration instead of the last full-editor layout.

**Chooser (switched off).** EASY, MEDIUM and HARD cards over the dark landing backdrop: one row on desktop, stacked with controlled overlap on compact screens, with the landing surface owning vertical scrolling so all cards stay reachable on short Android and WebKit viewports. The live Easy preview hides while the viewport changes and returns after its measurements settle.

## Tests

```bash
npx vitest run tests/unit/entryExperience.test.ts tests/unit/phoneEntry.test.ts tests/unit/startLayoutLanding.test.tsx tests/unit/landingChatFailure.test.tsx tests/unit/landingProjectPicker.test.tsx tests/unit/landingProjectStartup.test.ts tests/unit/landingEditSession.test.ts tests/unit/landingLogicRouting.test.ts tests/unit/creationModeLanding.test.tsx tests/unit/aiStudioChatLayout.test.ts tests/unit/pagesMiddlewareRouting.test.ts
```

They cover path resolution and canonicalization, the phone entry, the Chat layout and its startup, the failure sentences, the project picker, the chat edit session and routing, the switched-off chooser and the Pages 404 for unknown paths.

## Debugging

- `Logger.enable('LandingChat')` shows the reason of every failed chat job. The same reason goes into one diagnostic event with the mode (`auto`, `direct` or `story`), never the prompt.
- To look at the chooser locally, set `LANDING_PAGE_ENABLED` to `true` in `src/routing/entryExperience.ts`; do not commit that change.
