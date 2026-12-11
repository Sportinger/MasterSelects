import type { ShortcutActionId } from '../../../../services/shortcutTypes';
import type { MaskProperty } from "../../../../types/animationProperties";
import type { ClipMask, MaskVertexHandleMode } from "../../../../types/masks";
import { IconButton } from './IconButton';
import { MaskEdgeSection } from './MaskEdgeSection';
import { MaskModeSegmented } from './MaskModeSegmented';
import { MaskTransformSection } from './MaskTransformSection';
import { MaskVertexTools } from './MaskVertexTools';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import { ResolveInspectorRow } from '../resolveInspector/ResolveInspectorPrimitives';
import { t } from '../../../../i18n';

interface MaskActiveCardShortcutRegistry {
  getLabel: (command: ShortcutActionId) => string;
}

interface MaskActiveCardProps {
  activeMask: ClipMask;
  clipId: string;
  registry: MaskActiveCardShortcutRegistry;
  selectedHandleMode: MaskVertexHandleMode | 'mixed' | null;
  selectedMaskEdgeId: string | null;
  selectedVertexDisplayCount: number;
  selectedVertexCount: number;
  maskFeatherPreviewEnabled: boolean;
  onBatchEnd: () => void;
  onBatchStart: () => void;
  onCycleSelectedHandles: () => void;
  onSetSelectedHandles: (mode: MaskVertexHandleMode) => void;
  closeMask: (clipId: string, maskId: string) => void;
  setMaskFeatherPreviewEnabled: (enabled: boolean) => void;
  showMaskFeatherPreview: (maskId: string, edgeId?: string | null) => void;
  setPropertyValue: (clipId: string, property: MaskProperty, value: number) => void;
  updateMask: (clipId: string, maskId: string, updates: Partial<ClipMask>) => void;
}

export function MaskActiveCard({
  activeMask,
  clipId,
  closeMask,
  onBatchEnd,
  onBatchStart,
  onCycleSelectedHandles,
  onSetSelectedHandles,
  registry,
  selectedHandleMode,
  selectedMaskEdgeId,
  selectedVertexDisplayCount,
  selectedVertexCount,
  maskFeatherPreviewEnabled,
  setMaskFeatherPreviewEnabled,
  showMaskFeatherPreview,
  setPropertyValue,
  updateMask,
}: MaskActiveCardProps) {
  return (
    <div className="mask-active-card" role="group" aria-label={t('Active mask {name}', { name: activeMask.name })}>
      <div className="mask-active-header">
        <div>
          <strong>{activeMask.name}</strong>
          <span>
            {activeMask.closed
              ? t('Closed path / {vertices} vertices / {selected} selected', { vertices: activeMask.vertices.length, selected: selectedVertexDisplayCount })
              : t('Open path / {vertices} vertices / {selected} selected', { vertices: activeMask.vertices.length, selected: selectedVertexDisplayCount })}
          </span>
        </div>
        <div className="mask-active-actions">
          <IconButton
            icon="power"
            title={activeMask.enabled === false ? t('Enable render') : t('Disable render')}
            active={activeMask.enabled !== false}
            onClick={() => updateMask(clipId, activeMask.id, { enabled: activeMask.enabled === false })}
          />
          <IconButton
            icon={activeMask.visible ? 'eye' : 'eyeOff'}
            title={t('Toggle outline')}
            active={activeMask.visible}
            onClick={() => updateMask(clipId, activeMask.id, { visible: !activeMask.visible })}
          />
          <IconButton
            icon="invert"
            title={t('Invert ({shortcut})', { shortcut: registry.getLabel('mask.invert') })}
            active={activeMask.inverted}
            onClick={() => updateMask(clipId, activeMask.id, { inverted: !activeMask.inverted })}
          />
          <IconButton
            icon="close"
            title={t('Close Path ({shortcut})', { shortcut: registry.getLabel('mask.closePath') })}
            disabled={activeMask.closed || activeMask.vertices.length < 3}
            onClick={() => closeMask(clipId, activeMask.id)}
          />
        </div>
      </div>

      <MaskVertexTools
        registry={registry}
        selectedHandleMode={selectedHandleMode}
        selectedVertexCount={selectedVertexCount}
        onCycleSelectedHandles={onCycleSelectedHandles}
        onSetSelectedHandles={onSetSelectedHandles}
      />

      <MaskModeSegmented activeMask={activeMask} clipId={clipId} updateMask={updateMask} />
      {activeMask.purpose !== 'crop' && <ResolveInspectorRow label={t('Mask usage')}>
        <InspectorSelect ariaLabel={t('Mask usage')} value={activeMask.compositeEnabled === false ? 'effect' : 'composite'}
          options={[{ value: 'composite', label: t('Composite + effect input') }, { value: 'effect', label: t('Effect input only') }]}
          onChange={value => updateMask(clipId, activeMask.id, { compositeEnabled: value !== 'effect' })} />
      </ResolveInspectorRow>}

      <MaskTransformSection
        activeMask={activeMask}
        clipId={clipId}
        onBatchEnd={onBatchEnd}
        onBatchStart={onBatchStart}
        setPropertyValue={setPropertyValue}
      />

      <MaskEdgeSection
        activeMask={activeMask}
        clipId={clipId}
        onBatchEnd={onBatchEnd}
        onBatchStart={onBatchStart}
        selectedMaskEdgeId={selectedMaskEdgeId}
        maskFeatherPreviewEnabled={maskFeatherPreviewEnabled}
        setMaskFeatherPreviewEnabled={setMaskFeatherPreviewEnabled}
        showMaskFeatherPreview={showMaskFeatherPreview}
        setPropertyValue={setPropertyValue}
      />
    </div>
  );
}
