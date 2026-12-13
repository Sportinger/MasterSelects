import type { CloudView } from '../../collab/cloudView';

const GB = 1024 ** 3;
/** Like the server: credits per GB and month, at least the minimum. */
export const creditsFor = (bytes: number, view: CloudView): number =>
  Math.max(view.terms.minimumCreditsPerMonth, Math.ceil((bytes / GB) * view.terms.creditsPerGbMonth));

export type CloudTier = CloudView['tier'];

export interface TierPrice {
  credits: number | null;
  bytes: number | null;
}

/** The real price of each tier for this project, where it can be told. */
export function tierPrices(view: CloudView, localOriginals: number): Record<CloudTier, TierPrice> {
  const now = view.bytes;
  const inCloud = view.usage?.storage.originals ?? null;
  const project: TierPrice = view.tier !== 'originals'
    ? { credits: view.creditsPerMonth, bytes: now }
    : inCloud === null || now === null
      ? { credits: null, bytes: null }
      : { credits: creditsFor(Math.max(0, now - inCloud), view), bytes: Math.max(0, now - inCloud) };
  const originals: TierPrice = view.tier === 'originals'
    ? { credits: view.creditsPerMonth, bytes: now }
    : { credits: creditsFor((now ?? 0) + localOriginals, view), bytes: (now ?? 0) + localOriginals };
  return { off: { credits: 0, bytes: null }, project, edit: project, originals };
}

/** Whether keeping media in the cloud waits for a plan: the tier needs one and the paying person (or you) has none. */
export function planMissing(view: CloudView): boolean {
  return !!view.media && !!view.planNeededFor && view.hasPlan !== true;
}
