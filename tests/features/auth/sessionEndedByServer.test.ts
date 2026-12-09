// 伺服器那端結束登入（被其他裝置的新登入踢掉、session 過期）時，這個分頁要顯示對的提示、送一次 logout。
// 用真的 Supabase SDK：只有網路（fetch）與事件出口（utils/analytics）是假的。
// 每個「分頁」是一份重新載入的模組，共用同一個 localStorage 與 BroadcastChannel，等同一個瀏覽器的多個分頁。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { track, setUserProperties } = vi.hoisted(() => ({
    track: {
        login: vi.fn(), signUp: vi.fn(), loginError: vi.fn(), logout: vi.fn(),
        accountLink: vi.fn(), accountLinkError: vi.fn(), accountUnlink: vi.fn(), accountDelete: vi.fn(),
    },
    setUserProperties: vi.fn(),
}));
vi.mock('../../../src/utils/analytics', () => ({ track, setUserProperties }));

// 每則測試用自己的 Supabase 專案：上一則測試的分頁還在背景重試的請求打不到這一則的假後端，localStorage 的鍵與 BroadcastChannel 也不相通
let projectNo = 0;
let supabaseUrl = '';
let storedKey = '';
const HOUR_MS = 3_600_000;

const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'x-supabase-api-version': '2024-01-01' } });
const authError = (status: number, code: string) => () => json(status, { code, message: code });

/** 假的 Supabase Auth：每個端點回什麼由測試決定。沒指定的端點是「這個 session 還在」 */
type Backend = { refresh: () => Response | Promise<Response>; user: () => Response | Promise<Response> };
const user = {
    id: 'u1', aud: 'authenticated', email: 'jane@example.com', user_metadata: { full_name: 'Jane' },
    app_metadata: { providers: ['twitch'] }, factors: [] as { status: string }[],
    created_at: '2026-01-01T00:00:00Z', last_sign_in_at: '2026-12-08T10:00:00Z',
};
const jwt = (claims: Record<string, unknown>) => `h.${btoa(JSON.stringify(claims))}.s`;
const makeSession = ({ expiresInSec = 3600, sessionId = 'session-1', aal = 'aal1', factors = [] as { status: string }[] } = {}) => {
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSec;
    return {
        access_token: jwt({ sub: user.id, exp: expiresAt, aal, session_id: sessionId }),
        token_type: 'bearer', expires_in: expiresInSec, expires_at: expiresAt, refresh_token: `refresh-${sessionId}`,
        user: { ...user, factors },
    };
};
const alive: Backend = { refresh: () => json(200, makeSession()), user: () => json(200, user) };
/** 其他裝置的新登入把這個 session 刪掉之後，伺服器的回應 */
const kickedBackend: Backend = { refresh: authError(400, 'refresh_token_not_found'), user: authError(403, 'session_not_found') };

let backend: Backend;
let requests: string[];
const stubNetwork = () => vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/api/supabase-config')) return json(200, { url: supabaseUrl, anonKey: 'anon' });
    if (!url.startsWith('https://project')) return json(200, { ok: true }); // 本站的 /api
    if (!url.startsWith(supabaseUrl)) throw new TypeError('Failed to fetch');
    requests.push(`${init?.method ?? 'GET'} ${url.replace(supabaseUrl, '')}`);
    if (url.includes('/auth/v1/token')) return backend.refresh();
    if (url.includes('/auth/v1/user')) return backend.user();
    if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 });
    return json(404, {});
}));

const storeSession = (session = makeSession()) => localStorage.setItem(storedKey, JSON.stringify(session));
type Tab = typeof import('../../../src/features/auth/authStore');
/** 測試結束時把開過的分頁關掉：否則上一則測試的分頁還在聽 visibilitychange、還在跟這一則的分頁互通 */
const closers: (() => Promise<void>)[] = [];
/** 開一個分頁（重新載入模組）並等登入狀態定下來 */
const openTab = async (): Promise<Tab> => {
    vi.resetModules();
    const listeners: Parameters<Document['addEventListener']>[] = [];
    const add = document.addEventListener.bind(document);
    const spy = vi.spyOn(document, 'addEventListener').mockImplementation((...args: Parameters<Document['addEventListener']>) => { listeners.push(args); add(...args); });
    const tab = await import('../../../src/features/auth/authStore');
    const { getSupabase } = await import('../../../src/lib/supabase');
    await tab.initAuth();
    spy.mockRestore();
    closers.push(async () => {
        listeners.forEach(args => document.removeEventListener(...(args as Parameters<Document['removeEventListener']>)));
        await (await getSupabase())?.auth.dispose();
    });
    return tab;
};
const state = (tab: Tab) => tab.useAuthStore.getState();
const settle = (ms = 80) => new Promise(r => setTimeout(r, ms));

/** 時間往後跳（SDK 與網站都用 Date.now 判斷權杖過期） */
const realNow = Date.now.bind(Date);
let clockOffset = 0;
const passTime = (ms: number) => { clockOffset += ms; };
/** 使用者切回這個瀏覽器視窗：同一個 document 上的每個分頁都會收到 */
const comeBackToTab = () => document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
    projectNo += 1;
    supabaseUrl = `https://project${projectNo}.supabase.co`;
    storedKey = `sb-project${projectNo}-auth-token`;
    clockOffset = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffset);
    backend = alive;
    requests = [];
    stubNetwork();
});
afterEach(async () => {
    await Promise.all(closers.splice(0).map(close => close()));
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
});

describe('被其他裝置的新登入踢掉：SDK 自己清掉登入的三種情況', () => {
    it('重新整理（或隔天再開）時權杖已經過期：顯示被踢提示，送一次 logout {kicked}', async () => {
        storeSession(makeSession({ expiresInSec: -60 }));
        backend = kickedBackend;

        const tab = await openTab();

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });

    it('分頁放到權杖過期才切回來：顯示被踢提示，送一次 logout {kicked}', async () => {
        storeSession();
        const tab = await openTab();
        expect(state(tab).status).toBe('authed');

        backend = kickedBackend;
        passTime(2 * HOUR_MS);
        comeBackToTab();

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });

    it('分頁一直開在前景，等到自動續期被拒：顯示被踢提示，送一次 logout {kicked}', async () => {
        vi.restoreAllMocks(); // 這一則用假的時鐘推進 SDK 每 30 秒一次的續期檢查
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
        storeSession();
        const tab = await openTab();
        expect(state(tab).status).toBe('authed');

        backend = kickedBackend;
        for (let i = 0; i < 125 && state(tab).status === 'authed'; i++) {
            await vi.advanceTimersByTimeAsync(30_000);
            await settle(5);
        }

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });

    it('伺服器用舊格式回錯誤（code 是數字、錯誤碼在 error_code）：一樣認得出被踢', async () => {
        storeSession(makeSession({ expiresInSec: -60 }));
        const legacy = () => new Response(JSON.stringify({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
        backend = { ...kickedBackend, refresh: legacy };

        const tab = await openTab();

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });

    it('重新整理時權杖還沒過期：一樣查得到被踢，顯示提示，送一次 logout {kicked}', async () => {
        storeSession();
        backend = kickedBackend;

        const tab = await openTab();

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });

    it('分頁沒關、權杖還沒過期、切回分頁（原本就偵測得到的情況）：logout {kicked} 仍然只送一次', async () => {
        storeSession();
        const tab = await openTab();
        await settle();

        backend = kickedBackend;
        passTime(2 * 60_000);
        comeBackToTab();

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });
});

describe('不是被踢的登出不能誤判', () => {
    it('同一個瀏覽器的另一個分頁按登出：這個分頁跟著登出，不顯示被踢提示，logout 只有按的那個分頁送的一次', async () => {
        storeSession();
        const tabA = await openTab();
        const tabB = await openTab();
        expect(state(tabB).status).toBe('authed');

        await tabA.signOut();

        await vi.waitFor(() => expect(state(tabB).status).toBe('anon'));
        await settle();
        expect(state(tabB).kicked).toBeFalsy();
        expect(state(tabA).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['user']]);
    });

    it('另一個分頁刪除帳號：這個分頁不顯示被踢提示，logout 只有一次 account_deleted', async () => {
        storeSession();
        const tabA = await openTab();
        const tabB = await openTab();

        expect(await tabA.deleteAccount()).toBe(true);

        await vi.waitFor(() => expect(state(tabB).status).toBe('anon'));
        await settle();
        expect(state(tabB).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['account_deleted']]);
    });

    it('自己按登出：不顯示被踢提示，logout 只送一次 user', async () => {
        storeSession();
        const tab = await openTab();

        await tab.signOut();
        await settle();

        expect(state(tab)).toMatchObject({ status: 'anon', user: null });
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['user']]);
    });

    it('session 是過期（伺服器回 session_expired）不是被踢：不顯示被踢提示，logout 的 reason 是 expired', async () => {
        storeSession(makeSession({ expiresInSec: -60 }));
        backend = { ...kickedBackend, refresh: authError(400, 'session_expired') };

        const tab = await openTab();

        await vi.waitFor(() => expect(state(tab).status).toBe('anon'));
        await settle();
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['expired']]);
    });

    it('連不上伺服器（網路斷線）：不登出、不送 logout', async () => {
        storeSession();
        const tab = await openTab();
        await settle();

        const offline = async (): Promise<Response> => { throw new TypeError('Failed to fetch'); };
        backend = { refresh: offline, user: offline };
        passTime(2 * HOUR_MS);
        comeBackToTab();
        await settle(300);

        expect(localStorage.getItem(storedKey)).not.toBeNull();
        expect(state(tab).status).toBe('authed');
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout).not.toHaveBeenCalled();
    });

    it('續期已經被拒、權杖還有效的那段時間自己按登出：算自己登出，不顯示被踢提示', async () => {
        vi.restoreAllMocks();
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
        storeSession(makeSession({ expiresInSec: 600 }));
        const tab = await openTab();
        await settle();

        backend = kickedBackend;
        for (let i = 0; i < 18; i++) {
            await vi.advanceTimersByTimeAsync(30_000);
            await settle(5);
        }
        expect(requests.some(r => r.includes('grant_type=refresh_token'))).toBe(true);
        expect(state(tab).status).toBe('authed');

        await tab.signOut();
        await settle();

        expect(state(tab)).toMatchObject({ status: 'anon', user: null });
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['user']]);
    });

    it('還在等兩步驟驗證碼的登入被踢掉：顯示被踢提示，但不算登出、不送 logout', async () => {
        storeSession(makeSession({ expiresInSec: -60, factors: [{ status: 'verified' }] }));
        backend = kickedBackend;

        const tab = await openTab();

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', kicked: true }));
        await settle();
        expect(track.logout).not.toHaveBeenCalled();
    });
});

describe('多個分頁同時被踢', () => {
    it('兩個分頁同時發現被踢：兩個都顯示提示，logout {kicked} 合起來只送一次', async () => {
        storeSession();
        const tabA = await openTab();
        const tabB = await openTab();

        backend = kickedBackend;
        passTime(2 * HOUR_MS);
        comeBackToTab();

        await vi.waitFor(() => {
            expect(state(tabA)).toMatchObject({ status: 'anon', kicked: true });
            expect(state(tabB)).toMatchObject({ status: 'anon', kicked: true });
        });
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });

    it('兩個分頁都開著等到自動續期被拒：兩個都顯示提示，logout {kicked} 合起來只送一次', async () => {
        vi.restoreAllMocks();
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
        storeSession();
        const tabA = await openTab();
        const tabB = await openTab();

        backend = kickedBackend;
        for (let i = 0; i < 125 && state(tabA).status === 'authed'; i++) {
            await vi.advanceTimersByTimeAsync(30_000);
            await settle(5);
        }

        await vi.waitFor(() => {
            expect(state(tabA)).toMatchObject({ status: 'anon', kicked: true });
            expect(state(tabB)).toMatchObject({ status: 'anon', kicked: true });
        });
        await settle();
        expect(track.logout.mock.calls).toEqual([['kicked']]);
    });
});

describe('切回分頁時查到登入不能用了，但伺服器沒說它不存在：不是被踢', () => {
    const MIN_MS = 60_000;
    const openSignedIn = async () => {
        storeSession();
        const tab = await openTab();
        await settle();
        return tab;
    };
    const returnAfter = (ms: number) => { passTime(ms); comeBackToTab(); };

    it.each([
        ['401 bad_jwt（權杖無效）', authError(401, 'bad_jwt')],
        ['403 user_banned（帳號停用）', authError(403, 'user_banned')],
    ])('伺服器回 %s：登出、沒有被踢提示，logout {expired}', async (_name, userResponse) => {
        const tab = await openSignedIn();
        backend = { refresh: authError(400, 'session_expired'), user: userResponse };

        returnAfter(2 * MIN_MS);

        await vi.waitFor(() => expect(state(tab).status).toBe('anon'));
        await settle();
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['expired']]);
    });

    it('本機的登入資料被清掉（沒有 SIGNED_OUT）：登出、沒有被踢提示，logout {expired}', async () => {
        const tab = await openSignedIn();
        localStorage.removeItem(storedKey);

        returnAfter(2 * MIN_MS);

        await vi.waitFor(() => expect(state(tab).status).toBe('anon'));
        await settle();
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['expired']]);
    });

    it('另一個分頁已經按登出、這個分頁還沒處理到廣播就被切回來：沒有被踢提示，不再送 logout', async () => {
        const tab = await openSignedIn();
        // 另一個分頁登出後留下的樣子：登入資料沒了，紀錄寫著 user、已回報。背景分頁的計時器會被瀏覽器延後，廣播可能還排著沒處理
        localStorage.removeItem(storedKey);
        localStorage.setItem('ms_session_end', JSON.stringify({ sid: 'session-1', reason: 'user', reported: true }));

        returnAfter(2 * MIN_MS);

        await vi.waitFor(() => expect(state(tab).status).toBe('anon'));
        await settle();
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout).not.toHaveBeenCalled();
    });
});

describe('被踢的提示不留到下一次登入之後', () => {
    it('被踢的分頁跟著別的分頁的新登入變成已登入，之後自己登出：沒有被踢提示', async () => {
        storeSession();
        const tabA = await openTab();
        await settle();
        backend = kickedBackend;
        passTime(2 * HOUR_MS);
        comeBackToTab();
        await vi.waitFor(() => expect(state(tabA)).toMatchObject({ status: 'anon', kicked: true }));
        await settle(300);

        backend = alive;
        storeSession(makeSession({ sessionId: 'session-2' }));
        const tabB = await openTab();
        expect(state(tabB).status).toBe('authed');
        await vi.waitFor(() => expect(state(tabA).status).toBe('authed'));
        expect(state(tabA).kicked).toBeFalsy();

        await tabA.signOut();
        await settle(300);
        expect(state(tabA).status).toBe('anon');
        expect(state(tabA).kicked).toBeFalsy();
        expect(track.logout.mock.calls).toEqual([['kicked'], ['user']]);
    });
});

describe('開頁時權杖已過期，但伺服器只是暫時連不上：登入還在，不算登出', () => {
    // 每次失敗時鐘前進 10 秒：SDK 的重試在 30 秒內就停，不用真的等
    const down = () => { passTime(10_000); return json(503, { message: 'Service Unavailable' }); };
    const offline = async (): Promise<Response> => { passTime(10_000); throw new TypeError('Failed to fetch'); };

    it.each([
        ['伺服器回 503', { refresh: down, user: down }],
        ['網路斷線', { refresh: offline, user: offline }],
    ])('%s：不送 logout、登入資料還在；恢復後自己登出照樣送 logout {user}', async (_name, failing) => {
        storeSession(makeSession({ expiresInSec: -60 }));
        backend = failing;

        const tab = await openTab();
        await settle(500);
        expect(localStorage.getItem(storedKey)).not.toBeNull();
        expect(track.logout).not.toHaveBeenCalled();
        expect(state(tab).kicked).toBeFalsy();

        backend = alive;
        passTime(2 * 60_000);
        comeBackToTab();
        await vi.waitFor(() => expect(state(tab).status).toBe('authed'));
        await tab.signOut();
        await settle(300);
        expect(track.logout.mock.calls).toEqual([['user']]);
    });
});

describe('登出完成之後狀態不再變回已登入', () => {
    it('開頁後馬上按登出：signOut 完成後就是未登入，之後也不會閃回已登入', async () => {
        storeSession();
        const tab = await openTab();

        await tab.signOut();
        const after: string[] = [state(tab).status];
        const stop = tab.useAuthStore.subscribe(st => after.push(st.status));
        await settle(400);
        stop();

        expect(new Set(after)).toEqual(new Set(['anon']));
        expect(track.logout.mock.calls).toEqual([['user']]);
    });
});

describe('不經 authStore 的登出（管理後台直接呼叫 SDK）', () => {
    it('不是登入過期：沒有被踢提示，也不送 logout（管理後台的登出本來就不送）', async () => {
        storeSession();
        const tab = await openTab();
        await settle();
        const { getSupabase } = await import('../../../src/lib/supabase');

        await (await getSupabase())!.auth.signOut();

        await vi.waitFor(() => expect(state(tab).status).toBe('anon'));
        await settle(300);
        expect(state(tab).kicked).toBeFalsy();
        expect(track.logout).not.toHaveBeenCalled();
    });
});

describe('權杖過期又連不上伺服器時按登出', () => {
    it('這個瀏覽器的登入資料真的清掉：重新整理後不會又變回已登入', async () => {
        storeSession();
        const tab = await openTab();
        await settle();
        // 每次失敗時鐘前進 10 秒：SDK 的重試在 30 秒內就停，不用真的等
        const offline = async (): Promise<Response> => { passTime(10_000); throw new TypeError('Failed to fetch'); };
        backend = { refresh: offline, user: offline };
        passTime(2 * HOUR_MS);

        await tab.signOut();

        expect(state(tab).status).toBe('anon');
        expect(localStorage.getItem(storedKey)).toBeNull();
        expect(track.logout.mock.calls).toEqual([['user']]);
    });
});

// 瀏覽器在分頁之間同步 localStorage 比 BroadcastChannel 的廣播慢：廣播到的時候，這個分頁讀到的登入資料可能還是舊的。
// jsdom 的 localStorage 是同步的，所以直接擺出「廣播已到、登入資料看起來還在」的樣子
describe('另一個分頁的廣播比 localStorage 的同步早到', () => {
    /** 另一個分頁的 SDK 發的廣播（SDK 用 storage key 當頻道名稱） */
    const broadcastFromOtherTab = (event: string, session: unknown) => {
        const channel = new BroadcastChannel(storedKey);
        channel.postMessage({ event, session });
        channel.close();
    };

    /** 另一個分頁的寫入同步到這個分頁：它先記下原因並回報，再刪掉登入資料（同一個分頁的寫入照順序到） */
    const otherTabWritesArrive = (reason: string) => {
        localStorage.setItem('ms_session_end', JSON.stringify({ sid: 'session-1', reason, reported: true }));
        localStorage.removeItem(storedKey);
    };

    it('另一個分頁發現被踢，SIGNED_OUT 到的時候它的寫入都還沒同步過來：等同步到了再判斷，顯示被踢提示、不重送 logout', async () => {
        storeSession();
        const tab = await openTab();
        await settle();

        broadcastFromOtherTab('SIGNED_OUT', null);
        await settle(150);
        otherTabWritesArrive('kicked');

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null, kicked: true }));
        await settle();
        expect(track.logout).not.toHaveBeenCalled();
    });

    it('SIGNED_OUT 到了但另一個分頁的寫入一直沒同步過來：等一下之後照樣登出，不會卡住', async () => {
        storeSession();
        const tab = await openTab();
        await settle();

        broadcastFromOtherTab('SIGNED_OUT', null);

        await vi.waitFor(() => expect(state(tab)).toMatchObject({ status: 'anon', user: null }), { timeout: 4000 });
    });

    it('登出之後，別的分頁用舊的登入資料發出的 SIGNED_IN 才到：不會變回已登入', async () => {
        const session = makeSession();
        storeSession(session);
        const tab = await openTab();
        await settle();
        await tab.signOut();
        expect(state(tab).status).toBe('anon');

        // 另一個分頁切回前景時，SDK 讀到還沒同步刪除的登入資料，發出 SIGNED_IN 並廣播給所有分頁
        broadcastFromOtherTab('SIGNED_IN', session);
        await settle(300);

        expect(state(tab).status).toBe('anon');
        expect(track.logout.mock.calls).toEqual([['user']]);
    });
});
