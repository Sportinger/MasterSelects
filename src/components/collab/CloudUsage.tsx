import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import type { CloudUsage as Usage } from '../../collab/cloudView';
import { formatBytes } from './formatBytes';
import { formatNumber, t } from '../../i18n';
import { tr } from '../../i18n/rich';

const amount = (bytes: number) => (bytes > 0 ? formatBytes(bytes) : '0 MB');
const size = (bytes: number | null) => (bytes === null ? t('unknown') : amount(bytes));

function Traffic({ label, up, down }: { label: string; up: number; down: number }) {
  return (
    <span>
      {label} <IconArrowUp size={13} stroke={2} aria-hidden="true" /> {t('up {size}', { size: amount(up) })}{' '}
      <IconArrowDown size={13} stroke={2} aria-hidden="true" /> {t('down {size}', { size: amount(down) })}
    </span>
  );
}

/** What this project uses in the cloud: storage by kind, credits per month, traffic (which costs nothing). */
export function CloudUsage({ usage }: { usage: Usage }) {
  const [thisMonth, lastMonth] = usage.traffic;
  return (
    <section className="ms-share-usage" aria-label={t('Usage')}>
      <div className="ms-share-usage-cell">
        <span className="ms-menu-kicker">{t('Storage')}</span>
        <span>{t('Project {size}', { size: size(usage.storage.project) })}</span>
        <span>{t('Previews {size}', { size: size(usage.storage.previews) })}</span>
        <span>{t('Originals {size}', { size: size(usage.storage.originals) })}</span>
      </div>
      <div className="ms-share-usage-cell">
        <span className="ms-menu-kicker">{t('Credits')}</span>
        <span>
          {tr('This month {credits}', { credits: <strong className="ms-share-gold">{formatNumber(usage.credits.thisMonth)}</strong> })}
        </span>
        <span>
          {tr('Last month {credits}', { credits: <strong className="ms-share-gold">{formatNumber(usage.credits.lastMonth)}</strong> })}
        </span>
      </div>
      <div className="ms-share-usage-cell">
        <span className="ms-menu-kicker">{t('Traffic')}</span>
        <Traffic label={t('This month')} up={thisMonth?.up ?? 0} down={thisMonth?.down ?? 0} />
        {lastMonth && <Traffic label={t('Last month')} up={lastMonth.up} down={lastMonth.down} />}
        {!usage.trafficCharged && <span className="ms-menu-pill is-gold">{t('No charge')}</span>}
      </div>
    </section>
  );
}
