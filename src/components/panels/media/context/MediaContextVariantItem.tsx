import { createVariant } from '../../../../services/collab/variants';
import { useCollabStore } from '../../../../stores/collabStore';
import { useDockStore } from '../../../../stores/dockStore';
import { useEditReviewStore } from '../../../../stores/editReviewStore';
import { t } from '../../../../i18n';

/** Makes a variant of the composition: a copy whose clips can later be taken over one by one. */
export function MediaContextVariantItem({ compositionId, onClose }: { compositionId: string; onClose: () => void }) {
  if (!useCollabStore(state => state.features.includes('variants'))) return null;
  return (
    <div className="context-menu-item" role="menuitem" title={t('A copy to try things in. Its clips can be taken over one by one.')} onClick={() => {
      onClose();
      void createVariant(compositionId).then(id => { if (id) { useEditReviewStore.setState({ view: 'variants' }); useDockStore.getState().activatePanelType('history'); } });
    }}>
      {t('Create Variant')}
    </div>
  );
}
