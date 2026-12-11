import type { PanelType } from '../../../types/dock';
import { msg } from '../../../i18n';

export interface PanelMenuGroup {
  label: string;
  types: readonly PanelType[];
  direct?: boolean;
}

const PANEL_MENU_GROUP_DEFINITIONS: readonly PanelMenuGroup[] = [
  { label: msg('Nodes'), types: ['node-workspace'], direct: true },
  {
    label: msg('Editing'),
    types: [
      'preview',
      'multi-preview',
      'timeline',
      'curves',
      'media',
      'layers',
      'tools',
      'clip-properties',
      'history',
      'annotations',
      'documents',
      'stats',
      'transitions',
    ],
  },
  {
    label: msg('Color'),
    types: [
      'color-nodes',
      'color-controls',
      'color-clips',
      'color-timeline',
      'color-scopes',
      'color-keyframes',
    ],
  },
  {
    label: msg('Scopes'),
    types: ['scope-waveform', 'scope-histogram', 'scope-vectorscope'],
  },
  {
    label: msg('Audio'),
    types: ['audio-mixer', 'midi-mapping', 'midi-controller', 'live-notes'],
  },
  {
    label: msg('AI'),
    types: ['discover', 'ai-studio', 'story', 'ai-segment'],
  },
  {
    label: msg('3D'),
    types: ['3d-scan'],
  },
  {
    label: msg('Live'),
    types: ['go-live', 'slot-grid', 'stream-chat', 'stream-analytics'],
  },
  {
    label: msg('Capture & Output'),
    types: ['capture', 'export'],
  },
];

export function getPanelMenuGroups(panelTypes: readonly PanelType[]): PanelMenuGroup[] {
  const availableTypes = new Set(panelTypes);
  const groupedTypes = new Set<PanelType>();
  const groups = PANEL_MENU_GROUP_DEFINITIONS.flatMap((group) => {
    const types = group.types.filter((type) => availableTypes.has(type));
    types.forEach((type) => groupedTypes.add(type));
    return types.length > 0 ? [{ ...group, types }] : [];
  });
  const uncategorizedTypes = panelTypes.filter((type) => !groupedTypes.has(type));

  return uncategorizedTypes.length > 0
    ? [...groups, { label: msg('Other'), types: uncategorizedTypes }]
    : groups;
}
