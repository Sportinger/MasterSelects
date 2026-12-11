# Consumer Contract

For developers and agents. User docs: the legal pages themselves (`/agb`, `/widerruf`, `/kuendigen` and their English versions) in the editor's legal dialog.

MasterSelects sells monthly subscriptions to consumers, mostly in Germany, so
the checkout and the account pages implement the German/EU consumer-contract
duties: pre-contract consent, a durable contract confirmation, an online
withdrawal function, and the statutory cancellation button.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 160" role="img" aria-label="The shared legal texts feed the legal pages, the checkout consent and the confirmation email; checkout stores consents; the Stripe webhook sends the confirmation; the public withdrawal and cancellation forms store requests and send receipts">
<rect x="10" y="58" width="160" height="44" rx="6" class="docs-diagram-box"/>
<text x="90" y="78" text-anchor="middle">consumerContractTexts</text>
<text x="90" y="94" text-anchor="middle" class="docs-diagram-muted">texts + versions</text>
<rect x="240" y="10" width="190" height="40" rx="6" class="docs-diagram-box"/>
<text x="335" y="35" text-anchor="middle">Pricing dialog consent</text>
<rect x="240" y="60" width="190" height="40" rx="6" class="docs-diagram-box"/>
<text x="335" y="85" text-anchor="middle">Stripe webhook</text>
<rect x="240" y="110" width="190" height="40" rx="6" class="docs-diagram-box"/>
<text x="335" y="135" text-anchor="middle">Withdraw / cancel forms</text>
<rect x="500" y="10" width="170" height="40" rx="6" class="docs-diagram-box"/>
<text x="585" y="35" text-anchor="middle">billing_legal_consents</text>
<rect x="500" y="60" width="170" height="40" rx="6" class="docs-diagram-box"/>
<text x="585" y="85" text-anchor="middle">Confirmation email</text>
<rect x="500" y="110" width="170" height="40" rx="6" class="docs-diagram-box"/>
<text x="585" y="135" text-anchor="middle">withdrawal_requests</text>
<line x1="170" y1="72" x2="236" y2="30" class="docs-diagram-line"/>
<line x1="170" y1="80" x2="236" y2="80" class="docs-diagram-line"/>
<line x1="170" y1="88" x2="236" y2="130" class="docs-diagram-line"/>
<line x1="430" y1="30" x2="496" y2="30" class="docs-diagram-line"/>
<line x1="430" y1="80" x2="496" y2="80" class="docs-diagram-line"/>
<line x1="430" y1="130" x2="496" y2="130" class="docs-diagram-line"/>
</svg>

**Texts and versions.** `src/legal/consumerContractTexts.ts` is the single source for the Terms (AGB),
the Withdrawal Policy (Widerrufsbelehrung, with the model withdrawal form), the
cancellation-button page, the business identity, and the page paths. The Pages
Functions re-export it through `functions/lib/consumerContract.ts`, so the
browser pages, the checkout consent, and the confirmation email always carry
the same words. German is the binding version; the English text is a
convenience translation and says so.

**Pages.**

| Path (DE / EN) | Content |
|---|---|
| `/agb` / `/terms` | Terms and Conditions |
| `/widerruf` / `/withdrawal` | Withdrawal Policy plus the online withdrawal form |
| `/kuendigen` / `/cancel` | Cancellation button page (§312k BGB) with the cancellation form |

All three render inside `LegalDialog` (`src/components/common/LegalDialog.tsx`,
tabs Imprint, Privacy, Terms, Withdrawal, Cancel, Contact). Routing lives in
`src/routing/entryExperience.ts` (`resolveLegalEntryExperience`,
`isEnglishLegalPath`); the Pages middleware serves these paths instead of the
404 fallback because `isSupportedPagePath` includes them. The Info menu links
to Terms, Withdrawal, and "Cancel contracts here". The pricing dialog shows a
persistent "Verträge hier kündigen" / "Cancel contracts here" link next to the
checkout button, which is where §312k expects it.

**Checkout consent.** `CheckoutLegalConsent` (`src/components/common/CheckoutLegalConsent.tsx`)
appears in the pricing dialog whenever a signed-in user selects a paid plan
that is not the current plan. Three unticked checkboxes, in the browser's
language (German or English):

1. Terms read and accepted (link to `/agb`).
2. Withdrawal Policy taken note of (link to `/widerruf`).
3. Express request that the service starts before the 14-day withdrawal
   period ends, with the acknowledgment that a proportionate amount is due on
   withdrawal (§356 Abs. 4 BGB).

The checkout button stays disabled until all three are set. `startCheckout`
sends the flags, the versions, and the locale as `legalConsent`.

**Contract confirmation.** On `checkout.session.completed` the Stripe webhook
(`functions/api/stripe/webhook.ts`) looks up the consent row by session ID and
sends one contract confirmation email through Resend with the plan, the
session reference, the acceptance time, and the full German texts plus the
English translation (`sendPendingContractConfirmation`).

**Withdrawal and cancellation forms.** Both forms post to public endpoints that work without a login, because §312k
demands that for cancellation and because a withdrawing customer may no longer
be able to sign in:

- `POST /api/legal/withdraw` (`functions/api/legal/withdraw.ts`)
- `POST /api/legal/cancel` (`functions/api/legal/cancel.ts`)

Both delegate to `functions/lib/consumerRequests.ts`. The customer receives a receipt with content, date, and time of
receipt in Berlin time and UTC; `admin@masterselects.com` receives the request
with the matched subscription ID and the required action (refund within 14
days, or cancel at period end / immediately). Processing itself stays manual
in Stripe by design: an unauthenticated form must not be able to cancel
someone else's subscription.

## Key files

| File | Role |
|---|---|
| `src/legal/consumerContractTexts.ts` | Texts, versions, business identity, paths |
| `functions/lib/consumerContract.ts` | Re-export for Pages Functions |
| `src/components/common/LegalDialog.tsx` | The legal pages |
| `src/components/common/CheckoutLegalConsent.tsx` | Checkout checkboxes |
| `functions/api/billing/checkout.ts` | Consent check at checkout |
| `functions/lib/consumerContractRecords.ts` | Consent records, confirmation |
| `functions/lib/consumerContractEmail.ts` | Confirmation and receipt emails |
| `functions/api/stripe/webhook.ts` | Sends the confirmation |
| `functions/api/legal/withdraw.ts`, `cancel.ts` | Public forms |
| `functions/lib/consumerRequests.ts` | Form checks and storage |

## Contracts and invariants

- **Versions.** `TERMS_VERSION` and `WITHDRAWAL_VERSION` are date stamps. Bump both when a
  text changes: consent records store the accepted versions, and the checkout
  rejects consents given for an older version (`legal_consent_outdated`), which
  forces a reload of the pricing dialog.
- **Consent at checkout.** `functions/api/billing/checkout.ts` requires the consent for every request
  that creates a paid contract (first checkout or a plan change through the
  Stripe portal) and answers `422 legal_consent_required` or
  `legal_consent_outdated` otherwise. Cancelling to Free or opening the portal
  for the current plan needs no consent. Accepted consents are written to
  `billing_legal_consents` with the Stripe Checkout or portal session ID
  (`functions/lib/consumerContractRecords.ts`).
- **One confirmation.** The consent row is stamped
  `confirmation_email_sent_at`, so retries never send twice. A failed email is
  logged and does not fail the webhook; the row keeps the email pending.
- **Form checks.** `consumerRequests.ts` enforces a
  same-origin `Origin` header, a honeypot field, a per-IP limit of three
  requests per ten minutes (KV), 24-hour de-duplication per email and kind, and
  a configured Resend setup (503 otherwise). Each accepted notice is stored in
  `withdrawal_requests` (`kind` `withdrawal` or `cancellation`, matched user and
  Stripe subscription by email, requested effective date, locale) before any
  email is sent.
- **Data and retention.**
  - `billing_legal_consents` (migration `0024`): user, plan, versions, the three
    flags, acceptance time, Stripe session, confirmation time.
  - `withdrawal_requests` (migrations `0024` and `0028_consumer_requests.sql`):
    both request kinds with status `received`, matched user and subscription,
    requested effective date, locale, receipt-mail time.
  - The privacy policy lists these records under "Vertragsnachweise" / "Contract
    records"; they are kept for the statutory evidence and limitation periods.

## Tests

```bash
npx vitest run tests/unit/consumerContract.test.ts tests/unit/consumerRequests.test.ts tests/unit/billingCheckoutManagedFlow.test.ts tests/unit/PricingDialog.test.tsx tests/unit/entryExperience.test.ts
```

- `consumerContract.test.ts`: consent validation, consent record, idempotent confirmation email.
- `consumerRequests.test.ts`: both routes: receipts, origin, honeypot, rate limit, duplicates, mail failure.
- `billingCheckoutManagedFlow.test.ts`: 422 without or with outdated consent, no consent for cancel-to-free, consent stored with the portal session.
- `PricingDialog.test.tsx`: button gating, consent payload, cancellation link.
- `entryExperience.test.ts`: routes.

## Debugging

Manual check after a deployment: open `/kuendigen`, submit the form with a
test address, and confirm the receipt mail and the admin mail arrive; then run
a Stripe test checkout and confirm the contract confirmation mail follows the
`checkout.session.completed` webhook.

- `403 forbidden_origin`: the form was not sent from the MasterSelects website.
- `429 rate_limited`: more than three requests from one connection within ten minutes.
- `503 consumer_request_delivery_not_configured`: Resend is not configured; the form then asks the customer to send the notice by email.
- `503 consumer_request_receipt_failed`: the notice was stored but the receipt mail failed; the response carries the receipt number (`receiptId`).
