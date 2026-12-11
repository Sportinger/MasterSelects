import { t } from '../../../i18n';
import {
  parseCameraProperty,
  parseMaskProperty,
} from '../../../types';
import {
  parseVectorAnimationDataBindingProperty,
  parseVectorAnimationInputProperty,
  parseVectorAnimationStateProperty,
} from '../../../types/vectorAnimation';
import { isFlockProperty } from '../../../types/flock';
import { getFlockPropertyLabel } from './flockKeyframeDisplay';
import { getAudioEqPropertyMeta } from './timelineHeaderAudioEqPropertyModel';
import { getTimelineHeaderColorPropertyMeta } from './timelineHeaderColorPropertyModel';
import {
  getTimelineHeaderTransformPropertyOrder,
  type KeyframeTrackClip,
  usesCameraPropertyModel,
} from './timelineHeaderPropertyTypes';

export function getHeaderPropertyLabel(
  prop: string,
  clip?: KeyframeTrackClip | null,
  isAudioTrack = false,
): string {
  if (isFlockProperty(prop)) return getFlockPropertyLabel(prop, clip?.flock);
  const maskProperty = parseMaskProperty(prop);
  if (maskProperty) {
    const maskName = clip?.masks?.find(mask => mask.id === maskProperty.maskId)?.name ?? t('Mask');
    const labels: Record<string, string> = {
      path: t('Path'),
      'position.x': 'X',
      'position.y': 'Y',
      rotation: t('Rotation'),
      feather: t('Feather'),
      edgeFeather: t('Edge Feather'),
      featherQuality: t('Quality'),
    };
    return `${maskName} ${labels[maskProperty.property] ?? maskProperty.property}`.replace(/\s+/g, ' ').trim();
  }

  const colorMeta = getTimelineHeaderColorPropertyMeta(prop, clip);
  if (colorMeta) {
    const nodeName = colorMeta.nodeName?.trim();
    return nodeName && nodeName !== 'Primary' ? `${nodeName} ${colorMeta.label}` : colorMeta.label;
  }

  const lottieInput = parseVectorAnimationInputProperty(prop);
  if (lottieInput) return lottieInput.inputName;
  const riveData = parseVectorAnimationDataBindingProperty(prop);
  if (riveData) return riveData.propertyName;
  if (parseVectorAnimationStateProperty(prop)) return t('State');

  if (usesCameraPropertyModel(clip)) {
    const cameraProperty = parseCameraProperty(prop);
    if (cameraProperty === 'fov') return 'FOV';
    if (cameraProperty === 'near') return t('Near');
    if (cameraProperty === 'far') return t('Far');
    if (cameraProperty === 'resolutionWidth') return t('Res X');
    if (cameraProperty === 'resolutionHeight') return t('Res Y');
    if (prop === 'position.x') return t('Pos X');
    if (prop === 'position.y') return t('Pos Y');
    if (prop === 'position.z') return t('Pos Z');
    if (prop === 'rotation.x') return t('Pitch');
    if (prop === 'rotation.y') return t('Yaw');
  }

  if (isAudioTrack && prop === 'opacity') return t('Volume');

  const labels: Record<string, string> = {
    opacity: t('Opacity'),
    'position.x': t('Pos X'),
    'position.y': t('Pos Y'),
    'position.z': t('Pos Z'),
    'scale.all': t('Scale All'),
    'scale.x': t('Scale X'),
    'scale.y': t('Scale Y'),
    'scale.z': t('Scale Z'),
    'rotation.x': t('Rot X'),
    'rotation.y': t('Rot Y'),
    'rotation.z': t('Rot Z'),
  };
  if (labels[prop]) return labels[prop];
  if (prop.startsWith('effect.')) {
    const eqMeta = getAudioEqPropertyMeta(prop, clip);
    if (eqMeta) return eqMeta.label;

    const parts = prop.split('.');
    const paramName = parts[parts.length - 1];
    const sharedWindLabels: Record<string, string> = { globalWindStrength: t('Wind strength'), globalWindYaw: t('Wind direction'), globalWindPitch: t('Wind elevation'), globalWindGusts: t('Wind gusts') };
    if (sharedWindLabels[paramName]) return sharedWindLabels[paramName];
    const cableParam = /^cable_(.+)_(slack|windZ|windGusts|stiffness|gravity|damping|viscosity|width)$/.exec(paramName);
    if (cableParam) {
      let number = '?';
      try {
        const effect = clip?.effects?.find(e => e.id === parts[1]);
        const cables = JSON.parse(String(effect?.params.settings ?? '[]')) as { id: string }[];
        const index = cables.findIndex(c => c.id === cableParam[1]);
        if (index >= 0) number = String(index + 1);
      } catch { /* Fall back to the parameter label for an unavailable effect. */ }
      return t('Cable {number} {parameter}', { number, parameter: formatPropertyToken(cableParam[2]) });
    }
    const audioLabels: Record<string, string> = {
      volume: t('Volume'),
      band31: '31Hz',
      band62: '62Hz',
      band125: '125Hz',
      band250: '250Hz',
      band500: '500Hz',
      band1k: '1kHz',
      band2k: '2kHz',
      band4k: '4kHz',
      band8k: '8kHz',
      band16k: '16kHz',
    };
    return audioLabels[paramName] || formatPropertyToken(paramName);
  }
  return formatPropertyToken(prop);
}

function formatPropertyToken(value: string): string {
  return value
    .replace(/^.*\./, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sortTimelineHeaderProperties(
  properties: Iterable<string>,
  selectedClip: KeyframeTrackClip,
): string[] {
  const audioParamOrder = ['volume', 'band31', 'band62', 'band125', 'band250', 'band500', 'band1k', 'band2k', 'band4k', 'band8k', 'band16k'];
  return Array.from(properties).sort((a, b) => {
    const transformOrder = getTimelineHeaderTransformPropertyOrder(selectedClip);
    const aIdx = transformOrder.indexOf(a);
    const bIdx = transformOrder.indexOf(b);
    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
    if (aIdx !== -1) return -1;
    if (bIdx !== -1) return 1;

    const aLottieInput = parseVectorAnimationInputProperty(a);
    const bLottieInput = parseVectorAnimationInputProperty(b);
    const aLottieState = parseVectorAnimationStateProperty(a);
    const bLottieState = parseVectorAnimationStateProperty(b);
    const aRiveData = parseVectorAnimationDataBindingProperty(a);
    const bRiveData = parseVectorAnimationDataBindingProperty(b);
    if (aLottieState && bLottieState) return 0;
    if (aLottieState) return -1;
    if (bLottieState) return 1;
    if (aLottieInput && bLottieInput) return aLottieInput.inputName.localeCompare(bLottieInput.inputName);
    if (aLottieInput) return -1;
    if (bLottieInput) return 1;
    if (aRiveData && bRiveData) return aRiveData.propertyName.localeCompare(bRiveData.propertyName);
    if (aRiveData) return -1;
    if (bRiveData) return 1;

    if (a.startsWith('effect.') && b.startsWith('effect.')) {
      const aEqMeta = getAudioEqPropertyMeta(a, selectedClip);
      const bEqMeta = getAudioEqPropertyMeta(b, selectedClip);
      if (aEqMeta && bEqMeta) {
        const frequencyDelta = aEqMeta.frequencyHz - bEqMeta.frequencyHz;
        if (Math.abs(frequencyDelta) > 0.001) return frequencyDelta;
        return aEqMeta.paramOrder - bEqMeta.paramOrder;
      }
      if (aEqMeta) return -1;
      if (bEqMeta) return 1;

      const aParam = a.split('.').pop() || '';
      const bParam = b.split('.').pop() || '';
      const aAudioIdx = audioParamOrder.indexOf(aParam);
      const bAudioIdx = audioParamOrder.indexOf(bParam);
      if (aAudioIdx !== -1 && bAudioIdx !== -1) return aAudioIdx - bAudioIdx;
      if (aAudioIdx !== -1) return -1;
      if (bAudioIdx !== -1) return 1;
    }

    return a.localeCompare(b);
  });
}
