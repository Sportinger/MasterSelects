import { KeyframeToggle } from '../shared';
import { LabeledValue } from './ValueControls';
import type { ScaleValueContext } from './transformValues';
import type { CreateMidiTarget, TransformTabTransform } from './transformTabTypes';
import { t } from '../../../../i18n';

interface ScaleSectionProps {
  clipId: string;
  createMidiTarget: CreateMidiTarget;
  scaleValues: ScaleValueContext;
  supportsScaleZ: boolean;
  transform: TransformTabTransform;
  onBatchEnd: () => void;
  onBatchStart: () => void;
  onFitToFrame?: () => void;
  onScaleAllChange: (pct: number) => void;
  onFlipX: () => void;
  onFlipY: () => void;
  onScaleXChange: (pct: number) => void;
  onScaleYChange: (pct: number) => void;
  onScaleZChange: (pct: number) => void;
}

function ScaleFlipIcon({ axis }: { axis: 'x' | 'y' }) {
  return axis === 'x' ? (
    <svg className="scale-flip-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path className="scale-flip-axis" d="M12 3v18" />
      <path d="M9.5 6 4 12l5.5 6V6Zm5 0 5.5 6-5.5 6V6Z" />
    </svg>
  ) : (
    <svg className="scale-flip-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path className="scale-flip-axis" d="M3 12h18" />
      <path d="m6 9.5 6-5.5 6 5.5H6Zm0 5 6 5.5 6-5.5H6Z" />
    </svg>
  );
}

export function ScaleSection({
  clipId,
  createMidiTarget,
  scaleValues,
  supportsScaleZ,
  transform,
  onBatchEnd,
  onBatchStart,
  onFitToFrame,
  onScaleAllChange,
  onFlipX,
  onFlipY,
  onScaleXChange,
  onScaleYChange,
  onScaleZChange,
}: ScaleSectionProps) {
  return (
    <div className="properties-section">
      <div className="control-row transform-param-row">
        <span className="keyframe-toggle-placeholder" />
        <label className="prop-label">{t('Scale')}</label>
        <div className="multi-value-row scale-multi-value-row">
          <div className="scale-value-with-action">
            <LabeledValue
              label={t('All')}
              value={scaleValues.scaleAllPct}
              onChange={onScaleAllChange}
              defaultValue={100}
              decimals={1}
              suffix="%"
              min={1}
              sensitivity={1}
              onDragStart={onBatchStart}
              onDragEnd={onBatchEnd}
              keyframeToggle={<KeyframeToggle clipId={clipId} property="scale.all" value={scaleValues.scaleAll} />}
              midiTarget={createMidiTarget('scale.all', 'Scale All', scaleValues.scaleAll, 0.01, 4)}
            />
            {onFitToFrame && (
              <button
                type="button"
                className="scale-fit-button"
                onClick={onFitToFrame}
                aria-label={t('Fit source to composition')}
                title={t('Fit source to composition')}
              >
                {t('Fit')}
              </button>
            )}
          </div>
          <div className="scale-value-with-action">
            <LabeledValue
              label="X"
              value={scaleValues.scaleXPct}
              onChange={onScaleXChange}
              defaultValue={100}
              decimals={1}
              suffix="%"
              sensitivity={1}
              onDragStart={onBatchStart}
              onDragEnd={onBatchEnd}
              keyframeToggle={<KeyframeToggle clipId={clipId} property="scale.x" value={transform.scale.x} />}
              midiTarget={createMidiTarget('scale.x', 'Scale X', transform.scale.x, -4, 4)}
            />
            <button
              type="button"
              className={`scale-flip-button${transform.scale.x < 0 ? ' is-active' : ''}`}
              onClick={onFlipX}
              aria-label={t('Flip horizontal')}
              aria-pressed={transform.scale.x < 0}
              title={t('Flip horizontal (Scale X)')}
            >
              <ScaleFlipIcon axis="x" />
            </button>
          </div>
          <div className="scale-value-with-action">
            <LabeledValue
              label="Y"
              value={scaleValues.scaleYPct}
              onChange={onScaleYChange}
              defaultValue={100}
              decimals={1}
              suffix="%"
              sensitivity={1}
              onDragStart={onBatchStart}
              onDragEnd={onBatchEnd}
              keyframeToggle={<KeyframeToggle clipId={clipId} property="scale.y" value={transform.scale.y} />}
              midiTarget={createMidiTarget('scale.y', 'Scale Y', transform.scale.y, -4, 4)}
            />
            <button
              type="button"
              className={`scale-flip-button${transform.scale.y < 0 ? ' is-active' : ''}`}
              onClick={onFlipY}
              aria-label={t('Flip vertical')}
              aria-pressed={transform.scale.y < 0}
              title={t('Flip vertical (Scale Y)')}
            >
              <ScaleFlipIcon axis="y" />
            </button>
          </div>
          {supportsScaleZ && (
            <LabeledValue
              label="Z"
              value={scaleValues.scaleZPct}
              onChange={onScaleZChange}
              defaultValue={100}
              decimals={1}
              suffix="%"
              min={1}
              sensitivity={1}
              onDragStart={onBatchStart}
              onDragEnd={onBatchEnd}
              keyframeToggle={<KeyframeToggle clipId={clipId} property="scale.z" value={transform.scale.z ?? 1} />}
              midiTarget={createMidiTarget('scale.z', 'Scale Z', transform.scale.z ?? 1, 0.01, 4)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
