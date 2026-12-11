// 帳號的 GA4 事件（openspec/specs/analytics-events）：登入、註冊、登入失敗、登出、綁定、解除、刪除帳號、login_state。
// 只 mock 外部 I/O（getSupabase 的假 client、fetch）與事件出口（utils/analytics）；每則測試重載模組，等同重新開頁。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSupabase, track, setUserProperties } = vi.hoisted(() => ({
    getSupabase: vi.fn(),
    track: {
        login: vi.fn(), signUp: vi.fn(), loginError: vi.fn(), logout: vi.fn(),
        accountLink: vi.fn(), accountLinkError: vi.fn(), accountUnlink: vi.fn(), accountDelete: vi.fn(),
    },
    setUserProperties: vi.fn(),
}));
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));
vi.mock('../../../src/utils/analytics', () => ({ track, setUserProperties }));

const STORED_KEY = 'sb-abcdef-auth-token';
const token = (aal: string) => `h.${btoa(JSON.stringify({ aal }))}.s`;
type Over = { providers?: string[]; aal?: string; factors?: { status: string }[]; createdAt?: string; lastSignInAt?: string };
const session = ({ providers = ['twitch'], aal = 'aal1', factors = [], createdAt = '2026-01-01T00:00:00Z', lastSignInAt = '2026-12-08T10:00:00Z' }: Over = {}) => ({
    access_token: token(aal),
    user: {
        id: 'u1', email: 'jane@example.com', user_metadata: { full_name: 'Jane' }, app_metadata: { providers },
        factors, created_at: createdAt, last_sign_in_at: lastSignInAt,
    },
});
type Cb = (event: string, s: unknown) => void;
function makeClient(initial: unknown) {
    return {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: initial }, error: null })),
            getUser: vi.fn(async (): Promise<unknown> => ({ data: { user: (initial as { user?: unknown } | null)?.user ?? null }, error: null })),
            refreshSession: vi.fn(async () => ({ data: { session: initial }, error: null })),
            signInWithOAuth: vi.fn(async (_a: unknown) => ({ data: {}, error: null })),
            linkIdentity: vi.fn(async (_a: unknown) => ({ data: {}, error: null })),
            getUserIdentities: vi.fn(async () => ({ data: { identities: [{ provider: 'twitch', identity_id: 'i1' }, { provider: 'google', identity_id: 'i2' }] }, error: null })),
            unlinkIdentity: vi.fn(async (_a: unknown) => ({ data: {}, error: null })),
            signOut: vi.fn(async (_a?: unknown) => ({ error: null })),
            onAuthStateChange: vi.fn((_cb: Cb) => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
    };
}

/** 開頁：重載模組並跑 initAuth。stored＝localStorage 裡有沒有之前的登入 */
const openPage = async (initial: unknown, { stored = true, url = '/' } = {}) => {
    const client = makeClient(initial);
    getSupabase.mockResolvedValue(client);
    if (stored) localStorage.setItem(STORED_KEY, '{}');
    window.history.replaceState(null, '', url);
    vi.resetModules();
    const store = await import('../../../src/features/auth/authStore');
    await store.initAuth();
    const emit: Cb = (event, s) => client.auth.onAuthStateChange.mock.calls[0][0](event, s);
    return { client, store, emit };
};
const tick = () => new Promise(r => setTimeout(r, 20));
const stubFetch = (status: number, body: unknown = { ok: status < 400 }) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

/** 按下登入（或綁定）後跳到平台，再回到網站：sessionStorage 留著，其餘重來 */
const comeBackFromProvider = async (returned: unknown, url = '/?code=abc') => {
    const page = await openPage(returned, { url });
    page.emit('SIGNED_IN', returned);
    await tick();
    return page;
};

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
});
afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
});

describe('登入完成送 login', () => {
    it('從平台登入回來送一次 login，帶登入方式；之後切回分頁 SDK 重發 SIGNED_IN 不再送', async () => {
        const { store } = await openPage(null, { stored: false });
        await store.signIn('twitch');
        const { emit } = await comeBackFromProvider(session());
        expect(track.login.mock.calls).toEqual([['twitch']]);
        expect(track.signUp).not.toHaveBeenCalled();
        emit('SIGNED_IN', session());
        await tick();
        expect(track.login).toHaveBeenCalledTimes(1);
    });

    it('帳號是這次才建立的：先送 sign_up 再送 login', async () => {
        const { store } = await openPage(null, { stored: false });
        await store.signIn('google');
        await comeBackFromProvider(session({ providers: ['google'], createdAt: '2026-12-08T10:00:00Z', lastSignInAt: '2026-12-08T10:00:04Z' }));
        expect(track.signUp.mock.calls).toEqual([['google']]);
        expect(track.login.mock.calls).toEqual([['google']]);
        expect(track.signUp.mock.invocationCallOrder[0]).toBeLessThan(track.login.mock.invocationCallOrder[0]);
    });

    it('已登入的人重新整理：還原 session 的 SIGNED_IN 不送', async () => {
        const { emit } = await openPage(session());
        emit('SIGNED_IN', session());
        await tick();
        expect(track.login).not.toHaveBeenCalled();
        expect(track.signUp).not.toHaveBeenCalled();
    });

    it('開了兩步驟驗證：輸入驗證碼後才送', async () => {
        const { store } = await openPage(null, { stored: false });
        await store.signIn('discord');
        const pending = session({ providers: ['discord'], factors: [{ status: 'verified' }] });
        const { emit } = await comeBackFromProvider(pending);
        expect(track.login).not.toHaveBeenCalled();
        emit('MFA_CHALLENGE_VERIFIED', { ...pending, access_token: token('aal2') });
        await tick();
        expect(track.login.mock.calls).toEqual([['discord']]);
    });

    it('旗標是舊格式（部署當下正在跳轉的登入）時 method 是 unknown', async () => {
        sessionStorage.setItem('ms_oauth_fresh', '1');
        await comeBackFromProvider(session());
        expect(track.login.mock.calls).toEqual([['unknown']]);
    });

    it('等驗證碼時重新整理，輸入驗證碼後仍然送', async () => {
        const { store } = await openPage(null, { stored: false });
        await store.signIn('discord');
        const pending = session({ providers: ['discord'], factors: [{ status: 'verified' }] });
        await comeBackFromProvider(pending);
        const { emit } = await openPage(pending);
        emit('MFA_CHALLENGE_VERIFIED', { ...pending, access_token: token('aal2') });
        await tick();
        expect(track.login.mock.calls).toEqual([['discord']]);
    });

    it('按了登入又在平台按上一頁，之後這個分頁還原別處完成的登入：不送', async () => {
        const { store } = await openPage(null, { stored: false });
        await store.signIn('twitch');
        const { emit } = await openPage(session());
        emit('SIGNED_IN', session());
        await tick();
        expect(track.login).not.toHaveBeenCalled();
    });

    it('已登入的人重新授權 Twitch（匯入追蹤清單要多一個權限）回來：本來就登入著，不送', async () => {
        const { store } = await openPage(session());
        await store.signIn('twitch');
        await comeBackFromProvider(session());
        expect(track.login).not.toHaveBeenCalled();
        expect(track.signUp).not.toHaveBeenCalled();
    });
});

describe('登入失敗送 login_error', () => {
    const fail = async (query: string) => {
        const { store } = await openPage(null, { stored: false });
        await store.signIn('google');
        await openPage(null, { stored: false, url: `/?${query}` });
    };

    it('平台回報錯誤：reason 是顯示給使用者的錯誤碼', async () => {
        await fail('error=server_error&error_code=unexpected_failure&error_description=Database+error');
        expect(track.loginError.mock.calls).toEqual([['unexpected_failure']]);
        expect(track.login).not.toHaveBeenCalled();
    });

    it('平台那端換權杖失敗歸成 external_failure', async () => {
        await fail('error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code');
        expect(track.loginError.mock.calls).toEqual([['external_failure']]);
    });

    it('使用者自己按取消不算', async () => {
        await fail('error=access_denied&error_description=user+denied');
        expect(track.loginError).not.toHaveBeenCalled();
    });
});

describe('登出送 logout', () => {
    it('自己按登出：reason 是 user', async () => {
        const { store } = await openPage(session());
        await store.signOut();
        expect(track.logout.mock.calls).toEqual([['user']]);
    });

    it('還在等驗證碼就取消：不算登出', async () => {
        const { store } = await openPage(session({ factors: [{ status: 'verified' }] }));
        expect(store.useAuthStore.getState().status).toBe('mfa');
        await store.signOut();
        expect(track.logout).not.toHaveBeenCalled();
    });

    it('登出按鈕連點：只送一次', async () => {
        const { store } = await openPage(session());
        await Promise.all([store.signOut(), store.signOut()]);
        expect(track.logout.mock.calls).toEqual([['user']]);
    });

    it('被其他裝置踢掉：reason 是 kicked', async () => {
        const { store, client } = await openPage(session());
        // 伺服器回 session_not_found 時 fetch 那層記下的紀錄（這裡的 SDK 是假的，沒有經過那一層）
        const { noteKicked, sessionIdOf } = await import('../../../src/lib/sessionEnd');
        noteKicked(sessionIdOf(session())!);
        client.auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 403, code: 'session_not_found' } });
        await store.checkSessionAlive();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
        expect(store.useAuthStore.getState().kicked).toBe(true);
    });

    it('伺服器不認這個登入但沒說它不存在（例如權杖無效）：reason 是 expired，不顯示被踢提示', async () => {
        const { store, client } = await openPage(session());
        client.auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 401, code: 'bad_jwt' } });
        await store.checkSessionAlive();
        expect(track.logout.mock.calls).toEqual([['expired']]);
        expect(store.useAuthStore.getState().kicked).toBeFalsy();
    });
});

describe('刪除帳號', () => {
    it('成功：送 account_delete，登出的 reason 是 account_deleted', async () => {
        const { store } = await openPage(session());
        stubFetch(200);
        expect(await store.deleteAccount()).toBe(true);
        expect(track.accountDelete).toHaveBeenCalledTimes(1);
        expect(track.logout.mock.calls).toEqual([['account_deleted']]);
    });

    it('失敗：什麼都不送', async () => {
        const { store } = await openPage(session());
        stubFetch(500);
        expect(await store.deleteAccount()).toBe(false);
        expect(track.accountDelete).not.toHaveBeenCalled();
        expect(track.logout).not.toHaveBeenCalled();
    });
});

describe('綁定與解除登入方式', () => {
    it('綁定成功回來送 account_link，不當成登入', async () => {
        const { store } = await openPage(session());
        stubFetch(200);
        await store.linkProvider('discord');
        await comeBackFromProvider(session({ providers: ['twitch', 'discord'] }));
        expect(track.accountLink.mock.calls).toEqual([['discord']]);
        expect(track.login).not.toHaveBeenCalled();
    });

    it('綁定失敗回來送 account_link_error，不送 account_link', async () => {
        const { store } = await openPage(session());
        stubFetch(200);
        await store.linkProvider('discord');
        await comeBackFromProvider(session(), '/?error=server_error&error_code=identity_already_exists');
        expect(track.accountLinkError.mock.calls).toEqual([['identity_already_exists']]);
        expect(track.accountLink).not.toHaveBeenCalled();
    });

    it('綁定時在平台按取消：和登入一樣不算失敗（畫面照舊顯示沒綁成）', async () => {
        const { store } = await openPage(session());
        stubFetch(200);
        await store.linkProvider('discord');
        const back = await comeBackFromProvider(session(), '/?error=access_denied&error_description=The+user+denied+your+request');
        expect(track.accountLinkError).not.toHaveBeenCalled();
        expect(back.store.useAuthStore.getState().linkError).toBe('access_denied');
    });

    it('按了綁定又在平台按上一頁回來：帳號上沒有多這個平台，不送 account_link', async () => {
        const { store } = await openPage(session());
        stubFetch(200);
        await store.linkProvider('discord');
        const { emit } = await openPage(session());
        emit('SIGNED_IN', session());
        await tick();
        expect(track.accountLink).not.toHaveBeenCalled();
    });

    it('解除成功送 account_unlink', async () => {
        const { store } = await openPage(session({ providers: ['twitch', 'google'] }));
        stubFetch(200);
        await store.unlinkProvider('google');
        expect(track.accountUnlink.mock.calls).toEqual([['google']]);
    });

    it('拿到許可但 Supabase 解除失敗：不送', async () => {
        const { store, client } = await openPage(session({ providers: ['twitch', 'google'] }));
        stubFetch(200);
        client.auth.unlinkIdentity.mockResolvedValue({ data: {}, error: new Error('unlink failed') as never });
        await expect(store.unlinkProvider('google')).rejects.toThrow();
        expect(track.accountUnlink).not.toHaveBeenCalled();
    });

    it('解除被伺服器拒絕：不送', async () => {
        const { store } = await openPage(session({ providers: ['twitch', 'google'] }));
        stubFetch(403, { ok: false, error: 'forbidden' });
        await expect(store.unlinkProvider('google')).rejects.toThrow();
        expect(track.accountUnlink).not.toHaveBeenCalled();
    });
});

describe('使用者屬性 login_state', () => {
    const states = () => setUserProperties.mock.calls.map(c => (c[0] as { login_state: string }).login_state);

    it('未登入的訪客是 anon', async () => {
        await openPage(null, { stored: false });
        expect(states()).toEqual(['anon']);
    });

    it('已登入是 signed_in，登出後變 anon', async () => {
        const { store } = await openPage(session());
        expect(states()).toEqual(['signed_in']);
        await store.signOut();
        expect(states()).toEqual(['signed_in', 'anon']);
    });

    it('登入狀態沒變（SDK 重發 SIGNED_IN、換新權杖）不重設', async () => {
        const { emit } = await openPage(session());
        emit('SIGNED_IN', session());
        emit('TOKEN_REFRESHED', session());
        await tick();
        expect(states()).toEqual(['signed_in']);
    });

    it('還在等驗證碼算 anon', async () => {
        await openPage(session({ factors: [{ status: 'verified' }] }));
        expect(states()).toEqual(['anon']);
    });
});
