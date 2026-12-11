import type { CollabFeature } from '../../collab/features';
import type { CollabRole } from '../../collab/protocol';
import { t } from '../../i18n';

/**
 * Names of the access roles and of the parts of working together, in the interface language. The English names
 * in `ROLE_LABELS` (stores/collabStore) and `COLLAB_FEATURES` (src/collab/features, also used by the server) stay
 * the source; these are what the sharing dialogs show.
 */
const ROLES: Record<CollabRole, string> = {
  view: t('Can view'),
  comment: t('Can comment'),
  edit: t('Can edit'),
  manage: t('Can manage'),
};

const FEATURES: Record<CollabFeature, string> = {
  review: t('review links and comments'),
  guests: t('editing without an account'),
  variants: t('variants'),
  assistants: t('assistant suggestions'),
  picture: t('editing and exporting without the media'),
  network: t('sharing in the own network without internet'),
  chat: t('chat'),
  show: t('running a show together'),
  cloud: t('keeping a shared project in the cloud'),
  'cloud-media': t('keeping the media of a shared project in the cloud'),
  text: t('typing in the same text together'),
};

export const roleLabel = (role: CollabRole): string => ROLES[role];
export const featureLabel = (feature: CollabFeature): string => FEATURES[feature];
