/** Shared between the server route (functions/api/collab/rooms/[id]/cloud.ts) and the dialog. */
/** Which media need a paid plan of the paying person (functions/lib/cloudPlan.ts). */
export type CloudPlanTier = 'originals' | 'media';
/** What the dialog "People in this project" shows about keeping the project in the cloud. */
export interface CloudView {
  tier: 'project' | 'edit' | 'originals' | 'off';
  manages: boolean;
  /** Who pays: this account, someone else, or nobody while it is off. */
  payer: 'you' | 'someone' | null;
  /** The payer offered the payment to this account; it may accept after seeing the costs. */
  offeredToYou: boolean;
  /** For the payer: the member the payment was offered to. */
  offeredTo: string | null;
  bytes: number | null;
  creditsPerMonth: number;
  /** What switching on now costs for the rest of this month. */
  creditsThisMonth: number;
  balance: number;
  /** How many months this account's credits pay at the current size. */
  months: number;
  paidThrough: string | null;
  standing: 'paid' | 'warning' | 'grace' | 'read-only' | 'deletion-due' | null;
  terms: { creditsPerGbMonth: number; minimumCreditsPerMonth: number };
  /** Read-only in the cloud since then (only while the server enforces it, part `lock` of CLOUD_ENFORCE). */
  lockedAt?: string | null;
  /** While unpaid: the day it becomes read-only, and the day the cloud copy is deleted; null when not enforced here. */
  readOnlyOn?: string | null;
  deleteOn?: string | null;
  /** For the paying person while a month is unpaid: what "Pay now" charges. */
  payNow?: number | null;
  /** Switching off now: whether this server removes a cloud copy no device confirmed having after some days. */
  leftContentDays?: number | null;
  /**
   * Media in the cloud (part `cloud-media`); absent while the server does not offer it. `bytes`: what the media take in
   * the cloud now. `originalsOffAt`: originals were switched off then; they are removed later, after the other media.
   */
  media?: { bytes: number | null; originalsOffAt: string | null };
  /**
   * With media in the cloud: which tier needs a paid plan (null: none), and whether the paying person, or while nobody
   * pays this person, has one. `planEndedNote`: said while the tier needs a plan the payer no longer has.
   */
  planNeededFor?: CloudPlanTier | null;
  hasPlan?: boolean;
  planEndedNote?: string | null;
  /** What the project uses (functions/lib/cloudUsage.ts); null where the database cannot tell. */
  usage?: CloudUsage | null;
}
/**
 * What one project in the cloud uses, for the sharing dialog: storage by kind, the credits charged for it in this and
 * the last month (from the ledger, whoever paid), and the traffic of its media per month. Traffic costs no credits.
 */
export interface CloudUsage {
  storage: {
    /** The project itself (timeline, history, comments), as the room measures it. Null while it cannot be measured. */
    project: number | null;
    /** Previews, pictures, analyses and file infos. */
    previews: number;
    /** Originals, with the parts of originals still going up. */
    originals: number;
  };
  credits: { thisMonth: number; lastMonth: number };
  /** This month first, then the last one. */
  traffic: { month: string; up: number; down: number }[];
  trafficCharged: false;
}
