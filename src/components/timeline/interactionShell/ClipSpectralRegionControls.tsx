import { useCallback, useMemo } from 'react';
import { ClipSpectralRegionOverlays } from '../components/ClipSpectralRegionOverlays';
import { getSpectralMaxFrequencyHz } from '../utils/spectralSelection';
import {
  resolveSpectralImageLayerOverlays,
  resolveSpectralRegionOverlay,
} from '../utils/spectralRegionOverlays';
import type { ClipInteractionShellCommandContext, ClipInteractionShellCommands } from './types';

interface ClipSpectralRegionControlsProps {
  context: ClipInteractionShellCommandContext;
  commands?: ClipInteractionShellCommands;
}

function sourceTimeToTimelineTime(context: ClipInteractionShellCommandContext, sourceTime: number): number {
  const clipDuration = Math.max(0.001, context.clip.duration);
  const sourceStart = Math.max(0, context.clip.inPoint ?? 0);
  const sourceEnd = Math.max(sourceStart + 0.001, context.clip.outPoint ?? sourceStart + clipDuration);
  const sourceRatio = Math.max(0, Math.min(1, (sourceTime - sourceStart) / (sourceEnd - sourceStart)));
  const timelineRatio = context.clip.reversed ? 1 - sourceRatio : sourceRatio;
  return context.clip.startTime + timelineRatio * clipDuration;
}

export function ClipSpectralRegionControls({ context, commands }: ClipSpectralRegionControlsProps) {
  const spectralRegion = context.activeModules.spectralRegion;
  const maxFrequencyHz = getSpectralMaxFrequencyHz(undefined);
  const selection = spectralRegion?.selection ?? null;
  const canSelectSpectralRegion = spectralRegion?.canSelectRegion === true;

  const spectralImageFilesById = useMemo(() => {
    const entries = (spectralRegion?.imageMediaFiles ?? [])
      .filter(file => file.type === 'image')
      .map(file => [file.id, file] as const);
    return new Map(entries);
  }, [spectralRegion?.imageMediaFiles]);
  const selectedSpectralImageFile = spectralRegion?.selectedImageFile ?? null;

  const regionOverlay = useMemo(() => resolveSpectralRegionOverlay({
    selection,
    displayStartTime: context.clip.startTime,
    displayDuration: Math.max(0.001, context.clip.duration),
    width: context.geometry.clip.width,
    trackBaseHeight: context.geometry.clip.height,
    maxFrequencyHz,
  }), [context.clip.duration, context.clip.startTime, context.geometry.clip.height, context.geometry.clip.width, maxFrequencyHz, selection]);

  const imageLayerOverlays = useMemo(() => resolveSpectralImageLayerOverlays({
    enabled: true,
    layers: spectralRegion?.imageLayers ?? [],
    displayStartTime: context.clip.startTime,
    displayDuration: Math.max(0.001, context.clip.duration),
    width: context.geometry.clip.width,
    trackBaseHeight: context.geometry.clip.height,
    maxFrequencyHz,
    sourceTimeToDisplayTimelineTime: (sourceTime) => sourceTimeToTimelineTime(context, sourceTime),
    mediaFilesById: spectralImageFilesById,
  }), [context, maxFrequencyHz, spectralImageFilesById, spectralRegion?.imageLayers]);

  const handleToolbarMouseDown = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleApplySpectralRegionEdit = useCallback((type: 'spectral-mask' | 'spectral-resynthesis') => (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    commands?.onModuleCommand?.(
      'spectral-region',
      { type: 'spectral-region:apply-edit', editType: type },
      context,
      event as React.MouseEvent<HTMLElement>,
    );
  }, [commands, context]);

  const addSpectralImageLayerFromSelection = useCallback((imageMediaFileId: string) => {
    if (!selection) return null;
    const start = Math.min(selection.sourceInPoint, selection.sourceOutPoint);
    const end = Math.max(selection.sourceInPoint, selection.sourceOutPoint);
    if (end - start <= 0.0005) return null;

    commands?.onModuleCommand?.('spectral-region', {
      type: 'spectral-region:add-image-layer',
      layer: {
        imageMediaFileId,
        timeStart: start,
        duration: end - start,
        frequencyMin: selection.frequencyMinHz,
        frequencyMax: selection.frequencyMaxHz,
        opacity: 0.85,
        blendMode: 'attenuate',
        gainDb: -18,
        featherTime: 0.02,
        featherFrequency: 80,
      },
    }, context);
    return true;
  }, [commands, context, selection]);

  const handleAddSelectedImageSpectralLayer = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!selectedSpectralImageFile) return;
    addSpectralImageLayerFromSelection(selectedSpectralImageFile.id);
  }, [addSpectralImageLayerFromSelection, selectedSpectralImageFile]);

  if (!spectralRegion?.enabled || (!regionOverlay && imageLayerOverlays.length === 0)) {
    return null;
  }

  return (
    <div
      className="shell-spectral-region-module"
      data-clip-interaction-slot="spectral-region"
    >
      <ClipSpectralRegionOverlays
        regionOverlay={regionOverlay}
        selectionMode={selection?.selectionMode}
        imageLayerOverlays={imageLayerOverlays}
        canSelectSpectralRegion={canSelectSpectralRegion}
        selectedSpectralImageFile={selectedSpectralImageFile}
        onToolbarMouseDown={handleToolbarMouseDown}
        onApplySpectralRegionEdit={handleApplySpectralRegionEdit}
        onAddSelectedImageSpectralLayer={handleAddSelectedImageSpectralLayer}
      />
    </div>
  );
}
