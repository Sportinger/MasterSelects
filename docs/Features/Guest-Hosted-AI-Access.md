# Guest Hosted AI Access

For developers and agents. User docs: [Sign in, account and plans](./Account-Menus.md).

## Architecture

MasterSelects lets a browser use hosted AI before anyone signs in. A visitor gets a server-side guest identity, a signed cookie and, once, the 400 welcome credits. The same verified guest is accepted by the hosted HTTP routes and the Codex Direct WebSocket relay.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 150" role="img" aria-label="An anonymous request to an AI route passes the middleware. With a valid guest cookie the existing guest is used. Without one, a new guest is minted only when the request has a client address and the per-address budget allows; the welcome credits are granted only when the address has not claimed them before">
<rect class="docs-diagram-clip" x="10" y="55" width="150" height="40" rx="6"/><text x="85" y="80" text-anchor="middle" fill="currentColor" font-size="13">Anonymous request</text>
<rect class="docs-diagram-highlight" x="200" y="55" width="140" height="40" rx="6"/><text x="270" y="80" text-anchor="middle" fill="currentColor" font-size="13">Guest cookie valid?</text>
<rect class="docs-diagram-clip--alt" x="390" y="10" width="170" height="36" rx="6"/><text x="475" y="33" text-anchor="middle" fill="currentColor" font-size="13">yes: existing guest</text>
<rect class="docs-diagram-clip--alt" x="390" y="100" width="170" height="40" rx="6"/><text x="475" y="125" text-anchor="middle" fill="currentColor" font-size="13">no: mint (IP + budget)</text>
<rect class="docs-diagram-lane" x="600" y="100" width="150" height="40" rx="6"/><text x="675" y="125" text-anchor="middle" fill="currentColor" font-size="13">400 credits, once</text>
<g stroke="currentColor" stroke-width="1.5" fill="none"><path d="M160 75 L200 75"/><path d="M340 70 L390 28"/><path d="M340 80 L390 120"/><path d="M560 120 L600 120"/></g>
</svg>
<figcaption>A guest is reused from its cookie, or minted under an address budget; the welcome grant is claimed once per address.</figcaption>
</figure>

- **Where it applies.** The middleware (`functions/_middleware.ts`) resolves a guest for anonymous requests to `/api/me`, `/api/billing/summary`, `/api/direct-codex/ws`, every `/api/ai/*` route and the kernel's `/api/kernel/normal/*` routes (not `/service/`).
- **Identity.** A guest is a user row with an ID `guest:<uuid>` and an address under `guest.masterselects.invalid`, mapped in `guest_accounts`. The signed cookie `__ms_guest_access` holds only the user ID and lasts 30 days from minting; it is not renewed on use, only `last_seen_at` is updated. After it expires the browser gets a new guest, which usually receives no welcome credits, because its address already claimed them.
- **Minting.** Without a valid cookie a new guest is minted only when the request has an attributable client address (`CF-Connecting-IP`) or is local development. Each address may mint 10 guests per hour (`GUEST_MINT_RATE_LIMIT`, KV, fails closed). When no guest may be minted, the request continues as plain anonymous traffic.
- **WebSockets.** A WebSocket upgrade never mints a guest, because a 101 response cannot carry a new cookie back. Before Codex Direct opens its socket, the editor refreshes `/api/me`, which creates or restores the cookie first, so a new guest can use Direct at once.
- **Welcome credits.** The grant (`WELCOME_CREDITS`, 400, source `welcome-credit:v1`) is idempotent per user ID in the credit ledger. For a new guest it is also claimed in `guest_welcome_credit_claims`, once per client address. A second check allows at most three claims per network hash (`GUEST_WELCOME_CREDIT_NETWORK_LIMIT`), but both hashes are HMACs of the same client address with the server's session secret, so in practice the per-address rule decides. The raw address is never stored. Request headers such as the User-Agent are not used, because the client controls them. A local development request without `CF-Connecting-IP` gets the credits without a claim. When the claim is used up, the guest is still minted, with 0 credits.
- **Guests and accounts.** The middleware resolves a guest only when nobody is signed in. Guest credits are never moved into an account, and signing in does not merge the two. `/api/me` reports a guest with plan `free`, 0 monthly credits and a meter reference of at least 400; `/api/billing/summary` skips the subscription lookups for guests.
- **Account UI.** The account dialog treats a guest as signed out: it shows **Sign in**, never **Sign out**. The toolbar shows the guest's credits next to **Sign in** while the balance is above zero ([Live Credit Burn Meter](./Credit-Burn-Meter.md)). For hosted features the editor counts a guest session like an account (`hasHostedAiSession` in `src/stores/accountStore.ts`).

## Key files

| Area | Files |
|---|---|
| Guest identity and claims | `functions/lib/guestAccess.ts` |
| Route gate | `functions/_middleware.ts` |
| Welcome grant | `functions/lib/credits.ts` |
| Guest-aware routes | `functions/api/me.ts`, `functions/api/billing/summary.ts`, `functions/lib/db.ts` (`getAiUser`, `isGuestAiUser`) |
| Address and rate limit | `functions/lib/rateLimit.ts` |
| Schema | `migrations/0021_guest_ai_access.sql`, `migrations/0022_guest_welcome_credit_abuse_guard.sql` |
| Editor | `src/stores/accountStore.ts`, `src/components/common/toolbar/ToolbarAccount.tsx` |

## Contracts and invariants

- The signed guest cookie is the primary guest identity. Credit balance and spend stay authoritative in `credit_ledger`.
- `guest_welcome_credit_claims` stores only HMAC hashes, the owning guest user ID and the claim time.
- The address guard is an abuse threshold, not proof of a person: someone can change networks or devices, while a strict one-address rule would block shared networks. Accounts with a sign-in provider remain the main boundary.
- Apply both migrations before deploying Pages Functions that use guest access.

## Tests

- `tests/unit/guestAiAccess.test.ts`: durable identity, cookie deletion, HMAC-only storage and the per-address limits.
- `tests/unit/AccountDialogHost.test.tsx`: **Sign in** for guests, **Sign out** for accounts.
- `tests/unit/directCodexRoute.test.ts`: the guest principal on the Direct relay and the rejection when neither an account nor a guest was verified.

## Debugging

- `/api/me` shows whether the browser holds a guest session (`session.guest`). On a fresh browser the call itself mints a guest, which spends the address's mint budget and welcome claim.
- **No guest at all:** the request reached the Pages function without `CF-Connecting-IP`, the address used up its mint budget, the rate-limit store failed (minting fails closed), or guest resolution threw. The middleware swallows that exception without a log line.
- **A guest with 0 credits:** the address had already claimed its welcome credits. The toolbar then shows only **Sign in**, because the pill hides at a zero balance.
- A missing `SESSION_SECRET` makes the claim throw after the guest row was created, which leaves a guest without a cookie.
- The admin dashboard (`functions/lib/adminDashboard.ts`) counts guest accounts.
