import { useEffect, useState } from 'react';
import { isMobileAppleWebKit } from '../../utils/mobileAppleWebKit';
import { androidBrowserLink, isInAppBrowser } from './inAppBrowser';
import { t } from '../../i18n';

/** Ways to take an invitation to a browser that keeps projects. */
export function OpenElsewhere({ link }: { link: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  // The menu of an in-app browser opens the address it shows, and the invitation was taken out of that.
  useEffect(() => {
    if (new URL(link, window.location.href).origin !== window.location.origin) return;
    const before = window.location.href;
    window.history.replaceState(window.history.state, '', link);
    return () => { if (window.location.href === link) window.history.replaceState(window.history.state, '', before); };
  }, [link]);
  return (
    <>
      {isMobileAppleWebKit() && <p>{t('Or open the menu (⋯) of this browser and choose Safari.')}</p>}
      <div className="collab-elsewhere">
        {/Android/i.test(navigator.userAgent) && isInAppBrowser() && <a className="collab-primary" href={androidBrowserLink(link)}>{t('Open in browser')}</a>}
        <button type="button" className="collab-primary" onClick={() => { void Promise.resolve(navigator.clipboard?.writeText(link).then(() => true, () => false) ?? false).then(setCopied); }}>{copied ? t('Copied') : t('Copy link')}</button>
      </div>
      {copied === false && <input readOnly value={link} aria-label={t('Invitation link')} onFocus={event => event.target.select()} />}
    </>
  );
}
