[Back to Feature Docs](./README.md)

# Sign in, account and plans

Everything about your MasterSelects account sits in the top-right corner of the editor. Signed out, a blue **Sign in** button shows you where to log in. Signed in, the corner shows your credits in gold and a round button with your initial.

All account windows share one look: the MasterSelects wordmark with a small title, dark glass panels, round buttons, blue for the one main action and gold for credits. **Close**, Esc or a click beside the window closes it.

## Sign in

1. Click **Sign in** in the top-right corner.
2. Type your email and click **Send link**, or click **Continue with Google**.
3. Open the link in the email. The window now shows step 2 and the address it sent to. **Send again** sends a new link; **Use another email** takes you back to step 1.
4. The link brings you back to the editor, signed in.

There is no password. If the email has no account yet, one is created. Three small tiles say what an account is for: editing a project together, the free welcome credits for AI, and keeping projects in the cloud.

**Tip:** no email after a minute? Look in the spam folder, then use **Send again**.

## Account

Click the gold credits pill or your initial to open **Account**. It shows your name and email, your credits big in gold and your plan next to them, with the state of your subscription.

- **Get more credits** opens the plans. It is the one blue button.
- **Gift code** opens a field for a six-digit gift code. A gift link opens it already filled in.
- **Billing** opens the payment portal. It appears once you have paid for something.
- **Usage** lists your recent AI runs and what they cost.
- **Sign out** sits at the bottom. A guest sees **Sign in** there instead.

## Technical details

- The toolbar corner is `src/components/common/toolbar/ToolbarAccount.tsx`; the credits pill is the [Live Credit Burn Meter](./Credit-Burn-Meter.md). Guests with welcome credits see the pill next to **Sign in** ([Guest Hosted AI Access](./Guest-Hosted-AI-Access.md)).
- The sign-in window is `src/components/common/AuthDialog.tsx`. It shows step 2 when the server answers that the email was sent (`notice` in the account store) and no error is shown. The sign-in flow itself (`accountStore.login`) is unchanged.
- The shared look is `src/components/common/menuDialogs.css` with the header `MenuDialogHeader.tsx`. The windows stay dark in the light theme; credits use the `--credit-gold` tokens from `src/styles/tokens.css`.
- In the Android app the window offers **Open email sign-in link** instead of Google.
- The account window is `src/components/common/AccountDialog.tsx`. In the Android app it shows no purchase buttons, only a short note; gift codes and usage stay.
