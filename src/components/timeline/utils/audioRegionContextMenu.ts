import type {
  ApplyAudioRegionEditOptions,
  TimelineAudioRegionEditType,
} from '../../../stores/timeline/types';
import { msg, t } from '../../../i18n';
import { AUDIO_REGION_FX_PRESETS } from './audioRegionDisplay';

export type ApplyAudioRegionEdit = (
  type: TimelineAudioRegionEditType,
  options?: ApplyAudioRegionEditOptions,
) => string | null;

export interface AudioRegionContextMenuCommand {
  key: string;
  label: string;
  action: () => void;
  disabled?: boolean;
  danger?: boolean;
}

export interface AudioRegionContextMenuGroup {
  key: string;
  label: string;
  commands: AudioRegionContextMenuCommand[];
}

export interface AudioRegionContextMenuModel {
  directCommands: AudioRegionContextMenuCommand[];
  groups: AudioRegionContextMenuGroup[];
}

export interface CreateAudioRegionContextMenuModelInput {
  hasAudioRegionClipboard: boolean;
  onSplit: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  applyAudioRegionEdit: ApplyAudioRegionEdit;
}

const KEEP_AUDIO_REGION_SELECTION = { keepSelection: true } as const;

export function createAudioRegionContextMenuModel(input: CreateAudioRegionContextMenuModelInput): AudioRegionContextMenuModel {
  const directCommands: AudioRegionContextMenuCommand[] = [
    { key: 'split', label: t('Split'), action: input.onSplit },
    { key: 'cut', label: t('Cut'), action: input.onCut, danger: true },
    { key: 'copy', label: t('Copy'), action: input.onCopy },
    {
      key: 'paste',
      label: t('Paste'),
      action: input.onPaste,
      disabled: !input.hasAudioRegionClipboard,
    },
  ];

  const groups: AudioRegionContextMenuGroup[] = [
    {
      key: 'clipboard',
      label: t('Clipboard'),
      commands: [
        { key: 'copy-region', label: t('Copy Region'), action: input.onCopy },
        {
          key: 'paste-region',
          label: t('Paste Into Region'),
          action: input.onPaste,
          disabled: !input.hasAudioRegionClipboard,
        },
      ],
    },
    {
      key: 'time',
      label: t('Time'),
      commands: [
        { key: 'silence', label: t('Silence'), action: () => input.applyAudioRegionEdit('silence', KEEP_AUDIO_REGION_SELECTION) },
        { key: 'insert-silence', label: t('Insert Silence'), action: () => input.applyAudioRegionEdit('insert-silence', KEEP_AUDIO_REGION_SELECTION) },
        { key: 'delete-silence', label: t('Delete Audio'), action: () => input.applyAudioRegionEdit('delete-silence', KEEP_AUDIO_REGION_SELECTION), danger: true },
      ],
    },
    {
      key: 'polarity',
      label: t('Direction'),
      commands: [
        { key: 'reverse', label: t('Reverse'), action: () => input.applyAudioRegionEdit('reverse', KEEP_AUDIO_REGION_SELECTION) },
        { key: 'invert-polarity', label: t('Invert Polarity'), action: () => input.applyAudioRegionEdit('invert-polarity', KEEP_AUDIO_REGION_SELECTION) },
      ],
    },
    {
      key: 'channels',
      label: t('Channels'),
      commands: [
        { key: 'swap-channels', label: t('Swap L/R'), action: () => input.applyAudioRegionEdit('swap-channels', KEEP_AUDIO_REGION_SELECTION) },
        { key: 'mono-sum', label: t('Mono Sum'), action: () => input.applyAudioRegionEdit('mono-sum', KEEP_AUDIO_REGION_SELECTION) },
        {
          key: 'left-mono',
          label: t('Left To Mono'),
          action: () => input.applyAudioRegionEdit('split-stereo', {
            keepSelection: true,
            params: { sourceChannel: 0, label: msg('Left to mono') },
          }),
        },
        {
          key: 'right-mono',
          label: t('Right To Mono'),
          action: () => input.applyAudioRegionEdit('split-stereo', {
            keepSelection: true,
            params: { sourceChannel: 1, label: msg('Right to mono') },
          }),
        },
      ],
    },
    {
      key: 'fx',
      label: t('Region FX'),
      commands: AUDIO_REGION_FX_PRESETS.map(preset => ({
        key: preset.key,
        label: t(preset.label),
        action: () => input.applyAudioRegionEdit('effect', {
          keepSelection: true,
          params: {
            label: preset.label,
            effectLabel: preset.label,
            effectDescriptorId: preset.descriptorId,
            featherTime: 0.015,
            ...preset.params,
          },
        }),
      })),
    },
    {
      key: 'repair',
      label: t('Repair'),
      commands: [
        {
          key: 'hum-notch',
          label: t('50 Hz Notch'),
          action: () => input.applyAudioRegionEdit('repair', {
            keepSelection: true,
            params: { label: msg('50 Hz notch'), repairType: 'hum-notch', baseFrequencyHz: 50, harmonicCount: 6, q: 35, featherTime: 0.02 },
          }),
        },
        {
          key: 'de-click',
          label: t('De-click'),
          action: () => input.applyAudioRegionEdit('repair', {
            keepSelection: true,
            params: { label: msg('De-click'), repairType: 'de-click', threshold: 0.35, ratio: 4 },
          }),
        },
        {
          key: 'splice-smooth',
          label: t('Smooth Edge'),
          action: () => input.applyAudioRegionEdit('repair', {
            keepSelection: true,
            params: { label: msg('Smooth edge'), repairType: 'splice-smooth', edgeSeconds: 0.008 },
          }),
        },
        {
          key: 'loudness-match',
          label: t('Match RMS'),
          action: () => input.applyAudioRegionEdit('repair', {
            keepSelection: true,
            params: { label: msg('Match RMS'), repairType: 'loudness-match', targetDb: -20, minGainDb: -24, maxGainDb: 24, featherTime: 0.01 },
          }),
        },
      ],
    },
  ];

  return { directCommands, groups };
}

export function findAudioRegionContextMenuCommand(
  model: AudioRegionContextMenuModel,
  key: string,
): AudioRegionContextMenuCommand | undefined {
  return model.directCommands.find(command => command.key === key) ??
    model.groups
      .flatMap(group => group.commands)
      .find(command => command.key === key);
}
