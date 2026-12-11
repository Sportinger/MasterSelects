[Back to Feature Docs](./README.md)

# Sign in, account and plans

Everything about your MasterSelects account sits in the top-right corner of the editor. Signed out, a blue **Sign in** button shows you where to log in. Signed in, the corner is one gold pill: your credits, and at its right end a round badge with your initial (a person icon when your account has no name).

All account windows share one look: the MasterSelects wordmark with a small title, dark glass panels, round buttons, blue for the one main action and gold for credits. **Close**, Esc or a click beside the window closes it.

## Sign in

1. Click **Sign in** in the top-right corner.
2. Type your email and click **Send link**, or click **Continue with Google**.
3. Open the link in the email. The window now shows step 2 and the address it sent to. **Send again** sends a new link; **Use another email** takes you back to step 1.
4. The link brings you back to the editor, signed in.

There is no password. If the email has no account yet, one is created. Three small tiles say what an account is for: editing a project together, the free welcome credits for AI, and keeping projects in the cloud.

**Tip:** no email after a minute? Look in the spam folder, then use **Send again**.

## Account

Click anywhere on the gold pill to open **Account**; with the keyboard it is one stop, and Enter opens it. It shows your name and email, your credits big in gold and your plan next to them, with the state of your subscription.

- **Get more credits** opens the plans. It is the one blue button.
- **Gift code** opens a field for a six-digit gift code. A gift link opens it already filled in. MasterSelects does not hand out gift codes at the moment, so the field only takes codes you already have.
- **Billing** opens the payment portal. It appears once you have paid for something.
- **Usage** lists your AI use per feature: how many runs and how many credits.
- **Sign out** sits at the bottom. A guest sees **Sign in** there instead.

## Plans

**Get more credits** in Account opens **Plans**. Four cards show, big and in gold, how many credits each plan gives: Free 400 once, Starter 4,500, Pro 13,500 and Studio 27,000 a month. The price sits below. Pro is highlighted.

1. Click **Choose** on a card. The card turns blue and the button below the cards names what happens, for example **Continue with Pro** (**Upgrade to Pro** if you already pay).
2. For a paid plan, tick the three statements about the Terms and the withdrawal right. Only then the button works and takes you to Stripe.
3. Signed out, the button says **Sign up** and opens the sign-in window first.

**All prices** shows what each AI model costs in credits and euros. **Cancel contracts here** (in German **Verträge hier kündigen**) is always at the bottom.

## Share

**Share** opens **People in this project** in the same look. Before a project is shared, it opens **Edit together**: sign in, then type your name and click **Share project**.

- **Invite** walks through three steps: choose the access (Can view, Can comment, Can edit, Can manage), **Copy link**, send it. **New link** makes another one.
- **People** lists everyone with their initial, who is here now, and their access. Managing people change access or remove someone there.
- **Keep in the cloud** shows three cards: **Between devices** (free), **Project in the cloud** (the timeline, history and comments; small and cheap) and **Project and media** (with the originals). Each card shows its real monthly price for this project, read from the server. The active card says **On**. **Choose** opens the same confirmation as before: the costs, **I accept these costs**, and for originals **I hold the rights to this material and accept these costs**. Only people who can manage the project see **Choose**; **Project and media** comes after **Project in the cloud** and only where media in the cloud is available. **Usage** and **This device** appear once the project is kept in the cloud.
- **Needs a plan**: when keeping the originals in the cloud needs a paid plan and the paying person has none, the originals card has no **Choose**. A gold card below the options says what waits for a plan and whose plan counts. While nobody else pays, **See plans** closes the window and opens **Plans**. When someone else pays, it says that their plan counts and shows no button. After a plan ended, its note is shown there too. The project itself stays in the cloud without a plan.
- **Usage** shows the storage of the project, its previews and its originals, the credits of this and the last month, and the traffic up and down. Traffic says **No charge**: it costs no credits.
- **This device** says what goes up from here and has two switches, **Upload from this device** and **Download originals here**, plus **Transfers**.

## Technical details

- The toolbar corner is `src/components/common/toolbar/ToolbarAccount.tsx`; the credits pill is the [Live Credit Burn Meter](./Credit-Burn-Meter.md). Signed in, it gets `account={{ name }}`: the meter then shows the initial badge (`.credit-burn-account`) and is the corner's only button, labelled with the account name and the balance. Guests with welcome credits see the pill next to **Sign in** ([Guest Hosted AI Access](./Guest-Hosted-AI-Access.md)).
- The sign-in window is `src/components/common/AuthDialog.tsx`. It shows step 2 when the server answers that the email was sent (`notice` in the account store) and no error is shown. The sign-in flow itself (`accountStore.login`) is unchanged.
- The shared look is `src/components/common/menuDialogs.css` with the header `MenuDialogHeader.tsx`. The windows stay dark in the light theme; credits use the `--credit-gold` tokens from `src/styles/tokens.css`.
- In the Android app the window offers **Open email sign-in link** instead of Google.
- The plans window is `src/components/common/PricingDialog.tsx`; plan data comes from `src/services/billingPlans.ts`, the model prices from `src/services/cloudAiPricing.ts`. The consent block and the cancellation link (`CheckoutLegalConsent.tsx`) are unchanged.
- The account window is `src/components/common/AccountDialog.tsx`. In the Android app it shows no purchase buttons, only a short note; gift codes and usage stay.
- The sharing window is `src/components/collab/ShareDialog.tsx` with `ShareInvite.tsx`, `SharePeople.tsx` and the cloud part `CloudStorageSection.tsx` (`CloudTiers.tsx`, `cloudTierPrices.ts`, `CloudUsage.tsx`, `CloudMediaSection.tsx`). `CollabDialog` takes `look="menu"` for this look; the join dialog keeps the plain frame. Prices come from the cloud view (`terms`, `creditsPerMonth`), usage from its `usage` field; the project-only price while originals are on is derived from `usage.storage.originals` and shows `—` when unknown. The plan card reads `planNeededFor`, `hasPlan` and `planEndedNote` from the cloud view (`CloudPlanCard` in `CloudTiers.tsx`; shown while `media` exists, `planNeededFor` is set and `hasPlan` is not true).
