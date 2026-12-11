# Account, credits and plans

Online AI in MasterSelects runs on credits; this page says where they come from, what uses them and what happens when they run out. The account windows themselves are on [Sign in, account and plans](./Account-Menus.md).

## Options

### Without an account

You can use the online AI right away, without signing up. When the editor opens, your browser gets guest access and the free welcome credits of the Free plan ([amount in Plans](./Account-Menus.md#plans)). They show in the gold pill next to **Sign in** while some are left.

- Guest credits are given once per internet connection. Another browser on the same connection gets guest access, but no credits.
- Guest access belongs to this browser and lasts 30 days. After that, or in another browser, it starts again without credits.
- Some things need an account: Story, sharing a project and joining a shared one, the cloud, gift codes and the billing portal.

### Signing in

Signing in gives your account its own free welcome credits, once per account. Your guest credits stay with the guest; they are not moved into the account. How to sign in: [Sign in](./Account-Menus.md#sign-in).

### What uses credits

Every job sent to an online AI service uses credits: generating pictures, videos, speech, music and sounds, and online transcription. The AI chat needs an account or guest access. Before a generation starts, its button shows the price; the full list is under **All prices** in [Plans](./Account-Menus.md#plans). Work that runs on your computer is free, such as dictation, face analysis and transcription with Local Whisper.

A generation takes its credits when it starts. If it fails, they come back by themselves, and a window says how many ("Refunded 12 credits"). Cancelling a generation only stops MasterSelects from waiting: the service may still finish the job, and its credits stay spent.

### The credits pill

The gold pill shows your exact balance. The thin bar under it shows how much is left since your last refill; it is not a limit. It turns orange at a quarter left and red at a tenth. When credits come in or go back, the digits roll up in green.

### When credits run out

A job that needs more credits than you have does not start. It says "You need more credits…", and the **Plans** window opens by itself.

### Plans

A plan adds its credits every month, when it is paid. Credits you do not use stay; they do not expire. There are no single credit packs: more credits come from a plan. The plans and their credits: [Plans](./Account-Menus.md#plans). The contract terms are on the website: [Terms](https://www.masterselects.com/terms), [Withdrawal](https://www.masterselects.com/withdrawal) and [Cancel contracts here](https://www.masterselects.com/cancel).

### Claim links

MasterSelects may send you a link that adds credits to your account. It opens a page over the editor with the amount and a status: **Ready to claim**, **Already claimed**, **Expired**, **Revoked** or **Unavailable**.

<!-- picture pending: kind=editor-shot; shows=the credit claim page over the blurred editor with the amount, the status chip Ready to claim, the lock line, the Email field and the Claim Credits button; callouts=1 Ready to claim, 2 Email, 3 Claim Credits; state=a test claim link for 100 credits opened while signed in; caption=A claim link. 1 — Ready to claim: the link still works. 2 — Email: the address of your account. 3 — Claim Credits: adds the credits. -->

1. Open the link.
2. Type your **Email** and click **Claim Credits**.
3. Not signed in? You get a sign-in email. Its link brings you back to the same page; click **Claim Credits** again.
4. The page says **Claim complete** and shows your new balance.

A link works once and may expire. **Locked to recipient email** means only the account with that email can claim it. "The signed-in account does not match this claim." means the email you typed, or the link's email, is not the one you are signed in with.

## Limits

- The free welcome credits come once per account and once per internet connection for guests.
- A plan is the only way to buy credits.

## Technical details

How guest access and the welcome credits are guarded: [Guest Hosted AI Access](./Guest-Hosted-AI-Access.md). How the pill knows the real balance: [Live Credit Burn Meter](./Credit-Burn-Meter.md). Claim links open under `/credits/claim`; the server checks the email and that the link is still open (`functions/api/credits/claim.ts`).
