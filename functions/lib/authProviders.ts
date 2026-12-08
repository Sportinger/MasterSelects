import type { Env } from './env';

export interface GoogleUserProfile {
  avatarUrl: string | null;
  displayName: string;
  email: string;
  providerUserId: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
  expires_in?: number;
  id_token?: string;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
}

interface GoogleUserInfoResponse {
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  sub?: string;
}

function trimOrNull(value: string | undefined | null): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getGoogleClientId(env: Env): string {
  const clientId = trimOrNull(env.GOOGLE_CLIENT_ID);

  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is not configured');
  }

  return clientId;
}

function getGoogleClientSecret(env: Env): string {
  const clientSecret = trimOrNull(env.GOOGLE_CLIENT_SECRET);

  if (!clientSecret) {
    throw new Error('GOOGLE_CLIENT_SECRET is not configured');
  }

  return clientSecret;
}

const PUBLIC_CONTACT_EMAIL = 'admin@masterselects.com';

function getResendApiKey(env: Env): string {
  const apiKey = trimOrNull(env.RESEND_API_KEY);

  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not configured');
  }

  return apiKey;
}

function getAuthFromEmail(env: Env): string {
  const fromEmail = trimOrNull(env.AUTH_EMAIL_FROM);

  if (!fromEmail) {
    throw new Error('AUTH_EMAIL_FROM is not configured');
  }

  return fromEmail;
}

function getCreditClaimNotifyEmail(env: Env): string {
  const email = trimOrNull(env.CREDIT_CLAIM_NOTIFY_EMAIL);

  if (!email) {
    throw new Error('CREDIT_CLAIM_NOTIFY_EMAIL is not configured');
  }

  return email;
}

function getSupportNoteEmail(env: Env): string {
  return trimOrNull(env.SUPPORT_NOTE_EMAIL) ?? PUBLIC_CONTACT_EMAIL;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

async function parseJsonResponse<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function exchangeGoogleCodeForProfile(
  env: Env,
  request: Request,
  code: string,
): Promise<GoogleUserProfile> {
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: getGoogleClientId(env),
      client_secret: getGoogleClientSecret(env),
      code,
      grant_type: 'authorization_code',
      redirect_uri: new URL('/api/auth/callback', request.url).toString(),
    }).toString(),
  });
  const tokenPayload = await parseJsonResponse<GoogleTokenResponse>(tokenResponse);

  if (!tokenResponse.ok || !tokenPayload?.access_token) {
    throw new Error(
      tokenPayload?.error_description ||
        tokenPayload?.error ||
        `Google token exchange failed with status ${tokenResponse.status}`,
    );
  }

  const userInfoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: {
      Authorization: `Bearer ${tokenPayload.access_token}`,
    },
    method: 'GET',
  });
  const userInfoPayload = await parseJsonResponse<GoogleUserInfoResponse>(userInfoResponse);

  if (!userInfoResponse.ok) {
    throw new Error(`Google userinfo lookup failed with status ${userInfoResponse.status}`);
  }

  const email = trimOrNull(userInfoPayload?.email);
  const providerUserId = trimOrNull(userInfoPayload?.sub);

  if (!email || !providerUserId) {
    throw new Error('Google userinfo response is missing email or subject');
  }

  if (userInfoPayload?.email_verified === false) {
    throw new Error('Google account email is not verified');
  }

  return {
    avatarUrl: trimOrNull(userInfoPayload?.picture),
    displayName: trimOrNull(userInfoPayload?.name) ?? email,
    email,
    providerUserId,
  };
}

/**
 * The sign-in mail. Gmail filed the old one as spam although SPF, DKIM and DMARC passed: a bare HTML
 * fragment, "secure link", one button hiding its address, no sender details and a text part that said
 * something else. This one names the account and the site, shows the address and says the same twice.
 */
export function buildMagicLinkEmail(input: { callbackUrl: string; email: string; expiresAt: string }) {
  const host = new URL(input.callbackUrl).host;
  const expires = `${new Date(input.expiresAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  })} UTC`;
  const request = `You asked to sign in to MasterSelects, the video editor in your browser, as ${input.email}.`;
  const validity = `The link works once and expires on ${expires}.`;
  const ignore = 'If this was not you, ignore this email. Nobody can sign in without the link.';
  const sender = `MasterSelects, ${host}. Questions? Just reply to this email.`;
  const url = escapeHtml(input.callbackUrl);

  return {
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width">
    <title>Sign in to MasterSelects</title>
  </head>
  <body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a">
    <p style="margin:0 0 16px">${escapeHtml(request)}</p>
    <p style="margin:0 0 16px"><a href="${url}" style="color:#1d4ed8;font-weight:600">Sign in to MasterSelects</a></p>
    <p style="margin:0 0 16px">Or copy this address into your browser:<br><span style="font-size:13px;word-break:break-all">${url}</span></p>
    <p style="margin:0 0 16px">${escapeHtml(validity)}</p>
    <p style="margin:0 0 16px">${escapeHtml(ignore)}</p>
    <p style="margin:0;font-size:13px;color:#475569">${escapeHtml(sender)}</p>
  </body>
</html>`,
    subject: 'Sign in to MasterSelects',
    text: [request, `Sign in to MasterSelects:\n${input.callbackUrl}`, validity, ignore, sender].join('\n\n'),
  };
}

export async function sendMagicLinkEmail(
  env: Env,
  input: {
    callbackUrl: string;
    email: string;
    expiresAt: string;
  },
): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getResendApiKey(env)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: getAuthFromEmail(env),
      ...buildMagicLinkEmail(input),
      // The public contact address; SUPPORT_NOTE_EMAIL may be a private one.
      reply_to: PUBLIC_CONTACT_EMAIL,
      to: [input.email],
    }),
  });
  const payload = (await parseJsonResponse<Record<string, unknown>>(response)) ?? {};

  if (!response.ok) {
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : typeof payload.error === 'string'
          ? payload.error
          : `Magic link email failed with status ${response.status}`;
    throw new Error(message);
  }
}

export async function sendFreeCreditClaimNotification(
  env: Env,
  input: {
    amount: number;
    claimId: string;
    claimedAt: string;
    claimedEmail: string;
  },
): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getResendApiKey(env)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: getAuthFromEmail(env),
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
          <h2 style="margin:0 0 12px">Free credits claimed</h2>
          <p style="margin:0 0 8px"><strong>${input.amount.toLocaleString()} credits</strong> were claimed by ${escapeHtml(input.claimedEmail)}.</p>
          <p style="margin:0;font-size:13px;color:#64748b">Claim ${escapeHtml(input.claimId)} at ${escapeHtml(input.claimedAt)}. Free-credit offers are now disarmed.</p>
        </div>
      `,
      subject: `MasterSelects: ${input.amount.toLocaleString()} free credits claimed`,
      text: `${input.amount} free credits were claimed by ${input.claimedEmail}. Claim ${input.claimId} at ${input.claimedAt}. Free-credit offers are now disarmed.`,
      to: [getCreditClaimNotifyEmail(env)],
    }),
  });
  const payload = (await parseJsonResponse<Record<string, unknown>>(response)) ?? {};

  if (!response.ok) {
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : typeof payload.error === 'string'
          ? payload.error
          : `Free credit claim notification failed with status ${response.status}`;
    throw new Error(message);
  }
}

export async function sendSupportNoteEmail(
  env: Env,
  input: {
    appVersion?: string;
    message: string;
    page?: string;
    senderEmail?: string;
  },
): Promise<void> {
  const metadata = [
    input.senderEmail ? `Signed-in user: ${input.senderEmail}` : 'Signed-in user: anonymous',
    input.appVersion ? `App version: ${input.appVersion}` : null,
    input.page ? `Page: ${input.page}` : null,
  ].filter((value): value is string => Boolean(value));
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getResendApiKey(env)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: getAuthFromEmail(env),
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
          <h2 style="margin:0 0 12px">New MasterSelects note</h2>
          <div style="margin:0 0 18px;padding:14px 16px;background:#f4f4f5;border-radius:10px;white-space:pre-wrap">${escapeHtml(input.message)}</div>
          <p style="margin:0;font-size:13px;color:#64748b">${metadata.map(escapeHtml).join('<br>')}</p>
        </div>
      `,
      reply_to: input.senderEmail,
      subject: 'MasterSelects: new note',
      text: `${input.message}\n\n${metadata.join('\n')}`,
      to: [getSupportNoteEmail(env)],
    }),
  });
  const payload = (await parseJsonResponse<Record<string, unknown>>(response)) ?? {};

  if (!response.ok) {
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : typeof payload.error === 'string'
          ? payload.error
          : `Support note email failed with status ${response.status}`;
    throw new Error(message);
  }
}
