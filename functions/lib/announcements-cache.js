// /api/announcements/active 的 D1 共用快取（2026-12-08，降 Supabase 日誌量）。
//
// 每次進站都會打一次 active，原本每次都查 Supabase（一天約 450 次）。改成兩份清單（匿名、登入）存在 D1，
// TTL 由環境變數 ANNOUNCEMENTS_CACHE_TTL_SECONDS 設定（秒；0＝關閉快取），沒設＝60 秒。
// 後台新增／修改／刪除公告會立刻讓兩份清單失效，所以 TTL 只影響「到了 starts_at 才開始的公告」最多晚 TTL 出現。
// 快取時多抓 TTL 內就會開始的公告，讀出來時再依當下時間過濾，避免已結束的公告多顯示一輪。
// 沒有 EDGE_DB binding 或 D1 出錯＝直接查 Supabase（原本行為）。

import { invalidateShared, readShared, writeShared } from './d1-cache.js';
import { ttlSecondsFromEnv } from './env-ttl.js';

export const ANNOUNCEMENTS_CACHE_TTL_ENV = 'ANNOUNCEMENTS_CACHE_TTL_SECONDS';
export const ANNOUNCEMENTS_CACHE_TTL_DEFAULT_SECONDS = 60;
export const ANNOUNCEMENTS_CACHE_TTL_MAX_SECONDS = 3600;
export const ANNOUNCEMENTS_CACHE_KEYS = Object.freeze({
    all: 'announcements:active:all',
    authenticated: 'announcements:active:authenticated',
});

export function announcementsCacheTtlSeconds(env) {
    return ttlSecondsFromEnv(env, ANNOUNCEMENTS_CACHE_TTL_ENV, ANNOUNCEMENTS_CACHE_TTL_DEFAULT_SECONDS, ANNOUNCEMENTS_CACHE_TTL_MAX_SECONDS);
}

/** 當下是否在時間窗內（starts_at ≤ now，ends_at 為空或 > now） */
export function isWithinWindow(row, now) {
    const start = Date.parse(row?.starts_at ?? '');
    if (!Number.isFinite(start) || start > now) return false;
    if (row.ends_at == null) return true;
    const end = Date.parse(row.ends_at);
    return Number.isFinite(end) && end > now;
}

/** 讀快取清單；沒有、過期（以目前設定的 TTL 為準）或格式不對都回 null */
export async function readCachedAnnouncements(env, key, ttlSeconds, now = Date.now()) {
    const entry = (await readShared(env, [key])).get(key);
    if (!entry) return null;
    if (now >= Math.min(entry.expiresAt, entry.storedAt + ttlSeconds * 1000)) return null;
    try {
        const rows = JSON.parse(entry.value);
        return Array.isArray(rows) ? rows : null;
    } catch {
        return null;
    }
}

export function writeCachedAnnouncements(env, key, rows, startedAt, ttlSeconds) {
    return writeShared(env, key, JSON.stringify(rows), { startedAt, ttlMs: ttlSeconds * 1000 });
}

/** 後台改了公告：兩份清單都失效 */
export function invalidateActiveAnnouncements(env, now = Date.now()) {
    return Promise.all(Object.values(ANNOUNCEMENTS_CACHE_KEYS).map((key) => invalidateShared(env, key, now)));
}
