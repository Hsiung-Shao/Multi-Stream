// linkProvider／unlinkProvider：先向 /api/account/identity-ticket 領許可，拿不到就什麼都不動（只依介面規格撰寫）
// 只 mock 外部 I/O：getSupabase 假 client 與 fetch；每則測試重載模組
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSupabase } = vi.hoisted(() => ({ getSupabase: vi.fn() }));
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

const identities = [
    { id: 'i-tw', identity_id: 'i-tw', user_id: 'u1', provider: 'twitch', identity_data: { sub: '987' } },
    { id: 'i-gg', identity_id: 'i-gg', user_id: 'u1', provider: 'google', identity_data: { sub: '123' } },
];
const session = {
    access_token: 'tok-abc',
    user: { id: 'u1', email: 'jane@example.com', user_metadata: {}, app_metadata: { providers: ['twitch', 'google'] }, identities },
};

function makeClient() {
    return {
        auth: {
            getSession: vi.fn(async () => ({ data: { session }, error: null })),
            getUser: vi.fn(async () => ({ data: { user: session.user }, error: null })),
            refreshSession: vi.fn(async (): Promise<unknown> => ({ data: { session }, error: null })),
            getUserIdentities: vi.fn(async () => ({ data: { identities }, error: null })),
            linkIdentity: vi.fn(async (_a?: unknown) => ({ data: { provider: 'google', url: 'https://x' }, error: null })),
            unlinkIdentity: vi.fn(async (_a?: unknown) => ({ data: {}, error: null })),
            signOut: vi.fn(async () => ({ error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
    };
}

type Call = { url: string; method: string; body?: string; auth?: string };
let calls: Call[] = [];

const ticketRes = (res: Response) => async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);
    calls.push({ url, method: (init?.method || 'GET').toUpperCase(), body: typeof init?.body === 'string' ? init.body : undefined, auth: headers.get('Authorization') ?? undefined });
    if (url.includes('/api/account/identity-ticket')) return res.clone();
    if (url.includes('/api/twitch/chat-token')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    return new Response('{}', { status: 200 });
};

const setup = async (res: Response) => {
    const client = makeClient();
    getSupabase.mockResolvedValue(client);
    vi.stubGlobal('fetch', vi.fn(ticketRes(res)));
    vi.resetModules();
    const store = await import('../../../src/features/auth/authStore');
    store.useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['twitch', 'google'] } });
    return { client, store };
};

const MFA = () => new Response(JSON.stringify({ ok: false, error: 'mfa_required' }), { status: 403 });
const OK = () => new Response(JSON.stringify({ ok: true }), { status: 200 });
const ticketCalls = () => calls.filter(c => c.url.includes('/api/account/identity-ticket'));

beforeEach(() => {
    calls = [];
    getSupabase.mockReset();
    window.localStorage.clear();
    window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('綁定／解除前先領許可', () => {
    it('C1 綁定時許可回 403 mfa_required：丟 ticket_failed、變成登入未完成，linkIdentity 沒被呼叫', async () => {
        const { client, store } = await setup(MFA());
        client.auth.refreshSession.mockResolvedValue({ data: { session: null }, error: { message: 'offline' } });
        await expect(store.linkProvider('google')).rejects.toThrow('ticket_failed');
        expect(store.useAuthStore.getState().status).toBe('mfa');
        expect(client.auth.linkIdentity).not.toHaveBeenCalled();
    });

    it('C2 綁定時許可回 200：呼叫 linkIdentity 一次', async () => {
        const { client, store } = await setup(OK());
        await store.linkProvider('google');
        expect(client.auth.linkIdentity).toHaveBeenCalledTimes(1);
    });

    it('C2b 綁定時帶 session token POST 領許可，body 為 link／google', async () => {
        const { store } = await setup(OK());
        await store.linkProvider('google');
        expect(ticketCalls()).toHaveLength(1);
        expect(ticketCalls()[0].method).toBe('POST');
        expect(ticketCalls()[0].auth).toBe('Bearer tok-abc');
        expect(JSON.parse(ticketCalls()[0].body!)).toEqual({ action: 'link', provider: 'google' });
    });

    it('C3 解除 Twitch 時許可回 403 mfa_required：丟 ticket_failed、變成登入未完成，沒解除、沒對 chat-token 發 DELETE', async () => {
        const { client, store } = await setup(MFA());
        client.auth.refreshSession.mockResolvedValue({ data: { session: null }, error: { message: 'offline' } });
        await expect(store.unlinkProvider('twitch')).rejects.toThrow('ticket_failed');
        expect(store.useAuthStore.getState().status).toBe('mfa');
        expect(client.auth.unlinkIdentity).not.toHaveBeenCalled();
        expect(calls.filter(c => c.url.includes('/api/twitch/chat-token') && c.method === 'DELETE')).toHaveLength(0);
    });

    it('C4 解除 google 時許可回 200：呼叫 unlinkIdentity', async () => {
        const { client, store } = await setup(OK());
        await store.unlinkProvider('google');
        expect(client.auth.unlinkIdentity).toHaveBeenCalled();
    });

    it('C4b 解除時帶 session token POST 領許可，body 為 unlink／google', async () => {
        const { store } = await setup(OK());
        await store.unlinkProvider('google');
        expect(ticketCalls()).toHaveLength(1);
        expect(ticketCalls()[0].auth).toBe('Bearer tok-abc');
        expect(JSON.parse(ticketCalls()[0].body!)).toEqual({ action: 'unlink', provider: 'google' });
    });

    it('C5 許可回其他失敗（500）：丟 ticket_failed，linkIdentity 沒被呼叫', async () => {
        const { client, store } = await setup(new Response('{}', { status: 500 }));
        await expect(store.linkProvider('google')).rejects.toThrow('ticket_failed');
        expect(client.auth.linkIdentity).not.toHaveBeenCalled();
    });
});
