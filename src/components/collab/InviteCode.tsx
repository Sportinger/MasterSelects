import { useMemo } from 'react';
import { renderSVG } from 'uqr';
import { t } from '../../i18n';

/** The link as a code for the camera of a phone or tablet. */
export function InviteCode({ link }: { link: string }) {
  const source = useMemo(() => `data:image/svg+xml,${encodeURIComponent(renderSVG(link, { border: 3 }))}`, [link]);
  return <img className="collab-code" src={source} alt={t('Invitation as a QR code')} />;
}
