import { memo } from 'react';
import type { AnimatableProperty } from '../../../../types';
import type { SceneCameraSettings } from '../../../../stores/mediaStore/types';
import { ResolveInspectorSection } from '../resolveInspector/ResolveInspectorPrimitives';
import { ResolveInspectorNumberRow } from '../resolveInspector/ResolveInspectorNumberRow';
import { KeyframeToggle } from '../shared';
import type { CreateMidiTarget } from './transformTabTypes';
import { t, msg } from '../../../../i18n';

interface Props {
  clipId: string;
  createMidiTarget: CreateMidiTarget;
  settings: SceneCameraSettings;
  onBatchStart: () => void;
  onBatchEnd: () => void;
  onPropertyChange: (property: AnimatableProperty, value: number) => void;
}
export const CameraShakeSection = memo(function CameraShakeSection({ clipId, createMidiTarget, settings, onBatchStart, onBatchEnd, onPropertyChange }: Props) {
  const fields = [
    ['shakeAmount', msg('Strength'), 0, 0, 20, .01, '°'],
    ['shakeFrequency', msg('Frequency'), 8, .1, 30, .1, 'Hz'],
    ['shakeSeed', msg('Seed'), 17, 0, 9999, 1, undefined],
  ] as const;
  return <ResolveInspectorSection title={t('Camera Shake')} defaultOpen={false}>
    {fields.map(([key, label, initial, min, max, step, suffix]) => {
      const property = `camera.${key}` as const;
      const value = settings[key] ?? initial;
      return <ResolveInspectorNumberRow key={key} label={t(label)} value={value} defaultValue={initial}
        min={min} max={max} hardMin={min} hardMax={max} step={step} suffix={suffix}
        decimals={step === 1 ? 0 : step === .1 ? 1 : 2} sensitivity={step}
        midiTarget={createMidiTarget(property, `Camera Shake ${label}`, value, min, max)}
        keyframeToggle={<KeyframeToggle clipId={clipId} property={property} value={value} />}
        onDragStart={onBatchStart} onDragEnd={onBatchEnd} onChange={next => onPropertyChange(property, next)} />;
    })}
  </ResolveInspectorSection>;
});
