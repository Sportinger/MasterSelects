# Live Credit Burn Meter

For developers and agents. User docs: [Sign in, account and plans](./Account-Menus.md).

## Architecture

The meter is the gold credits pill at the right end of the editor toolbar. It shows the exact credit balance and a thin reserve bar, and it animates only when the server confirms a charge, grant or refund. Every hosted AI path feeds it: agent chat, chat, image and video generation, speech, music, sound and transcription.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 140" role="img" aria-label="Server-confirmed billing events from the hosted agent, generation and transcription routes go to the credit balance coordinator, which de-duplicates them by mutation ID, writes the balance to the account store and hands settlements to the credit activity store; the meter animates from that, while plain balance reads only reconcile the number">
<rect class="docs-diagram-clip" x="10" y="15" width="190" height="36" rx="6"/><text x="105" y="38" text-anchor="middle" fill="currentColor" font-size="13">Billing events (confirmed)</text>
<rect class="docs-diagram-clip" x="10" y="85" width="190" height="36" rx="6"/><text x="105" y="108" text-anchor="middle" fill="currentColor" font-size="13">Balance reads (/api/me)</text>
<rect class="docs-diagram-highlight" x="250" y="50" width="200" height="40" rx="6"/><text x="350" y="75" text-anchor="middle" fill="currentColor" font-size="13">Credit balance coordinator</text>
<rect class="docs-diagram-lane" x="500" y="15" width="250" height="36" rx="6"/><text x="625" y="38" text-anchor="middle" fill="currentColor" font-size="13">accountStore.creditBalance</text>
<rect class="docs-diagram-clip--alt" x="500" y="85" width="250" height="36" rx="6"/><text x="625" y="108" text-anchor="middle" fill="currentColor" font-size="13">Settlement → meter animation</text>
<g stroke="currentColor" stroke-width="1.5" fill="none"><path d="M200 33 L250 65"/><path d="M200 103 L250 78"/><path d="M450 65 L500 33"/><path d="M450 75 L500 103"/></g>
</svg>
<figcaption>Only server-confirmed mutations move the meter; reads correct the number silently.</figcaption>
</figure>

**The toolbar corner** (`ToolbarAccount.tsx`) shows **Sign in** (with a guest's pill) or, signed in, the pill alone with the account initial at its right end (`account` prop: one button whose label names the account and the balance), as described in [Sign in, account and plans](./Account-Menus.md). A guest's pill shows only while its balance is above zero ([Guest Hosted AI Access](./Guest-Hosted-AI-Access.md)). Nothing renders until the account state has loaded, so a signed-in person never sees **Sign in** flash.

**A confirmed debit** drives three cues together: the changed digits roll down with short trails; the reserve bar eases to the new ratio and flashes at its edge; seven particles and a `−N` amount cue travel towards the element of the operation, or a toolbar fallback. Separately, the pill's active style shows open hosted activities (`beginCreditActivity`); it starts before any charge arrives. Overlapping operations keep an aggregate confirmed spend for the button label. Grants (redeeming a credit code in the Account dialog) and new refunds roll the digits up in a quieter style; replayed refunds and plain balance reads reconcile without motion.

## Key files

| Area | Files |
|---|---|
| Toolbar corner | `src/components/common/Toolbar.tsx`, `src/components/common/toolbar/ToolbarAccount.tsx` |
| Meter | `src/components/common/CreditBurnMeter.tsx`, `src/components/common/CreditBurnMeter.css`, `src/components/common/useCreditBurnAnimation.ts` |
| Balance truth | `src/services/credits/creditBalanceCoordinator.ts`, `src/stores/creditActivityStore.ts`, `src/stores/accountStore.ts` |
| Event sources | `src/services/cloudAiService.ts`, `src/services/transcription/cloudProviders.ts`, `src/services/flashboard/FlashBoardHostedAgentTransport.ts`, `src/services/kernelClient/hostedAgent/k2Client.ts`, `src/components/common/AccountDialog.tsx` (code redemption) |
| Server | `functions/lib/hostedAgent/billing.ts`, `functions/lib/credits.ts`, `functions/lib/billing.ts`, `functions/api/me.ts`, `functions/api/billing/summary.ts` |

## Contracts and invariants

- **Billing truth.** The meter never estimates cost from elapsed time, output length, tokens or a configured maximum. Motion and run spend need a positive server-confirmed charge and a stable mutation identity.
- **Hosted-agent events** carry the whole-account balance, the round debit, the cumulative turn debit and the ledger identity. The client keeps an event cursor, accepts ordered replay and de-duplicates namespaced mutation IDs (per tab, in memory, the last 512, reset when the user changes). A debit never raises the visible balance: the client keeps the lower of its own and the server's number. Run spend uses the highest cumulative turn total, never the sum of replayable round deltas.
- **Cancel races.** When a cancel meets finished provider work, the client runs one accounting-only cancel and replay drain of at most 1.5 seconds. It accepts settlement and terminal events but never runs a queued editor tool after the cancel. An Account refresh 350 ms after the last activity converges other tabs, grants, refunds and any drain that could not run.
- **Reads reconcile only.** Balance reads and account bootstrap may correct the number and the bar, never create spend motion. The balance itself lives in `accountStore.creditBalance`.
- **Reserve reference.** The bar is not a quota. The server's `creditMeterReference` is the largest of the current balance, the plan's monthly credits and the highest grant balance in the current period; refunds and compensations do not count. The period starts at the subscription's `current_period_start` (passed only by `/api/billing/summary`), otherwise at the latest recurring grant, otherwise at the latest grant of any kind. For guests `/api/me` floors it at 400. The client floors it at the visible balance (`accountStore.ts`), so a new grant never overflows the bar.
- **Motion and cost.** Under `prefers-reduced-motion: reduce` and in hidden tabs the final balance appears at once, without particles, trails or shimmer. When idle the meter runs no animation loop and polls no layout; a target rectangle is read only when a particle settlement starts. Decorative settlement records are capped and rapid updates in one direction coalesce.
- **Accessibility.** The meter is a normal focusable Account button. Its `aria-label` gives the balance and, while work runs, the confirmed spend ("12 credits used by 2 active AI operations"). One polite live region announces each settlement ("12 credits used.", "400 credits added."). The exact number backs up the bar's colour.
- **Scope.** No client code feeds Codex Direct turns into the meter, and the public Direct relay has no billing code.

## Tests

In `tests/unit/`:

- `CreditBurnMeter.test.tsx`, `creditBurnMeterScrollbarPolicy.test.ts`: rendering, motion and layout of the pill.
- `creditBalanceCoordinator.test.ts`: confirmed settlements, de-duplication and reconciliation.
- `creditMeterReference.test.ts`: the reserve reference.
- `toolbarAccount.test.tsx`: the toolbar corner.
- `cloudAiServiceBillingSync.test.ts`, `chatBillingSettlement.test.ts`: event sources.
- `creditRefund.test.ts`, `creditSpendAtomic.test.ts`: the server ledger.

The 1.5-second cancel drain in `k2Client.ts` has no unit test of its own.

## Debugging

- A balance that changes without motion came from a read, a replay or a refund that was already applied; that is intended.
- A charge that animates twice points at the mutation ID de-duplication in `creditBalanceCoordinator.ts`.
- `/api/billing/summary` returns the balance and `creditMeterReference` the bar uses.
