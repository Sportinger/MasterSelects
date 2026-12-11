// Gaussian Splat properties tab - render settings for gaussian splat clips

import { useCallback } from 'react';
import { useTimelineStore } from '../../../stores/timeline';
import { useHistoryStore } from '../../../stores/historyStore';
import { DraggableNumber } from './shared';
import { DEFAULT_GAUSSIAN_SPLAT_SETTINGS } from '../../../engine/gaussian/types';
import type { GaussianSplatSettings, GaussianSplatRenderSettings } from '../../../engine/gaussian/types';
import { MIDIParameterLabel } from './MIDIParameterLabel';
import { t } from '../../../i18n';

interface GaussianSplatTabProps {
  clipId: string;
}

const NEAR_FAR_HINT = t("Cuts splats by distance from the camera view's eye. Not applied in the orthographic Front, Side and Top edit views.");

export function GaussianSplatTab({ clipId }: GaussianSplatTabProps) {
  const clip = useTimelineStore((state) => state.clips.find((c) => c.id === clipId));
  const settings: GaussianSplatSettings = clip?.source?.gaussianSplatSettings ?? DEFAULT_GAUSSIAN_SPLAT_SETTINGS;
  const render = settings.render;
  const orientationPreset = render.orientationPreset ?? DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render.orientationPreset ?? 'default';
  const maxSplatsSuffix = render.maxSplats === 0 ? ` ${t('(unlimited)')}` : '';

  const updateRenderSetting = useCallback(<K extends keyof GaussianSplatRenderSettings>(key: K, value: GaussianSplatRenderSettings[K]) => {
    const { clips, updateDuration } = useTimelineStore.getState();
    const current = clips.find((c) => c.id === clipId);
    if (!current?.source) return;

    const currentSettings = current.source.gaussianSplatSettings ?? DEFAULT_GAUSSIAN_SPLAT_SETTINGS;
    const nextSettings: GaussianSplatSettings = {
      ...currentSettings,
      render: { ...currentSettings.render, [key]: value },
    };

    useTimelineStore.setState({
      clips: clips.map((c) =>
        c.id === clipId
          ? { ...c, source: { ...c.source!, gaussianSplatSettings: nextSettings } }
          : c,
      ),
    });
    updateDuration();
  }, [clipId]);

  const handleDragStart = useCallback(() => {
    useHistoryStore.getState().startBatch('Gaussian Splat Setting');
  }, []);

  const handleDragEnd = useCallback(() => {
    useHistoryStore.getState().endBatch();
  }, []);

  if (!clip) return null;

  return (
    <div className="gaussian-splat-tab" style={{ padding: '8px 10px', fontSize: '11px' }}>
      <div style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{ color: '#aaa' }}>{clip.name}</span>
        <span style={{
          background: '#4a5030',
          color: '#d9ef86',
          padding: '1px 6px',
          borderRadius: '3px',
          fontSize: '10px',
          fontWeight: 500,
        }}
        >
          {t('Gaussian Splat')}
        </span>
      </div>

      <div style={{ marginBottom: '10px', color: '#8d99a6', lineHeight: 1.45 }}>
        {t('This splat renders through the shared native WebGPU scene path and follows the same camera, object transform, depth, and effector contract as the rest of the 3D scene.')}
      </div>

      <div style={{ marginBottom: '14px' }}>
        <div style={{ color: '#888', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
          {t('Render Settings')}
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '8px', gap: '6px' }}>
          <label style={{ width: '80px', color: '#999', flexShrink: 0 }}>{t('Renderer')}</label>
          <button className="btn btn-xs btn-active" disabled title={t('The shared native scene is now the only runtime path')}>
            {t('Native')}
          </button>
          <span style={{ color: '#8d99a6', fontSize: '11px' }}>
            {t('Shared WebGPU scene object')}
          </span>
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
          <MIDIParameterLabel
            as="label"
            style={{ width: '80px', color: '#999', flexShrink: 0 }}
            target={{
              clipId,
              property: 'gaussian.render.splatScale',
              label: `${clip.name} / Splat Scale`,
              currentValue: render.splatScale,
              min: 0.01,
              max: 20,
            }}
          >
            {t('Splat Scale')}
          </MIDIParameterLabel>
          <DraggableNumber
            value={render.splatScale}
            onChange={(value) => updateRenderSetting('splatScale', Math.max(0.01, value))}
            defaultValue={DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render.splatScale}
            persistenceKey="gaussian.render.splatScale"
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            min={0.01}
            max={20}
            sensitivity={0.02}
            decimals={2}
          />
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '8px', gap: '6px' }}>
          <label style={{ width: '80px', color: '#999', flexShrink: 0 }}>{t('Orientation')}</label>
          <button
            className={`btn btn-xs ${orientationPreset === 'default' ? 'btn-active' : ''}`}
            onClick={() => updateRenderSetting('orientationPreset', 'default')}
            title={t('Use the imported source basis')}
          >
            {t('Default')}
          </button>
          <button
            className={`btn btn-xs ${orientationPreset === 'flip-x-180' ? 'btn-active' : ''}`}
            onClick={() => updateRenderSetting('orientationPreset', 'flip-x-180')}
            title={t('Rotate the source basis by 180 degrees around X')}
          >
            {t('Flip X 180')}
          </button>
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
          <MIDIParameterLabel
            as="label"
            style={{ width: '80px', color: '#999', flexShrink: 0 }}
            target={{
              clipId,
              property: 'gaussian.render.maxSplats',
              label: `${clip.name} / Max Splats`,
              currentValue: render.maxSplats,
              min: 0,
              max: 10000000,
            }}
          >
            {t('Max Splats')}
          </MIDIParameterLabel>
          <DraggableNumber
            value={render.maxSplats}
            onChange={(value) => updateRenderSetting('maxSplats', Math.max(0, Math.round(value)))}
            defaultValue={DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render.maxSplats}
            persistenceKey="gaussian.render.maxSplats"
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            min={0}
            max={10000000}
            sensitivity={500}
            decimals={0}
            suffix={maxSplatsSuffix}
          />
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
          <MIDIParameterLabel
            as="label"
            style={{ width: '80px', color: '#999', flexShrink: 0 }}
            target={{
              clipId,
              property: 'gaussian.render.sortFrequency',
              label: `${clip.name} / Sort Every`,
              currentValue: render.sortFrequency,
              min: 0,
              max: 240,
            }}
          >
            {t('Sort Every')}
          </MIDIParameterLabel>
          <DraggableNumber
            value={render.sortFrequency}
            onChange={(value) => updateRenderSetting('sortFrequency', Math.max(0, Math.round(value)))}
            defaultValue={DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render.sortFrequency}
            persistenceKey="gaussian.render.sortFrequency"
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            min={0}
            max={240}
            sensitivity={1}
            decimals={0}
            suffix={render.sortFrequency === 0 ? ` ${t('(off)')}` : ` ${t('frames')}`}
          />
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
          <MIDIParameterLabel
            as="label"
            style={{ width: '80px', color: '#999', flexShrink: 0 }}
            title={NEAR_FAR_HINT}
            target={{
              clipId,
              property: 'gaussian.render.nearPlane',
              label: `${clip.name} / Near Plane`,
              currentValue: render.nearPlane,
              min: 0.01,
              max: 10,
            }}
          >
            {t('Near Plane')}
          </MIDIParameterLabel>
          <DraggableNumber
            value={render.nearPlane}
            onChange={(value) => updateRenderSetting('nearPlane', value)}
            defaultValue={DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render.nearPlane}
            persistenceKey="gaussian.render.nearPlane"
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            min={0.01}
            max={10}
            sensitivity={0.5}
            decimals={2}
          />
        </div>

        <div className="prop-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '4px', gap: '6px' }}>
          <MIDIParameterLabel
            as="label"
            style={{ width: '80px', color: '#999', flexShrink: 0 }}
            title={NEAR_FAR_HINT}
            target={{
              clipId,
              property: 'gaussian.render.farPlane',
              label: `${clip.name} / Far Plane`,
              currentValue: render.farPlane,
              min: 10,
              max: 10000,
            }}
          >
            {t('Far Plane')}
          </MIDIParameterLabel>
          <DraggableNumber
            value={render.farPlane}
            onChange={(value) => updateRenderSetting('farPlane', value)}
            defaultValue={DEFAULT_GAUSSIAN_SPLAT_SETTINGS.render.farPlane}
            persistenceKey="gaussian.render.farPlane"
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            min={10}
            max={10000}
            sensitivity={20}
            decimals={0}
          />
        </div>
        <div style={{ color: '#8d99a6', fontSize: '10px', lineHeight: 1.4 }}>
          {t('Near and Far apply to the camera view, not to the Front, Side and Top edit views.')}
        </div>
      </div>
    </div>
  );
}
