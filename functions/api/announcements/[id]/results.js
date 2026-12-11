// Cloudflare Pages Function: 公告即時統計(public GET)
//
// GET /api/announcements/:id/results
//   :id 來自 Cloudflare Pages Functions 動態路由 [id]
//
// 行為:
//   - 公告必須是 published(否則回 404,不洩漏 draft 內容)
//   - 公告類型 announcement → 回 405(沒有「結果」可看)
//   - poll → { total, options: [{id, label, count}] }
//   - survey → { total, questions: [...] }(text 題只回 count,內容不公開)
//
// 權限:public(任何人可看當下票數;不需登入)
//
// 後端聚合(避免暴露原始 user_id / device_id),用 service_role 抓 responses 然後在記憶體統計。
// 為防 OOM 與 abuse,設定 RESPONSES_HARD_LIMIT;超過直接 truncate(極端熱門題目可改 RPC SQL aggregate)。
//
// 降載(2026-12 資安稽核 M1:這支任何人都能打,每次請求原本都用 service_role 讀最多 5000 列含 text_response 全文):
//   - 只接受本站頁面發出的請求(header 可偽造,真正防線仍是 WAF)
//   - 只 select choices;text_response 全文不撈(統計只需要「有沒有文字」,
//     用第二個查詢取「有文字的列」的 choices 來數出「只有文字、沒有選項」的列,不需要文字內容)
//   - 結果快取 30 秒:edge Cache API(*.pages.dev 別名上無效)+ 同一 isolate 內的記憶體快取與並發請求共用
//   - 未命中快取才要查 DB,這時每 IP 每小時 60 次

import { jsonResponse, handleOptions, getCorsHeaders, isRequestFromAllowedSite } from '../../../lib/cors.js';
import { select } from '../../../lib/supabase-server.js';
import { logError } from '../../../lib/logger.js';
import { checkQuotas, getVisitorIp, ipKey, quotaWindow } from '../../../lib/rate-limit.js';
import {
    fetchAnnouncementById,
    isUuid,
    summarizePoll,
    summarizeSurvey,
} from '../../../lib/announcements.js';

const RESPONSES_HARD_LIMIT = 5000;
const RESULT_TTL_SECONDS = 30;
const HOURLY_LIMIT_PER_IP = 60;
const MEMO_MAX_ENTRIES = 100;

// 同一個 isolate 內的記憶體快取(id → { at, text })與進行中的查詢(id → Promise<{status, text}>)
const memo = new Map();
const inflight = new Map();

/** 測試用:清掉記憶體快取 */
export function resetResultsMemo() {
    memo.clear();
    inflight.clear();
}

function remember(id, text) {
    if (memo.size >= MEMO_MAX_ENTRIES) memo.delete(memo.keys().next().value);
    memo.set(id, { at: Date.now(), text });
}

function okResponse(request, text, source) {
    return new Response(text, {
        status: 200,
        headers: {
            'Content-Type': 'application/json',
            ...getCorsHeaders(request),
            'Cache-Control': 'public, max-age=15',
            'X-Edge-Cache': source,
        },
    });
}

/** 組出結果 JSON 字串;公告不存在／未發布／不是投票問卷回 { error } */
async function buildResults(env, id) {
    const announcement = await fetchAnnouncementById(env, id);
    // 必須 published 才公開(draft / archived 一律 404,避免外洩 admin 草稿題目)
    if (!announcement || announcement.status !== 'published') return { status: 404, error: 'not_found' };
    if (announcement.type === 'announcement') return { status: 405, error: 'no_results' };

    const base = `announcement_responses?announcement_id=eq.${encodeURIComponent(id)}`;
    const isSurvey = announcement.type !== 'poll';
    const [respRes, textRes] = await Promise.all([
        select(env, `${base}&select=choices&limit=${RESPONSES_HARD_LIMIT}`),
        // 只有問卷的統計會用到 text_response(整體文字回饋也算一份回覆);只取有文字的列的 choices,不取文字全文
        isSurvey ? select(env, `${base}&text_response=not.is.null&select=choices&limit=${RESPONSES_HARD_LIMIT}`) : null,
    ]);
    if (!respRes.ok || (textRes && !textRes.ok)) {
        const failed = !respRes.ok ? respRes : textRes;
        await logError(env, 'announcements-results', 'fetch responses failed', {
            metadata: { status: failed.status, error: failed.error?.slice(0, 500), announcement_id: id },
        });
        return { status: 500, error: 'fetch_failed' };
    }
    const responses = Array.isArray(respRes.data) ? respRes.data : [];

    let summary;
    if (!isSurvey) {
        summary = summarizePoll(responses, announcement.payload?.options || []);
    } else {
        // 只有文字、沒有選項的列:summarizeSurvey 只看 text_response 有沒有值,放一個佔位字串即可
        const textOnly = (Array.isArray(textRes.data) ? textRes.data : [])
            .filter((r) => !Array.isArray(r?.choices) || r.choices.length === 0)
            .map(() => ({ choices: [], text_response: '1' }));
        summary = summarizeSurvey([...responses, ...textOnly], announcement.payload?.questions || []);
    }

    return {
        status: 200,
        text: JSON.stringify({
            success: true,
            announcement_id: id,
            type: announcement.type,
            ...summary,
            truncated: responses.length >= RESPONSES_HARD_LIMIT,
        }),
    };
}

export async function onRequestGet(context) {
    const { request, env, params } = context;
    const id = params?.id;

    if (!isUuid(id)) {
        return jsonResponse({ success: false, error: 'invalid_id' }, 400, request);
    }
    if (!isRequestFromAllowedSite(request)) {
        return jsonResponse({ success: false, error: 'forbidden' }, 403, request);
    }
    if (!env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) {
        return jsonResponse({ success: false, error: 'server_misconfigured' }, 500, request);
    }

    const key = id.toLowerCase();
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const cacheKey = new Request(`https://announcement-results.invalid/${key}`);
    const memoHit = memo.get(key);
    if (memoHit && Date.now() - memoHit.at < RESULT_TTL_SECONDS * 1000) return okResponse(request, memoHit.text, 'MEMO');
    if (cache) {
        const hit = await cache.match(cacheKey).catch(() => null);
        if (hit) {
            const text = await hit.text();
            remember(key, text);
            return okResponse(request, text, 'HIT');
        }
    }

    // 同一個 isolate 內並發的請求共用同一次查詢:不扣額度、不重複打 DB
    let pending = inflight.get(key);
    let source = 'SHARED';
    if (!pending) {
        source = 'MISS';
        const ip = getVisitorIp(request);
        // 額度檢查放在共用的 promise 裡面：promise 要在任何 await 之前登記，並發的請求才找得到它
        pending = (async () => {
            if (ip) {
                const quota = await checkQuotas(env.RATE_LIMIT_KV, [
                    { key: `ann-results:${ipKey(ip)}:${quotaWindow().hour}`, limit: HOURLY_LIMIT_PER_IP, ttl: 3700 },
                ]);
                if (!quota.ok) return { status: 429, error: 'rate_limited' };
            }
            return buildResults(env, key);
        })().finally(() => inflight.delete(key));
        inflight.set(key, pending);
    }

    const built = await pending;
    if (built.status !== 200) {
        return jsonResponse({ success: false, error: built.error }, built.status, request, { 'Cache-Control': 'no-store' });
    }
    if (source === 'MISS') {
        remember(key, built.text);
        if (cache) {
            context.waitUntil?.(
                cache.put(cacheKey, new Response(built.text, {
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${RESULT_TTL_SECONDS}` },
                })).catch(() => {}),
            );
        }
    }
    return okResponse(request, built.text, source);
}

export async function onRequestOptions(context) {
    return handleOptions(context.request);
}
