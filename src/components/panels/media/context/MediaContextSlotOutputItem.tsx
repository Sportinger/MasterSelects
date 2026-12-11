import type { Composition } from '../../../../stores/mediaStore';
import { useMediaStore } from '../../../../stores/mediaStore';
import { t } from '../../../../i18n';

interface MediaContextSlotOutputItemProps {
  composition: Composition;
  onClose: () => void;
}

/**
 * Toggles the composition's slot-output flag: where it is nested, it shows the live slot
 * program instead of its own clips (services/layerPlayback/slotOutput.ts).
 */
export function MediaContextSlotOutputItem({ composition, onClose }: MediaContextSlotOutputItemProps) {
  const updateComposition = useMediaStore((state) => state.updateComposition);
  const enabled = composition.slotOutput === true;

  return (
    <div
      className="context-menu-item"
      role="menuitemcheckbox"
      aria-checked={enabled}
      title={t('Where this composition is nested, it shows what the Slot Grid plays (layers A-D) while a slot plays')}
      onClick={() => {
        updateComposition(composition.id, { slotOutput: enabled ? undefined : true });
        onClose();
      }}
    >
      <span className={`view-check ${enabled ? 'checked' : ''}`}>✓</span>
      {t('Use as Slot Output')}
    </div>
  );
}
