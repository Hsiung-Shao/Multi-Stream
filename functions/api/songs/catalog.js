// GET /api/songs/catalog — 歌曲播放清單的公開目錄（全部已發布歌回，一次回傳）
//
// 回應（短 key，見 migration get_song_catalog）：
//   [{ v: videoId, t: 標題, d: 開台時間, vt: {i, n, img} | null, s: [[code, start, end, 歌名, 原唱|null, song_id, 版本備註|null, ...], ...] }, ..., { songs: [...] }]
//   v2 起片段多帶歌曲本體欄位、陣列尾端多一筆歌曲字典；快取鍵升版避免舊格式被當新格式回傳。
//
// 快取（任何人都能打，必須擋住放大到 DB 的流量）：
//   1. edge Cache API 600 秒（只在自訂網域生效）
//   2. 同一個 isolate 內的記憶體快取 600 秒＋同時進來的請求共用同一次查詢
//   3. D1 全球共用快取 2 小時（有 EDGE_DB binding 才有；見 lib/d1-cache.js）。歌回內容寫入會讓它失效（purgeCatalogCache）；
//      播放次數、實況主名稱頭像、直接改資料庫的匯入不會，最慢 2 小時後反映
// 失敗（DB 逾時／錯誤／超量）時，D1 有 7 天內的舊目錄就回舊的（60 秒後再試），否則回 502 且不快取；日誌一律走 waitUntil，不擋主流程。
// 瀏覽器端 max-age=60（新發布的歌回最慢約 10 分鐘出現在目錄）。

import { handleOptions, getCorsHeaders } from '../../lib/cors.js';
import { rpc } from '../../lib/supabase-server.js';
import { logError } from '../../lib/logger.js';
import { CATALOG_CACHE_KEY } from '../../lib/song-catalog-cache.js';
import { hasSharedCache, readShared, writeShared } from '../../lib/d1-cache.js';

const CATALOG_TTL_SECONDS = 600;
/** D1 的目錄多久內直接用（不打 Supabase）：目錄約 0.5 MB，2 小時＝一天約 12 次查詢 */
export const CATALOG_SHARED_TTL_MS = 2 * 3_600_000;
/** 目錄一列約 0.5 MB，遠方機房讀得慢；讀不到就會整份重查 Supabase（超量時連備援都沒有），所以等久一點 */
export const CATALOG_D1_READ_TIMEOUT_MS = 2500;
/** Supabase 查不到時，D1 的舊目錄最多舊到多久還能頂著用 */
export const CATALOG_STALE_MAX_MS = 7 * 86_400_000;
/** 用舊目錄頂著時只在本機房留這麼久，之後再試一次 Supabase */
const CATALOG_STALE_HOLD_SECONDS = 60;
const DB_TIMEOUT_MS = 5000;
/** 進行中的共用查詢超過這麼久就視為失效、重新建立 */
const INFLIGHT_STALE_MS = 15000;

let memo = null; // { until: number, text: string }
let inflight = null; // { at: number, promise: Promise<{ text: string, source: string, ttlS: number }|null> }

/** 測試用：清掉記憶體快取 */
export function resetSongCatalogMemo() {
    memo = null;
    inflight = null;
}

function getCache() {
    return typeof caches !== 'undefined' ? caches.default : null;
}

function reply(request, text, source) {
    return new Response(text, {
        status: 200,
        headers: {
            'Content-Type': 'application/json',
            ...getCorsHeaders(request),
            'Cache-Control': 'public, max-age=60',
            'X-Edge-Cache': source,
        },
    });
}

function fail(request) {
    return new Response(JSON.stringify({ ok: false, error: 'catalog_unavailable' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request), 'Cache-Control': 'no-store' },
    });
}

/** 回 { text, source, ttlS }（ttlS＝本機房與記憶體可以留多久）；完全拿不到回 null */
async function loadCatalog(context, startedAt) {
    const { env } = context;
    const shared = (await readShared(env, [CATALOG_CACHE_KEY], CATALOG_D1_READ_TIMEOUT_MS)).get(CATALOG_CACHE_KEY);
    if (shared && startedAt < shared.expiresAt) return { text: shared.value, source: 'D1', ttlS: CATALOG_TTL_SECONDS };

    // rpc() 不支援 AbortSignal,用 race 設逾時:卡住的查詢不能拖住請求
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ ok: false, status: 504, data: null, error: 'timeout' }), DB_TIMEOUT_MS);
    });
    const res = await Promise.race([rpc(env, 'get_song_catalog'), timeout])
        .catch((e) => ({ ok: false, status: 502, data: null, error: e instanceof Error ? e.message : 'fetch failed' }))
        .finally(() => clearTimeout(timer));
    if (!res.ok || !Array.isArray(res.data)) {
        const p = logError(env, 'songs-catalog', 'get_song_catalog failed', {
            metadata: { status: res.status, error: res.error?.slice(0, 300) },
        });
        // 記 log 失敗不影響回應（logError 本身已盡力而為），忽略即可
        if (context.waitUntil) context.waitUntil(p); else p.catch(() => {});
        if (shared && startedAt - shared.storedAt <= CATALOG_STALE_MAX_MS) {
            return { text: shared.value, source: 'STALE', ttlS: CATALOG_STALE_HOLD_SECONDS };
        }
        return null;
    }
    const text = JSON.stringify(res.data);
    if (hasSharedCache(env)) {
        const write = writeShared(env, CATALOG_CACHE_KEY, text, { startedAt, ttlMs: CATALOG_SHARED_TTL_MS });
        if (context.waitUntil) context.waitUntil(write); else await write;
    }
    return { text, source: 'MISS', ttlS: CATALOG_TTL_SECONDS };
}

export async function onRequestGet(context) {
    const { request } = context;
    const cache = getCache();
    const key = new Request(CATALOG_CACHE_KEY);

    if (cache) {
        const hit = await cache.match(key).catch(() => null);
        if (hit) return reply(request, hit.body, 'HIT');
    }

    const now = Date.now();
    if (memo && now < memo.until) return reply(request, memo.text, 'MEMO');

    let joined = true;
    if (!inflight || now - inflight.at >= INFLIGHT_STALE_MS) {
        joined = false;
        const entry = { at: now, promise: null };
        entry.promise = loadCatalog(context, now)
            .then((loaded) => {
                // 已被視為失效、晚完成的舊查詢不能覆蓋較新的結果
                if (loaded !== null && inflight === entry) {
                    memo = { until: now + loaded.ttlS * 1000, text: loaded.text };
                    if (cache) {
                        context.waitUntil?.(
                            cache
                                .put(key, new Response(loaded.text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${loaded.ttlS}` } }))
                                // edge 快取寫入失敗只會讓下次多查一次，不影響本次回應
                                .catch(() => {}),
                        );
                    }
                }
                return loaded;
            })
            .catch(() => null)
            .finally(() => { if (inflight === entry) inflight = null; });
        inflight = entry;
        context.waitUntil?.(entry.promise);
    }

    const loaded = await inflight.promise;
    if (loaded === null) return fail(request);
    const source = joined ? 'SHARED' : loaded.source;
    return reply(request, loaded.text, cache ? source : `${source}-NOCACHE`);
}

export async function onRequestOptions(context) {
    return handleOptions(context.request, { methods: 'GET, OPTIONS' });
}
