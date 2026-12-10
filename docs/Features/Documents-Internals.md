# Notebook internals

For developers and agents. User docs: [Notebook](./Documents.md), [Screenplays](./Documents-Screenplay.md).

## Architecture

The Notebook is the dock panel `documents` (title "Notebook", group **Editing** in the panel menu, not in View → Panels). Notes are `ProjectDocument` records in `useDocumentsStore`; the writing surface is a ProseMirror editor over the note's blocks.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="Notebook flow: a file is parsed by importDocument into blocks and a preserved original, the documents store holds notes with anchors, the ProseMirror editor edits blocks, and project save writes a manifest with one artifact per note revision and one per original">
<rect class="docs-diagram-clip" x="10" y="40" width="150" height="60" rx="6"/>
<text x="85" y="66" text-anchor="middle">importDocument</text>
<text x="85" y="86" text-anchor="middle">blocks + original</text>
<rect class="docs-diagram-clip--alt" x="190" y="40" width="170" height="60" rx="6"/>
<text x="275" y="66" text-anchor="middle">documentsStore</text>
<text x="275" y="86" text-anchor="middle">notes · anchors</text>
<rect class="docs-diagram-clip" x="390" y="40" width="160" height="60" rx="6"/>
<text x="470" y="66" text-anchor="middle">ProseMirror</text>
<text x="470" y="86" text-anchor="middle">writing editor</text>
<rect class="docs-diagram-clip" x="580" y="40" width="170" height="60" rx="6"/>
<text x="665" y="66" text-anchor="middle">DOCUMENTS folder</text>
<text x="665" y="86" text-anchor="middle">manifest · artifacts</text>
<path d="M160 70 H186 M360 70 H386 M360 80 C 470 130, 560 130, 580 85" stroke="currentColor" stroke-width="1.5" fill="none"/>
<text x="470" y="140" text-anchor="middle" class="docs-diagram-muted">project save</text>
</svg>
<figcaption>Import, editing and saving of Notebook notes.</figcaption>
</figure>

- **Import** (`importDocument.ts`): PDF, TXT and other readable text (also SRT, VTT, CSV, JSON, YAML), Markdown, HTML, Fountain, FDX, DOCX, ODT and RTF become blocks plus a preserved `source` (file name, format, fidelity, optional `originalData`). Formats with limited layout extraction carry a fidelity label and an import report. Text that is not valid UTF-8 raises "Text encoding is unclear"; the panel answers with an encoding select and **Retry import**. Files over 40 MB and extracted text over 8 Mi characters are rejected, never truncated. Scanned PDFs keep their pages for the Original view but have no OCR.
- **Views.** **Write** edits the blocks. **Original** renders the preserved source (PDF pages for new PDF imports); older Story PDF imports without pages show "Extracted text only". Screenplays without a source show **Production layout** instead.
- **Anchors.** Labels, scenes, comments and links attach to text through `DocumentAnchor` (block id, offsets, quote). `mapDocumentAnchor` re-maps anchors after edits; an anchor whose passage is gone stays repairable. Scene ranges may span paragraphs and cannot overlap; labels may overlap and change no text style.
- **Links** (`DocumentLinkTarget`): `source`, `source-annotation`, `clip`, `composition` and `composition-annotation`; dropping a timeline annotation onto text creates a `composition-annotation` link. Source links open the Source monitor and seek to the linked time; `linkStatus.ts` reports missing targets. Media links in the details list can be dragged onto a compatible track: a bounded link becomes the clip's in/out range, an unbounded one places the whole media (`documentMediaDrag.ts`).
- **Clip annotations.** **Annotate clip** and **Drag passage to clip** (`documentClipDrop.ts`) create a clip-scoped annotation over the full clip, linked back to the passage, in one history transaction. Undo keeps the active note when it still exists in the restored snapshot.
- **Screenplays.** `notebookScreenplayCommands.ts` holds the Enter and Mod-Enter rules; `screenplayLayout.ts` lays out Letter/A4 pages with (MORE)/(CONT'D) on every continuation page, dual dialogue in parallel columns, and page and scene locks anchored to text positions (suffixed pages such as 12A). `exportScreenplay.ts` writes PDF (revision lines in the revision colour), Fountain and FDX (`DualDialogue` groups, numbered scenes). `fountainImport.ts` keeps scene headings and numbers, forced `@` cues, parentheticals, dialogue, dual-dialogue cues, page breaks and indented multiline title-page fields.
- **Media panel.** `MediaPanelDocuments.tsx` lists every note under **Notebook**, filtered by the media search; double-click activates the panel and the note. Notes also appear among the Story start screen's project files.
- **Migration.** `migrateStoryDocuments.ts` moves older Story script imports into Notebook notes.

## Key files

| File | Role |
|---|---|
| `src/components/panels/documents/DocumentsPanel.tsx` | panel, menu, views, screenplay toolbar |
| `src/components/panels/documents/NotebookWritingEditor.tsx` | editor, selection toolbar, Add menu |
| `src/components/panels/documents/NotebookDetails.tsx` | scene, label and repair details |
| `src/stores/documentsStore.ts` | notes, anchors, revisions |
| `src/services/documents/importDocument.ts` | import and limits |
| `src/services/documents/documentArtifacts.ts` | save manifest and artifacts |
| `src/services/documents/screenplayLayout.ts` | production pages |
| `src/services/documents/exportScreenplay.ts`, `exportExchange.ts` | PDF, Fountain, FDX, text |
| `src/services/documents/anchorMapping.ts`, `notebookRange.ts` | anchors and ranges |

## Contracts and invariants

- Project save writes a documents manifest and one artifact per note revision (`writeDocumentsManifest`). An unchanged revision with the same SHA-256 digest is reused. Preserved binary originals (PDF, office files) are separate `.source` artifacts, reused while only the editable text changes; `originalData` is stripped from the stored note. A failed write throws and leaves the previous project version intact.
- Loading checks each artifact's digest before restoring the note and its original view; an unknown `schemaVersion` is refused.
- Notebook changes take part in project save and undo/redo; consecutive typing is grouped into short undo steps. An empty Notebook creates its first note on the first keystroke in one undo step.
- Normal notes have no screenplay Enter rules. **Enter** at the end of a scene heading, character, parenthetical, transition, dual-dialogue or page-break block creates the next element; **Enter** in empty dialogue turns it into action; **Mod-Enter** splits to the next element anywhere; **Shift-Enter** inserts a line break.
- Page locks follow edits in the anchored block, including changes to line wrapping.
- The active revision is stamped on blocks created while it is active (`insertBlock`, editor splits); editing text in an existing block keeps its revision. Suffixed scene numbers are assigned only in `insertBlock`; scenes typed in the editor get the running count (not verified in the browser).
- **Export text** writes plain `.txt` for every note, screenplays included.

## Tests

- `tests/unit/documentAnchors.test.ts`, `tests/unit/notebookRange.test.ts` – anchors and ranges.
- `tests/unit/documentArtifacts.test.ts` – manifest, digests, originals.
- `tests/unit/documentPdfImport.test.ts`, `tests/unit/fountainImport.test.ts`, `tests/unit/seedanceDocumentImport.test.ts` – imports.
- `tests/unit/screenplayProductionLayout.test.ts` – pages, (MORE)/(CONT'D), locks.
- `tests/unit/documentsKeyboardEditing.test.tsx`, `tests/unit/documentsSelectionUndo.test.ts` – editing and undo.
- `tests/unit/documentMediaDrag.test.ts` – passage and media drags.

## Debugging

- Import errors show above the note (`documents-error`), with the exact limit or encoding reason.
- **Source and save details** shows the source file, the note revision, the import fidelity and whether PDF pages are preserved.
- A save error names the note and states that the previous project version is intact.
