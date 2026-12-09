import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../../functions/lib/env';
import { ReviewerAccessRevokedError } from '../../functions/lib/reviewerAccess';

const mocks = vi.hoisted(() => ({ loadUser: vi.fn(), guest: vi.fn() }));
vi.mock('../../functions/lib/auth', () => ({
  loadUserFromSession: mocks.loadUser,
  clearAuthCookies: async (headers: Headers) => { headers.append('Set-Cookie', '__ms_session=; Max-Age=0'); },
}));
vi.mock('../../functions/lib/guestAccess', () => ({ ensureGuestAccess: mocks.guest }));
import { onRequest } from '../../functions/_middleware';
import { onRequest as directCodexSocket } from '../../functions/api/direct-codex/ws';

function context(path: string): AppContext {
  return {
    data: {}, env: {}, params: {}, waitUntil: vi.fn(),
    request: new Request(`https://www.masterselects.com${path}`, { method: 'POST' }),
    next: vi.fn(async () => new Response('ordinary route')),
  } as unknown as AppContext;
}

describe('reviewer cloud isolation', () => {
  beforeEach(() => vi.clearAllMocks());
  it('blocks provider, kernel and unclassified APIs before executing their route', async () => {
    mocks.loadUser.mockResolvedValue({ id: 'review', email: 'review@example.test', reviewer: true });
    for (const path of ['/api/ai/chat', '/api/ai/video', '/api/kernel/normal/start', '/api/new-provider']) {
      const ctx = context(path);
      expect((await onRequest(ctx)).status).toBe(503);
      expect(ctx.next).not.toHaveBeenCalled();
    }
    expect(mocks.guest).not.toHaveBeenCalled();
  });
  it('does not turn a revoked review session into guest AI access', async () => {
    mocks.loadUser.mockRejectedValue(new ReviewerAccessRevokedError());
    const ctx = context('/api/ai/chat');
    const response = await onRequest(ctx);
    expect(response.status).toBe(403);
    expect(response.headers.get('Set-Cookie')).toContain('__ms_session=');
    expect(ctx.next).not.toHaveBeenCalled();
    expect(mocks.guest).not.toHaveBeenCalled();
  });
  it('only opens the review allowlist when distinct review providers are configured', async () => {
    mocks.loadUser.mockResolvedValue({ id: 'review', email: 'review@example.test', reviewer: true });
    for (const path of ['/api/me', '/api/billing/summary', '/api/ai/chat', '/api/kernel/normal/turns']) {
      const ctx = context(path);
      ctx.env.KIEAI_REVIEW_API_KEY = 'capped-review-key';
      ctx.env.KERNEL_ORIGIN = 'https://regular.example.test';
      ctx.env.KERNEL_REVIEW_ORIGIN = 'https://review.example.test';
      expect((await onRequest(ctx)).status).toBe(200);
      expect(ctx.next).toHaveBeenCalledOnce();
    }
    for (const path of ['/api/ai/video', '/api/kernel/preproduction/seedance', '/api/new-provider']) {
      const ctx = context(path);
      ctx.env.KIEAI_REVIEW_API_KEY = 'capped-review-key';
      ctx.env.KERNEL_REVIEW_ORIGIN = 'https://review.example.test';
      expect((await onRequest(ctx)).status).toBe(503);
      expect(ctx.next).not.toHaveBeenCalled();
    }
    const sharedOrigin = context('/api/ai/chat');
    sharedOrigin.env.KIEAI_REVIEW_API_KEY = 'capped-review-key';
    sharedOrigin.env.KERNEL_ORIGIN = 'https://same.example.test';
    sharedOrigin.env.KERNEL_REVIEW_ORIGIN = 'https://same.example.test';
    expect((await onRequest(sharedOrigin)).status).toBe(503);
  });
  it('preserves regular account behavior and review logout', async () => {
    mocks.loadUser.mockResolvedValue({ id: 'ordinary', email: 'ordinary@example.test' });
    const ordinary = context('/api/ai/chat');
    expect((await onRequest(ordinary)).status).toBe(200);
    expect(ordinary.next).toHaveBeenCalledOnce();
    mocks.loadUser.mockResolvedValue({ id: 'review', email: 'review@example.test', reviewer: true });
    const logout = context('/api/auth/logout');
    expect((await onRequest(logout)).status).toBe(200);
    expect(logout.next).toHaveBeenCalledOnce();
  });
});

describe('WebSocket upgrades through the middleware', () => {
  beforeEach(() => vi.clearAllMocks());
  const upgradeContext = (cookie?: string) => {
    const ctx = context('/api/direct-codex/ws');
    (ctx as { request: Request }).request = new Request('https://www.masterselects.com/api/direct-codex/ws', {
      headers: { Upgrade: 'websocket', Origin: 'https://www.masterselects.com', ...(cookie ? { Cookie: cookie } : {}) },
    });
    return ctx;
  };
  const switching = () => ({ status: 101, statusText: 'Switching Protocols', headers: new Headers(), body: null, webSocket: {} } as unknown as Response);

  it('mints no guest for an upgrade without a session: the Direct route answers 401 with a reason', async () => {
    mocks.loadUser.mockResolvedValue(null);
    mocks.guest.mockResolvedValue(null);
    const ctx = upgradeContext();
    ctx.next = vi.fn(() => directCodexSocket(ctx));
    const response = await onRequest(ctx);
    expect(mocks.guest).toHaveBeenCalledWith(ctx.env, ctx.request, { mint: false });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'authentication_required', message: expect.stringContaining('/api/me') });
  });

  it('passes the 101 of an upgrade with an existing guest cookie through unchanged', async () => {
    mocks.loadUser.mockResolvedValue(null);
    mocks.guest.mockResolvedValue({ user: { id: 'guest:1', email: null }, setCookie: null });
    const upgrade = switching();
    const ctx = upgradeContext('__ms_guest_access=signed');
    ctx.next = vi.fn(async () => upgrade);
    await expect(onRequest(ctx)).resolves.toBe(upgrade);
  });

  it('still never rebuilds a 101 (RangeError, Cloudflare 1101) if a cookie is pending, and logs the slip', async () => {
    mocks.loadUser.mockResolvedValue(null);
    mocks.guest.mockResolvedValue({ user: { id: 'guest:1', email: null }, setCookie: '__ms_guest_access=new; Path=/' });
    const upgrade = switching();
    const ctx = upgradeContext();
    ctx.next = vi.fn(async () => upgrade);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => new Response(null, { status: 101 })).toThrow(RangeError);
    await expect(onRequest(ctx)).resolves.toBe(upgrade);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('dropped'));
    error.mockRestore();
  });
});
