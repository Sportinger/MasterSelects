// Keyboard Shortcut System - Type Definitions

// Every bindable action in the app
export type ShortcutActionId =
  // Playback
  | 'playback.playPause'
  | 'playback.pause'
  | 'playback.playForward'
  | 'playback.playReverse'
  | 'playback.toggleLoop'
  // Navigation
  | 'nav.frameForward'
  | 'nav.frameBackward'
  // In/Out
  | 'edit.setIn'
  | 'edit.setOut'
  | 'edit.clearInOut'
  // Markers
  | 'edit.addMarker'
  // Tools
  | 'tool.select'
  | 'tool.selectionGroup'
  | 'tool.trackSelectForward'
  | 'tool.trackSelectBackward'
  | 'tool.trackSelectForwardAll'
  | 'tool.rangeSelect'
  | 'tool.cutToggle'
  | 'tool.blade'
  | 'tool.bladeAllTracks'
  | 'tool.glue'
  | 'tool.trimGroup'
  | 'tool.edgeTrim'
  | 'tool.rippleTrim'
  | 'tool.rollingEdit'
  | 'tool.slip'
  | 'tool.slide'
  | 'tool.rateStretch'
  | 'tool.placementGroup'
  | 'tool.positionOverwrite'
  | 'tool.navigationGroup'
  | 'tool.hand'
  | 'tool.zoom'
  | 'tool.text'
  | 'tool.penKeyframe'
  | 'tool.midiDraw'
  | 'edit.splitAtPlayhead'
  | 'edit.splitAllAtPlayhead'
  | 'edit.trimStartToPlayhead'
  | 'edit.trimEndToPlayhead'
  | 'edit.rippleTrimStartToPlayhead'
  | 'edit.rippleTrimEndToPlayhead'
  | 'edit.rippleDelete'
  | 'edit.deleteGap'
  | 'edit.liftRange'
  | 'edit.extractRange'
  | 'edit.insertSource'
  | 'edit.overwriteSource'
  | 'edit.replaceSource'
  | 'edit.fitToFillSource'
  | 'edit.appendSourceAtEnd'
  | 'edit.placeSourceOnTop'
  | 'edit.rippleOverwriteSource'
  // Selection operations
  | 'edit.delete'
  | 'edit.copy'
  | 'edit.paste'
  // Track groups
  | 'edit.groupTracks'
  | 'edit.ungroupTracks'
  | 'edit.markRegion'
  // Blend modes
  | 'edit.blendModeNext'
  | 'edit.blendModePrev'
  // Project
  | 'project.new'
  | 'project.open'
  | 'project.save'
  | 'project.saveAs'
  // History
  | 'history.undo'
  | 'history.redo'
  // Panels
  | 'panel.toggleHoveredFullscreen'
  | 'view.toggleCurveMode'
  // Preview
  | 'preview.editMode'
  | 'preview.toggleRulers'
  | 'preview.slot1'
  | 'preview.slot2'
  | 'preview.slot3'
  | 'preview.slot4'
  // Masking
  | 'mask.pen'
  | 'mask.edit'
  | 'mask.rectangle'
  | 'mask.ellipse'
  | 'mask.closePath'
  | 'mask.invert'
  | 'mask.toggleOutline'
  | 'mask.selectAllVertices'
  | 'mask.toggleVertexHandles';

// A single key combination
export interface KeyCombo {
  key?: string;       // e.key value (lowercase), e.g. 'c', 'arrowleft', 'delete'
  code?: string;      // e.code for physical key, e.g. 'Space', 'NumpadAdd'
  ctrl?: boolean;     // Ctrl (or Cmd on Mac)
  shift?: boolean;
  alt?: boolean;
}

// Complete shortcut map: action → key combos
export type ShortcutMap = Record<ShortcutActionId, KeyCombo[]>;

// Categories for grouping in UI
export type ShortcutCategory =
  | 'Playback'
  | 'Navigation'
  | 'Editing'
  | 'Tools'
  | 'Panels'
  | 'Project'
  | 'History'
  | 'Preview'
  | 'Masking';

// Action metadata for settings UI display
export interface ShortcutActionMeta {
  id: ShortcutActionId;
  label: string;
  category: ShortcutCategory;
}

// Preset identifiers — matches TutorialOverlay WELCOME_BUTTONS
export type ShortcutPresetId =
  | 'masterselects'
  | 'premiere'
  | 'davinci'
  | 'finalcut'
  | 'aftereffects'
  | 'beginner';

export interface ShortcutPreset {
  id: ShortcutPresetId;
  label: string;
  map: ShortcutMap;
}

// User-saved named preset
export interface CustomShortcutPreset {
  name: string;
  map: ShortcutMap;
  createdAt: number;
}
