import { createMaskEdgeFeatherProperty, createMaskNumericProperty, type MaskProperty } from "../../../../types/animationProperties";
import type { ClipMask } from "../../../../types/masks";
import { getMaskEdgeFeather } from '../../../../utils/maskEdgeFeathers';
import { DraggableNumber, KeyframeToggle } from '../shared';
import { PrecisionSlider } from '../DragValueInputs';
import { MIDIParameterLabel } from '../MIDIParameterLabel';
import { MaskPathKeyframeToggle } from './MaskPathKeyframeToggle';
import { ResolveInspectorNumberRow } from '../resolveInspector/ResolveInspectorNumberRow';
import { plural, t } from '../../../../i18n';

interface MaskEdgeSectionProps {
  activeMask: ClipMask;
  clipId: string;
  onBatchEnd: () => void;
  onBatchStart: () => void;
  selectedMaskEdgeId: string | null;
  maskFeatherPreviewEnabled: boolean;
  setMaskFeatherPreviewEnabled: (enabled: boolean) => void;
  showMaskFeatherPreview: (maskId: string, edgeId?: string | null) => void;
  setPropertyValue: (clipId: string, property: MaskProperty, value: number) => void;
}

export function MaskEdgeSection({
  activeMask,
  clipId,
  onBatchEnd,
  onBatchStart,
  selectedMaskEdgeId,
  maskFeatherPreviewEnabled,
  setMaskFeatherPreviewEnabled,
  showMaskFeatherPreview,
  setPropertyValue,
}: MaskEdgeSectionProps) {
  const featherProperty = createMaskNumericProperty(activeMask.id, 'feather');
  const featherQualityProperty = createMaskNumericProperty(activeMask.id, 'featherQuality');
  const edgeFeatherProperty = selectedMaskEdgeId
    ? createMaskEdgeFeatherProperty(activeMask.id, selectedMaskEdgeId)
    : null;
  const selectedEdgeFeather = getMaskEdgeFeather(activeMask, selectedMaskEdgeId);
  const setFeather = (value: number) => {
    setPropertyValue(clipId, featherProperty, Math.max(0, value));
    showMaskFeatherPreview(activeMask.id, null);
  };
  const setSelectedEdgeFeather = (value: number) => {
    if (!selectedMaskEdgeId || !edgeFeatherProperty) return;
    setPropertyValue(clipId, edgeFeatherProperty, Math.max(0, value));
    showMaskFeatherPreview(activeMask.id, selectedMaskEdgeId);
  };
  const setFeatherQuality = (value: number) => {
    setPropertyValue(clipId, featherQualityProperty, Math.min(100, Math.max(1, Math.round(value))));
  };

  return (
    <div className="mask-property-groups">
      <div className="mask-property-group">
        <h5>{t('Edge')}</h5>
        <div className="control-row mask-path-row">
          <label>{t('Mask Path')}</label>
          <MaskPathKeyframeToggle clipId={clipId} mask={activeMask} />
          <span>{plural(activeMask.vertices.length, '{count} vertex', '{count} vertices')}</span>
        </div>
        <div className="control-row">
          <MIDIParameterLabel
            as="label"
            target={{
              clipId,
              property: `mask.${activeMask.id}.feather`,
              label: `${activeMask.name} / Feather`,
              currentValue: activeMask.feather,
              min: 0,
              max: 500,
            }}
          >
            {t('Feather')}
          </MIDIParameterLabel>
          <KeyframeToggle clipId={clipId} property={featherProperty} value={activeMask.feather} />
          <PrecisionSlider
            value={activeMask.feather}
            onChange={setFeather}
            defaultValue={0}
            min={0}
            max={500}
            step={1}
            onDragStart={onBatchStart}
            onDragEnd={onBatchEnd}
          />
          <DraggableNumber
            ariaLabel={t('{name} feather', { name: activeMask.name })}
            value={activeMask.feather}
            onChange={setFeather}
            defaultValue={0}
            min={0}
            max={500}
            sensitivity={1}
            decimals={1}
            suffix="px"
            onDragStart={onBatchStart}
            onDragEnd={onBatchEnd}
          />
        </div>
        {selectedMaskEdgeId && (
          <div className="control-row">
            <MIDIParameterLabel
              as="label"
              target={{
                clipId,
                property: edgeFeatherProperty!,
                label: `${activeMask.name} / Edge Feather`,
                currentValue: selectedEdgeFeather,
                min: 0,
                max: 500,
              }}
            >
              {t('Edge Feather')}
            </MIDIParameterLabel>
            <KeyframeToggle clipId={clipId} property={edgeFeatherProperty!} value={selectedEdgeFeather} />
            <PrecisionSlider
              value={selectedEdgeFeather}
              onChange={setSelectedEdgeFeather}
              defaultValue={0}
              min={0}
              max={500}
              step={1}
              onDragStart={onBatchStart}
              onDragEnd={onBatchEnd}
            />
            <DraggableNumber
              ariaLabel={t('{name} selected edge feather', { name: activeMask.name })}
              value={selectedEdgeFeather}
              onChange={setSelectedEdgeFeather}
              defaultValue={0}
              min={0}
              max={500}
              sensitivity={1}
              decimals={1}
              suffix="px"
              onDragStart={onBatchStart}
              onDragEnd={onBatchEnd}
            />
          </div>
        )}
        {(['featherOffset', 'featherBalance'] as const).map(name => {
          const offset = name === 'featherOffset', value = activeMask[name] ?? 0;
          const property = createMaskNumericProperty(activeMask.id, name);
          return <ResolveInspectorNumberRow key={name} label={offset ? t('Feather offset') : t('Feather balance')}
            ariaLabel={offset ? t('{name} feather offset', { name: activeMask.name }) : t('{name} feather balance', { name: activeMask.name })}
            value={value} defaultValue={0} min={offset ? -500 : -100} max={offset ? 500 : 100}
            step={1} suffix={offset ? 'px' : '%'} decimals={offset ? 1 : 0}
            hardMin={offset ? -10000 : -100} hardMax={offset ? 10000 : 100}
            onDragStart={onBatchStart} onDragEnd={onBatchEnd}
            keyframeToggle={<KeyframeToggle clipId={clipId} property={property} value={value} />}
            onChange={next => { setPropertyValue(clipId, property, next); showMaskFeatherPreview(activeMask.id, null); }} />;
        })}
        <div className="control-row mask-feather-guide-row">
          <span className="mask-feather-guide-label">{t('Feather guide')}</span>
          <button
            aria-checked={maskFeatherPreviewEnabled}
            aria-label={t('Show red feather guide while adjusting masks')}
            className={`mask-feather-guide-toggle ${maskFeatherPreviewEnabled ? 'is-on' : ''}`}
            onClick={() => setMaskFeatherPreviewEnabled(!maskFeatherPreviewEnabled)}
            onPointerUp={event => event.currentTarget.blur()}
            role="switch"
            title={maskFeatherPreviewEnabled ? t('Hide red feather guide') : t('Show red feather guide')}
            type="button"
          >
            <span className="mask-feather-guide-track" aria-hidden="true"><span /></span>
            <span className="mask-feather-guide-state" aria-hidden="true">
              {maskFeatherPreviewEnabled ? t('On') : t('Off')}
            </span>
          </button>
        </div>
        <div className="control-row">
          <MIDIParameterLabel
            as="label"
            target={{
              clipId,
              property: `mask.${activeMask.id}.featherQuality`,
              label: `${activeMask.name} / Quality`,
              currentValue: activeMask.featherQuality ?? 50,
              min: 1,
              max: 100,
            }}
          >
            {t('Quality')}
          </MIDIParameterLabel>
          <KeyframeToggle
            clipId={clipId}
            property={featherQualityProperty}
            value={activeMask.featherQuality ?? 50}
          />
          <DraggableNumber
            ariaLabel={t('{name} feather quality', { name: activeMask.name })}
            value={activeMask.featherQuality ?? 50}
            onChange={setFeatherQuality}
            defaultValue={50}
            min={1}
            max={100}
            sensitivity={1}
            decimals={0}
            onDragStart={onBatchStart}
            onDragEnd={onBatchEnd}
          />
        </div>
      </div>
    </div>
  );
}
