/**
 * Saved FlashBoard settings that name Kie.ai models or options Kie has retired.
 * Projects keep loading: each value moves to its successor (checked 2026-12-11).
 * Saved generation history keeps its original provider; retrying a Runway job
 * gets the server's clear "no longer available" error instead of a silent swap.
 */
import { msg } from '../../i18n';
import { RUNWAY_VIDEO_PROVIDER_ID } from './config';
import { getKieImageModelSpec, normalizeKieImageSize } from './imageModels';
import { SUNO_PROVIDER_ID, SUNO_SOUNDS_PROVIDER_ID, isRetiredSunoModelId, normalizeSunoModelId } from '../sunoContracts';

export const RUNWAY_RETIRED_NOTICE = msg('Runway is no longer available at Kie.ai. Choose another video model.');

/** Runway left Kie.ai; Veo 3.1 Lite is the closest hosted text/image-to-video model. */
const RETIRED_PROVIDER_SUCCESSORS: Readonly<Record<string, string>> = {
  [RUNWAY_VIDEO_PROVIDER_ID]: 'veo-3.1',
};

const VEO_RETIRED_MODES = new Set(['veo3_fast', 'veo3', 'veo3_lite']);

export interface KieModelSettingsFields {
  imageSize?: string;
  mode?: string;
  version?: string;
}

export function isRetiredKieProvider(providerId: string | undefined): boolean {
  return providerId !== undefined && providerId in RETIRED_PROVIDER_SUCCESSORS;
}

export function migrateRetiredKieProviderId(providerId: string): string {
  return RETIRED_PROVIDER_SUCCESSORS[providerId] ?? providerId;
}

/**
 * Moves retired options of one provider to values Kie still accepts:
 * Veo Fast/Quality/Lite model choice → 720p resolution, image sizes a model lost
 * (Flux 2 4K) → the nearest smaller size, Suno V4…V5.5 → V6.
 */
export function migrateRetiredKieSettings<T extends KieModelSettingsFields>(providerId: string, settings: T): T {
  let next = settings;
  if (providerId === 'veo-3.1' && next.mode && VEO_RETIRED_MODES.has(next.mode)) {
    next = { ...next, mode: '720p' };
  }
  const imageSpec = getKieImageModelSpec(providerId);
  if (imageSpec?.sizes?.length && next.imageSize && !imageSpec.sizes.includes(next.imageSize)) {
    next = { ...next, imageSize: normalizeKieImageSize(imageSpec, next.imageSize) };
  }
  if ((providerId === SUNO_PROVIDER_ID || providerId === SUNO_SOUNDS_PROVIDER_ID) && next.version && isRetiredSunoModelId(next.version)) {
    next = { ...next, version: normalizeSunoModelId(next.version) };
  }
  return next;
}
