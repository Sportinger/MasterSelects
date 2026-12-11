import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { useTimelineStore } from '../../../../stores/timeline';
import { endBatch, startBatch } from '../../../../stores/historyStore';
import type { TimelineClip } from '../../../../types/timeline';
import type { FlockLoopMode } from '../../../../types/flock';
import { compileFlockDefinitionCached } from '../../../../services/flock/compiler/flockCompiler';
import { FLOCK_SIMULATION_OPERATOR_ID, getFlockParamDescriptor } from '../../../../services/flock/operators/flockOperatorRegistry';
import { flockRuntime, type FlockRuntimeState } from '../../../../engine/flock/runtime/flockRuntimeApi';
import { DraggableNumber } from '../shared';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import { ResolveInspectorNumberRow } from '../resolveInspector/ResolveInspectorNumberRow';
import { ResolveInspectorRow, ResolveInspectorSection } from '../resolveInspector/ResolveInspectorPrimitives';
import { formatFlockBytes, formatFlockFixed } from './flockControlUtils';
import { useFlockRuntimeStatus } from './useFlockRuntimeStatus';
import { formatNumber, plural, t, msg } from '../../../../i18n';

const STATE_LABELS: Record<FlockRuntimeState, string> = {
  idle: t('Idle'),
  compiling: t('Compiling'),
  computing: t('Computing'),
  ready: t('Ready'),
  stale: t('Stale'),
  invalid: t('Invalid'),
  'missing-asset': t('Missing asset'),
  unsupported: t('Unsupported'),
};

const seconds = (value: number) => formatFlockFixed(value, 2);

function blurOnPointer(event: React.PointerEvent<HTMLButtonElement>) {
  event.currentTarget.blur();
}

function withBatch(label: string, action: () => void) {
  startBatch(label);
  try {
    action();
  } finally {
    endBatch();
  }
}

function RuntimeStatusBlock({ clipId }: { clipId: string }) {
  const status = useFlockRuntimeStatus(clipId);
  const capabilities = flockRuntime.getCapabilities();
  const stateLabel = status ? STATE_LABELS[status.state] : t('Not rendered yet');

  return (
    <>
      <div className="control-row">
        <span className="prop-label">{t('Status')}</span>
        <span className="flock-badge" data-state={status?.state ?? 'idle'}>{stateLabel}</span>
        {status?.message && <span className="flock-control-hint">{t(status.message)}</span>}
      </div>
      <div className="control-row">
        <span className="prop-label">{t('Host')}</span>
        <span className="flock-meta">
          {capabilities.gpuCompute
            ? t('GPU compute')
            : capabilities.fallback === 'cpu-limited'
              ? t('CPU limited fallback (≤ {count} particles, export unavailable)', { count: formatNumber(capabilities.cpuFallbackMaxParticles) })
              : t('No simulation host')}
        </span>
      </div>
      {status && (
        <>
          <div className="control-row">
            <span className="prop-label">{t('Particles')}</span>
            <span className="flock-meta">
              {status.requestedCount !== status.simulatedCount
                ? t('{alive} alive / {simulated} simulated (requested {requested})', {
                  alive: formatNumber(status.aliveCount), simulated: formatNumber(status.simulatedCount), requested: formatNumber(status.requestedCount),
                })
                : t('{alive} alive / {simulated} simulated', { alive: formatNumber(status.aliveCount), simulated: formatNumber(status.simulatedCount) })}
            </span>
          </div>
          <div className="control-row">
            <span className="prop-label">{t('Steps')}</span>
            <span className="flock-meta">
              {t('{step} / {target} @ {rate} Hz · t = {time} s', {
                step: formatNumber(status.step), target: formatNumber(status.targetStep), rate: formatNumber(status.stepRate), time: seconds(status.sourceTime),
              })}
            </span>
          </div>
          <div className="control-row">
            <span className="prop-label">{t('Neighbors')}</span>
            <span className="flock-meta">{t('{cells} saturated cells · {size} GPU', { cells: formatNumber(status.neighborSaturatedCells), size: formatFlockBytes(status.memoryBytes) })}</span>
          </div>
          {Object.keys(status.phaseTimingsMs).length > 0 && (
            <div className="flock-phase-timings" aria-label={t('Phase timings')}>
              {Object.entries(status.phaseTimingsMs).map(([phase, milliseconds]) => (
                <span key={phase} className="flock-phase-timing">{phase} {formatFlockFixed(milliseconds, 1)} ms</span>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function PrecomputeBlock({ clip }: { clip: TimelineClip }) {
  const status = useFlockRuntimeStatus(clip.id);
  const setFlockCacheSettings = useTimelineStore((state) => state.setFlockCacheSettings);
  const cache = clip.flock?.cache;
  const [rangeStart, setRangeStart] = useState(cache?.precomputeEnd ? cache.precomputeStart : clip.inPoint);
  const [rangeEnd, setRangeEnd] = useState(cache?.precomputeEnd ? cache.precomputeEnd : clip.outPoint);
  const [persist, setPersist] = useState(cache?.persist ?? false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const runPrecompute = async () => {
    const start = Math.max(0, Math.min(rangeStart, rangeEnd));
    const end = Math.max(rangeStart, rangeEnd);
    setFlockCacheSettings(clip.id, { precomputeStart: start, precomputeEnd: end, persist });
    setMessage(null);
    setBusy(true);
    try {
      const result = await flockRuntime.requestPrecompute(clip.id, { start, end }, { persist });
      if (mounted.current) {
        setMessage(result.ok
          ? result.steps
            ? t('Precomputed {start}–{end} s ({steps} steps)', { start: seconds(start), end: seconds(end), steps: formatNumber(result.steps) })
            : t('Precomputed {start}–{end} s', { start: seconds(start), end: seconds(end) })
          : result.message ? t(result.message) : t('Precompute failed'));
      }
    } catch (error) {
      if (mounted.current) setMessage(t(error instanceof Error ? error.message : String(error)));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const progress = status?.cache.precomputeProgress;
  return (
    <>
      <div className="control-row">
        <span className="prop-label">{t('Range')}</span>
        <DraggableNumber value={rangeStart} onChange={(value) => setRangeStart(Math.max(0, value))} min={0} decimals={2} sensitivity={0.05} suffix=" s" ariaLabel={t('Precompute start')} />
        <DraggableNumber value={rangeEnd} onChange={(value) => setRangeEnd(Math.max(0, value))} min={0} decimals={2} sensitivity={0.05} suffix=" s" ariaLabel={t('Precompute end')} />
      </div>
      <div className="control-row">
        <label className="flock-checkbox">
          <input type="checkbox" checked={persist} onChange={(event) => setPersist(event.target.checked)} />
          {t('Persist for reopen')}
        </label>
      </div>
      <div className="control-row flock-button-row">
        <button type="button" className="flock-button" disabled={busy} onPointerUp={blurOnPointer} onClick={() => void runPrecompute()}>
          {busy ? t('Precomputing…') : t('Precompute')}
        </button>
        <button type="button" className="flock-button" disabled={!busy && progress == null} onPointerUp={blurOnPointer} onClick={() => flockRuntime.cancelPrecompute(clip.id)}>
          {t('Cancel')}
        </button>
        <button type="button" className="flock-button" onPointerUp={blurOnPointer} onClick={() => void flockRuntime.clearCache(clip.id)
          .then(() => mounted.current && setMessage(t('Cache cleared')))
          .catch(error => mounted.current && setMessage(t(error instanceof Error ? error.message : String(error))))}>
          {t('Clear cache')}
        </button>
      </div>
      {progress != null && (
        <div className="control-row">
          <progress className="flock-progress" aria-label={t('Precompute progress')} max={1} value={Math.max(0, Math.min(1, progress))} />
          <span className="flock-meta">{t('{percent}%', { percent: Math.round(Math.max(0, Math.min(1, progress)) * 100) })}</span>
        </div>
      )}
      {status && (
        <div className="control-row">
          <span className="prop-label">{t('Cache')}</span>
          <span className="flock-meta" data-cache-current={status.cache.current ? 'true' : 'false'}>
            {[
              status.cache.current ? t('Current') : t('Outdated — recompute needed'),
              plural(status.cache.checkpointCount, '{count} checkpoint ({size})', '{count} checkpoints ({size})', { size: formatFlockBytes(status.cache.checkpointBytes) }),
              ...(status.cache.coveredSourceRange
                ? [t('{start}–{end} s', { start: seconds(status.cache.coveredSourceRange[0]), end: seconds(status.cache.coveredSourceRange[1]) })]
                : []),
              ...(status.cache.persistedCheckpointCount > 0 ? [t('{count} persisted', { count: status.cache.persistedCheckpointCount })] : []),
            ].join(' · ')}
          </span>
        </div>
      )}
      {message && <p className="properties-hint" role="status">{message}</p>}
    </>
  );
}

/**
 * A number row that restarts the swarm (Warm-up, Loop length): a drag shows the value it would
 * set and commits once, on release, so the swarm is not resimulated on every drag step.
 */
function CommitOnReleaseNumberRow({ value, onCommitValue, ...row }: Omit<ComponentProps<typeof ResolveInspectorNumberRow>, 'onChange' | 'onDragStart' | 'onDragEnd'>
  & { onCommitValue: (value: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const dragging = useRef(false), pending = useRef<number | null>(null);
  return <ResolveInspectorNumberRow {...row} value={draft ?? value}
    onDragStart={() => { dragging.current = true; }}
    onDragEnd={() => {
      dragging.current = false;
      const next = pending.current;
      pending.current = null; setDraft(null);
      if (next !== null && next !== value) onCommitValue(next);
    }}
    onChange={(next) => {
      if (dragging.current) { pending.current = next; setDraft(next); } else if (next !== value) onCommitValue(next);
    }} />;
}

/** Simulation clock, loop, memory, host capability, runtime status and precompute. */
export function FlockTimeQualitySection({ clip }: { clip: TimelineClip }) {
  const setFlockGraphParam = useTimelineStore((state) => state.setFlockGraphParam);
  const setFlockTimeSettings = useTimelineStore((state) => state.setFlockTimeSettings);
  const definition = clip.flock;
  if (!definition) return null;
  const compiled = compileFlockDefinitionCached(definition);
  const simulation = definition.nodes.find((node) => node.operator === FLOCK_SIMULATION_OPERATOR_ID);
  const stepRateDescriptor = getFlockParamDescriptor(FLOCK_SIMULATION_OPERATOR_ID, 'stepRate');
  const stepRate = String(simulation?.params.stepRate ?? stepRateDescriptor?.default ?? '60');
  const warmup = typeof simulation?.params.warmup === 'number' ? simulation.params.warmup : 0;

  const loopOptions: Array<{ value: FlockLoopMode; label: string }> = [
    { value: 'none', label: t('Continuous') },
    { value: 'reset', label: t('Reset each loop') },
  ];

  return (
    <div className="flock-time-quality">
      <ResolveInspectorSection title={t('Time & Quality')}>
        {simulation && (
          <>
            <ResolveInspectorRow label={t('Step rate')} title={t('How often the swarm is simulated per second. Resimulates from the start.')}>
              <InspectorSelect
                ariaLabel={t('Step rate')}
                value={stepRate}
                options={(stepRateDescriptor?.options ?? []).map((option) => ({ value: option.value, label: t(option.label) }))}
                onChange={(next) => withBatch(msg('Set flock step rate'), () => setFlockGraphParam(clip.id, simulation.id, 'stepRate', next))}
              />
            </ResolveInspectorRow>
            <CommitOnReleaseNumberRow
              label={t('Warm-up')}
              title={t('Seconds simulated before the clip starts, so the swarm is already formed on its first frame.')}
              value={warmup}
              defaultValue={0}
              min={0}
              max={30}
              step={0.1}
              decimals={1}
              sensitivity={0.05}
              suffix=" s"
              hardMin={0}
              hardMax={30}
              onCommitValue={(value) => withBatch(msg('Set flock warm-up'), () => setFlockGraphParam(clip.id, simulation.id, 'warmup', value))}
            />
          </>
        )}
        <ResolveInspectorRow label={t('Loop')}>
          <InspectorSelect
            ariaLabel={t('Loop')}
            value={definition.time.loop}
            options={loopOptions}
            onChange={(next) => withBatch(msg('Set flock loop'), () => setFlockTimeSettings(clip.id, { loop: next }))}
          />
        </ResolveInspectorRow>
        {definition.time.loop === 'reset' && (
          <CommitOnReleaseNumberRow
            label={t('Loop length')}
            value={definition.time.loopSeconds}
            defaultValue={10}
            min={0.1}
            max={Math.max(30, definition.time.loopSeconds)}
            step={0.1}
            decimals={2}
            sensitivity={0.05}
            suffix=" s"
            hardMin={0.1}
            numberMax={Number.POSITIVE_INFINITY}
            onCommitValue={(value) => withBatch(msg('Set flock loop length'), () => setFlockTimeSettings(clip.id, { loopSeconds: value }))}
          />
        )}
      </ResolveInspectorSection>
      <ResolveInspectorSection title={t('Simulation status')} defaultOpen={false}>
        <div className="control-row">
          <span className="prop-label">{t('Memory')}</span>
          <span className="flock-meta">
            {compiled.program
              ? t('{capacity} capacity · est. {size}', { capacity: formatNumber(compiled.program.capacity), size: formatFlockBytes(compiled.program.estimate.totalBytes) })
              : t('Unavailable while the graph is invalid')}
          </span>
        </div>
        <RuntimeStatusBlock clipId={clip.id} />
        <PrecomputeBlock clip={clip} />
      </ResolveInspectorSection>
    </div>
  );
}
