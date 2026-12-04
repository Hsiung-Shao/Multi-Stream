// 登入流程：輸入驗證碼前不算登入完成；登入頁的去與回。只 mock 外部 I/O（getSupabase 的假 client）
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSupabase } = vi.hoisted(() => ({ getSupabase: vi.fn() }));
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

const token = (aal: string) => `h.${btoa(JSON.stringify({ aal }))}.s`;
const session = (aal: string, factors: { status: string }[] = [{ status: 'verified' }]) => ({
    access_token: token(aal),
    user: { id: 'u1', user_metadata: { full_name: 'Jane' }, app_metadata: { providers: ['twitch'] }, factors },
});
type Cb = (event: string, s: unknown) => void;
function makeClient(initial: unknown) {
    return {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: initial }, error: null })),
            getUser: vi.fn(async (): Promise<unknown> => ({ data: { user: session('aal1').user }, error: null })),
            refreshSession: vi.fn(async () => ({ data: { session: session('aal1', []) }, error: null })),
            signOut: vi.fn(async (_a?: unknown) => ({ error: null })),
            onAuthStateChange: vi.fn((_cb: Cb) => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
    };
}
const load = async (initial: unknown) => {
    const client = makeClient(initial);
    getSupabase.mockResolvedValue(client);
    localStorage.setItem('sb-abcdef-auth-token', '{}');
    vi.resetModules();
    const store = await import('../../../src/features/auth/authStore');
    await store.initAuth();
    return { client, store, emit: client.auth.onAuthStateChange.mock.calls[0][0], state: () => store.useAuthStore.getState() };
};
const tick = () => new Promise(r => setTimeout(r, 20));
const kicks = (c: ReturnType<typeof makeClient>) => c.auth.signOut.mock.calls.filter(a => (a[0] as { scope?: string })?.scope === 'others').length;

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
});
afterEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.replaceState(null, '', '/'); });

describe('輸入驗證碼前不算登入完成', () => {
    it.each([
        ['有驗證器、還沒輸入', session('aal1'), 'mfa', null],
        ['有驗證器、已輸入', session('aal2'), 'authed', 'Jane'],
        ['沒有驗證器', session('aal1', []), 'authed', 'Jane'],
        ['驗證器還沒啟用完', session('aal1', [{ status: 'unverified' }]), 'authed', 'Jane'],
        ['權杖讀不懂就當還沒輸入', { ...session('aal2'), access_token: 'x' }, 'mfa', null],
    ])('%s', async (_n, s, status, name) => {
        const { state } = await load(s);
        expect(state().status).toBe(status);
        expect(state().user?.displayName ?? null).toBe(name);
    });

    it('一般請求拿不到權杖，兩步驟驗證自己的端點拿得到', async () => {
        const { store } = await load(session('aal1'));
        expect(await store.getAccessToken()).toBeNull();
        expect(await store.authHeaders()).toEqual({});
        expect(await store.getAccessToken(true)).toBe(token('aal1'));
    });

    it('公告請求：登入狀態還沒定時等它定了再帶權杖', async () => {
        const fetchMock = vi.fn(async (_u: string, _i?: RequestInit) => new Response('[]', { status: 500 }));
        vi.stubGlobal('fetch', fetchMock);
        const client = makeClient(session('aal2'));
        getSupabase.mockResolvedValue(client);
        localStorage.setItem('sb-abcdef-auth-token', '{}');
        vi.resetModules();
        const { initAuth } = await import('../../../src/features/auth/authStore');
        const { fetchActiveAnnouncements } = await import('../../../src/features/announcements/api');
        const p = fetchActiveAnnouncements();
        await tick();
        expect(fetchMock).not.toHaveBeenCalled();
        await initAuth();
        await p;
        vi.unstubAllGlobals();
        expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ Authorization: `Bearer ${token('aal2')}` });
    });

    it('只過第一關不踢其他裝置，輸入驗證碼後才踢一次', async () => {
        const { client, emit, state } = await load(null);
        sessionStorage.setItem('ms_oauth_fresh', '1');
        emit('SIGNED_IN', session('aal1'));
        await tick();
        expect(state().status).toBe('mfa');
        expect(kicks(client)).toBe(0);
        emit('MFA_CHALLENGE_VERIFIED', session('aal2'));
        await tick();
        expect(state().status).toBe('authed');
        expect(kicks(client)).toBe(1);
        emit('SIGNED_IN', session('aal2'));
        await tick();
        expect(kicks(client)).toBe(1);
    });

    it('取消登入：登出這台、旗標清掉，之後不會誤踢其他裝置', async () => {
        const { client, store, state } = await load(session('aal1'));
        sessionStorage.setItem('ms_oauth_fresh', '1');
        await store.signOut();
        expect(state().status).toBe('anon');
        expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
        expect(sessionStorage.getItem('ms_oauth_fresh')).toBeNull();
    });

    it('等驗證碼時別台停用了兩步驟驗證：換新 session 後算登入完成', async () => {
        const { client, store, state } = await load(session('aal1'));
        await store.checkSessionAlive();
        expect(state().status).toBe('mfa');
        client.auth.getUser.mockResolvedValue({ data: { user: { id: 'u1', factors: [] } }, error: null });
        await store.checkSessionAlive();
        expect(state().status).toBe('authed');
    });

    it('不經驗證碼完成登入（備援碼、別台停用）也踢其他裝置一次', async () => {
        const { client, store, state } = await load(session('aal1'));
        sessionStorage.setItem('ms_oauth_fresh', '1');
        await store.refreshAuth();
        expect(state().status).toBe('authed');
        expect(kicks(client)).toBe(1);
    });

    it('已登出時收到「要驗證碼」的遲來回應：維持登出', async () => {
        const { store, state } = await load(session('aal1'));
        await store.signOut();
        await store.requireMfa();
        expect(state().status).toBe('anon');
    });

    it('等驗證碼時這次登入已失效：登出', async () => {
        const { client, store, state } = await load(session('aal1'));
        client.auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 403 } });
        await store.checkSessionAlive();
        expect(state()).toMatchObject({ status: 'anon', kicked: true });
    });
});

describe('登入頁的去與回', () => {
    const loadReturn = async () => {
        vi.resetModules();
        const { goToLogin, leaveLogin } = await import('../../../src/features/auth/loginReturn');
        const { useUIStore } = await import('../../../src/store/useUIStore');
        return { goToLogin, leaveLogin, ui: () => useUIStore.getState() };
    };
    const here = () => location.pathname + location.search + location.hash;

    it('記下原本的網址（含參數與段落）、關掉收藏視窗，完成後回到同一處', async () => {
        window.history.replaceState(null, '', '/zh-TW/songs?v=abc#x');
        const { goToLogin, leaveLogin, ui } = await loadReturn();
        ui().openModal('favorites', 'global_settings');
        goToLogin();
        expect(ui().page).toBe('login');
        expect(ui().modals.favorites).toBe(false);
        window.history.replaceState(null, '', '/zh-TW/login');
        goToLogin();
        leaveLogin();
        expect(ui().page).toBe('songs');
        expect(here()).toBe('/zh-TW/songs?v=abc#x');
        leaveLogin();
        expect(ui().page).toBe('settings');
    });

    it('沒有回程時換掉 /login 這筆歷史、不新增（否則登入後按上一頁會卡住），語言前綴保留', async () => {
        window.history.replaceState(null, '', '/zh-TW/login');
        const { leaveLogin } = await loadReturn();
        const before = history.length;
        leaveLogin();
        expect(here()).toBe('/zh-TW/settings');
        expect(history.length).toBe(before);
    });

    it.each(['https://evil.example/canvas', '//evil.example/canvas', '/login', '/zh-TW/login', '/no-such-page', 'javascript:alert(1)', 'http://'])('不合法的回程 %s 一律回設定頁', async saved => {
        const { leaveLogin, ui } = await loadReturn();
        sessionStorage.setItem('ms_login_return', saved);
        leaveLogin();
        expect(ui().page).toBe('settings');
        expect(here()).toBe('/settings');
    });
});
