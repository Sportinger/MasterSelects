import { useCallback, useSyncExternalStore } from 'react';
import { flockRuntime, type FlockRuntimeStatus } from '../../../../engine/flock/runtime/flockRuntimeApi';
import { t } from '../../../../i18n';

export function useFlockRuntimeStatus(clipId: string | null): FlockRuntimeStatus | null {
  const getSnapshot = useCallback(() => (clipId ? flockRuntime.getStatus(clipId) : null), [clipId]);
  return useSyncExternalStore(
    (listener) => flockRuntime.subscribe(listener),
    getSnapshot,
    getSnapshot,
  );
}

export const FLOCK_RUNTIME_STATE_LABELS: Record<FlockRuntimeStatus['state'], string> = {
  idle: t('Idle'),
  compiling: t('Compiling'),
  computing: t('Computing'),
  ready: t('Ready'),
  stale: t('Stale'),
  invalid: t('Invalid graph'),
  'missing-asset': t('Missing asset'),
  unsupported: t('Unsupported'),
};
