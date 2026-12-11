// Card at the top of the phone home when the last folder project waits for folder access again
// (Chrome keeps folder grants only per browsing session). One tap asks the browser and reopens it.
import { PHONE_HOME_TEST_IDS } from './phoneHomeTestIds';
import { t } from '../../../i18n';

interface PhoneHomeResumeCardProps {
  name: string;
  /** Any project action runs: the button waits (aria-disabled). */
  busy: boolean;
  /** This card's own reopen runs: only then the button says so. */
  reopening: boolean;
  onReopen: () => void;
}

export function PhoneHomeResumeCard({ name, busy, reopening, onReopen }: PhoneHomeResumeCardProps) {
  return (
    <section className="phone-home__resume" aria-label={t('Reopen last project')} data-testid={PHONE_HOME_TEST_IDS.resumeCard} data-project-name={name}>
      <p className="phone-home__resume-label">{t('Last project')}</p>
      <p className="phone-home__resume-name">{name}</p>
      <p className="phone-home__resume-text">{t('The browser asks for folder access again after a restart. Your project is unchanged.')}</p>
      <button
        type="button"
        className="phone-home__button phone-home__button--primary phone-home__resume-button"
        aria-disabled={busy}
        data-testid={PHONE_HOME_TEST_IDS.resume}
        onClick={onReopen}
      >
        {reopening ? t('Reopening…') : t('Reopen {name} · allow folder access', { name })}
      </button>
    </section>
  );
}
