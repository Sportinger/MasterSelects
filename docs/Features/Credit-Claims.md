# Credit Claims

For developers and agents. User docs: [Account menus](./Account-Menus.md) (the **Gift code** field).

Credit claims give hosted credits away through two independent paths:

- **Claim links** that an operator creates for chosen recipients. The recipient opens `/credits/claim?code=…`, signs in and redeems the credits on that page.
- **A website gift** that gives one browser at a time a one-hour chance to claim 3,000 credits with a six-digit code. The backend is in place, but the app has no entry point for it: nothing calls the offer endpoint and there is no banner, so visitors are never offered it.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 150" role="img" aria-label="The operator script writes claim rows to D1; the claim page reads and redeems them through /api/credits/claim, which writes a grant to the credit ledger">
<rect x="10" y="20" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="85" y="40" text-anchor="middle">Operator script</text>
<text x="85" y="56" text-anchor="middle" class="docs-diagram-muted">D1 API</text>
<rect x="10" y="90" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="85" y="110" text-anchor="middle">Claim page</text>
<text x="85" y="126" text-anchor="middle" class="docs-diagram-muted">/credits/claim</text>
<rect x="250" y="90" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="335" y="116" text-anchor="middle">/api/credits/claim</text>
<rect x="500" y="20" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="585" y="46" text-anchor="middle">credit_claims</text>
<rect x="500" y="90" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="585" y="116" text-anchor="middle">credit_ledger</text>
<line x1="160" y1="42" x2="496" y2="42" class="docs-diagram-line"/>
<line x1="160" y1="112" x2="246" y2="112" class="docs-diagram-line"/>
<line x1="420" y1="104" x2="496" y2="52" class="docs-diagram-line"/>
<line x1="420" y1="112" x2="496" y2="112" class="docs-diagram-line"/>
</svg>

**Claim links.** `npm run credits:create-claim` (`scripts/create-credit-claim.mjs`) writes a claim row straight through the Cloudflare D1 API and prints the public `/credits/claim?code=…` URL. Signed-in admins can also create links through `POST /api/admin/claims` (admin session, trusted origin and CSRF token required) and rotate one with `POST /api/admin/claims/<id>/rotate`; the admin dashboard lists them. `/claim` is routed to the same claim page.

On the page:

1. It reads the claim's metadata from `GET /api/credits/claim`.
2. The visitor signs in with a magic link and redeems the claim on the same page.
3. On success the page shows the granted amount and the current balance. A code that was already claimed is refused.

**Website gift.** `npm run credits:create-claim -- --arm-website-offer` arms the campaign for the next eligible visitor; it creates no link and sends nothing. A conditional D1 update picks exactly one browser through `POST /api/credits/free-offer`, and while that reservation is active nobody else gets an offer. If the hour runs out unclaimed, the campaign stays armed for the next visitor; a successful claim disarms it until the command runs again. The six-digit code is redeemed in the **Gift code** field of the account menu, which a `?redeem=` link opens already filled in. Claim links and the website gift do not affect each other.

## Key files

| File | Role |
|---|---|
| `scripts/create-credit-claim.mjs` | Operator command |
| `functions/api/credits/claim.ts` | Claim lookup and redemption |
| `functions/api/credits/free-offer.ts` | Website gift reservation |
| `functions/api/admin/claims.ts` | Admin-created claim links |
| `functions/lib/creditClaims.ts` | Hashing, status and ledger writes |
| `functions/lib/websiteFreeCreditOffer.ts` | Campaign state and browser cookie |
| `functions/lib/adminCreditClaims.ts` | Encrypted admin link tokens |
| `src/creditClaims/CreditClaimPage.tsx` | The claim page |
| `src/components/common/AccountDialog.tsx` | **Gift code** field |
| `migrations/0007_credit_claims.sql` and later | Tables (see below) |

## Contracts and invariants

**Operator command options:**

| Option | Purpose |
|---|---|
| `--amount <credits>` | Required for links; 1 to 1,000,000 |
| `--email <address>` | Locks the link to one verified account email; required unless `--unlocked` |
| `--unlocked` | The first verified account may redeem it |
| `--expires-days <days>` | Default 30; `0` means no expiry |
| `--title <text>` | Page title; default "MasterSelects credit reward" |
| `--description <text>` | Text on the claim page |
| `--created-by <name>` | Audit label; default `cloudflare-admin` |
| `--url-base <url>` | Base of the printed URL |
| `--arm-website-offer` | Arms the website gift instead |
| `--dry-run` | Prints without writing D1 |

Example:

```bash
npm run credits:create-claim -- --amount 3000 --email name@example.com --description "Reward for 3 reported issues"
```

It needs `CLOUDFLARE_API_TOKEN` in the environment unless `--dry-run` is set; `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_D1_DATABASE_ID` are optional.

**Security model:**

- The public `GET /api/credits/claim` accepts only the high-entropy link code.
- D1 stores `SHA-256("masterselects:credit-claim:v1:" + linkCode)`, never the raw code.
- The website gift's six-digit code is stored only as `SHA-256("masterselects:credit-redeem-code:v1:" + redeemCode)`. It is accepted only by an authenticated `POST /api/credits/claim` with `redeemCode: true`, never by the public lookup.
- A signed, HttpOnly, SameSite cookie binds the website gift to the browser that won it and expires with the offer. A copied or guessed code cannot be redeemed from another browser.
- Amount, description, recipient lock and expiry are server-side D1 fields; URL parameters cannot change them.
- Redemption needs the MasterSelects session cookie and, for a locked claim, the matching email. The public status never reveals the locked email.
- `POST /api/credits/claim` refuses cross-origin requests (`untrusted_origin`).
- Each claim records `claimed_at`, `claimed_by_user_id` and `claimed_email`. Redemption reserves the row and writes the ledger entry in the same D1 batch.
- The balance comes from `credit_ledger`. A claim appends an entry with `entry_type` `grant`, `source` `manual:credit_claim` and `source_id` `credit-claim:<claim_id>`.
- Every successful website-gift claim emails the operator address in `CREDIT_CLAIM_NOTIFY_EMAIL` with claimant, amount, claim ID and time, through the existing `RESEND_API_KEY` and `AUTH_EMAIL_FROM` setup. Set the address before arming the gift:

  ```bash
  npx wrangler pages secret put CREDIT_CLAIM_NOTIFY_EMAIL --project-name masterselects
  ```
 A failed email is logged and never takes back granted credits.

**Data.** Migrations `0007_credit_claims.sql`, `0009_free_credit_offers.sql`, `0010_free_credit_offer_active_claim.sql`, `0011_credit_claim_redeem_codes.sql` and `0012_admin_credit_claim_tokens.sql` create:

- `credit_claims`: one row per link or website offer, with the token hash, the optional gift-code hash, the claim fields and, for admin links, encrypted token material;
- `credit_claim_campaigns`: the armed or disarmed state and the active reservation of the website gift.

## Tests

```bash
npx vitest run tests/unit/creditClaims.test.ts tests/unit/websiteFreeCreditOffer.test.ts tests/unit/adminCreditClaims.test.ts
```

- `creditClaims.test.ts`: input validation, the two hash contexts, server-side status, the email lock, the hidden locked email, the ledger source and the signed browser cookie for website gifts.
- `websiteFreeCreditOffer.test.ts`: one active browser at a time and the release of an expired reservation.
- `adminCreditClaims.test.ts`: token generation and encryption bound to the claim ID.

## Debugging

- Redemption errors of `/api/credits/claim`: `401 auth_required`; `403 untrusted_origin`, `email_mismatch` or `offer_browser_mismatch`; `404 claim_not_found`; `409 already_claimed`; `410` for an expired, revoked or invalid claim; `500 write_failed`.
- Run the command with `--dry-run` first to see the row it would write.
- *This website gift belongs to the browser that received it.*: the six-digit code was entered in a browser without the winning cookie.
- *Free credit claim notification failed* in the Functions log: the operator email did not go out; the credits were granted anyway.
