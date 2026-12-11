import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import type { CloudUsage as Usage } from '../../collab/cloudView';
import { formatBytes } from './formatBytes';
import { t } from '../../i18n';

const amount = (bytes: number) => (bytes > 0 ? formatBytes(bytes) : '0 MB');
const size = (bytes: number | null) => (bytes === null ? 'unknown' : amount(bytes));

function Traffic({ label, up, down }: { label: string; up: number; down: number }) {
  return (
    <span>
      {label} <IconArrowUp size={13} stroke={2} aria-hidden="true" /> up {amount(up)}{' '}
      <IconArrowDown size={13} stroke={2} aria-hidden="true" /> down {amount(down)}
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
        <span>Project {size(usage.storage.project)}</span>
        <span>Previews {size(usage.storage.previews)}</span>
        <span>Originals {size(usage.storage.originals)}</span>
      </div>
      <div className="ms-share-usage-cell">
        <span className="ms-menu-kicker">{t('Credits')}</span>
        <span>
          This month <strong className="ms-share-gold">{usage.credits.thisMonth.toLocaleString('en-US')}</strong>
        </span>
        <span>
          Last month <strong className="ms-share-gold">{usage.credits.lastMonth.toLocaleString('en-US')}</strong>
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
