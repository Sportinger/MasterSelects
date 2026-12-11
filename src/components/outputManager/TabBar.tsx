// TabBar - Input/Output tab switcher for the Output Manager preview

import { useSliceStore } from '../../stores/sliceStore';
import { t } from '../../i18n';

export function TabBar() {
  const activeTab = useSliceStore((s) => s.activeTab);
  const setActiveTab = useSliceStore((s) => s.setActiveTab);

  return (
    <div className="om-tab-bar">
      <button
        className={`om-tab ${activeTab === 'input' ? 'active' : ''}`}
        onClick={() => setActiveTab('input')}
      >
        {t('Input')}
      </button>
      <button
        className={`om-tab ${activeTab === 'output' ? 'active' : ''}`}
        onClick={() => setActiveTab('output')}
      >
        {t('Output')}
      </button>
    </div>
  );
}
