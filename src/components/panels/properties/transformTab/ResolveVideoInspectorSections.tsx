import { memo, type ComponentProps } from 'react';
import { ResolveWarpPointsEditor } from './ResolveWarpPointsEditor';
import {
  CLIP_SPEED_MAX_PERCENT,
  CLIP_SPEED_MIN_PERCENT,
} from '../../../../stores/timeline/helpers/linkedClipSpeed';
import { useTimelineStore } from '../../../../stores/timeline';
import { isVideoInspectorSectionEnabled } from '../../../../services/videoInspector/sectionBypass';
import type {
  ClipVideoInspectorSections,
  VideoInspectorSectionKey,
} from '../../../../types/timeline';
import { ResolveInspectorNumberRow } from '../resolveInspector/ResolveInspectorNumberRow';
import { KeyframeToggle } from '../shared';
import { BLEND_MODE_GROUPS, formatBlendModeName } from '../sharedConstants';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import {
  ResolveInspectorIconButton,
  ResolveInspectorRow,
  ResolveInspectorSection,
  ResolveLinkIcon,
  ResolveResetIcon,
} from '../resolveInspector/ResolveInspectorPrimitives';
import type { CreateMidiTarget } from './transformTabTypes';
import { LabeledValue } from './ValueControls';
import { HandleOnlyRange } from './HandleOnlyRange';
import { usePairedDragDraft } from '../../../common/usePairedDragDraft';
import {
  buildResolveCropMaskPatch,
  isResolveCropMask,
  readResolveCropValues,
  RESOLVE_CROP_MASK_NAME,
  type ResolveCropValues,
} from './resolveCropMask';
import { TransformNodeSourceActions } from './TransformNodeSourceActions';
import { useTransformNodeSources } from './useTransformNodeSources';
import { t, msg } from '../../../../i18n';

interface ResolveVisualInspectorSectionsProps {
  blendMode: string;
  clipId: string;
  createMidiTarget: CreateMidiTarget;
  linkedAudioSpeedEnabled?: boolean;
  opacity: number;
  sections?: ClipVideoInspectorSections;
  sourceHeight: number;
  sourceWidth: number;
  speed: number;
  showTemporalSections?: boolean;
  onBatchEnd: () => void;
  onBatchStart: () => void;
  onBlendModeChange: (blendMode: string) => void;
  onLinkedAudioSpeedChange?: (enabled: boolean) => void;
  onOpacityChange: (percent: number) => void;
  onSectionEnabledChange: (section: VideoInspectorSectionKey, enabled: boolean) => void;
  onResetComposite: () => void;
  onResetSpeed: () => void;
  onSpeedChange: (percent: number) => void;
}

const CROP_FIELD: PairedFieldProps = { decimals: 3, defaultValue: 0, sensitivity: 1 };

function ResetButton({ ariaLabel, title, onClick, disabled }: { ariaLabel: string; title: string; onClick: () => void; disabled?: boolean }) {
  return (
    <ResolveInspectorIconButton
      ariaLabel={ariaLabel}
      className="resolve-inspector-reset-button"
      disabled={disabled}
      onClick={event => { if (event.detail > 0) event.currentTarget.blur(); onClick(); }}
      title={title}
    >
      <ResolveResetIcon />
    </ResolveInspectorIconButton>
  );
}

type PairedFieldProps = Pick<ComponentProps<typeof LabeledValue>,
  'decimals' | 'defaultValue' | 'midiTarget' | 'sensitivity' | 'suffix'>;

/**
 * Slider plus number field sharing one drag draft (usePairedDragDraft): the partner of the dragged
 * control paints the same sample. Its own component, so a drag sample re-renders this row only.
 */
function SliderValuePair({ disabled, field, label, max, min, onBatchEnd, onBatchStart, onChange, value }: {
  disabled?: boolean;
  field: PairedFieldProps;
  label: string;
  max: number;
  min: number;
  onBatchEnd: () => void;
  onBatchStart: () => void;
  onChange: (value: number) => void;
  value: number;
}) {
  const [shownValue, onDraftChange] = usePairedDragDraft(value);
  return (
    <div className="resolve-inspector-slider-value">
      <HandleOnlyRange
        aria-label={t('{label} slider', { label })}
        disabled={disabled}
        max={max}
        min={min}
        onChange={onChange}
        onDraftChange={onDraftChange}
        onDragEnd={onBatchEnd}
        onDragStart={onBatchStart}
        step={0.1}
        value={shownValue}
      />
      <LabeledValue
        {...field}
        ariaLabel={label}
        className="resolve-inspector-field resolve-inspector-field--plain"
        disabled={disabled}
        label=""
        max={max}
        min={min}
        onChange={onChange}
        onDraftChange={onDraftChange}
        onDragEnd={onBatchEnd}
        onDragStart={onBatchStart}
        value={shownValue}
      />
    </div>
  );
}

function PendingSectionBody({ children }: { children: string }) {
  return <p className="resolve-inspector-pending">{children}</p>;
}

export const ResolveVisualInspectorSections = memo(function ResolveVisualInspectorSections({
  blendMode,
  clipId,
  createMidiTarget,
  linkedAudioSpeedEnabled,
  opacity,
  sections,
  sourceHeight,
  sourceWidth,
  speed,
  showTemporalSections = true,
  onBatchEnd,
  onBatchStart,
  onBlendModeChange,
  onLinkedAudioSpeedChange,
  onOpacityChange,
  onSectionEnabledChange,
  onResetComposite,
  onResetSpeed,
  onSpeedChange,
}: ResolveVisualInspectorSectionsProps) {
  const opacitySources = useTransformNodeSources(clipId);
  // Only the retime fields, not the whole clip: this memoised section must not re-render on every
  // transform drag sample, which replaces the clip object.
  const timeRemap = useTimelineStore(state => state.clips.find(clip => clip.id === clipId)?.timeRemap);
  const retimeInPoint = useTimelineStore(state => state.clips.find(clip => clip.id === clipId)?.inPoint ?? 0);
  const retimeSourceEnd = useTimelineStore(state => {
    const clip = state.clips.find(candidate => candidate.id === clipId);
    return clip ? clip.source?.naturalDuration ?? clip.outPoint : 0;
  });
  const frozen = timeRemap?.kind === 'freeze';
  const warped = timeRemap?.kind === 'warp';
  const looped = timeRemap?.kind === 'loop';
  const speedIgnored = frozen || warped;
  const speedHint = frozen ? t('Speed and Reverse are retained but ignored while frozen.') : t('Speed and Reverse are retained but ignored while warped.');
  const speedKeyframeControl = speedIgnored ? (
    <ResolveInspectorIconButton ariaLabel={t('Add speed keyframe')} disabled title={speedHint}>
      <svg aria-hidden="true" viewBox="0 0 16 16"><circle cx="8" cy="9" r="5" /><path d="M6 1h4M8 1v3M8 6v3l2 1" /></svg>
    </ResolveInspectorIconButton>
  ) : <KeyframeToggle clipId={clipId} property="speed" value={speed} />;
  const setTimeRemap = useTimelineStore(state => state.setClipTimeRemap);
  const freezeAtPlayhead = useTimelineStore(state => state.freezeClipAtPlayhead);
  const cropMask = useTimelineStore(state => state.clips
    .find(clip => clip.id === clipId)
    ?.masks?.find(isResolveCropMask));
  const addMask = useTimelineStore(state => state.addMask);
  const updateMask = useTimelineStore(state => state.updateMask);
  const removeMask = useTimelineStore(state => state.removeMask);
  const hasStabilization = useTimelineStore(state => state.clipKeyframes?.get(clipId)?.some(key => key.id.startsWith('face-stabilize:')) ?? false);
  const opacityPercent = opacity * 100;
  const speedPercent = speed * 100;
  const cropSectionEnabled = isVideoInspectorSectionEnabled(sections, 'cropping');
  const croppingEnabled = cropSectionEnabled && (cropMask?.enabled !== false);
  const cropValues = readResolveCropValues(cropMask, sourceWidth, sourceHeight);

  const updateCropValue = (key: keyof ResolveCropValues, value: number) => {
    let maskId = cropMask?.id;
    if (!maskId) {
      maskId = addMask(clipId, {
        name: RESOLVE_CROP_MASK_NAME,
        purpose: 'crop',
        mode: 'intersect',
        closed: true,
        enabled: cropSectionEnabled,
        visible: false,
      });
    }
    updateMask(clipId, maskId, {
      ...buildResolveCropMaskPatch(
        maskId,
        { ...cropValues, [key]: value },
        sourceWidth,
        sourceHeight,
      ),
      enabled: cropSectionEnabled,
    });
  };

  const handleCroppingEnabledChange = (enabled: boolean) => {
    onSectionEnabledChange('cropping', enabled);
    if (cropMask) updateMask(clipId, cropMask.id, { enabled });
  };

  const resetCropping = () => {
    if (!cropMask) return;
    onBatchStart();
    try {
      removeMask(clipId, cropMask.id);
    } finally {
      onBatchEnd();
    }
  };

  const croppingSection = (
    <ResolveInspectorSection
      defaultOpen={false}
      enabled={croppingEnabled}
      headerActions={<ResetButton ariaLabel={t('Reset cropping')} title={t('Reset cropping to defaults and delete keyframes')} onClick={resetCropping} />}
      onEnabledChange={handleCroppingEnabledChange}
      title={t('Cropping')}
    >
      {([
        ['left', msg('Crop Left'), sourceWidth],
        ['right', msg('Crop Right'), sourceWidth],
        ['top', msg('Crop Top'), sourceHeight],
        ['bottom', msg('Crop Bottom'), sourceHeight],
        ['softness', msg('Softness'), Math.max(sourceWidth, sourceHeight) / 2],
      ] as const).map(([key, label, max]) => (
        <ResolveInspectorRow key={key} label={t(label)}>
          <SliderValuePair
            field={CROP_FIELD}
            label={t(label)}
            max={max}
            min={0}
            onBatchEnd={onBatchEnd}
            onBatchStart={onBatchStart}
            onChange={value => updateCropValue(key, value)}
            value={cropValues[key]}
          />
        </ResolveInspectorRow>
      ))}
      <ResolveInspectorRow label="">
        <label className="resolve-inspector-crop-retain-position">
          <input checked readOnly type="checkbox" />
          <span>{t('Retain Image Position')}</span>
        </label>
      </ResolveInspectorRow>
    </ResolveInspectorSection>
  );

  return (
    <div className="resolve-visual-inspector-sections" onClick={event => {
      if (event.detail > 0 && event.target instanceof Element) event.target.closest('button')?.blur();
    }}>
      <style>{`html:not(.pointer-focus) .resolve-visual-inspector-sections :is(button, input, [role="slider"]):focus-visible {
        background: var(--surface-control-hover); color: var(--accent);
      }`}</style>
      <ResolveInspectorSection
        enabled={isVideoInspectorSectionEnabled(sections, 'composite')}
        headerActions={(
          <>
            <KeyframeToggle clipId={clipId} property="opacity" value={opacity} />
            <ResetButton ariaLabel={t('Reset composite')} title={t('Reset composite to defaults and delete keyframes')} onClick={onResetComposite} />
          </>
        )}
        onEnabledChange={enabled => onSectionEnabledChange('composite', enabled)}
        title={t('Composite')}
      >
        <ResolveInspectorRow label={t('Composite Mode')}>
          <InspectorSelect
            ariaLabel={t('Composite Mode')}
            groups={BLEND_MODE_GROUPS.map(group => ({
              label: group.label,
              options: group.modes.map(mode => ({
                label: formatBlendModeName(mode),
                value: mode,
              })),
            }))}
            onChange={onBlendModeChange}
            touchScrollSelection
            value={blendMode}
            wheelSelection
          />
        </ResolveInspectorRow>
        <ResolveInspectorRow
          actions={opacitySources.has('opacity')
            ? <TransformNodeSourceActions clipId={clipId} properties={['opacity']} sources={opacitySources} />
            : <KeyframeToggle clipId={clipId} property="opacity" value={opacity} />}
          label={t('Opacity')}
          midiTarget={createMidiTarget('opacity', 'Opacity', opacity, 0, 1)}
        >
          <SliderValuePair
            disabled={opacitySources.has('opacity')}
            field={{
              decimals: 2,
              defaultValue: 100,
              midiTarget: createMidiTarget('opacity', 'Opacity', opacity, 0, 1),
              sensitivity: 0.5,
              suffix: '%',
            }}
            label={t('Opacity')}
            max={100}
            min={0}
            onBatchEnd={onBatchEnd}
            onBatchStart={onBatchStart}
            onChange={onOpacityChange}
            value={opacityPercent}
          />
        </ResolveInspectorRow>
      </ResolveInspectorSection>

      {showTemporalSections && (
        <ResolveInspectorSection
          defaultOpen={false}
          enabled={isVideoInspectorSectionEnabled(sections, 'speedChange')}
          headerActions={(
            <>
              {speedKeyframeControl}
              <ResetButton ariaLabel={t('Reset speed')} title={t('Reset speed to defaults and delete keyframes')} onClick={onResetSpeed} disabled={speedIgnored} />
            </>
          )}
          onEnabledChange={speedIgnored ? undefined : enabled => onSectionEnabledChange('speedChange', enabled)}
          title={t('Speed Change')}
        >
          <ResolveInspectorRow label={t('Time Remap')} title={t('Freeze, Loop or Warp source time.')}>
            <ResolveInspectorIconButton active={frozen} ariaLabel={t('Freeze frame at playhead')}
              onClick={event => {
                if (event.detail > 0) event.currentTarget.blur();
                if (frozen) setTimeRemap(clipId, null); else freezeAtPlayhead(clipId);
              }}>
              <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M5 3v10M11 3v10" /></svg>
            </ResolveInspectorIconButton>
            <ResolveInspectorIconButton active={looped} ariaLabel={t('Loop clip')} title={t('Loop clip')}
              onClick={event => {
                if (event.detail > 0) event.currentTarget.blur();
                setTimeRemap(clipId, looped ? null : { kind: 'loop' });
              }}>
              <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M12 5a5 5 0 1 0 1 5M12 2v4H8" /></svg>
            </ResolveInspectorIconButton>
            <ResolveInspectorIconButton active={warped} ariaLabel={t('Warp clip')} title={t('Warp clip')}
              onClick={event => {
                if (event.detail > 0) event.currentTarget.blur();
                useTimelineStore.getState().toggleClipWarp(clipId);
              }}>
              <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m2 12 4-8 4 6 4-7" /></svg>
            </ResolveInspectorIconButton>
          </ResolveInspectorRow>
          {warped && <ResolveWarpPointsEditor clipId={clipId} />}
          {timeRemap?.kind === 'freeze' && <ResolveInspectorNumberRow
            label={t('Frozen Source')} suffix="s" value={timeRemap.sourceTime}
            defaultValue={retimeInPoint} min={0} hardMin={0}
            max={retimeSourceEnd}
            hardMax={retimeSourceEnd} step={0.001}
            onChange={sourceTime => setTimeRemap(clipId, { kind: 'freeze', sourceTime })}
            onDragStart={onBatchStart} onDragEnd={onBatchEnd}
          />}
          <ResolveInspectorRow
            actions={speedKeyframeControl}
            disabled={speedIgnored}
            label={t('Speed')}
            midiTarget={speedIgnored ? null : createMidiTarget('speed', 'Speed', speed, -10, 10)}
            title={speedIgnored ? speedHint : undefined}
          >
            <div className="resolve-inspector-speed-value">
              <LabeledValue
                ariaLabel={t('Speed')}
                disabled={speedIgnored}
                className="resolve-inspector-field resolve-inspector-field--plain"
                decimals={0}
                defaultValue={100}
                label=""
                max={CLIP_SPEED_MAX_PERCENT}
                midiTarget={speedIgnored ? null : createMidiTarget('speed', 'Speed', speed, -10, 10)}
                min={CLIP_SPEED_MIN_PERCENT}
                onChange={onSpeedChange}
                onDragEnd={onBatchEnd}
                onDragStart={onBatchStart}
                sensitivity={1}
                suffix="%"
                value={speedPercent}
              />
              {linkedAudioSpeedEnabled !== undefined && onLinkedAudioSpeedChange && (
                <ResolveInspectorIconButton
                  active={linkedAudioSpeedEnabled}
                  ariaLabel={t('Linked Audio')}
                  disabled={speedIgnored}
                  onClick={event => { if (event.detail > 0) event.currentTarget.blur(); onLinkedAudioSpeedChange(!linkedAudioSpeedEnabled); }}
                >
                  <ResolveLinkIcon />
                </ResolveInspectorIconButton>
              )}
            </div>
          </ResolveInspectorRow>
          {speedIgnored && <PendingSectionBody>{speedHint}</PendingSectionBody>}
        </ResolveInspectorSection>
      )}

      {croppingSection}

      {showTemporalSections && (
        <ResolveInspectorSection
          collapsible={hasStabilization}
          defaultOpen={false}
          enabled={hasStabilization && isVideoInspectorSectionEnabled(sections, 'stabilization')}
          onEnabledChange={hasStabilization ? enabled => onSectionEnabledChange('stabilization', enabled) : undefined}
          title={t('Stabilization')}
        >
          <PendingSectionBody>{hasStabilization
            ? t('Bypass baked face/lip stabilization while keeping its keyframes, zoom and manual transforms.')
            : t('Use Tracking > Stabilize face or Stabilize lips first.')}</PendingSectionBody>
        </ResolveInspectorSection>
      )}
    </div>
  );
});
