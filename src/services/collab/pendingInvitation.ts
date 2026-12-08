import { readInvitation } from './roomSocket';

const KEY = 'ms.collab.invitation', KEEP_MS = 60 * 60 * 1000;

/** Keeps an invitation in this browser while the person signs in. The link from the sign-in mail opens another tab. */
export function keepInvitation(link: string): void {
  try { localStorage.setItem(KEY, JSON.stringify({ link, until: Date.now() + KEEP_MS })); } catch { /* the link has to be opened again */ }
}
export function forgetInvitation(): void { try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } }
export function keptInvitation(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { link: string; until: number } | null;
    if (!kept) return null;
    if (kept.until > Date.now() && readInvitation(kept.link)) return kept.link;
  } catch { /* unreadable counts as none */ }
  forgetInvitation(); return null;
}
