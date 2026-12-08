import { describe, expect, it } from 'vitest';
import { buildMagicLinkEmail } from '../../functions/lib/authProviders';

describe('sign-in email', () => {
  const callbackUrl = 'https://www.masterselects.com/api/auth/callback?state=s1&token=t1';
  const mail = buildMagicLinkEmail({ callbackUrl, email: 'a<b>@example.com', expiresAt: '2026-12-08T14:43:37.798Z' });
  const page = new DOMParser().parseFromString(mail.html, 'text/html');

  it('shows the address it links to, as one link to our own site', () => {
    expect([...page.querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual([callbackUrl]);
    expect(page.body.textContent).toContain(callbackUrl);
    expect(mail.text).toContain(callbackUrl);
  });

  it('is a complete page that says the same as its text part, with the account escaped', () => {
    expect(mail.html).toMatch(/^<!doctype html>/);
    for (const line of ['as a<b>@example.com.', 'expires on Dec 8, 2026, 2:43\u202fPM UTC', 'If this was not you', 'MasterSelects, www.masterselects.com.']) {
      const plain = line.replace('\u202f', ' ');
      expect(page.body.textContent!.replace(/\u202f/g, ' ')).toContain(plain);
      expect(mail.text.replace(/\u202f/g, ' ')).toContain(plain);
    }
    expect(page.querySelector('b')).toBeNull();
  });
});
