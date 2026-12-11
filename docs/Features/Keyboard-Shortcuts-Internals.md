# Keyboard shortcut internals

For developers and agents. User docs: [Keyboard Shortcuts](./Keyboard-Shortcuts.md).

## Architecture

```text
shortcutPresets.ts   ACTION_META (label, category) + BASE_MAP + six presets
        │
settingsStore        activeShortcutPreset, shortcutOverrides, custom presets
        │
shortcutRegistry     getShortcutRegistry(): effective map, matches(), getLabel()
        │
handlers             useShortcut(), timeline/preview/tools hooks
        │            ── claimShortcut() in shortcutFocusPolicy.ts decides ownership
        ▼
action               play, split, tool change, …
```

- **Actions.** Every bindable action has an id (`ShortcutActionId` in `shortcutTypes.ts`) and an entry in `ACTION_META` with its label and category (Playback, Navigation, Editing, Tools, Panels, Project, History, Preview, Masking). The Settings list shows them by category in `CATEGORIES_ORDER`.
- **Presets.** `BASE_MAP` holds the MasterSelects keys; `createPreset` overrides it per preset: `masterselects`, `premiere`, `davinci`, `finalcut`, `aftereffects`, `beginner` (no overrides, same as MasterSelects). `DEFAULT_PRESET_ID` is `masterselects`. A preset can give an action several combos (`Delete` and `Backspace`); a recorded override is one combo.
- **Registry.** `ShortcutRegistry` builds the effective map from the active preset plus `shortcutOverrides` and follows `settingsStore` changes live, so Settings search, tooltips built with `withShortcutHint` and the handlers update at once. The menu key labels (`getToolbarShortcutLabels()` in `src/components/common/toolbar/shortcutLabels.ts`) are read once when the toolbar mounts (`Toolbar.tsx`, `useMemo(…, [])`) and stay stale after a preset change until a reload. `matches(action, event)` treats `ctrl` as Ctrl or Cmd on every platform; `matchesBackwards` matches the same combo with Shift for tool-group cycling, unless Shift plus that key is bound to another action. `comboToLabel` prints ⌘ ⌥ ⇧ on a Mac and `Ctrl+Alt+Shift` elsewhere.
- **Ownership.** Handlers call `claimShortcut(event, action)` before acting. Each key event is claimed at most once (`CLAIMED_SHORTCUT_EVENTS`); the claim prevents the browser default and can blur a focused control so the same key does not also activate a native button.
- **Input Display.** `ShortcutDisplayOverlay.tsx` draws recent keys, clicks, drags and wheel gestures; `shortcutDisplayPreview.ts` shows a sample while the size slider moves. Settings: `showShortcutDisplay` (default `false`) and `shortcutDisplayScale` (`DEFAULT_SHORTCUT_DISPLAY_SCALE` 1, `MIN_` 0.75, `MAX_` 2, `src/stores/settings/settingsOptions.ts`).

## Key files

| File | Role |
|---|---|
| `src/services/shortcutTypes.ts` | action ids, combos, categories, preset ids |
| `src/services/shortcutPresets.ts` | action labels, base map, presets |
| `src/services/shortcutRegistry.ts` | effective map, matching, labels |
| `src/services/shortcutFocusPolicy.ts` | who owns a key or pointer press |
| `src/hooks/useShortcut.ts` | hook for registry-bound handlers |
| `src/components/timeline/hooks/useTimelineKeyboard.ts` | timeline keys |
| `src/components/panels/tools/useToolsPanelBindings.ts` | tool target and canvas tool keys |
| `src/components/common/settings/ShortcutsSettings.tsx` | Settings page; `ShortcutRecorder.tsx` records a combo |
| `src/components/common/ShortcutDisplayOverlay.tsx` | Input Display |

## Contracts and invariants

- **Text entry keeps its keys.** `isTextEntryTarget`: text inputs, textareas, content-editable regions and ARIA textboxes own the keyboard; a claim fails there unless `allowInTextEntry` is set (`useShortcut(..., allowInInput)`). Save and Save As (`useToolbarProjectShortcuts.ts`) only prevent the browser's save dialog inside text entry; they do not save there.
- **Focused controls keep their keys.** With `deferToFocusedControl` (default), `Space`, `Enter` and `Tab` stay with a deliberately focused button-like control (`SHORTCUT_CONTROL_ROLES`), and the arrow keys stay with directional controls such as sliders, selects and tab lists (`DIRECTIONAL_CONTROL_ROLES`), independent of user remapping.
- **Space.** `Space` controls the hovered playable Source Monitor, everywhere else timeline playback. Timeline and Source Monitor transport claims release stale focused controls before handling it, so a native button is not activated by the same key press. `Enter` stays with deliberately focused controls.
- **Pointer handoff.** `handoffPointerFocus`: a primary pointer press outside the focused control blurs it before editor surfaces handle the gesture, unless both share a `data-pointer-focus-scope`. This stops controls whose pointer handlers cancel the browser default from keeping stale focus.
- **Focus is kept otherwise.** Shortcuts that do not conflict keep the keyboard focus, so the reader's place in the Tab order survives. Focus rings stay on for keyboard navigation; the policy hides no outlines with CSS (AGENTS.md pointer-focus rules).
- **Tool keys follow the target.** `useToolTargetTracking` sets the canvas or the timeline as tool target on pointer down; `useCanvasToolShortcuts` runs in the capture phase while the canvas is the target and a Tools panel is mounted, and steps aside while the Masks tab owns the mask keys (`maskPanelActive`).
- **Escape** also cancels panel drags in the dock container and closes an open Source Monitor when no text entry owns it.
- **Persistence.** Preset, overrides, custom presets and Input Display settings persist in `settingsStore` (browser storage), not in the project. Changing the preset clears `shortcutOverrides`.
- **Duplicate defaults.** In the DaVinci Resolve and Final Cut Pro presets, **A** is both `tool.select` and `tool.selectionGroup` (inherited from `BASE_MAP`).

## Tests

- `tests/unit/ShortcutsSettings.test.tsx` – Settings page, search, presets and overrides.
- `tests/unit/shortcutFocusPolicy.test.tsx` – text entry, focused controls, claims and pointer handoff.
- `tests/unit/shortcutHint.test.ts` – shortcut labels in tooltips.
- `tests/unit/useTimelineKeyboard.test.tsx` – timeline keys.
- `tests/unit/ToolsPanel.test.tsx` – the Tools strip and its keys.

## Debugging

- **Edit → Settings... → Shortcuts** shows the effective key of every action under the current preset and overrides; in code, `getShortcutRegistry().getLabel('<action id>')`.
- A key that does nothing: check whether a text field or a focused control owns it (`isTextEntryTarget`, the control role sets above), and whether another handler claimed the event first (each event is claimed once).
- A canvas tool key that acts on the timeline: the tool target follows the last pointer down; click the Preview first, and check that a Tools panel is open.
