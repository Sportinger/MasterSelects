import { msg, t } from '../../i18n';

export interface SeedancePreproductionErrorPresentation {
  title: string;
  message: string;
  technicalDetails?: string;
}

const DEFAULT_ERROR: SeedancePreproductionErrorPresentation = {
  title: msg('Preproduction could not continue'),
  message: msg('Your story and existing project media are still intact. Return to the last review and try again.'),
};

function technical(
  title: string,
  message: string,
  raw: string,
): SeedancePreproductionErrorPresentation {
  return { title: t(title), message: t(message), technicalDetails: raw };
}

export function presentSeedancePreproductionError(
  error: string | undefined,
): SeedancePreproductionErrorPresentation {
  const raw = error?.trim();
  if (!raw) return { title: t(DEFAULT_ERROR.title), message: t(DEFAULT_ERROR.message) };

  if (raw.includes('Root-authored scene plans must be accepted by the root orchestrator')) {
    return technical(
      msg('The scene plan could not be accepted'),
      msg('An internal workflow field was invalid. Your selected story and all project media were preserved, so you can safely return to the review.'),
      raw,
    );
  }

  const validation = raw.match(/^The (.+?) could not be validated after \d+ attempts?\./u);
  if (validation) {
    const artifact = validation[1] ?? 'production plan';
    return {
      title: t('The {artifact} still needs a correction', { artifact }),
      message: t('The planning agent received one focused repair attempt but could not satisfy every required field. Your existing work was preserved.'),
      technicalDetails: raw,
    };
  }

  if (
    raw.startsWith('[{"code":')
    || raw.includes('did not match the required schema')
    || raw.includes('invalid structured JSON')
  ) {
    return technical(
      msg('The production plan could not be validated'),
      msg('The planning response was incomplete or internally inconsistent. Your existing work was preserved.'),
      raw,
    );
  }

  if (/timed? out|timeout|network|fetch failed|unavailable/iu.test(raw)) {
    return technical(
      msg('The planning service did not respond'),
      msg('This looks temporary. Your existing work was preserved; return to the last review and try again.'),
      raw,
    );
  }

  if (raw.length > 240 || raw.startsWith('{') || raw.startsWith('[')) {
    return technical(DEFAULT_ERROR.title, DEFAULT_ERROR.message, raw);
  }

  // The error itself is kept in English with the run (msg() where it is made) and translated here.
  return {
    title: t(DEFAULT_ERROR.title),
    message: t(raw),
  };
}
