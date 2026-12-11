/** Says in a text field that typing is not merged in this shared project, so nobody relies on it unknowingly. */
import { useLaterTextWins } from './useRemoteTextCarets';
import { t } from '../../../i18n';

export function LaterTextWinsHint() {
  if (!useLaterTextWins()) return null;
  return (
    <p className="properties-hint">
      {t('Typing together is not on in this project yet: when two people change this text, the one typed last stays. Whoever may edit switches it on by opening the project with a current version.')}
    </p>
  );
}
