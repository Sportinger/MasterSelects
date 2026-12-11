import type { MediaNote } from '../../../stores/collabStore';
import type { MediaFile } from '../../../stores/mediaStore';
import { RELAY_FILE } from './joinLoad';
import type { MediaOffer } from './mediaOffer';
import { t, formatNumber } from '../../../i18n';

const MB = 1024 * 1024;

/** 3D models and other files without a preview version only travel as originals. Null: the file can be loaded now. */
export function whyNotHere(
  media: Pick<MediaFile, 'modelSequence' | 'gaussianSplatSequence'>,
  offer: Pick<MediaOffer, 'original' | 'size' | 'frames'>,
): MediaNote | null {
  if ((media.modelSequence || media.gaussianSplatSequence) && !offer.frames)
    return {
      label: t('Not sent'),
      detail:
        t('The device that has this 3D sequence uses an older version of MasterSelects. It has to reload the page before it can send the files. You can also relink them here.'),
    };
  const size = offer.original?.size ?? offer.size ?? 0;
  if (!offer.original)
    return size > RELAY_FILE
      ? {
          label: t('Needs direct line'),
          detail: t(
            'It has {size} MB. Your networks allow no direct connection right now, and without one only files up to {limit} MB travel. Put both devices into the same Wi-Fi, or relink the file here.',
            { size: formatNumber(Math.round(size / MB)), limit: formatNumber(RELAY_FILE / MB) },
          ),
        }
      : {
          label: t('Needs direct line'),
          detail:
            t('This file only travels over a direct connection, and your networks allow none right now. Put both devices into the same Wi-Fi, or relink the file here.'),
        };
  return null;
}

export const RELAY_USED_UP: MediaNote = {
  label: t('Relay limit'),
  detail:
    t('This project has used up its relay traffic for this month. Put both devices into the same Wi-Fi, or relink the file here.'),
};
/** Where a file is that nobody can send right now. `from`: the person whose device had it. */
export function waitingFor(from: string | null, here: boolean): MediaNote {
  if (!from)
    return {
      label: t('Not here yet'),
      detail:
        t('This file is on another device. It comes by itself when somebody who has it opens the project. You can also relink it here.'),
    };
  return here
    ? {
        label: t('Waiting for {from}', { from }),
        detail: t(
          'This file comes from {from}, whose device cannot send it right now. It comes by itself as soon as it can. You can also relink it here.',
          { from },
        ),
      }
    : {
        label: t('From {from}', { from }),
        detail: t(
          'This file comes from {from}, who is not here right now. It comes by itself when {from} opens the project. You can also relink it here.',
          { from },
        ),
      };
}
export const NEEDS_LINE =
  t('You see a preview. The original only travels over a direct connection, and there is none right now. It comes by itself as soon as there is one. Being in the same Wi-Fi usually helps.');
/** The original is in the cloud, but originals never come from there over mobile data. */
export const CLOUD_WAITS_FOR_WIFI: MediaNote = {
  label: t('Waiting for Wi-Fi'),
  detail:
    t('The original is kept in the cloud. Originals never come from there over mobile data, so it loads by itself as soon as this device is on Wi-Fi. You can also relink it here.'),
};
