/**
 * Parts of working together that a server switches on one by one with `COLLAB_FEATURES` (comma separated).
 * Content others made with them is always taken over, also while a part is off: everyone must keep the same project.
 */
export const COLLAB_FEATURES = {
  review: 'review links and comments',
  guests: 'editing without an account',
  variants: 'variants',
  assistants: 'assistant suggestions',
  picture: 'editing and exporting without the media',
  network: 'sharing in the own network without internet',
  chat: 'chat',
  show: 'running a show together',
  cloud: 'keeping a shared project in the cloud',
  'cloud-media': 'keeping the media of a shared project in the cloud',
  text: 'typing in the same text together',
} as const;
export type CollabFeature = keyof typeof COLLAB_FEATURES;
/**
 * Parts that are not announced as "In the works" while off: their prices or terms are not confirmed yet.
 * `cloud` (cloud storage) and `cloud-media` (its media) stay unannounced until Roman confirms prices and deadlines.
 * `text` stays unannounced until the lead switches it on after the two-browser run.
 */
export const UNANNOUNCED_FEATURES: readonly CollabFeature[] = ['cloud', 'cloud-media', 'text'];
/** The parts the Share dialog lists as "In the works": off on this server and announced. */
export const announcedLater = (on: readonly CollabFeature[]): CollabFeature[] =>
  (Object.keys(COLLAB_FEATURES) as CollabFeature[]).filter(feature => !on.includes(feature) && !UNANNOUNCED_FEATURES.includes(feature));
export const readCollabFeatures = (value: unknown): CollabFeature[] => {
  const named = new Set(typeof value === 'string' ? value.split(',').map(part => part.trim()) : Array.isArray(value) ? value : []);
  return (Object.keys(COLLAB_FEATURES) as CollabFeature[]).filter(feature => named.has(feature));
};
