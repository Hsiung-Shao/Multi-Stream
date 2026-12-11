/**
 * 登入狀態（Supabase OAuth：Twitch／Google／Discord）。
 * 沒登入過的訪客不載 Supabase SDK：localStorage 沒有 session、網址也不是 OAuth 回呼時直接判定 anon。
 */
import { create } from 'zustand';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '../../lib/supabase';
import { hasStoredSession } from '../../lib/hasStoredSession';
import { claimSessionEnd, dropStoredSession, hasEnded, jwtClaims, readStoredSession, sessionIdOf, storedSessionRemoved } from '../../lib/sessionEnd';
import { track, setUserProperties } from '../../utils/analytics';

export interface AuthUser { id: string; email?: string; displayName: string; avatarUrl?: string; providers: string[] }
export type AuthProvider = 'twitch' | 'google' | 'discord';
export const PROVIDERS: { id: AuthProvider; label: string; color: string }[] = [
    { id: 'twitch', label: 'Twitch', color: '#9146FF' },
    { id: 'google', label: 'Google', color: '#4285F4' },
    { id: 'discord', label: 'Discord', color: '#5865F2' },
];

// kicked：被其他裝置的新登入踢掉（帳號區顯示提示，下次登入時清掉）；linkError：綁定登入方式失敗的錯誤碼（OAuth 回來時從網址讀）
// signInError：登入失敗的錯誤碼（例如開了 2FA 的帳號用同 Email 的另一家平台登入，自動綁定被資料庫擋下）
// status 'mfa'：平台登入完成、還沒輸入兩步驟驗證碼，不算登入——user 是 null，任何地方都不顯示或使用帳號資料
type AuthStatus = 'unknown' | 'anon' | 'mfa' | 'authed';
export const useAuthStore = create<{ status: AuthStatus; user: AuthUser | null; kicked?: boolean; linkError?: string | null; signInError?: string | null }>(() => ({ status: 'unknown', user: null }));

// GA4 使用者屬性 login_state：等驗證碼不算登入；還沒定（unknown）時不設
const loginState = (status: AuthStatus) => (status === 'authed' ? 'signed_in' : status === 'unknown' ? null : 'anon');
useAuthStore.subscribe((s, prev) => {
    const state = loginState(s.status);
    if (state && state !== loginState(prev.status)) setUserProperties({ login_state: state });
});

const SESSION_TIMEOUT_MS = 2000;
// 登入與綁定 Twitch 都要的權限：聊天讀寫（合併聊天室發言）＋ user:read:emotes（貼圖選單列出自己的訂閱貼圖）
// ＋ user:read:follows（匯入追蹤清單沿用這次登入，不用另外連接）
const TWITCH_SCOPES = 'chat:read chat:edit user:read:emotes user:read:follows';
// 切回頁面最多每分鐘查一次 session，避免頻繁切分頁時一直打 Supabase
const ALIVE_CHECK_MS = 60_000;

const isOAuthCallback = () => {
    try {
        // 失敗的回呼只帶 error：也要往下走，才能把錯誤讀出來顯示、並從網址拿掉
        const q = new URLSearchParams(window.location.search);
        return q.has('code') || q.has('error') || q.has('error_code');
    } catch {
        return false;
    }
};

function toAuthUser(session: Session | null): AuthUser | null {
    const u = session?.user;
    if (!u) return null;
    const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    const providers = (u.app_metadata as { providers?: unknown })?.providers;
    return {
        id: u.id,
        email: u.email ?? undefined,
        displayName: str(meta.full_name) ?? str(meta.name) ?? str(meta.preferred_username) ?? u.email?.split('@')[0] ?? '',
        avatarUrl: str(meta.avatar_url) ?? str(meta.picture),
        providers: Array.isArray(providers) ? providers.filter((p): p is string => typeof p === 'string') : [],
    };
}

/** 帳號有驗證器、這個 session 還沒到 aal2。只讀 session 內容：onAuthStateChange 裡不能呼叫 auth 方法；真正的把關在伺服器 */
function pendingMfa(session: Session | null): boolean {
    if (!session?.user?.factors?.some(f => f.status === 'verified')) return false;
    const claims = typeof session.access_token === 'string' ? jwtClaims(session.access_token) : null;
    return !claims || claims.aal !== 'aal2';
}

// 這個分頁目前的登入（sid：session 識別碼；signedIn：不是在等驗證碼）。登入結束時誰先取走誰回報，另一條路就不做事
let current: { sid: string; signedIn: boolean } | null = null;
const tabSessionOf = (session: Session | null) => {
    const sid = sessionIdOf(session);
    return sid && session ? { sid, signedIn: !pendingMfa(session) } : null;
};

/**
 * 這個分頁發現自己沒有 session 了（SDK 清掉、或開頁時就沒了）。原因讀跨分頁的紀錄：
 * 伺服器說被踢的在 fetch 邊界記好、自己按登出的在呼叫 SDK 前記好，都早於 SIGNED_OUT。
 *
 * 這個分頁還讀得到登入資料時，看 SDK 有沒有發 SIGNED_OUT（signedOut）：
 * - 沒發（開頁時交出 null）：不算登出。權杖過期、續期又遇到伺服器故障或斷線，SDK 只是暫時拿不出 session。
 * - 有發：是別的分頁結束了登入，它的寫入還沒同步過來（瀏覽器在分頁之間同步 localStorage 比廣播慢）。等同步到了才讀得到原因
 */
async function sessionGone(signedOut: boolean): Promise<void> {
    const ended = current;
    if (!ended) return;
    const stillStored = sessionIdOf(readStoredSession()) === ended.sid;
    if (stillStored && !signedOut) return;
    current = null;
    if (stillStored) await storedSessionRemoved(ended.sid);
    const { reason, first } = await claimSessionEnd(ended.sid);
    // 同一次登出所有分頁合起來只送一次；等驗證碼的登入還不算登入，不算登出
    if (first && ended.signedIn) track.logout(reason);
    // 每個分頁都要顯示被踢提示，不只回報的那個
    if (reason === 'kicked') useAuthStore.setState({ kicked: true });
}

function apply(session: Session | null) {
    // 有登入了：上一次被踢的提示不再適用（別的分頁重新登入、這個分頁跟著登入時也要清）
    if (session) { current = tabSessionOf(session); useAuthStore.setState({ kicked: false }); }
    const user = toAuthUser(session);
    if (user && pendingMfa(session)) useAuthStore.setState({ status: 'mfa', user: null });
    else useAuthStore.setState({ status: user ? 'authed' : 'anon', user });
}

// 一次性旗標：signIn 跳轉前寫入、回來後消耗。SDK 在還原 session、切回分頁時也會發 SIGNED_IN，只有帶旗標的才是真正的新登入
// 值是這次用的平台（GA4 事件的 method 用）。不能讀 ms_oauth_provider：聊天權杖交出去後就清掉了，等驗證碼的人拿不到
const FRESH_KEY = 'ms_oauth_fresh';
const LINK_KEY = 'ms_oauth_link';
const takeFlag = (key: string): string | null => {
    try {
        const v = sessionStorage.getItem(key);
        if (v) sessionStorage.removeItem(key);
        return v || null;
    } catch {
        return null;
    }
};
// 已登入的人再走一次平台授權（匯入追蹤清單要多一個權限）：一樣是新的 session，但不是登入
const REAUTH = 'reauth';
// 這次載入是不是從平台帶著 ?code= 回來。旗標可能是之前按了登入又在平台按上一頁留下的，
// 而 SDK 還原登入時也會發 SIGNED_IN，所以 GA4 的登入事件只認回呼的這次載入
let returnedWithCode = false;
// 舊版把旗標寫成 '1'：部署當下正在平台那邊登入的人，回來時不知道是哪個平台
const flagProvider = (flag: string) => PROVIDERS.find(p => p.id === flag)?.id ?? 'unknown';
// 帳號是這次登入才建立的：建立與這次登入的時間（都是伺服器的時鐘）差不到一分鐘
const NEW_ACCOUNT_MS = 60_000;
const isNewAccount = (session: Session | null) => {
    const u = session?.user;
    if (!u?.created_at || !u.last_sign_in_at) return false;
    return Date.parse(u.last_sign_in_at) - Date.parse(u.created_at) < NEW_ACCOUNT_MS;
};

/** 新登入後：踢掉其他裝置（後登入的踢掉先登入的），並把這台裝置之前的匿名問卷答案歸到帳號 */
function afterFreshSignIn(sb: SupabaseClient, session: Session | null) {
    void sb.auth.signOut({ scope: 'others' }).catch(() => {});
    let deviceId: string | null = null;
    try { deviceId = localStorage.getItem('announcement:device_id'); } catch { /* 無痕模式 */ }
    const token = session?.access_token;
    if (!deviceId || !token) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    void fetch('/api/announcements/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ device_id: deviceId }),
        signal: ctrl.signal,
    }).catch(() => {}).finally(() => clearTimeout(timer));
}

/** 登入完成（含驗證碼）後用掉旗標；還沒輸入驗證碼就留著。completedHere：這次登入是在這個頁面完成的（GA4 事件用） */
function finishSignIn(sb: SupabaseClient, session: Session | null, completedHere: boolean) {
    if (useAuthStore.getState().status !== 'authed') return;
    // 綁定登入方式回來也是 SIGNED_IN，但不是新登入，不能踢其他裝置
    const linked = takeFlag(LINK_KEY);
    const fresh = takeFlag(FRESH_KEY);
    if (linked) {
        // 沒綁成（例如在平台按上一頁回來）也會因為還原登入收到 SIGNED_IN：帳號上真的多了這個平台才算成功
        if (useAuthStore.getState().user?.providers.includes(linked)) track.accountLink(linked);
        return;
    }
    if (!fresh) return;
    afterFreshSignIn(sb, session);
    if (!completedHere || fresh === REAUTH) return;
    const method = flagProvider(fresh);
    if (isNewAccount(session)) track.signUp(method);
    track.login(method);
}

const captureChatToken = (session: Session | null) => {
    if (session?.provider_refresh_token) void import('../chat/chatToken').then(m => m.captureTwitchChatToken(session));
};

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
    Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), ms))]);

let initPromise: Promise<SupabaseClient | null> | null = null;

async function onAuthEvent(sb: SupabaseClient, event: string, session: Session | null) {
    // 先回報登入結束再改成未登入：logout 要算在還登入著的使用者身上，排在 login_state 變 anon 之前
    if (!session) await sessionGone(event === 'SIGNED_OUT');
    // 已經結束的登入又冒出來：別的分頁切回前景時，SDK 讀到還沒同步刪除的登入資料、發出 SIGNED_IN 並廣播給每個分頁。不理它
    else if (hasEnded(sessionIdOf(session) ?? '')) return;
    apply(session);
    // 用 Twitch 登入或綁定回來：續期權杖只出現在這次 session，交給伺服器保管（合併聊天室發言用；同一個只交一次）
    if (event === 'SIGNED_IN') captureChatToken(session);
    if (event === 'SIGNED_IN') finishSignIn(sb, session, returnedWithCode);
    if (event === 'MFA_CHALLENGE_VERIFIED') finishSignIn(sb, session, true);
}

// SDK 事件依序處理：sessionGone 要等跨分頁的鎖，不排隊的話 SIGNED_OUT 之後緊接的 SIGNED_IN 可能先套用
let authEvents: Promise<void> = Promise.resolve();

function loadClient(): Promise<SupabaseClient | null> {
    initPromise ??= getSupabase().then(sb => {
        if (!sb) { initPromise = null; return null; } // 離線時拿不到：下次再試
        // 回呼內不能同步呼叫任何 auth 方法（會與 Supabase 內部的鎖互等而卡死），每個事件都推遲到下一輪
        sb.auth.onAuthStateChange((event, session) => {
            authEvents = authEvents
                .then(() => new Promise<void>(r => setTimeout(r, 0)))
                .then(() => onAuthEvent(sb, event, session))
                .catch(() => {});
        });
        return sb;
    });
    return initPromise;
}

let lastAliveCheck = 0;
let aliveListening = false;
function watchSessionAlive() {
    if (aliveListening || typeof document === 'undefined') return;
    aliveListening = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - lastAliveCheck < ALIVE_CHECK_MS) return;
        lastAliveCheck = Date.now();
        void checkSessionAlive().catch(() => {});
    });
}

export async function initAuth(): Promise<void> {
    if (useAuthStore.getState().status !== 'unknown' && initPromise) return;
    try { returnedWithCode = new URLSearchParams(window.location.search).has('code'); } catch { /* 當成不是回呼 */ }
    watchSessionAlive();
    if (!hasStoredSession() && !isOAuthCallback()) {
        useAuthStore.setState({ status: 'anon', user: null });
        return;
    }
    // 載入 SDK 之前先記住存著的登入：權杖已過期時 SDK 初始化就會續期失敗、在第一個事件之前清掉它
    current = tabSessionOf(readStoredSession() as Session | null);
    const sb = await loadClient();
    if (!sb) { useAuthStore.setState({ status: 'anon', user: null }); return; }
    const res = await withTimeout(sb.auth.getSession(), SESSION_TIMEOUT_MS);
    if (res) {
        const session = res.data.session;
        if (!session) await sessionGone(false);
        apply(session);
        captureChatToken(session);
        // 被踢之後權杖還沒過期時 SDK 不連伺服器就還原登入：問一次才知道。從平台剛登入回來的這次不用問
        if (session && !returnedWithCode) {
            lastAliveCheck = Date.now();
            void checkSessionAlive().catch(() => {});
        }
    }
    // 逾時：回呼可能已經設好狀態，只有還沒定的才當未登入（之後 onAuthStateChange 會再更新）
    else if (useAuthStore.getState().status === 'unknown') useAuthStore.setState({ status: 'anon', user: null });
    // 登入回呼的 ?code=（與失敗時的 error 參數）用過就從網址拿掉（reload 不會重送、分享出去也不帶）
    try {
        const url = new URL(window.location.href);
        const errorCode = url.searchParams.get('error_code') ?? url.searchParams.get('error');
        // 在平台按取消是使用者自己的選擇，不算失敗
        const cancelled = url.searchParams.get('error') === 'access_denied' || errorCode === 'access_denied';
        // 綁定失敗（最常見：這個登入方式已屬於另一個帳號）SDK 只會保留原 session、不回報，從網址讀出來給帳號區顯示
        if (errorCode && takeFlag(LINK_KEY)) {
            useAuthStore.setState({ linkError: errorCode });
            if (!cancelled) track.accountLinkError(errorCode);
        }
        // 取消登入不顯示錯誤；旗標照樣用掉
        else if (errorCode && takeFlag(FRESH_KEY) && !cancelled) {
            // 平台那端換權杖／讀資料失敗（例如密鑰失效）和帳號被擋共用 unexpected_failure，只能看說明文字分辨
            const external = /external (code|provider)/i.test(url.searchParams.get('error_description') ?? '');
            const signInError = external ? 'external_failure' : errorCode;
            useAuthStore.setState({ signInError });
            track.loginError(signInError);
        }
        const params = ['code', 'error', 'error_code', 'error_description'].filter(k => url.searchParams.has(k));
        // GoTrue 失敗時錯誤同時放在 query 與 # 後面；# 後面含錯誤參數就整段拿掉（PKCE 流程 # 後面不會有其他要用的東西）
        const hashError = /(^#|&)error(_code|_description)?=/.test(url.hash);
        if (params.length || hashError) {
            params.forEach(k => url.searchParams.delete(k));
            window.history.replaceState(window.history.state, '', url.pathname + url.search + (hashError ? '' : url.hash));
        }
    } catch { /* 網址操作失敗不影響登入 */ }
}

export async function signIn(provider: AuthProvider): Promise<void> {
    const sb = await loadClient();
    if (!sb) throw new Error('auth_unavailable');
    // 回來時要知道這次用哪個平台登入，才決定要不要把續期權杖交給聊天發言（見 chat/chatToken.ts）
    try {
        sessionStorage.setItem('ms_oauth_provider', provider);
        sessionStorage.setItem(FRESH_KEY, useAuthStore.getState().status === 'authed' ? REAUTH : provider);
        sessionStorage.removeItem(LINK_KEY);
    } catch { /* 無痕模式：只是不能發言、不會踢其他裝置 */ }
    useAuthStore.setState({ kicked: false, signInError: null });
    await sb.auth.signInWithOAuth({
        provider,
        options: {
            redirectTo: window.location.href.split('#')[0],
            ...(provider === 'twitch' ? { scopes: TWITCH_SCOPES } : {}),
        },
    });
}

/**
 * 綁定／解除前向本站要一次性許可：開了 2FA 的帳號，資料庫觸發器只放行有許可的變更（GoTrue 本身不看 AAL）。
 * 拿不到就丟 ticket_failed
 */
async function requestIdentityTicket(action: 'link' | 'unlink', provider: AuthProvider): Promise<void> {
    const token = await getAccessToken();
    if (!token) throw new Error('ticket_failed');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    try {
        const res = await fetch('/api/account/identity-ticket', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, provider }),
            signal: ctrl.signal,
        });
        if (res.ok) return;
        const body = res.status === 403 ? await res.json().catch(() => null) as { error?: string } | null : null;
        if (body?.error === 'mfa_required') await requireMfa();
        throw new Error('ticket_failed');
    } catch {
        throw new Error('ticket_failed');
    } finally {
        clearTimeout(timer);
    }
}

/** 把另一種登入方式綁到目前帳號（同一個人用不同平台登入時才不會變成兩個帳號）；Supabase 後台要開 Manual linking */
export async function linkProvider(provider: AuthProvider): Promise<void> {
    useAuthStore.setState({ linkError: null });
    const sb = await loadClient();
    if (!sb) throw new Error('auth_unavailable');
    await requestIdentityTicket('link', provider);
    try {
        sessionStorage.setItem('ms_oauth_provider', provider);
        sessionStorage.setItem(LINK_KEY, provider);
        sessionStorage.removeItem(FRESH_KEY);
    } catch { /* 無痕模式 */ }
    const { error } = await sb.auth.linkIdentity({
        provider,
        options: {
            redirectTo: window.location.href.split('#')[0],
            ...(provider === 'twitch' ? { scopes: TWITCH_SCOPES } : {}),
        },
    });
    if (error) throw error;
}

/** 解除綁定；只剩一種登入方式時由呼叫端擋（UI 停用按鈕），這裡再擋一次 */
export async function unlinkProvider(provider: AuthProvider): Promise<void> {
    useAuthStore.setState({ linkError: null });
    const sb = await loadClient();
    if (!sb) throw new Error('auth_unavailable');
    const { data, error } = await sb.auth.getUserIdentities();
    if (error) throw error;
    const list = data?.identities ?? [];
    const target = list.find(i => i.provider === provider);
    if (!target || list.length < 2) throw new Error('cannot_unlink');
    // 許可要在刪聊天權杖之前拿到：拿不到就什麼都不動
    await requestIdentityTicket('unlink', provider);
    // 解除 Twitch：先刪伺服器保管的發言權杖，刪成功才解除（反過來的話刪失敗會留下還能發言的權杖）
    if (provider === 'twitch') {
        const token = await getAccessToken();
        if (!token) throw new Error('no_token');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15_000);
        try {
            const r = await fetch('/api/twitch/chat-token', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
            if (!r.ok) throw new Error('chat_token_delete_failed');
        } finally {
            clearTimeout(timer);
        }
        void import('../chat/chatToken').then(m => m.resetChatCredentials()).catch(() => {});
    }
    const res = await sb.auth.unlinkIdentity(target);
    if (res.error) throw res.error;
    track.accountUnlink(provider);
    await refreshAuth(); // 更新登入方式清單
}

/** 換新 session（帳號資料、驗證器清單以伺服器為準）；失敗（網路）時保留原狀態，不誤顯示成已登出 */
export async function refreshAuth(): Promise<void> {
    const sb = await loadClient();
    if (!sb) return;
    const pending = useAuthStore.getState().status === 'mfa';
    const s = await sb.auth.refreshSession();
    if (s.error || !s.data.session) return;
    apply(s.data.session);
    // 備援碼解除、別台停用：不經驗證碼就完成登入
    if (pending) finishSignIn(sb, s.data.session, true);
}

/** 伺服器說要先輸入驗證碼（別台剛啟用，本機 session 還不知道）：改成登入未完成 */
export async function requireMfa(): Promise<void> {
    if (useAuthStore.getState().status !== 'authed') return;
    // 本機 session 的內容還看不出要驗證碼：這時結束登入也算還沒登入完成，不送 logout
    if (current) current = { ...current, signedIn: false };
    useAuthStore.setState({ status: 'mfa', user: null });
    await refreshAuth().catch(() => {});
}

/**
 * 被其他裝置的新登入踢掉時，存取權杖仍可能有效到過期（最長 1 小時）；切回頁面時問一次伺服器。
 * 伺服器不認這個登入（401／403），或本機的登入資料已經不在 → 本機登出；網路錯誤不動。
 * 是不是被踢由跨分頁的紀錄決定：伺服器回 session_not_found 時 fetch 那層已經記下 kicked，其他情況（權杖無效、帳號停用、
 * 別的分頁已經登出而這個分頁還沒處理到）都不顯示被踢提示。
 */
export async function checkSessionAlive(): Promise<void> {
    const { status } = useAuthStore.getState();
    if (status !== 'authed' && status !== 'mfa') return;
    const sb = await loadClient();
    if (!sb) return;
    const res = await withTimeout(sb.auth.getUser(), 5000);
    // 等驗證碼的期間別台停用了兩步驟驗證：換新 session 就算登入完成
    if (status === 'mfa' && res?.data.user && !res.data.user.factors?.some(f => f.status === 'verified')) return refreshAuth();
    const err = res?.error as { name?: string; status?: number; code?: string } | null | undefined;
    if (!err) return;
    // SDK 收到 session_not_found 會轉成 AuthSessionMissingError（status 400、沒有 code），要另外認；
    // 用名稱比對，不從 SDK 靜態匯入（SDK 只能經 getSupabase 動態載入）
    if (err.name === 'AuthSessionMissingError' || err.status === 401 || err.status === 403 || err.code === 'session_not_found') {
        await endSession();
    }
}

type SignOutReason = 'user' | 'account_deleted';
let signingOut: Promise<void> | null = null;
/** reason 只給 GA4 的 logout 事件用 */
export function signOut(reason: SignOutReason = 'user'): Promise<void> {
    return endSession(reason);
}

/** 本機登出。不給 reason：不是使用者要登出的（伺服器不認這個登入、登入資料不見了），原因讀跨分頁的紀錄。同時呼叫的併成一次，事件才不會送兩次 */
function endSession(reason?: SignOutReason): Promise<void> {
    signingOut ??= signOutOnce(reason).finally(() => { signingOut = null; });
    return signingOut;
}

async function signOutOnce(reason?: SignOutReason): Promise<void> {
    // 在呼叫 SDK 之前記下原因：SDK 的 SIGNED_OUT 會轉播到其他分頁，它們讀紀錄才知道不是被踢、也不再送 logout。
    // 自己按的原因蓋過紀錄上的 kicked（續期被拒後權杖還有效的那段時間按登出，算自己登出）
    const ended = current;
    current = null;
    const claim = ended ? await claimSessionEnd(ended.sid, reason) : null;
    // 先送再改狀態：這個事件還算在已登入的使用者身上。登入還沒完成（等驗證碼）就取消不算登出
    if (claim?.first && ended?.signedIn) track.logout(claim.reason);
    const sb = await loadClient();
    // 伺服器保管的發言權杖不刪：登出只登出這台，其他裝置照樣能發言（刪帳號時資料庫連帶刪除）
    void import('../chat/chatToken').then(m => m.resetChatCredentials()).catch(() => {});
    // 只登出這台；預設 global 會連其他裝置（與同瀏覽器的管理後台）一起登出
    await sb?.auth.signOut({ scope: 'local' });
    if (ended) dropStoredSession(ended.sid);
    // 等排在前面的 SDK 事件都處理完再定成未登入：不然開頁時排進來、還帶著 session 的事件會晚一步把狀態改回已登入
    await authEvents;
    takeFlag(FRESH_KEY);
    takeFlag(LINK_KEY);
    useAuthStore.setState({ status: 'anon', user: null, ...(claim?.reason === 'kicked' && { kicked: true }) });
}

/** beforeMfa：登入未完成也拿（只有兩步驟驗證自己的端點要用） */
export async function getAccessToken(beforeMfa = false): Promise<string | null> {
    const { status } = useAuthStore.getState();
    if (status !== 'authed' && !(beforeMfa && status === 'mfa')) return null;
    const sb = await loadClient();
    const res = sb ? await withTimeout(sb.auth.getSession(), SESSION_TIMEOUT_MS) : null;
    return res?.data.session?.access_token ?? null;
}

/** 投稿與公告請求用：已登入就帶 Bearer，讓伺服器知道是哪個帳號；未登入回空物件（不載 Supabase） */
export async function authHeaders(): Promise<Record<string, string>> {
    // 開站時登入狀態還沒定：等一下再決定，網路慢時才不會把已登入的人當匿名
    if (useAuthStore.getState().status === 'unknown' && hasStoredSession()) {
        let off = () => {};
        await withTimeout(new Promise<void>(r => { off = useAuthStore.subscribe(s => { if (s.status !== 'unknown') r(); }); }), 5000);
        off();
    }
    const token = await getAccessToken().catch(() => null);
    return token ? { Authorization: `Bearer ${token}` } : {};
}

/** 刪除自己的帳號（伺服器端驗證 token 後刪除），成功後登出 */
export async function deleteAccount(): Promise<boolean> {
    const token = await getAccessToken();
    if (!token) return false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    try {
        const res = await fetch('/api/account/delete', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
        if (res.status === 403) {
            const body = await res.json().catch(() => null) as { error?: string } | null;
            if (body?.error === 'mfa_required') await requireMfa();
        }
        if (!res.ok) return false;
        track.accountDelete();
        await signOut('account_deleted');
        return true;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}
