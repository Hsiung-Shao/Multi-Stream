// deleteAccount：刪除帳號遇到兩步驟驗證要求時變成登入未完成（只依介面規格撰寫）
// 只 mock 外部 I/O：getSupabase 假 client 與 fetch；每則測試重載模組
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSupabase } = vi.hoisted(() => ({ getSupabase: vi.fn() }));
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

const session = {
    access_token: 'tok',
    user: { id: 'u1', email: 'jane@example.com', user_metadata: {}, app_metadata: { providers: ['twitch'] } },
};

function makeClient() {
    return {
        auth: {
            getSession: vi.fn(async () => ({ data: { session }, error: null })),
            getUser: vi.fn(async () => ({ data: { user: session.user }, error: null })),
            signOut: vi.fn(async (_args?: unknown) => ({ error: null })),
            onAuthStateChange: vi.fn((_cb: unknown) => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
    };
}

const run = async (res: Response) => {
    const client = makeClient();
    getSupabase.mockResolvedValue(client);
    vi.stubGlobal('fetch', vi.fn(async () => res));
    vi.resetModules();
    const { deleteAccount, useAuthStore } = await import('../../../src/features/auth/authStore');
    useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['twitch'] } });
    const result = await deleteAccount();
    return { client, result, status: useAuthStore.getState().status };
};

beforeEach(() => {
    getSupabase.mockReset();
    window.localStorage.clear();
    window.sessionStorage.clear();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('deleteAccount 兩步驟驗證', () => {
    it('D1 伺服器要求兩步驟驗證時回 false、變成登入未完成、不登出', async () => {
        const { client, result, status } = await run(
            new Response(JSON.stringify({ ok: false, error: 'mfa_required' }), { status: 403 }),
        );
        expect(result).toBe(false);
        expect(status).toBe('mfa');
        expect(client.auth.signOut).not.toHaveBeenCalled();
    });

    it('D2 一般失敗（502）仍回 false', async () => {
        const { result } = await run(new Response('{}', { status: 502 }));
        expect(result).toBe(false);
    });

    it('D3 刪除成功回 true 並登出', async () => {
        const { client, result } = await run(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        expect(result).toBe(true);
        expect(client.auth.signOut).toHaveBeenCalled();
    });
});
