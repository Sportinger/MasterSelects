/** Shared between the server route (functions/api/collab/rooms/[id]/cloud.ts) and the dialog. */
/** What the dialog "People in this project" shows about keeping the project in the cloud. */
export interface CloudView {
  tier: 'edit' | 'originals' | 'off';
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
}
