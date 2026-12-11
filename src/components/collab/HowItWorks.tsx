import { t } from '../../i18n';
const GUIDE_URL = 'https://www.masterselects.com/docs/guides/working-together/';

/** Opens the guide to working together in a new tab. */
export function HowItWorks() {
  return <a className="collab-guide" href={GUIDE_URL} target="_blank" rel="noopener" onClick={event => { if (event.detail > 0) event.currentTarget.blur(); }}>{t('How it works')}</a>;
}
