// Cloudflare D1 當全球共用快取：讓各機房共用同一份查詢結果，少打 Supabase（出口流量）。
// 只放公開資料（歌曲目錄、個人週表頁的公開欄位），Supabase 仍是唯一的寫入來源。
//
// 啟用方式：Pages 專案加一個 D1 binding，變數名稱 EDGE_DB（正式與 Preview 各綁一個資料庫）；資料表第一次用到時自動建立。
// 沒有 binding、D1 出錯、逾時或超過每日額度時一律當「沒命中」，呼叫端走原本直接查 Supabase 的路。
//
// 失效與寫入的競態：失效會記 invalidated_at 並清掉值；寫入帶「查詢開始時間」，比失效時間舊的結果寫不進去，
// 避免失效前就開跑的查詢把舊資料寫回來。

export const D1_BINDING = 'EDGE_DB';
/** 讀取逾時：超過就放棄，不讓回應跟著卡住。D1 只有一個主庫，遠方機房要算進跨洲延遲 */
export const D1_TIMEOUT_MS = 800;
/** 寫入都放在 waitUntil 裡，可以等久一點（大筆資料從遠方機房寫比較慢） */
export const D1_WRITE_TIMEOUT_MS = 3000;
/** 失效比較重要（沒清掉要等到 TTL），給久一點 */
export const D1_INVALIDATE_TIMEOUT_MS = 3000;
/** D1 單一字串／列上限 2 MB，留一點餘裕 */
export const D1_MAX_VALUE_BYTES = 1_900_000;

export const D1_SCHEMA = 'CREATE TABLE IF NOT EXISTS edge_cache ('
    + 'key TEXT PRIMARY KEY, value TEXT, stored_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, invalidated_at INTEGER NOT NULL DEFAULT 0)';

const WRITE_SQL = 'INSERT INTO edge_cache (key, value, stored_at, expires_at, invalidated_at) VALUES (?1, ?2, ?3, ?4, 0) '
    + 'ON CONFLICT(key) DO UPDATE SET value = excluded.value, stored_at = excluded.stored_at, expires_at = excluded.expires_at '
    + 'WHERE excluded.stored_at > edge_cache.invalidated_at AND excluded.stored_at >= edge_cache.stored_at';

const INVALIDATE_SQL = 'INSERT INTO edge_cache (key, value, stored_at, expires_at, invalidated_at) VALUES (?1, NULL, 0, 0, ?2) '
    + 'ON CONFLICT(key) DO UPDATE SET value = NULL, expires_at = 0, invalidated_at = max(edge_cache.invalidated_at, excluded.invalidated_at)';

export function hasSharedCache(env) {
    return typeof env?.[D1_BINDING]?.prepare === 'function';
}

/** 跑一個 D1 操作：資料表還沒建就建好再跑一次；整段限時 */
async function withDb(env, op, timeoutMs) {
    const db = env[D1_BINDING];
    const attempt = async () => {
        try {
            return await op(db);
        } catch (e) {
            if (!/no such table/i.test(String(e?.message ?? e))) throw e;
            await db.prepare(D1_SCHEMA).run();
            return op(db);
        }
    };
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('d1 timeout')), timeoutMs);
    });
    try {
        return await Promise.race([attempt(), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

const warn = (what, e) => console.warn(`d1-cache ${what}: ${e instanceof Error ? e.message : 'error'}`);

/**
 * 一次讀多個 key。回 Map<key, { value, storedAt, expiresAt }>（時間為毫秒）；
 * 沒有的、已失效的不在 Map 裡。過期的仍會回傳（呼叫端自己決定能不能當備援）。
 */
export async function readShared(env, keys, timeoutMs = D1_TIMEOUT_MS) {
    const out = new Map();
    if (!hasSharedCache(env) || !keys.length) return out;
    try {
        const marks = keys.map((_, i) => `?${i + 1}`).join(',');
        const res = await withDb(
            env,
            (db) => db.prepare(`SELECT key, value, stored_at, expires_at FROM edge_cache WHERE key IN (${marks})`).bind(...keys).all(),
            timeoutMs,
        );
        for (const r of res?.results ?? []) {
            if (typeof r.value === 'string') out.set(r.key, { value: r.value, storedAt: Number(r.stored_at), expiresAt: Number(r.expires_at) });
        }
    } catch (e) {
        warn('read', e);
    }
    return out;
}

/**
 * 寫入一筆。startedAt 是產生這份資料的查詢「開始」時間。
 * 回 false＝沒有寫成（沒 binding、太大、D1 出錯）；因為比失效時間舊而被擋下仍回 true。
 */
export async function writeShared(env, key, value, { startedAt, ttlMs }) {
    if (!hasSharedCache(env)) return false;
    // UTF-8 一個字元最多 3 bytes（UTF-16 code unit 計）：明顯夠小就不必真的編碼
    if (value.length * 3 > D1_MAX_VALUE_BYTES && new TextEncoder().encode(value).length > D1_MAX_VALUE_BYTES) {
        console.warn(`d1-cache write: ${key} 超過 ${D1_MAX_VALUE_BYTES} bytes，不寫入`);
        return false;
    }
    try {
        await withDb(env, (db) => db.prepare(WRITE_SQL).bind(key, value, startedAt, startedAt + ttlMs).run(), D1_WRITE_TIMEOUT_MS);
        return true;
    } catch (e) {
        warn('write', e);
        return false;
    }
}

/** 讓一筆失效（值清掉，連備援也不能用）。回 false＝沒清成 */
export async function invalidateShared(env, key, now = Date.now()) {
    if (!hasSharedCache(env)) return false;
    try {
        await withDb(env, (db) => db.prepare(INVALIDATE_SQL).bind(key, now).run(), D1_INVALIDATE_TIMEOUT_MS);
        return true;
    } catch (e) {
        warn('invalidate', e);
        return false;
    }
}
