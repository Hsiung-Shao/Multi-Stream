/**
 * 這個瀏覽器裡「某個登入是怎麼結束的」：所有分頁共用一筆紀錄（localStorage['ms_session_end']），
 * 讓每個分頁都顯示對的提示（被踢才提示）、同一次登出的 logout 只送一次。
 *
 * SDK 清掉登入時只發不帶原因的 SIGNED_OUT，而且會轉播到同瀏覽器的每個分頁；
 * 原因只能在 fetch 邊界從伺服器的錯誤碼讀到（見 sessionEndFetch），或由自己按登出的分頁在呼叫 SDK 之前寫下。
 * 不 import Supabase SDK：SDK 只能經 getSupabase 動態載入。
 */
const REASONS = ['user', 'kicked', 'expired', 'account_deleted'] as const;
export type SessionEndReason = (typeof REASONS)[number];
type SessionEndRecord = { sid: string; reason: SessionEndReason; reported: boolean };

const RECORD_KEY = 'ms_session_end';
// 伺服器說「這個登入已不存在」：被其他裝置的新登入踢掉（帳號被刪、管理者刪 session 也是同樣回應，分不出來）
const KICKED_CODES = new Set(['refresh_token_not_found', 'session_not_found']);

/** 存取權杖 JWT 的內容；讀不懂回 null */
export function jwtClaims(token: string): Record<string, unknown> | null {
    try {
        const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const claims: unknown = JSON.parse(atob(payload));
        return claims && typeof claims === 'object' ? (claims as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

/**
 * session 的識別碼：JWT 的 session_id（同一個登入在所有分頁都一樣，續期、輸入驗證碼後不變，重新登入才換）；
 * 沒有時用 user.id@last_sign_in_at（同一個人重新登入也會換）。SDK 的 Session 物件與 localStorage 裡 sb-*-auth-token 的 JSON 形狀相同，兩者都能用
 */
export function sessionIdOf(session: unknown): string | null {
    if (!session || typeof session !== 'object') return null;
    const s = session as { access_token?: unknown; user?: { id?: unknown; last_sign_in_at?: unknown } | null };
    const sid = typeof s.access_token === 'string' ? jwtClaims(s.access_token)?.session_id : undefined;
    if (typeof sid === 'string' && sid) return sid;
    const u = s.user;
    return u && typeof u.id === 'string' && u.id ? `${u.id}@${typeof u.last_sign_in_at === 'string' ? u.last_sign_in_at : ''}` : null;
}

/** localStorage 裡 SDK 存 session 的那一筆（預設鍵 sb-<ref>-auth-token，與 hasStoredSession 同一個依賴）；沒有或讀不懂回 null */
function storedEntry(): { key: string; session: unknown } | null {
    try {
        for (let i = 0; i < window.localStorage.length; i++) {
            const key = window.localStorage.key(i);
            if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
            const raw = window.localStorage.getItem(key);
            return raw ? { key, session: JSON.parse(raw) as unknown } : null;
        }
    } catch { /* localStorage 不可用或內容壞掉：當成沒有 */ }
    return null;
}

export function readStoredSession(): unknown {
    return storedEntry()?.session ?? null;
}

/**
 * 登出之後 SDK 還留著這個 session 就自己刪：權杖過期又連不上伺服器時，SDK 拿不到 session 就直接回錯誤、不清登入資料，
 * 畫面是未登入、重新整理後卻又變回已登入。使用者按了登出，這個瀏覽器就不該還留著
 */
export function dropStoredSession(sid: string): void {
    const entry = storedEntry();
    if (!entry || sessionIdOf(entry.session) !== sid) return;
    try { localStorage.removeItem(entry.key); } catch { /* localStorage 不可用 */ }
}

function readRecord(): SessionEndRecord | null {
    try {
        const raw = localStorage.getItem(RECORD_KEY);
        if (!raw) return null;
        const r = JSON.parse(raw) as Partial<SessionEndRecord> | null;
        const reason = REASONS.find(x => x === r?.reason);
        if (!r || typeof r.sid !== 'string' || !reason) return null;
        return { sid: r.sid, reason, reported: r.reported === true };
    } catch {
        return null;
    }
}

function writeRecord(r: SessionEndRecord) {
    try { localStorage.setItem(RECORD_KEY, JSON.stringify(r)); } catch { /* 無痕模式：只是失去跨分頁去重 */ }
}

/** 伺服器說這個 session 不存在。這個 sid 還沒有紀錄才寫：自己按登出時先寫的 user 不能被之後登出請求的回應蓋掉 */
export function noteKicked(sid: string): void {
    if (readRecord()?.sid === sid) return;
    writeRecord({ sid, reason: 'kicked', reported: false });
}

/**
 * 這個瀏覽器自己送出登出請求。authStore 的登出在呼叫 SDK 前已經寫好紀錄；還沒有紀錄的是不經 authStore 的登出（管理後台直接呼叫 SDK），
 * 標成已處理：之後的 SIGNED_OUT 不會被當成登入過期，也不補送 logout（管理後台的登出本來就不送事件）
 */
function noteSignedOutHere(sid: string): void {
    if (readRecord()?.sid === sid) return;
    writeRecord({ sid, reason: 'user', reported: true });
}

const SYNC_WAIT_MS = 2000;

/**
 * 等這個分頁讀得到「sid 的登入資料已經刪掉」。別的分頁結束登入時先寫紀錄、再刪登入資料，同一個分頁的寫入照順序同步過來，
 * 所以讀到刪除時紀錄一定也到了。最多等 SYNC_WAIT_MS
 */
export async function storedSessionRemoved(sid: string): Promise<void> {
    const deadline = performance.now() + SYNC_WAIT_MS;
    while (sessionIdOf(readStoredSession()) === sid && performance.now() < deadline) await new Promise(r => setTimeout(r, 20));
}

/** 這個 session 已經結束而且處理過了（有人回報過，或是不經 authStore 的登出） */
export function hasEnded(sid: string): boolean {
    const rec = readRecord();
    return rec?.sid === sid && rec.reported;
}

// 寫完紀錄後多握住鎖的時間。localStorage 在分頁之間不是立刻同步的：剛寫完就放鎖，下一個拿到鎖的分頁有時還讀不到
// （實測兩個分頁搶 300 次，有 36 次兩邊都以為自己是第一個；握 100 毫秒後 0 次）
const CLAIM_HOLD_MS = 200;

/**
 * 有人要回報這個 session 結束了。已經回報過就回傳紀錄上的原因與 first: false；
 * 否則原因取「明確給的」→「紀錄上的」→ expired，標成已回報、回傳 first: true。
 * 讀寫包在 navigator.locks 裡，同時發現的多個分頁只有一個拿到 first
 */
export function claimSessionEnd(sid: string, reason?: SessionEndReason): Promise<{ reason: SessionEndReason; first: boolean }> {
    const claim = () => {
        const rec = readRecord();
        const same = rec?.sid === sid ? rec : null;
        if (same?.reported) return { reason: same.reason, first: false };
        const final = reason ?? same?.reason ?? 'expired';
        writeRecord({ sid, reason: final, reported: true });
        return { reason: final, first: true };
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    // 沒有 Web Locks（jsdom、舊瀏覽器）就直接做：只是失去跨分頁互斥
    if (!locks?.request) return Promise.resolve(claim());
    return new Promise(resolve => {
        let claimed = false;
        locks.request(RECORD_KEY, async () => {
            claimed = true;
            const result = claim();
            // 呼叫的人不用等：握住鎖只是擋住下一個分頁
            resolve(result);
            if (result.first) await new Promise(r => setTimeout(r, CLAIM_HOLD_MS));
        }).catch(() => { if (!claimed) resolve(claim()); });
    });
}

const requestUrl = (input: RequestInfo | URL): string =>
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

/**
 * 給 Supabase 用戶端的 fetch，在這裡記下登入是怎麼結束的（SDK 清掉登入時不給原因）：
 * - 送出登出請求（scope 不是 others）：這個瀏覽器自己要登出。
 * - /auth/v1/ 回應失敗、錯誤碼表示這個 session 不存在：目前存的那個 session 被踢了。
 * 都要趕在 SDK 清掉登入之前記好：SDK 一清就發 SIGNED_OUT，到那時 localStorage 已經沒有 session 可以對。
 * 全域 fetch 每次呼叫才取（測試與 polyfill 會換掉它）；任何例外都不影響原本的請求與回應
 */
export const sessionEndFetch: typeof fetch = async (input, init) => {
    let url = '';
    try {
        url = requestUrl(input);
        if (url.includes('/auth/v1/logout') && !url.includes('scope=others')) {
            const sid = sessionIdOf(readStoredSession());
            if (sid) noteSignedOutHere(sid);
        }
    } catch { /* 不記，請求照送 */ }
    const res = await fetch(input, init);
    if (res.ok) return res;
    try {
        if (url.includes('/auth/v1/')) {
            const body = (await res.clone().json()) as { code?: unknown; error_code?: unknown } | null;
            // 新版 API 的錯誤碼在 code；舊版 code 是 HTTP 狀態（數字），錯誤碼在 error_code
            const code = [body?.code, body?.error_code].find(c => typeof c === 'string');
            if (code && KICKED_CODES.has(code)) {
                const sid = sessionIdOf(readStoredSession());
                if (sid) noteKicked(sid);
            }
        }
    } catch { /* 回應不是 JSON 等：不記，原樣交給 SDK */ }
    return res;
};
