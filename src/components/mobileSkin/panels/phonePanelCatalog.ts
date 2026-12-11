// Every desktop panel the phone can show, grouped for the "All tools" sheet. A phone panel is the
// desktop panel itself (DockPanelContent) inside a phone frame, so nothing of the desktop is left out:
// sheet panels open under the preview (M3), workspace panels open in the landscape editor frame (M4).
// A workspace panel without its own landscape editor opens in the tall panel sheet instead.
// Panels that need hardware or a second screen stay listed, greyed, with their reason.

import type { PanelType } from '../../../types/dock';
import type { PhoneMilestone } from '../contracts';
import type { PhoneWorkspaceId, PhoneWorkspaceSide } from '../workspace/phoneWorkspaceCatalog';
import { msg } from '../../../i18n';

export type PhonePanelPresentation = 'sheet' | 'workspace';

export interface PhonePanelEntry {
  type: PanelType;
  /** English, marked with msg(): shown with t(title). */
  title: string;
  group: 'Edit' | 'Media & project' | 'Colour' | 'Audio' | 'AI & analysis' | 'Live & output';
  presentation: PhonePanelPresentation;
  milestone: PhoneMilestone;
  /** The landscape editor a workspace panel opens in; without one it opens in the panel sheet. */
  workspace?: PhoneWorkspaceId;
  /** The side pane of that editor this panel lives in; it opens expanded so the person sees what they tapped. */
  workspaceSide?: PhoneWorkspaceSide;
  /** Why the panel stays greyed on a phone even when its milestone has shipped (absolute exceptions; translated). */
  phoneLimit?: string;
}

export const PHONE_PANELS: readonly PhonePanelEntry[] = [
  { type: 'clip-properties', title: msg('Properties'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'transitions', title: msg('Transitions'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'layers', title: msg('Layers'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'tools', title: msg('Tools'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'history', title: msg('History'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'annotations', title: msg('Annotations'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'story', title: msg('Story'), group: 'Edit', presentation: 'sheet', milestone: 'M3' },
  { type: 'curves', title: msg('Curves'), group: 'Edit', presentation: 'workspace', milestone: 'M4', workspace: 'curves' },
  { type: 'node-workspace', title: msg('Nodes'), group: 'Edit', presentation: 'workspace', milestone: 'M4', workspace: 'nodes' },
  { type: 'multi-preview', title: msg('Multi Preview'), group: 'Edit', presentation: 'workspace', milestone: 'M4', workspace: 'multicam' },
  { type: 'media', title: msg('Media'), group: 'Media & project', presentation: 'sheet', milestone: 'M3' },
  { type: 'discover', title: msg('Discover'), group: 'Media & project', presentation: 'sheet', milestone: 'M3' },
  { type: 'documents', title: msg('Notebook'), group: 'Media & project', presentation: 'sheet', milestone: 'M3' },
  { type: 'export', title: msg('Export (all options)'), group: 'Media & project', presentation: 'sheet', milestone: 'M3' },
  { type: 'stats', title: msg('Stats'), group: 'Media & project', presentation: 'sheet', milestone: 'M3' },
  { type: '3d-scan', title: msg('3D Scan'), group: 'Media & project', presentation: 'workspace', milestone: 'M4' },
  { type: 'color-controls', title: msg('Color Controls'), group: 'Colour', presentation: 'workspace', milestone: 'M4', workspace: 'color' },
  { type: 'color-nodes', title: msg('Color Nodes'), group: 'Colour', presentation: 'workspace', milestone: 'M4', workspace: 'color', workspaceSide: 'right' },
  { type: 'color-keyframes', title: msg('Color Keyframes'), group: 'Colour', presentation: 'workspace', milestone: 'M4' },
  { type: 'color-scopes', title: msg('Scopes'), group: 'Colour', presentation: 'workspace', milestone: 'M4', workspace: 'color', workspaceSide: 'left' },
  { type: 'scope-waveform', title: msg('Waveform'), group: 'Colour', presentation: 'workspace', milestone: 'M4' },
  { type: 'scope-histogram', title: msg('Histogram'), group: 'Colour', presentation: 'workspace', milestone: 'M4' },
  { type: 'scope-vectorscope', title: msg('Vectorscope'), group: 'Colour', presentation: 'workspace', milestone: 'M4' },
  { type: 'audio-mixer', title: msg('Audio Mixer'), group: 'Audio', presentation: 'workspace', milestone: 'M4', workspace: 'mixer' },
  { type: 'midi-mapping', title: msg('MIDI Mapping'), group: 'Audio', presentation: 'sheet', milestone: 'M3' },
  { type: 'midi-controller', title: msg('MIDI Controller'), group: 'Audio', presentation: 'sheet', milestone: 'M3' },
  { type: 'live-notes', title: msg('Live Notes'), group: 'Audio', presentation: 'sheet', milestone: 'M3' },
  { type: 'ai-studio', title: msg('AI Studio'), group: 'AI & analysis', presentation: 'sheet', milestone: 'M3' },
  { type: 'ai-segment', title: msg('AI Segment'), group: 'AI & analysis', presentation: 'sheet', milestone: 'M3' },
  { type: 'scene-description', title: msg('AI Scene Description'), group: 'AI & analysis', presentation: 'sheet', milestone: 'M3' },
  { type: 'capture', title: msg('Capture'), group: 'Live & output', presentation: 'sheet', milestone: 'M3' },
  { type: 'go-live', title: msg('Go Live'), group: 'Live & output', presentation: 'sheet', milestone: 'M3' },
  { type: 'stream-chat', title: msg('Stream Chat'), group: 'Live & output', presentation: 'sheet', milestone: 'M3' },
  { type: 'stream-analytics', title: msg('Stream Analytics'), group: 'Live & output', presentation: 'sheet', milestone: 'M3' },
  { type: 'slot-grid', title: msg('Slot Grid'), group: 'Live & output', presentation: 'workspace', milestone: 'M4' },
];

export function getPhonePanel(type: PanelType): PhonePanelEntry | undefined {
  return PHONE_PANELS.find((entry) => entry.type === type);
}
