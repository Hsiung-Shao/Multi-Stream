// 歌曲目錄（GET /api/songs/catalog）的快取鍵與清除；歌回內容有任何寫入（社群投稿、後台編輯／刪除／合併／還原）後都要清，目錄才不必等 TTL 過期

import { hasSharedCache, invalidateShared } from './d1-cache.js';
import { logError } from './logger.js';

/** catalog v2 的快取鍵（edge Cache API 與 D1 共用）；格式升版時 catalog.js 與這裡同步改 */
export const CATALOG_CACHE_KEY = 'https://songs.invalid/catalog/v2';

/**
 * 讓 D1 的目錄失效並刪掉本機房的目錄快取（其他機房與 isolate 記憶體最慢約 10 分鐘後同步）。
 * 刪除失敗只會讓目錄晚點更新（最久到 D1 的 TTL），不影響呼叫端的結果，所以不往外丟。
 * 有 waitUntil 就交給它，不拖慢回應。
 * @param {{ env?: object, waitUntil?: (p: Promise<unknown>) => void }} context
 */
export function purgeCatalogCache(context) {
    const run = async () => {
        // 先清 D1 再刪本機房：反過來的話，兩步之間進來的請求會把 D1 的舊目錄又放回本機房快取
        if (hasSharedCache(context.env) && !(await invalidateShared(context.env, CATALOG_CACHE_KEY))) {
            await logError(context.env, 'songs-catalog', 'd1 invalidate failed');
        }
        if (typeof caches !== 'undefined') await caches.default.delete(new Request(CATALOG_CACHE_KEY));
    };
    const p = run().catch(() => {});
    if (context.waitUntil) context.waitUntil(p);
}
