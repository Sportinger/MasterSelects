[Back to Feature Docs](./README.md)

# Live Credit Burn Meter

The meter supports authenticated hosted-AI workflows, including agent chat, chat, image/video generation, speech, music, sound, and transcription.

---

## What users see

The far right of the 28 px editor toolbar is the account corner:

- **Signed out:** a blue, bold **Sign in** button that opens the sign-in dialog directly. A browser that holds guest credits also shows them in the gold credits pill next to it.
- **Signed in:** the gold credits pill (exact balance, the word `credits`, and a thin reserve bar) and a round account button with the first letter of the display name or email.

The credits pill and the account button both open Account. Nothing is shown until the account state has loaded, so a signed-in person never sees **Sign in** flash. Below 1100 px window width the pill drops the word `credits`. A mouse or touch click leaves no focus ring; keyboard focus shows one. Native Helper status is not part of this compact toolbar area.

When the client accepts a server-confirmed ledger debit, the same settlement drives four synchronized cues:

- changed balance digits roll downward with short motion trails;
- the reserve bar eases to the new authoritative ratio and flashes at its leading edge;
- a bounded seven-particle drain and one amount cue travel toward the operation's target element, or use a local toolbar fallback;
- the pill's active styling reports that hosted work is in progress without adding a separate `RUN` label.

Overlapping operations retain aggregate confirmed-spend accounting for settlement animation and accessibility. The balance itself changes only when the corresponding server-confirmed event arrives.

Grants and newly created refunds roll upward with a quieter green `+N CREDITS` or `+N REFUND` treatment. Replayed/no-op refunds and balance-only reads reconcile silently.

## Billing truth contract

The meter never estimates cost from elapsed time, output length, token counts, or a configured maximum. Balance motion and run spend require both a positive server-confirmed charge and a stable mutation identity.

Hosted-agent billing events carry the whole-account balance, round debit, cumulative turn debit, and ledger identity. The client maintains an event cursor, accepts ordered replay, and deduplicates namespaced mutation IDs. Agent run spend uses the maximum cumulative turn total rather than summing replayable round deltas.

If cancellation races with completed provider work, the client performs one 1.5-second accounting-only cancel/replay drain. It accepts settlement and terminal events but never executes a queued editor tool after cancellation. A debounced Account refresh after the final activity is the convergence point for other tabs, grants, refunds, and any unavailable drain.

Balance-only reads and account/bootstrap responses are reconciliation only. They may correct the exact number and bar, but cannot create spend motion.

## Reserve reference

The bar is not presented as a hard quota. Its server-provided `creditMeterReference` is the maximum of:

- the exact current balance;
- the plan's monthly credit amount;
- the highest grant balance inside the current subscription/refill epoch.

Refund and compensation adjustments are excluded from the reference high-water query. The client also floors the reference at the visible balance so a new grant cannot temporarily overflow the bar.

## Accessibility and performance

- The meter is a normal keyboard-focusable Account button with a descriptive `aria-label` and a single polite settlement announcement region.
- `prefers-reduced-motion: reduce` and hidden tabs receive the exact final balance immediately without particles, trails, shimmer, or heat travel.
- The numerical balance and the reference in the meter tooltip supplement the reserve bar's color cues.
- Idle state has no meter-owned animation loop or layout polling. A target rectangle is read when a particle settlement begins.
- Decorative settlement records are capped and rapid same-direction updates coalesce while account truth remains in `accountStore.creditBalance`.

## Main implementation

- `src/components/common/Toolbar.tsx`
- `src/components/common/toolbar/ToolbarAccount.tsx` (Sign in, credits pill, account button)
- `src/components/common/CreditBurnMeter.tsx`
- `src/components/common/CreditBurnMeter.css`
- `src/components/common/useCreditBurnAnimation.ts`
- `src/services/credits/creditBalanceCoordinator.ts`
- `src/stores/creditActivityStore.ts`
- `src/services/cloudAiService.ts`
- `src/services/transcription/cloudProviders.ts`
- `src/services/flashboard/FlashBoardHostedAgentTransport.ts`
- `src/services/kernelClient/hostedAgent/k2Client.ts`
- `functions/lib/hostedAgent/billing.ts`
- `functions/lib/credits.ts`
