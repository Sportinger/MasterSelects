import { useEffect, useState } from 'react';
import { useSettingsStore } from '../../../stores/settingsStore';
import { GIB, getMaxScrubRamGB, getReportedMemoryGB } from '../../../services/scrubCacheMemory';
import { renderHostPort } from '../../../services/render/renderHostPort';
import { ResolveInspectorNumberRow } from '../../panels/properties/resolveInspector/ResolveInspectorNumberRow';
import { formatNumber, t } from '../../../i18n';

const formatGB = (gb: number) => formatNumber(gb, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ScrubCacheSettings() {
  const budget = useSettingsStore((state) => state.scrubCacheRamGB);
  const setBudget = useSettingsStore((state) => state.setScrubCacheRamGB);
  const reported = getReportedMemoryGB();
  const max = getMaxScrubRamGB(reported);
  const [stats, setStats] = useState(() => renderHostPort.getScrubbingCacheStats().ram);
  useEffect(() => {
    const timer = window.setInterval(() => setStats(renderHostPort.getScrubbingCacheStats().ram), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return <div className="settings-group resolve-inspector-section">
    <div className="settings-group-title">{t('Performance — Timeline RAM cache')}</div>
    <p className="settings-hint">
      {reported === null ? t('This browser does not report installed RAM.')
        : t('Browser-reported RAM: approximately {ram} GB (rounded and possibly capped).', { ram: formatNumber(reported) })}
    </p>
    <ResolveInspectorNumberRow label={t('RAM budget')} ariaLabel={t('Timeline RAM cache budget')}
      value={budget} defaultValue={Math.min(0.5, max)} min={0} max={max} hardMin={0} hardMax={max}
      step={0.25} decimals={2} suffix=" GB" onChange={setBudget} />
    <p className="settings-hint">
      {t('Maximum {max} GB: up to 25% of reported RAM, capped at 4 GB for browser headroom.', { max: formatNumber(max) })}
      {!reported && ` ${t('A conservative 1 GB maximum applies when RAM is unknown.')}`}
      {' '}{t('Allocates only as frames are cached; 0 disables the RAM cache. Changes apply immediately.')}
    </p>
    <p className="settings-hint" aria-live="polite">
      {t('RAM used: {used} GB', { used: formatGB((stats?.bytes ?? 0) / GIB) })}
      {stats?.reduced && ` · ${t('Automatically reduced to {max} GB after a capture failure.', { max: formatGB(stats.maxBytes / GIB) })}`}
      {stats?.captureUnavailable && ` · ${t('RAM capture is unavailable in this browser.')}`}
    </p>
    <p className="settings-hint">
      {t('Keeps scrub frames in RAM with a separate GPU cache of up to 192 MB. Applies to non-proxy video scrubbing, not proxy files, effects, or rendered RAM previews.')}
    </p>
  </div>;
}
