import type { PanelType } from '../../types/dock';
import { flags } from '../../engine/featureFlags';
import { msg } from '../../i18n';

// === Campaign Step ===
export interface CampaignStep {
  // Panel to spotlight (SVG mask cutout)
  panelGroupId?: string;    // data-group-id of the panel to spotlight
  panelType?: PanelType;    // Auto-activate this panel tab before step

  // Element to highlight with ring (optional, for element-level steps)
  selector?: string;        // CSS selector for element highlight ring

  // Content
  title: string;
  description: string;
  tooltipPosition: 'top' | 'bottom' | 'left' | 'right';
}

// === Campaign Category ===
export type CampaignCategory = 'basics' | 'editing' | 'creative' | 'output';

export const CATEGORY_LABELS: Record<CampaignCategory, string> = {
  basics: msg('Basics'),
  editing: msg('Editing'),
  creative: msg('Creative Tools'),
  output: msg('Output & Analysis'),
};

export const CATEGORY_ORDER: CampaignCategory[] = ['basics', 'editing', 'creative', 'output'];

// === Campaign Definition ===
export interface TutorialCampaign {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: CampaignCategory;
  steps: CampaignStep[];
  interactive?: boolean;
}

// ============================================================
// CAMPAIGN DEFINITIONS
// ============================================================

const interfaceOverview: TutorialCampaign = {
  id: 'interface-overview',
  title: msg('Interface Overview'),
  description: msg('Learn the main panels and layout of the editor.'),
  icon: '🖥️',
  category: 'basics',
  steps: [
    {
      panelGroupId: 'timeline-group',
      panelType: 'timeline',
      title: msg('Timeline'),
      description: msg('Arrange and edit your clips on tracks. Drag to move, trim edges, add keyframes and transitions.'),
      tooltipPosition: 'top',
    },
    {
      panelGroupId: 'preview-group',
      panelType: 'preview',
      title: msg('Preview'),
      description: msg('Live preview of your composition. Play, pause, and scrub through your project in real-time.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'left-group',
      panelType: 'media',
      title: msg('Media'),
      description: msg('Import and organize your media files. Drag clips from here onto the Timeline to start editing.'),
      tooltipPosition: 'right',
    },
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Properties'),
      description: msg('Adjust transforms, effects, and masks for the selected clip. Select a clip in the Timeline to get started.'),
      tooltipPosition: 'left',
    },
  ],
};

const timelineControls: TutorialCampaign = {
  id: 'timeline-controls',
  title: msg('Timeline Controls'),
  description: msg('Master the timeline playback and navigation tools.'),
  icon: '⏱️',
  category: 'basics',
  steps: [
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-controls',
      title: msg('Playback'),
      description: msg('Play, Stop and Loop — control the playback of your composition. Use Space to toggle play/pause.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-time',
      title: msg('Timecode'),
      description: msg('Shows the current position and total duration. Click on the duration to change it.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-zoom',
      title: msg('Tools & Zoom'),
      description: msg('Snapping, Cut Tool, Zoom and Fit — control the timeline view. Press C for the cut tool.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-inout-controls',
      title: msg('In/Out Points'),
      description: msg('Set In (I) and Out (O) points to define the export range. Press X to clear them.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-tracks-controls',
      title: msg('Tracks'),
      description: msg('Add video, audio, or text tracks. Each track type has its own controls.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-navigator',
      title: msg('Navigator'),
      description: msg('Scroll and zoom the timeline. Drag the edges to zoom in and out.'),
      tooltipPosition: 'top',
    },
  ],
};

const previewPlayback: TutorialCampaign = {
  id: 'preview-playback',
  title: msg('Preview & Playback'),
  description: msg('Understand the preview canvas and playback options.'),
  icon: '▶️',
  category: 'basics',
  steps: [
    {
      panelGroupId: 'preview-group',
      panelType: 'preview',
      title: msg('Preview Canvas'),
      description: msg('Your composition renders here in real-time using WebGPU. Every change is instantly visible.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'preview-group',
      selector: '.preview-controls',
      panelType: 'preview',
      title: msg('Preview Controls'),
      description: msg('Play/pause, composition selector, quality settings, and edit mode toggle.'),
      tooltipPosition: 'top',
    },
    {
      panelGroupId: 'preview-group',
      selector: '.preview-quality-dropdown-wrapper',
      panelType: 'preview',
      title: msg('Preview Quality'),
      description: msg('Switch between Full, Half, and Quarter resolution for better performance on heavy compositions.'),
      tooltipPosition: 'top',
    },
    {
      panelGroupId: 'preview-group',
      selector: '.preview-comp-dropdown-wrapper',
      panelType: 'preview',
      title: msg('Composition Selector'),
      description: msg('Switch between open compositions. Each preview window can show a different composition.'),
      tooltipPosition: 'top',
    },
  ],
};

const mediaImport: TutorialCampaign = {
  id: 'media-import',
  title: msg('Media & Import'),
  description: msg('Import, organize, and manage your media files.'),
  icon: '📁',
  category: 'editing',
  steps: [
    {
      panelGroupId: 'left-group',
      panelType: 'media',
      title: msg('Media Panel'),
      description: msg('Your project\'s media library. All imported files, compositions, and folders are organized here.'),
      tooltipPosition: 'right',
    },
    {
      panelGroupId: 'left-group',
      selector: '.add-dropdown-trigger',
      panelType: 'media',
      title: msg('Add Button'),
      description: msg('Import media files, create new compositions, add folders, or create solid color clips.'),
      tooltipPosition: 'right',
    },
    {
      panelGroupId: 'left-group',
      selector: '.media-panel-header',
      panelType: 'media',
      title: msg('Media Columns'),
      description: msg('Sort your media by name, duration, resolution, codec, or file size. Click column headers to sort.'),
      tooltipPosition: 'right',
    },
    {
      panelGroupId: 'timeline-group',
      panelType: 'timeline',
      title: msg('Drag to Timeline'),
      description: msg('Drag media files from the Media panel onto a timeline track. Video goes on video tracks, audio on audio tracks.'),
      tooltipPosition: 'top',
    },
  ],
};

const clipEditing: TutorialCampaign = {
  id: 'clip-editing',
  title: msg('Editing Clips'),
  description: msg('Cut, trim, move, and arrange clips on the timeline.'),
  icon: '✂️',
  category: 'editing',
  steps: [
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-tracks-controls',
      title: msg('Track Management'),
      description: msg('Add tracks with the + buttons. Video tracks hold visuals, audio tracks hold sound, text tracks hold titles.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.playhead',
      title: msg('Playhead'),
      description: msg('The red playhead shows the current time. Drag it to scrub, or press Space to play from its position.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-zoom',
      title: msg('Cut Tool'),
      description: msg('Press C to activate the cut tool and split clips at the playhead. Alt+Click disables snapping while cutting.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.add-marker-btn',
      title: msg('Markers'),
      description: msg('Drag the M button onto the ruler to create markers. Use them to mark important points in your timeline.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-inout-controls',
      title: msg('Selection & Export Range'),
      description: msg('Use I/O keys to set in/out points for the export range. Shift+Click to select multiple clips.'),
      tooltipPosition: 'bottom',
    },
  ],
};

const audioMixing: TutorialCampaign = {
  id: 'audio-mixing',
  title: msg('Audio Mixing'),
  description: msg('Work with audio tracks, EQ, and volume controls.'),
  icon: '🔊',
  category: 'editing',
  steps: [
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-tracks-controls',
      title: msg('Audio Tracks'),
      description: msg('Add audio tracks with the + button. Audio clips show waveforms and can be trimmed like video clips.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Audio Properties'),
      description: msg('Select an audio or video clip to see its Audio tab in Properties. Adjust volume and add EQ.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-controls',
      title: msg('JKL Playback'),
      description: msg('Use J/K/L keys for shuttle playback: J = reverse, K = pause, L = forward. Tap L repeatedly for faster speeds.'),
      tooltipPosition: 'bottom',
    },
  ],
};

const keyframesAnimation: TutorialCampaign = {
  id: 'keyframes-animation',
  title: msg('Keyframes & Animation'),
  description: msg('Animate properties over time with keyframes and curves.'),
  icon: '💎',
  category: 'creative',
  steps: [
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Transform Properties'),
      description: msg('Select a clip to see Transform properties: Position, Scale, Rotation, and Opacity. Each can be animated.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.transform-tab-compact',
      panelType: 'clip-properties',
      title: msg('Keyframe Toggles'),
      description: msg('Click the diamond icons next to each property to add a keyframe at the current time. Move the playhead and change the value for animation.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-navigator',
      title: msg('Curve Editor'),
      description: msg('Expand a track in the timeline to see the keyframe curve editor. Drag bezier handles to shape the animation curve.'),
      tooltipPosition: 'top',
    },
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Easing Modes'),
      description: msg('Right-click keyframes to choose easing: Linear, Ease In, Ease Out, Ease In-Out, or Custom Bezier.'),
      tooltipPosition: 'left',
    },
  ],
};

const effectsColor: TutorialCampaign = {
  id: 'effects-color',
  title: msg('Effects & Color'),
  description: msg('Apply GPU effects, blend modes, and color corrections.'),
  icon: '🎨',
  category: 'creative',
  steps: [
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Effects Tab'),
      description: msg('Select a clip, then open the Effects tab in Properties. Here you can add and configure GPU effects.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.effects-tab',
      panelType: 'clip-properties',
      title: msg('Add Effects'),
      description: msg('Use the dropdown to add effects: Color correction, Blur, Distortion, Stylize, and Keying. Stack multiple effects.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.transform-tab-compact',
      panelType: 'clip-properties',
      title: msg('Blend Modes'),
      description: msg('In the Transform tab, change the blend mode. 37 modes available: Multiply, Screen, Overlay, Add, and more.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'preview-group',
      panelType: 'preview',
      title: msg('Real-time Preview'),
      description: msg('All effects render in real-time on the GPU. Use the bypass toggle on each effect for A/B comparison.'),
      tooltipPosition: 'left',
    },
  ],
};

const textTitles: TutorialCampaign = {
  id: 'text-titles',
  title: msg('Text & Titles'),
  description: msg('Create text overlays with fonts, styles, and effects.'),
  icon: '✏️',
  category: 'creative',
  steps: [
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-tracks-controls',
      title: msg('Add Text Track'),
      description: msg('Click the "T" button to add a text track. Text clips appear as editable overlays on the timeline.'),
      tooltipPosition: 'bottom',
    },
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Text Properties'),
      description: msg('Select a text clip to edit its content, choose from 50 Google Fonts, set size, weight, and color.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Text Styling'),
      description: msg('Add stroke outlines, drop shadows, and adjust alignment. All text renders via GPU for full compositing support.'),
      tooltipPosition: 'left',
    },
  ],
};

const masksCompositing: TutorialCampaign = {
  id: 'masks-compositing',
  title: msg('Masks & Compositing'),
  description: msg('Create shape masks with the pen tool and feathering.'),
  icon: '🎭',
  category: 'creative',
  steps: [
    {
      panelGroupId: 'right-group',
      panelType: 'clip-properties',
      title: msg('Masks Tab'),
      description: msg('Select a clip and open the Masks tab. Add masks to reveal or hide parts of the clip.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.masks-tab',
      panelType: 'clip-properties',
      title: msg('Shape Tools'),
      description: msg('Choose Rectangle, Ellipse, or Pen tool. Click-drag on the preview to draw a mask shape.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.masks-tab',
      panelType: 'clip-properties',
      title: msg('Mask Modes'),
      description: msg('Set mask mode to Add, Subtract, or Intersect. Adjust feathering for soft edges and use expansion to grow/shrink.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'preview-group',
      panelType: 'preview',
      title: msg('Mask Editing'),
      description: msg('With edit mode (Tab), directly manipulate mask vertices in the preview. Select points to move or delete them.'),
      tooltipPosition: 'left',
    },
  ],
};

const exportDelivery: TutorialCampaign = {
  id: 'export-delivery',
  title: msg('Export & Delivery'),
  description: msg('Render your project with different codecs and settings.'),
  icon: '📤',
  category: 'output',
  steps: [
    {
      panelGroupId: 'right-group',
      panelType: 'export',
      title: msg('Export Panel'),
      description: msg('Open the Export panel to render your composition. Choose between WebCodecs Fast, Precise, or FFmpeg modes.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.export-form',
      panelType: 'export',
      title: msg('Export Settings'),
      description: msg('Select encoder mode, codec (H.264, VP9, ProRes), resolution (up to 4K), and quality preset.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'right-group',
      selector: '.export-start-btn',
      panelType: 'export',
      title: msg('Start Export'),
      description: msg('Click Export to begin rendering. Progress shows on the timeline. Use In/Out points to export a specific range.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'timeline-group',
      selector: '.timeline-inout-controls',
      title: msg('Export Range'),
      description: msg('Set In (I) and Out (O) points to export only a portion of your timeline. Clear with X.'),
      tooltipPosition: 'bottom',
    },
  ],
};

const videoScopes: TutorialCampaign = {
  id: 'video-scopes',
  title: msg('Video Scopes'),
  description: msg('Analyze color and exposure with professional monitoring tools.'),
  icon: '📊',
  category: 'output',
  steps: [
    {
      panelGroupId: 'right-group',
      panelType: 'color-scopes',
      title: msg('Scopes'),
      description: msg('Switch between Parade, Waveform, Vectorscope, and Histogram in one panel to inspect exposure, channel balance, hue, and saturation.'),
      tooltipPosition: 'left',
    },
  ],
};

const slotGrid: TutorialCampaign = {
  id: 'slot-grid',
  title: msg('Slot Grid (Live)'),
  description: msg('Resolume-style grid for live performance and VJ sets.'),
  icon: '🎛️',
  category: 'output',
  steps: [
    {
      panelGroupId: 'timeline-group',
      panelType: 'timeline',
      title: msg('Slot Grid'),
      description: msg('The Slot Grid provides a Resolume-style 4x12 grid for live playback. Toggle it from the View menu or timeline.'),
      tooltipPosition: 'top',
    },
    {
      panelGroupId: 'timeline-group',
      panelType: 'timeline',
      title: msg('Layers A-D'),
      description: msg('Four independent layers (A-D) run simultaneously with wall-clock time. Each row represents one layer.'),
      tooltipPosition: 'top',
    },
    {
      panelGroupId: 'timeline-group',
      panelType: 'timeline',
      title: msg('Column Activation'),
      description: msg('Click a column header to activate all slots in that column at once. Click individual slots for single playback.'),
      tooltipPosition: 'top',
    },
  ],
};

const downloadPanel: TutorialCampaign = {
  id: 'download-panel',
  title: msg('Downloads'),
  description: msg('Download videos from YouTube, TikTok, Instagram, and more.'),
  icon: '⬇️',
  category: 'editing',
  steps: [
    {
      panelGroupId: 'left-group',
      panelType: 'media',
      title: msg('Media Downloads'),
      description: msg('Open the Downloads prompt from the bottom of the Media panel.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'left-group',
      panelType: 'media',
      title: msg('Paste URLs'),
      description: msg('Paste one or more video URLs. Downloads use the same Media tray queue as generated media.'),
      tooltipPosition: 'left',
    },
    {
      panelGroupId: 'left-group',
      panelType: 'media',
      title: msg('Add to Timeline'),
      description: msg('Completed downloads appear in the Media panel and can be dragged to the Timeline.'),
      tooltipPosition: 'left',
    },
  ],
};

// ============================================================
// ALL CAMPAIGNS
// ============================================================

// Import interactive campaigns and adapt them to the common TutorialCampaign interface
import { INTERACTIVE_CAMPAIGNS } from './tutorial/interactiveCampaigns';

const interactiveCampaignsCompat: TutorialCampaign[] = INTERACTIVE_CAMPAIGNS.map(c => ({
  id: c.id,
  title: c.title,
  description: c.description,
  icon: c.icon,
  category: c.category,
  interactive: true,
  steps: c.steps.map(step => ({
    title: step.title,
    description: step.body ?? '',
    tooltipPosition: 'bottom' as const,
  })),
}));

const legacyCampaigns: TutorialCampaign[] = [
  interfaceOverview,
  timelineControls,
  previewPlayback,
  mediaImport,
  clipEditing,
  audioMixing,
  downloadPanel,
  keyframesAnimation,
  effectsColor,
  textTitles,
  masksCompositing,
  exportDelivery,
  videoScopes,
  slotGrid,
];

// The guided rollout and the legacy tours are deliberately separate chains.
// Keeping the old definitions here provides a feature-flag fallback without
// exposing half-migrated campaigns in the new tutorial picker.
export const TUTORIAL_CAMPAIGNS: TutorialCampaign[] = flags.guidedActionsTutorials
  ? interactiveCampaignsCompat
  : legacyCampaigns;

export function getCampaignById(id: string): TutorialCampaign | undefined {
  return TUTORIAL_CAMPAIGNS.find(c => c.id === id);
}

export function getCampaignsByCategory(category: CampaignCategory): TutorialCampaign[] {
  return TUTORIAL_CAMPAIGNS.filter(c => c.category === category);
}
