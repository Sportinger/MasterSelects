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
} as const;
export type CollabFeature = keyof typeof COLLAB_FEATURES;
export const readCollabFeatures = (value: unknown): CollabFeature[] => {
  const named = new Set(typeof value === 'string' ? value.split(',').map(part => part.trim()) : Array.isArray(value) ? value : []);
  return (Object.keys(COLLAB_FEATURES) as CollabFeature[]).filter(feature => named.has(feature));
};
