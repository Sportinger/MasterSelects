import { IconCloud, IconDevices, IconPhotoVideo } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { CloudTier, TierPrice } from './cloudTierPrices';
import { formatBytes } from './formatBytes';

interface CardProps {
  tier: CloudTier;
  active: boolean;
  price: TierPrice;
  children?: ReactNode;
}

const CARDS: Record<CloudTier, { icon: typeof IconCloud; title: string; what: string }> = {
  off: { icon: IconDevices, title: 'Between devices', what: 'Reachable while one of you has it open.' },
  edit: { icon: IconCloud, title: 'Project in the cloud', what: 'Timeline, history and comments. Small, so it costs little.' },
  originals: { icon: IconPhotoVideo, title: 'Project and media', what: 'Also the original video and sound files.' },
};

/** One tier: icon, what it keeps, its price for this project, and what can be done from here. */
export function CloudTierCard({ tier, active, price, children }: CardProps) {
  const { icon: Icon, title, what } = CARDS[tier];
  const credits = tier === 'off' ? 'Free' : price.credits === null ? '—' : `${price.credits.toLocaleString('en-US')}`;
  return (
    <li className={`ms-menu-glass ms-share-tier${active ? ' is-blue is-active' : ''}`} aria-current={active ? 'true' : undefined}>
      <div className="ms-share-tier-head">
        <Icon size={20} stroke={1.8} aria-hidden="true" />
        {active && <span className="ms-menu-pill is-blue">On</span>}
      </div>
      <strong>{title}</strong>
      <span className="ms-menu-note">{what}</span>
      <span className="ms-share-tier-price">
        <span className="ms-share-tier-credits">{credits}</span>
        {tier !== 'off' && price.credits !== null && <span className="ms-menu-note"> credits a month</span>}
      </span>
      {price.bytes !== null && tier !== 'off' && <span className="ms-menu-note">{formatBytes(price.bytes)} now</span>}
      {children}
    </li>
  );
}
