// Cloudflare Pages Function: 取得當下「published 且時間窗內」的公告列表
//
// GET /api/announcements/active
//
// 行為:
//   - 任何人(anon / authenticated)都可呼叫
//   - 過濾 target_segment:
//       匿名 → 只回 segment='all'
//       已登入 → 回 segment in ('all', 'authenticated')
//   - 排序:priority DESC, starts_at DESC
//   - 上限:20 筆(避免被一次抓爆)
//   - 回應內容刻意不含 created_by(不洩漏 admin user_id)
//
// 實作走 service_role(因為 RLS 雖然允許 anon SELECT,但仍要繞過「無 anon key」場景):
//   service_role 直接查 PostgREST,自己組 published+時間窗+segment 過濾。

import { jsonResponse, handleOptions } from '../../lib/cors.js';
import { getSignedInUserId } from '../../lib/auth-helper.js';
import { select } from '../../lib/supabase-server.js';
import { logError } from '../../lib/logger.js';
import {
    ANNOUNCEMENTS_CACHE_KEYS,
    announcementsCacheTtlSeconds,
    isWithinWindow,
    readCachedAnnouncements,
    writeCachedAnnouncements,
} from '../../lib/announcements-cache.js';

const HARD_LIMIT = 20;
// 快取時多抓 TTL 內就會開始的公告，所以多留一些名額，讀出時過濾後再截到 HARD_LIMIT
const CACHED_FETCH_LIMIT = HARD_LIMIT * 2;

export async function onRequestGet(context) {
    const { request, env } = context;

    if (!env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) {
        return jsonResponse({ success: false, error: 'server_misconfigured' }, 500, request);
    }

    // anon 也允許,只是 segment 範圍變窄
    const userId = await getSignedInUserId(request, env);
    const isAuthed = !!userId;

    const now = Date.now();
    const ttlSeconds = announcementsCacheTtlSeconds(env);
    const cacheKey = isAuthed ? ANNOUNCEMENTS_CACHE_KEYS.authenticated : ANNOUNCEMENTS_CACHE_KEYS.all;
    const respond = (rows) => jsonResponse(
        { success: true, announcements: rows.filter((r) => isWithinWindow(r, now)).slice(0, HARD_LIMIT) },
        200,
        request,
        // 短 TTL 讓瀏覽器快取吸收高頻 polling,但不至於拖延 publish 生效
        { 'Cache-Control': 'public, max-age=30' },
    );

    if (ttlSeconds > 0) {
        const cached = await readCachedAnnouncements(env, cacheKey, ttlSeconds, now);
        if (cached) return respond(cached);
    }

    // PostgREST 過濾:
    //   status=eq.published
    //   starts_at=lte.<now＋快取 TTL>（讀出時再依當下時間過濾）
    //   or=(ends_at.is.null,ends_at.gt.<now>)
    //   target_segment=in.(...)
    // 排序:priority desc, starts_at desc
    const nowIso = new Date(now).toISOString();
    const startsBeforeIso = new Date(now + ttlSeconds * 1000).toISOString();
    const segments = isAuthed ? 'all,authenticated' : 'all';
    const segmentFilter = `target_segment=in.(${segments})`;
    const query = [
        'select=id,type,title,body,payload,target_segment,priority,starts_at,ends_at',
        'status=eq.published',
        `starts_at=lte.${encodeURIComponent(startsBeforeIso)}`,
        `or=(ends_at.is.null,ends_at.gt.${encodeURIComponent(nowIso)})`,
        segmentFilter,
        'order=priority.desc,starts_at.desc',
        `limit=${ttlSeconds > 0 ? CACHED_FETCH_LIMIT : HARD_LIMIT}`,
    ].join('&');

    const result = await select(env, `announcements?${query}`);
    if (!result.ok) {
        await logError(env, 'announcements-active', 'select failed', {
            metadata: { status: result.status, error: result.error?.slice(0, 500) },
        });
        return jsonResponse({ success: false, error: 'fetch_failed' }, 500, request);
    }

    const rows = Array.isArray(result.data) ? result.data : [];
    if (ttlSeconds > 0) {
        context.waitUntil?.(writeCachedAnnouncements(env, cacheKey, rows, now, ttlSeconds));
    }
    return respond(rows);
}

export async function onRequestOptions(context) {
    return handleOptions(context.request);
}
