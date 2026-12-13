import { IconCloud, IconDevices, IconPhotoVideo } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { CloudView } from '../../collab/cloudView';
import { planMissing, type CloudTier, type TierPrice } from './cloudTierPrices';
import { formatBytes } from './formatBytes';
import { formatNumber, t } from '../../i18n';

interface CardProps {
  tier: CloudTier;
  active: boolean;
  price: TierPrice;
  previews?: boolean;
  children?: ReactNode;
}

const CARDS: Record<CloudTier, { icon: typeof IconCloud; title: string; what: string }> = {
  off: { icon: IconDevices, title: t('Between devices'), what: t('Reachable while one of you has it open.') },
  project: { icon: IconCloud, title: t('Project data only'), what: t('No media uploads or preview encoding. Relink files on each device.') },
  edit: { icon: IconCloud, title: t('Project in the cloud'), what: t('Timeline, history and comments. Small, so it costs little.') },
  originals: { icon: IconPhotoVideo, title: t('Project and media'), what: t('Also the original video and sound files.') },
};

/** One tier: icon, what it keeps, its price for this project, and what can be done from here. */
export function CloudTierCard({ tier, active, price, previews, children }: CardProps) {
  const { icon: Icon, title, what } = CARDS[tier];
  const credits = tier === 'off' ? t('Free') : price.credits === null ? '—' : formatNumber(price.credits);
  return (
    <li className={`ms-menu-glass ms-share-tier${active ? ' is-blue is-active' : ''}`} aria-current={active ? 'true' : undefined}>
      <div className="ms-share-tier-head">
        <Icon size={20} stroke={1.8} aria-hidden="true" />
        {active && <span className="ms-menu-pill is-blue">{t('On')}</span>}
      </div>
      <strong>{previews ? t('Project and previews') : title}</strong>
      <span className="ms-menu-note">{previews ? t('Includes full-length video and audio previews, pictures and analyses.') : what}</span>
      <span className="ms-share-tier-price">
        <span className="ms-share-tier-credits">{credits}</span>
        {tier !== 'off' && price.credits !== null && <span className="ms-menu-note"> {t('credits a month')}</span>}
      </span>
      {price.bytes !== null && tier !== 'off' && <span className="ms-menu-note">{t('{size} now', { size: formatBytes(price.bytes) })}</span>}
      {children}
    </li>
  );
}

/**
 * "Needs a plan": what waits for a paid plan and whose plan counts. The button to the plans only where the plan in
 * question is this person's own: while nobody pays, or while they pay themselves.
 */
export function CloudPlanCard({ view, onShowPlans }: { view: CloudView; onShowPlans?: () => void }) {
  if (!planMissing(view)) return null;
  const what = view.planNeededFor === 'media'
    ? t('Keeping media in the cloud (previews, pictures and originals) needs a plan.')
    : t('Keeping the originals in the cloud needs a plan.');
  const own = view.payer !== 'someone';
  const whose = own
    ? t('The project itself stays in the cloud without one.')
    : t('It is the plan of the person who pays for this project that counts. The project itself stays in the cloud without one.');
  return (
    <div className="ms-menu-glass is-gold ms-share-plan" role="group" aria-label={t('Needs a plan')}>
      <span className="ms-menu-pill is-gold">{t('Needs a plan')}</span>
      <p className="ms-menu-note">{what} {whose}</p>
      {view.planEndedNote && <p className="ms-menu-note">{view.planEndedNote}</p>}
      {own && onShowPlans && (
        <button
          type="button"
          className="ms-menu-primary"
          onClick={(event) => {
            if (event.detail > 0) event.currentTarget.blur();
            onShowPlans();
          }}
        >
          {t('See plans')}
        </button>
      )}
    </div>
  );
}
